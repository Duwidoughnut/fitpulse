import { AnalyticsRepository } from '../repositories/AnalyticsRepository.js'
import { manilaDateKey } from './AnalyticsService.js'
import { membershipAlertType } from './membershipReminders.js'
import { gorillaTitles } from '../../shared/gorillaEvents.js'

const DAY = 86400000
const PAGE_SIZE = 1000
const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const SUCCESS_STATUSES = new Set(['paid', 'completed', 'success', 'successful'])
const readPages = async (createQuery) => {
  const rows = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await createQuery().range(offset, offset + PAGE_SIZE - 1)
    if (error) throw new Error('Dashboard database query failed.', { cause: error })
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}
const midnight = (key) => new Date(`${key}T00:00:00+08:00`).toISOString()
const centavos = (payment) => {
  const amount = Number(payment.amount_paid)
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : 0
}
const successful = (payment) =>
  SUCCESS_STATUSES.has(String(payment.payment_status || '').trim().toLowerCase())

// Subscriptions arrive newest first, including earlier history needed to distinguish renewals.
export function growthSeries(members, subscriptions, date) {
  const [year, month] = manilaDateKey(date).split('-').map(Number)
  const months = Array.from({ length: 6 }, (_, index) => {
    const first = new Date(Date.UTC(year, month - 6 + index, 1))
    return {
      month: first.toISOString().slice(0, 7),
      label: first.toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
      newMembers: 0,
      renewals: 0
    }
  })
  const buckets = new Map(months.map((row) => [row.month, row]))
  function count(timestamp, field) {
    if (!timestamp || Date.parse(timestamp) > date.getTime()) return
    const bucket = buckets.get(manilaDateKey(timestamp).slice(0, 7))
    if (bucket) bucket[field]++
  }
  members.forEach((member) => count(member.created_at, 'newMembers'))
  const seen = new Set()
  for (const row of [...subscriptions].reverse()) {
    if (seen.has(row.user_id)) count(row.created_at, 'renewals')
    seen.add(row.user_id)
  }
  return { months }
}

export function monthlyPayments(rows, methods) {
  const names = new Map(
    methods.map((method) => [method.method_id, method.method_name.toLowerCase()])
  )
  const totals = ['GCash', 'Cash'].map((label) => ({ label, count: 0, cents: 0 }))
  for (const row of rows) {
    const method = totals.find((item) => item.label.toLowerCase() === names.get(row.method_id))
    if (!method || !successful(row)) continue
    method.count++
    method.cents += centavos(row)
  }
  const sum = totals.reduce((total, row) => total + row.cents, 0)
  return {
    totalAmount: sum / 100,
    methods: totals.map(({ label, count, cents }) => ({
      label,
      count,
      amount: cents / 100,
      percent: sum ? (cents * 100) / sum : 0
    }))
  }
}

export class DashboardService {
  constructor(client, clock = () => new Date()) {
    this.client = client
    this.repository = new AnalyticsRepository(client)
    this.clock = clock
  }

  memberships() {
    // Timeline and growth often arrive together. Share the in-flight read and discard it on completion.
    this.pendingMemberships ??= this.loadMemberships().finally(() => {
      this.pendingMemberships = null
    })
    return this.pendingMemberships
  }

  async loadMemberships() {
    const roles = await readPages(() =>
      this.client.from('roles').select('role_id').ilike('role_name', 'member').order('role_id')
    )
    if (!roles.length) return { members: [], subscriptions: [] }
    const roleIds = roles.map((role) => role.role_id)
    const [members, subscriptions] = await Promise.all([
      readPages(() =>
        this.client.from('users').select('id,name,status,created_at').in('role_id', roleIds).order('id')
      ),
      readPages(() =>
        this.client.from('subscriptions')
          .select('subscription_id,user_id,start_date,end_date,status,created_at,users!inner(role_id)')
          .in('users.role_id', roleIds)
          .order('created_at', { ascending: false })
          .order('subscription_id', { ascending: false })
      )
    ])
    return { members, subscriptions }
  }

  async growth() {
    const now = this.clock()
    const { members, subscriptions } = await this.memberships()
    return growthSeries(members, subscriptions, now)
  }

  async monthlyPayments() {
    const now = this.clock()
    const start = midnight(manilaDateKey(now).slice(0, 7) + '-01')
    const [payments, methods] = await Promise.all([
      this.repository.payments(start, now.toISOString()),
      this.repository.paymentMethods()
    ])
    return monthlyPayments(payments, methods)
  }

  // Stable ordering keeps pages complete when more than 1,000 events share a period.
  period(table, fields, time, key, start, end, refine = (query) => query) {
    return readPages(() =>
      refine(this.client.from(table).select(fields))
        .gte(time, start)
        .lte(time, end)
        .order(time)
        .order(key)
    )
  }

  async rejections(start, end) {
    try {
      return await this.period(
        'qr_scan_rejections',
        'id,outcome,scanned_at',
        'scanned_at',
        'id',
        start,
        end
      )
    } catch (error) {
      if (['PGRST205', '42P01'].includes(error.cause?.code)) return null
      throw error
    }
  }

  async qr() {
    const now = this.clock()
    const end = now.toISOString()
    const start = midnight(manilaDateKey(now).slice(0, 7) + '-01')
    // Count in Postgres so a busy month never transfers a row per scan to Node.
    const count = async (query, optional = false) => {
      const { count, error } = await query
      if (optional && ['PGRST205', '42P01'].includes(error?.code)) return null
      if (error) throw new Error('Could not count QR outcomes.', { cause: error })
      return count
    }
    const rejects = (outcome) =>
      count(
        this.client
          .from('qr_scan_rejections')
          .select('id', { count: 'exact', head: true })
          .eq('outcome', outcome)
          .gte('scanned_at', start)
          .lte('scanned_at', end),
        true
      )
    const [valid, expired, invalid] = await Promise.all([
      count(
        this.client
          .from('attendance_logs')
          .select('attendance_id', { count: 'exact', head: true })
          .in('entry_type', ['Staff', 'ESP32-CAM'])
          .not('qr_token_id', 'is', null)
          .gte('check_in_time', start)
          .lte('check_in_time', end)
      ),
      rejects('expired'),
      rejects('invalid')
    ])
    return { valid, expired, invalid }
  }

  async timeline() {
    const now = this.clock()
    const end = now.toISOString()
    const today = manilaDateKey(now)
    const start = midnight(today)
    const events = []
    const add = (kind, id, at, text) => events.push({ id: kind + '-' + id, kind, at, text })
    const sources = {
      Memberships: async () => {
        const { members, subscriptions } = await this.memberships()
        const latest = new Map()
        for (const row of subscriptions) if (!latest.has(row.user_id)) latest.set(row.user_id, row)
        for (const member of members) {
          if (
            member.created_at &&
            manilaDateKey(member.created_at) === today &&
            Date.parse(member.created_at) <= +now
          )
            add('member', member.id, member.created_at, member.name + ' joined FitPulse.')
          const s = latest.get(member.id)
          if (!s || !['active', 'expired'].includes(s.status)) continue
          const type = membershipAlertType(
            {
              role: 'member',
              status: member.status,
              subscriptionId: s.subscription_id,
              membershipStart: s.start_date,
              membershipEnd: s.end_date
            },
            3,
            +now
          )
          // Upcoming plans still due today are shown as of Manila midnight or the time they became due.
          const expiry = Date.parse(s.end_date)
          const due =
            type === 'expired'
              ? expiry
              : Math.max(
                  Date.parse(start),
                  expiry - 3 * DAY,
                  Date.parse(s.created_at),
                  Date.parse(s.start_date)
                )
          if (type && Number.isFinite(due) && manilaDateKey(due) === today && due <= +now)
            add(
              type,
              s.subscription_id,
              new Date(due).toISOString(),
              member.name +
                (type === 'expired'
                  ? '’s membership expired.'
                  : '’s membership expires within three days.')
            )
        }
      },
      Payments: async () => {
        const rows = await this.period(
          'payments',
          'payment_id,amount_paid,payment_status,created_at,payment_methods(method_name),subscriptions(users(name))',
          'created_at',
          'payment_id',
          start,
          end
        )
        for (const row of rows)
          if (successful(row))
            add(
              'payment',
              row.payment_id,
              row.created_at,
              (row.subscriptions?.users?.name || 'Member') +
                ' paid ' +
                pesos.format(centavos(row) / 100) +
                ' by ' +
                (row.payment_methods?.method_name || 'unlisted method') +
                '.'
            )
      },
      Attendance: async () => {
        const rows = await this.period(
          'attendance_logs',
          'attendance_id,member_name,check_in_time',
          'check_in_time',
          'attendance_id',
          start,
          end,
          (q) => q.in('entry_type', ['Staff', 'ESP32-CAM']).not('qr_token_id', 'is', null)
        )
        for (const row of rows)
          add(
            'valid',
            row.attendance_id,
            row.check_in_time,
            (row.member_name || 'Member') + ' checked in by QR.'
          )
      },
      'Rejected scans': async () => {
        const rows = await this.rejections(start, end)
        for (const row of rows || [])
          add(
            row.outcome,
            row.id,
            row.scanned_at,
            row.outcome === 'expired' ? 'Expired QR scan.' : 'Invalid QR scan.'
          )
      },
      Equipment: async () => {
        // Rocky records the condition at the time of the change, even if the item is later repaired.
        const rows = await this.period(
          'rocky_notifications',
          'sequence_id,event,created_at',
          'created_at',
          'sequence_id',
          start,
          end,
          (q) => q.eq('staff_only', true)
        )
        for (const row of rows) {
          const event = row.event
          if (
            event?.title === gorillaTitles.equipmentBroken ||
            (event?.title === gorillaTitles.equipmentUpdated && event.type === 'warning')
          )
            add('maintenance', row.sequence_id, row.created_at, event.message)
        }
      }
    }
    const labels = Object.keys(sources)
    const settled = await Promise.allSettled(Object.values(sources).map((read) => read()))
    const warnings = []
    settled.forEach((result, i) => {
      if (result.status === 'rejected') {
        warnings.push(labels[i])
        console.error(
          'Dashboard timeline source failed:',
          labels[i],
          result.reason.cause?.code || result.reason.name,
          result.reason.cause?.message || result.reason.message
        )
      }
    })
    if (warnings.length === labels.length) throw new Error('All timeline sources failed.')
    return {
      events: events
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id))
        .slice(0, 50),
      warnings
    }
  }
}
