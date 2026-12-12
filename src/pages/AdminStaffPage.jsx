import { toast } from '../utils/toast'
import LoadingButton from '../components/LoadingButton'
import AdminDashboard from '../components/admin/dashboard/AdminDashboard'
import AdminMembersSection from '../components/admin/AdminMembersSection'
import AdminEquipmentSection from '../components/admin/AdminEquipmentSection'
import AdminAttendanceSection from '../components/admin/AdminAttendanceSection'
import AdminPaymentsSection from '../components/admin/AdminPaymentsSection'
import AdminSettingsSection from '../components/admin/AdminSettingsSection'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DashboardShell from '../components/DashboardShell'
import { useAuth } from '../auth/AuthContext'
import { apiRequest } from '../utils/api'
import AdminReports from '../components/AdminReports'
import AdminNotifications from '../components/AdminNotifications'
import HelpCenter from '../components/HelpCenter'
import { membershipState, reminderMembers } from '../utils/membership'
import AdminStaffDialogs from '../components/admin/AdminStaffDialogs'
import { pulsyEvents, usePulsy } from '../components/pulsy/PulsyAssistant'
import { MobileActivities, MobileMembers } from '../components/mobile/MobileScreens'
import { activityRows, useReminderActivity } from '../components/mobile/activity'
import useIsMobile from '../components/mobile/useIsMobile'
import { displayDate as date, displayDateTime as dateTime } from '../utils/displayDate'
import './AdminStaffPage.css'

const money = (value) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value || 0))
const planOptionLabel = (plan) => {
  const studentRate = /student/i.test(plan.plan_name) && !/non[-\s]?student/i.test(plan.plan_name)
  return `${plan.plan_name} - ${money(plan.price)}${studentRate ? ' (student discount)' : ''}`
}
export default function AdminStaffPage({ user, onSignOut, startMemberCreation = false }) {
  const { token } = useAuth()
  const { notify, latestEvent } = usePulsy() || {}
  const mobile = useIsMobile()
  const [currentUser, setCurrentUser] = useState(user)
  const [section, setSection] = useState('Dashboard')
  const [profileSettingsKey, setProfileSettingsKey] = useState(0)
  const dashboardOpen = section === 'Dashboard'
  const [revision, setRevision] = useState(0)
  const [planAttempt, setPlanAttempt] = useState(0)
  const [planError, setPlanError] = useState('')
  const [plansLoading, setPlansLoading] = useState(false)
  const [data, setData] = useState({
    members: [],
    membershipPlans: [],
    attendance: [],
    payments: [],
    equipment: [],
    maintenance: [],
    notificationState: { notifications: [], canDismiss: false, ready: false },
    settings: { gym: 'FitPulse Gym', remind: 7 }
  })
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState(null)
  const [modal, setModal] = useState(() => startMemberCreation ? { kind: 'create' } : null)
  const [deletion, setDeletion] = useState(null)
  const [query, setQuery] = useState('')
  const [onlyExpiring, setOnlyExpiring] = useState(false)
  const [loading, setLoading] = useState(true)
  const [recordsReady, setRecordsReady] = useState(false)
  const [pending, setPending] = useState(false)
  const actionLock = useRef(false)
  const loadVersion = useRef(0)
  const canDeleteHistory = currentUser?.role === 'admin'
  const load = useCallback(
    async (signal) => {
      const version = ++loadVersion.current
      try {
        const [
          members,
          membershipPlans,
          attendance,
          payments,
          equipment,
          settings,
          profile,
          notifications
        ] = await Promise.all([
          apiRequest('/members', { token, signal }),
          apiRequest('/admin/membership-plans', { token, signal }),
          apiRequest('/attendance', { token, signal }),
          apiRequest('/payments', { token, signal }),
          apiRequest('/admin/equipment', { token, signal }),
          apiRequest('/admin/settings', { token, signal }),
          apiRequest('/me', { token, signal }),
          apiRequest('/admin/notifications', { token, signal }).catch((cause) => ({
            notifications: [],
            canDismiss: false,
            issue: cause.message
          }))
        ])
        if (signal?.aborted || version !== loadVersion.current) return
        setCurrentUser(profile.user)
        setData(previous => ({
          ...members,
          ...membershipPlans,
          ...attendance,
          ...payments,
          ...equipment,
          ...settings,
          notificationState: notifications.issue
            ? { ...previous.notificationState, issue: notifications.issue }
            : { ...notifications, ready: true }
        }))
        setError('')
        setRecordsReady(true)
        return true
      } catch (cause) {
        if (!signal?.aborted && version === loadVersion.current) setError(cause.message)
        return false
      } finally {
        if (!signal?.aborted && version === loadVersion.current) setLoading(false)
      }
    },
    [token]
  )
  useEffect(() => {
    // The dashboard loads just its aggregates. Fetch operational lists when their screens open.
    if (dashboardOpen) return
    const controller = new AbortController()
    setLoading(true)
    load(controller.signal)
    return () => controller.abort()
  }, [load, dashboardOpen])
  useEffect(() => {
    if (!dashboardOpen || modal?.kind !== 'create') return
    const controller = new AbortController()
    setPlansLoading(true)
    apiRequest('/admin/membership-plans', { token, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          setData(previous => ({ ...previous, ...result }))
          setPlanError('')
        }
      })
      .catch(cause => { if (!controller.signal.aborted) setPlanError(cause.message) })
      .finally(() => { if (!controller.signal.aborted) setPlansLoading(false) })
    return () => controller.abort()
  }, [token, dashboardOpen, modal?.kind, planAttempt])
  useEffect(() => {
    if (dashboardOpen || !latestEvent || actionLock.current) return
    const controller = new AbortController()
    // Coalesce operations that emit two events, such as paid registration.
    const timer = window.setTimeout(() => {
      if (!actionLock.current) void load(controller.signal)
    }, 160)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [latestEvent, load, dashboardOpen])
  useEffect(() => {
    if (section !== 'Attendance') return
    const controller = new AbortController()
    const timer = window.setInterval(() => load(controller.signal), 5000)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [section, load])
  useEffect(() => {
    if (section !== 'Notifications') return
    const controller = new AbortController()
    const refresh = async () => {
      try {
        const notificationState = await apiRequest('/admin/notifications', {
          token,
          signal: controller.signal
        })
        if (!controller.signal.aborted) setData((previous) => ({ ...previous, notificationState: { ...notificationState, ready: true } }))
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause.message)
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 15000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [section, token])
  const act = async (path, options, message, onSuccess) => {
    if (actionLock.current) return false
    actionLock.current = true
    setPending(true)
    setError('')
    setFieldError(null)
    try {

      const result = await toast.promise(apiRequest(path, { token, ...options }), { loading: 'Saving changes…', success: result => result.message || message })

      if (result.signInRequired) {
        onSignOut()
        return true
      }

      // Immediately display the updated profile.
      if (path === '/profile' && result?.user) {
        setCurrentUser(result.user)
      }



      if (onSuccess) onSuccess(result)
      else setModal(null)
      if (dashboardOpen) setRevision(value => value + 1)
      else await load()
      return true
    } catch (cause) {
      setError(cause.message)
      setFieldError(cause.field ? { name: cause.field } : null)
      return false
    } finally {
      actionLock.current = false
      setPending(false)
    }
  }
  const members = useMemo(
    () => data.members.filter((member) => ['user', 'member'].includes(member.role)),
    [data.members]
  )
  const reminderList = reminderMembers(members, data.settings.remind)
  const expiring = reminderList.filter((member) => membershipState(member).status === 'active')
  const renewals = data.payments.filter((payment) => payment.type === 'Renewal')
  const reminderActivity = useReminderActivity(token, mobile && !dashboardOpen, latestEvent)
  const activity = mobile ? activityRows({
    ...data, members, reminders: reminderActivity.reminders, money, staff: true
  }) : []
  const showMember = (member) => setModal({ kind: 'view', member })
  const selectSection = useCallback((nextSection) => {
    if (nextSection === 'Profile settings') {
      setProfileSettingsKey(value => value + 1)
      nextSection = 'Settings'
    }
    if (nextSection === 'Members') setOnlyExpiring(false)
    setError('')
    setSection(nextSection)
  }, [])
  const showMemberAlert = useCallback(async (memberId) => {
    // Another admin's new record may arrive before this dashboard has refreshed its list.
    let member = members.find((record) => record.id === memberId)
    try {
      if (!member) {
        const result = await apiRequest('/members', { token })
        member = result.members.find((record) => record.id === memberId && ['user', 'member'].includes(record.role))
      }
      if (member) setModal({ kind: 'view', member })
      else setError('This member is no longer available.')
    } catch (cause) {
      setError(cause.message)
    }
  }, [members, token])

  const scanQr = useCallback(async (qrToken) => {
    setError('')

    try {
      const result = await apiRequest('/admin/attendance/scan', {
        token,
        method: 'POST',
        body: JSON.stringify({
          qrToken,
          // randomUUID is unavailable on some HTTP gym-network pages.
          requestId: globalThis.crypto.randomUUID?.() || Array.from(
            globalThis.crypto.getRandomValues(new Uint8Array(16)),
            (byte) => byte.toString(16).padStart(2, '0')
          ).join('')
        })
      })

      if (result?.allowed !== true) {
        throw new Error(
          result?.message || 'Attendance was not confirmed.'
        )
      }

      const message =
        result.code === 'ALREADY_RECORDED'
          ? 'This check-in was already recorded.'
          : `Check-in recorded for ${result.memberName}.`

      toast.success(message)

      // Refresh attendance records after a successful scan.
      await load()

      // IMPORTANT: Return the backend result to PhysicalQrScanner.
      return result

    } catch (cause) {
      const message =
        cause?.message || 'Unable to process attendance.'

      setError(message)

      // Let PhysicalQrScanner display the failure.
      return {
        allowed: false,
        message
      }
    }
  }, [token, load])

  const createMember = (eventOrDetails) => {
    const isFormEvent = typeof eventOrDetails?.preventDefault === 'function'
    if (isFormEvent) eventOrDetails.preventDefault()
    const details = isFormEvent
      ? (() => { const form = new FormData(eventOrDetails.currentTarget); return {
          ...Object.fromEntries(form), recordPayment: true
        } })()
      : eventOrDetails
    return act(
      '/admin/members',
      {
        method: 'POST',
        body: JSON.stringify(details)
      },
      'Member account created.',
      (result) => {
        if (!result.member) return
        setModal({ kind: 'member-email', member: result.member, credentialEmailSent: result.credentialEmailSent === true })
        // The matching SSE ID keeps the creator's confirmation and live event to one alert.
        if (result.notificationId)
          notify?.(pulsyEvents.memberCreated(result.member.name, result.member.id), result.notificationId)
      }
    )
  }
  const updateMember = (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    act(
      `/admin/members/${modal.member.id}`,
      { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form)) },
      'Member updated.'
    )
  }
  const recordPayment = (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    act(
      '/admin/payments',
      { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) },
      'Payment recorded.'
    )
  }
  const settings = (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    act(
      '/admin/settings',
      {
        method: 'PATCH',
        body: JSON.stringify({
          gym: form.get('gym'),
          remind: Number(form.get('remind')),
          ...(mobile && { emailOn: form.has('emailOn') })
        })
      },
      'Preferences saved.'
    )
  }
  const profile = (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    act(
      '/profile',
      { method: 'PATCH', body: JSON.stringify(Object.fromEntries(form)) },
      'Profile saved.'
    )
  }
  const openMemberForm = () => {
    setError('')
    setFieldError(null)
    setModal({ kind: 'create' })
  }
  const content = {
    Dashboard: <AdminDashboard key={user.id} token={token} userId={user.id} revision={revision} eventId={latestEvent?.id}
      userName={currentUser?.name}
      onCreateMember={openMemberForm} onReports={() => selectSection('Reports')} />,
    Members: (
      <AdminMembersSection
        query={query}
        setQuery={setQuery}
        currentUser={currentUser}
        setModal={setModal}
        members={members}
        pending={pending}
        date={date}
      />
    ),
    Equipment: (
      <AdminEquipmentSection
        data={data}
        loading={loading}
        pending={pending}
        act={act}
        setModal={setModal}
        canDeleteHistory={canDeleteHistory}
        setDeletion={setDeletion}
        date={date}
      />
    ),
    Attendance: (
      <AdminAttendanceSection
        data={data}
        members={members}
        loading={loading}
        pending={pending}
        canDeleteHistory={canDeleteHistory}
        setDeletion={setDeletion}
        scanQr={scanQr}
        section={section}
        dateTime={dateTime}
      />
    ),
    Payments: (
      <AdminPaymentsSection
        data={data}
        loading={loading}
        pending={pending}
        canDeleteHistory={canDeleteHistory}
        setModal={setModal}
        setDeletion={setDeletion}
        money={money}
        date={date}
      />
    ),
    Notifications: (
      <AdminNotifications
        state={data.notificationState}
        canManage={canDeleteHistory}
        busy={pending || loading}
        onDelete={setDeletion}
        onReview={() => setSection('Equipment')}
      />
    ),
    Reports: (
      <AdminReports
        data={data}
        onChanged={load}
        onMemberAction={(kind, member) => setModal({ kind, member })}
      />
    ),
    'Help Center': <HelpCenter role={currentUser?.role || 'admin'} onNavigate={selectSection} />,
    Settings: (
      <AdminSettingsSection
        key={profileSettingsKey}
        currentUser={currentUser}
        setCurrentUser={setCurrentUser}
        profile={profile}
        pending={pending}
        loading={loading}
        settings={settings}
        data={data}
        onNavigate={selectSection}
      />
    )
  }[section]
  const mobileViews = mobile ? {
    Members: <MobileMembers members={members} expiring={expiring} date={date} query={query}
      setQuery={setQuery} onMember={showMember} filter={onlyExpiring} setFilter={setOnlyExpiring} loading={loading} />,
    Activities: <MobileActivities rows={activity} loading={loading} select={selectSection} reminderError={reminderActivity.error} />
  } : {}
  const dialogs = (
    <AdminStaffDialogs
      modal={modal}
      setModal={setModal}
      currentUser={currentUser}
      pending={pending}
      error={error}
      fieldError={fieldError}
      planError={dashboardOpen ? planError : ''}
      plansLoading={plansLoading}
      onRetryPlans={() => setPlanAttempt(value => value + 1)}
      deletion={deletion}
      setDeletion={setDeletion}
      load={load}
      renewals={renewals}
      money={money}
      date={date}
      members={members}
      data={data}
      planOptionLabel={planOptionLabel}
      act={act}
      createMember={createMember}
      token={token}
      updateMember={updateMember}
      recordPayment={recordPayment}
    />
  )
  return (
    <DashboardShell
      className="admin-app"
      role={currentUser?.role || 'admin'}
      user={currentUser}
      onSignOut={onSignOut}
      activeSection={section}
      onSectionChange={selectSection}
      onMemberAlert={showMemberAlert}
      onCreateMember={openMemberForm}
      content={content}
      mobileViews={mobileViews}
      dialogs={dialogs}
      notificationCount={loading ? 0 : data.notificationState.notifications.length}
      loading={loading && !dashboardOpen}
      dataReady={recordsReady}
    >
      {error && !(dashboardOpen && modal?.kind === 'create') && (
        <p className="dashboard-feedback is-error" role="alert">
          {error}
          <LoadingButton
            type="button"
            loading={!dashboardOpen && loading}
            onClick={() => {
              if (dashboardOpen) {
                setError('')
                setRevision(value => value + 1)
              } else {
                setLoading(true)
                return load()
              }
            }}
          >
            Retry
          </LoadingButton>
        </p>
      )}
    </DashboardShell>
  )
}
