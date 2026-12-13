import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { isEventStaff, emitDeletion } from '../services/fitPulseEvents.js'

const AUDIENCE = 'fitpulse-events'
const TICKET_SECONDS = 90
const STREAM_MS = 5 * 60_000
const allowed = (role) => isEventStaff(role) || role === 'user' || role === 'member'

export function eventRoutes({
  authenticate,
  authenticateEventStream,
  events,
  jwtSecret,
  supabase,
  rateLimit
}) {
  const router = Router()
  const limitState = rateLimit ? rateLimit({ max: 100 }) : (_req, _res, next) => next()

  router.get('/events/inbox', authenticate, async (req, res, next) => {
    if (!allowed(req.user.role)) return res.sendStatus(403)
    const { data, error } = await supabase.rpc('read_fitpulse_inbox', { p_user_id: req.user.id })
    if (error) return next(error)
    return res.set('Cache-Control', 'no-store').json({ alerts: data || [] })
  })

  router.patch('/events/state', authenticate, limitState, async (req, res, next) => {
    if (!allowed(req.user.role)) return res.sendStatus(403)
    const { action, ids } = req.body || {}
    if (!['read', 'dismiss', 'restore'].includes(action) || (ids !== undefined &&
      (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => typeof id !== 'string' || !id.length || id.length > 250))))
      return res.status(400).json({ message: 'Choose a valid notification action and notification IDs.' })
    const { data, error } = await supabase.rpc('set_fitpulse_notification_state', {
      p_user_id: req.user.id, p_action: action, p_ids: ids || null
    })
    if (error) return next(error)
    if (action === 'dismiss' && data > 0) await emitDeletion(events.emitEvent, req.user,
      { kind: 'notification', ids: ids || [], count: data }, { to: { userId: req.user.id }, section: 'Notifications' })
    return res.set('Cache-Control', 'no-store').json({ changed: data || 0 })
  })

  // Native EventSource cannot attach the existing Authorization header.
  router.post('/events/ticket', authenticate, (req, res) => {
    const { id, role, authVersion, faceVerified, termsVersion, exp, jti } = req.user
    if (!allowed(role)) return res.sendStatus(403)
    const expiresAt = Math.min(exp, Math.floor(Date.now() / 1000) + TICKET_SECONDS)
    const ticket = jwt.sign(
      { id, role, authVersion, faceVerified, termsVersion, jti, exp: expiresAt, sessionExp: exp, purpose: AUDIENCE },
      jwtSecret,
      { algorithm: 'HS256', audience: AUDIENCE }
    )
    res.set('Cache-Control', 'no-store').json({ ticket, expiresAt: expiresAt * 1000 })
  })

  router.get('/events', authenticateEventStream, (req, res) => {
    if (!allowed(req.user.role)) return res.sendStatus(403)
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    })
    res.flushHeaders()
    res.write(': connected\n\n')
    const revalidate = events.subscribe(req.user, res)
    let checking = false
    const heartbeat = setInterval(async () => {
      if (checking) return
      checking = true
      try {
        if (await revalidate() && !res.writableEnded && !res.destroyed && !res.write(': ping\n\n'))
          res.destroy()
      } finally {
        checking = false
      }
    }, 25_000)
    const deadline = setTimeout(
      () => res.end(),
      Math.min(STREAM_MS, req.user.sessionExp * 1000 - Date.now())
    )
    res.once('close', () => {
      clearInterval(heartbeat)
      clearTimeout(deadline)
    })
  })

  router.get('/events/history', authenticate, async (req, res, next) => {
    if (!allowed(req.user.role)) return res.sendStatus(403)
    const after = req.query.after === undefined ? 0 : Number(req.query.after)
    if (!Number.isSafeInteger(after) || after < 0 || Array.isArray(req.query.after))
      return res.status(400).json({ message: 'Invalid notification cursor.' })

    let query = supabase.from('rocky_notifications')
      .select('sequence_id,event_id,event,created_at')
      .gt('sequence_id', after)
      .order('sequence_id', { ascending: true })
      .limit(100)
    if (isEventStaff(req.user.role)) query = query.eq('staff_only', true)
    else query = query.eq('staff_only', false).eq('user_id', req.user.id)
    const { data, error } = await query
    if (error) return next(error)
    const rows = data || []
    return res.set('Cache-Control', 'no-store').json({
      next: rows.at(-1)?.sequence_id ?? after,
      more: rows.length === 100,
      alerts: rows.map((row) => ({ ...row.event, id: row.event_id, receivedAt: row.created_at }))
    })
  })

  // Read only confirmed mail deliveries. Apply ownership before querying with the server key.
  router.get('/events/reminders', authenticate, async (req, res, next) => {
    if (!allowed(req.user.role)) return res.sendStatus(403)
    const staff = isEventStaff(req.user.role)
    let query = supabase
      .from('membership_reminders')
      .select('subscription_id,membership_end,reminder_type,sent_at,subscriptions!inner(user_id)')
      .not('sent_at', 'is', null)
      .order('sent_at', { ascending: false })
      .limit(100)
    if (!staff) query = query.eq('subscriptions.user_id', req.user.id)
    const { data, error } = await query
    if (error) return next(error)
    return res.set('Cache-Control', 'no-store').json({
      reminders: (data || []).map((row) => ({
        id: `${row.subscription_id}:${row.membership_end}:${row.reminder_type}`,
        ...(staff && { memberId: row.subscriptions.user_id }),
        type: row.reminder_type,
        date: row.sent_at
      }))
    })
  })

  router.use('/events', (error, req, res, next) => {
    if (res.headersSent) return next(error)
    const missingSchema = ['PGRST202', '42P01', '42703'].includes(error.code)
    console.error('Pulsy request failed:', error.code || 'DATABASE_ERROR',
      missingSchema ? 'Check migrations 029, 045, and 048 and reload the PostgREST schema.' : error.message)
    return res.status(503).json({
      code: 'NOTIFICATIONS_UNAVAILABLE',
      message: 'Notifications are unavailable. Please try again shortly.'
    })
  })

  return router
}
