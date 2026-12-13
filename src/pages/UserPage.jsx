import { toast } from '../utils/toast'
import LoadingButton from '../components/LoadingButton'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import DashboardShell, { Icon } from '../components/DashboardShell'
import { useAuth } from '../auth/AuthContext'
import { apiRequest } from '../utils/api'
import './UserPage.css'
import DataTable from '../components/DataTable'
import MemberQr from '../components/MemberQr'
import ProfilePhoto from '../components/ProfilePhoto'
import ProfileEmailChange from '../components/ProfileEmailChange'
import CloudAccountLinkForm from '../components/CloudAccountLinkForm'
import PrivacyPolicy from '../components/DataNotice'
import FitnessSculpture from '../components/FitnessSculpture'
import ActivityChart from '../components/ActivityChart'
import { downloadPayments } from '../utils/paymentExport'
import PasswordChangeForm from '../components/PasswordChangeForm'
import HelpCenter from '../components/HelpCenter'
import AppearanceSettings from '../components/SettingsUtilities'
import SettingsTabs from '../components/SettingsTabs'
import UserGreeting from '../components/UserGreeting'
import { membershipState } from '../utils/membership'
import { PulsyPreference, usePulsy } from '../components/pulsy/PulsyAssistant'
import { MobileActivities } from '../components/mobile/MobileScreens'
import { activityRows, useReminderActivity } from '../components/mobile/activity'
import useIsMobile from '../components/mobile/useIsMobile'
import { displayDate, displayDateTime } from '../utils/displayDate'

const date = (value) => displayDate(value, 'Not set')
const time = (value) => displayDateTime(value, 'Date unavailable')
const money = (value) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value || 0))
const latestFirst = (items) => [...items].sort((a, b) => new Date(b.date) - new Date(a.date))

export default function UserPage({ user, onSignOut }) {
  const { token } = useAuth()
  const { latestEvent } = usePulsy() || {}
  const mobile = useIsMobile()
  const emailNoteId = useId()
  const settingsTabsId = useId()
  const [settingsTab, setSettingsTab] = useState('profile')
  const [section, setSection] = useState('Membership')
  const [notificationsRead, setNotificationsRead] = useState(false)
  const [attendance, setAttendance] = useState([])
  const [payments, setPayments] = useState([])
  const [currentUser, setCurrentUser] = useState(user)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [recordsReady, setRecordsReady] = useState(false)
  const [actionPending, setActionPending] = useState(false)
  const actionLock = useRef(false)
  const reminderActivity = useReminderActivity(token, mobile, latestEvent)
  const load = useCallback(
    async (signal) => {
      try {
        const [profile, attendanceResult, paymentResult] = await Promise.all([
          apiRequest('/me', { token, signal }),
          apiRequest('/attendance', { token, signal }),
          apiRequest('/payments', { token, signal })
        ])
        if (signal?.aborted) return
        setCurrentUser(profile.user)
        setAttendance(latestFirst(attendanceResult.attendance))
        setPayments(latestFirst(paymentResult.payments))
        setRecordsReady(true)
        setError('')
      } catch (cause) {
        if (!signal?.aborted) setError(cause.message)
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [token]
  )
  const refreshAttendance = useCallback(
    async (signal) => {
      try {
        const result = await apiRequest('/attendance', { token, signal })
        if (!signal?.aborted) setAttendance(latestFirst(result.attendance))
      } catch (cause) {
        if (!signal?.aborted) setError(cause.message)
      }
    },
    [token]
  )
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load, latestEvent])
  const selectSection = useCallback((nextSection) => {
    if (nextSection === 'Profile settings') {
      setSettingsTab('profile')
      setSection('Settings')
      return
    }
    if (nextSection === 'Notifications') setNotificationsRead(true)
    setSection(nextSection)
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    if (!['Membership', 'Attendance'].includes(section)) return () => controller.abort()
    const refresh = () => {
      if (document.visibilityState === 'visible') refreshAttendance(controller.signal)
    }
    const timer = window.setInterval(refresh, 5000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      controller.abort()
    }
  }, [section, refreshAttendance])
  const action = async (path, options, message) => {
    if (actionLock.current) return false
    actionLock.current = true
    setActionPending(true)
    setError('')
    try {

      const result = await toast.promise(apiRequest(path, { token, ...options }), { loading: 'Saving changes…', success: message })

      // Immediately display the updated profile.
      if (path === '/profile' && result?.user) {
        setCurrentUser(result.user)
      }

      await load()


      return true
    } catch (cause) {
      setError(cause.message)
      return false
    } finally {
      actionLock.current = false
      setActionPending(false)
    }
  }
  const membership = membershipState(currentUser)
  const expiry = membership.daysLeft
  const expired = membership.status === 'expired'
  const status = membership.label
  const membershipNote = expired
    ? 'Your membership has expired. Visit the front desk to renew.'
    : membership.status !== 'active' && membership.status !== 'incomplete'
      ? 'Your membership is not currently active. Please contact the front desk.'
      : expiry === null
        ? 'Your expiry date has not been set. Ask the front desk to confirm it.'
        : expiry <= 7
          ? `Your membership expires in ${expiry} day(s). Visit the front desk to renew.`
          : `Your membership is valid until ${date(currentUser.membershipEnd)}.`
  const notifications = currentUser ? [{ id: 'membership', message: membershipNote }] : []
  const unreadNotificationCount = notificationsRead ? 0 : notifications.length
  const settings = (
    <section className="settings-page member-settings-page" aria-label="Settings">
      <div className="settings-mobile-heading">
        <h2>Settings</h2>
        <p>Manage your profile and account security.</p>
      </div>
      <SettingsTabs id={settingsTabsId}
        tabs={[
          ['profile', 'Profile'], ['preferences', 'Preferences'],
          ['appearance', 'Appearance'], ['help', 'Help Center']
        ]}
        activeTab={settingsTab} onTabChange={setSettingsTab} />
      <div id={`${settingsTabsId}-profile-panel`} role="tabpanel" aria-labelledby={`${settingsTabsId}-profile`}
        hidden={settingsTab !== 'profile'} className="settings-columns">
        <article className="card clay settings-profile-card">
          <div className="settings-card-heading">
            <h2>Profile settings</h2>
            <p>Keep your FitPulse account details up to date.</p>
          </div>
          <ProfilePhoto user={currentUser} onSaved={setCurrentUser} />
          <form
            className="mf"
            onSubmit={(event) => {
              event.preventDefault()
              action(
                '/profile',
                {
                  method: 'PATCH',
                  body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)))
                },
                'Profile saved.'
              )
            }}
          >
            <label className="field">
              Full name
              <input className="clay-in" name="name" defaultValue={currentUser?.name} required />
            </label>
            <label className="field">
              Contact number
              <input className="clay-in" name="phone" defaultValue={currentUser?.phone || ''} />
            </label>
            <label className="field">
              Email address
              <input className="clay-in" type="email" value={currentUser?.email || ''} readOnly aria-describedby={emailNoteId} />
            </label>
            <p id={emailNoteId} className="form-help">Use Change email below to update your sign-in email securely.</p>
            <div className="settings-form-actions">
              <LoadingButton className="btn" type="submit" disabled={actionPending || loading} loading={actionPending}>
                Save changes
              </LoadingButton>
            </div>
          </form>
          <div className="settings-email-change">
            <ProfileEmailChange email={currentUser?.email} showCurrentEmail={false} />
          </div>
          <CloudAccountLinkForm user={currentUser} onLinked={setCurrentUser} />
        </article>
        <article className="card clay">
          <div className="settings-card-heading">
            <h2>Update password</h2>
            <p>Enter your current password to make a change.</p>
          </div>
          <PasswordChangeForm />
        </article>
      </div>
      <div id={`${settingsTabsId}-preferences-panel`} role="tabpanel" aria-labelledby={`${settingsTabsId}-preferences`}
        hidden={settingsTab !== 'preferences'} className="settings-columns">
        <PulsyPreference />
        <PrivacyPolicy />
      </div>
      <div id={`${settingsTabsId}-appearance-panel`} role="tabpanel" aria-labelledby={`${settingsTabsId}-appearance`}
        hidden={settingsTab !== 'appearance'} className="settings-columns">
        <AppearanceSettings />
      </div>
      <div id={`${settingsTabsId}-help-panel`} role="tabpanel" aria-labelledby={`${settingsTabsId}-help`}
        hidden={settingsTab !== 'help'}>
        <HelpCenter role="user"
          onNavigate={next => next === 'Settings' ? setSettingsTab('profile') : selectSection(next)} />
      </div>
    </section>
  )
  const membershipDetails = (
    <section className="grid member-overview">
      <article className="card clay">
        <div className="illustrated-heading">
          <div>
            <h2>My membership</h2>
            <UserGreeting name={currentUser?.name} />
            <p>Your plan, expiry date, and gym access.</p>
            <span
              className={`member-status ${expired ? 'is-expired' : status === 'Active' ? 'is-active' : ''}`}
            >
              {status}
            </span>
          </div>
          <FitnessSculpture />
        </div>
        <dl className="member-details">
          <div>
            <dt>Member ID</dt>
            <dd className="member-id">
              {currentUser?.memberCode || currentUser?.id || 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt>Plan</dt>
            <dd>{currentUser?.plan || 'Not set'}</dd>
          </div>
          <div>
            <dt>Start date</dt>
            <dd>{date(currentUser?.membershipStart || currentUser?.joined)}</dd>
          </div>
          <div>
            <dt>Expiry date</dt>
            <dd>{date(currentUser?.membershipEnd)}</dd>
          </div>
          <div>
            <dt>Contact number</dt>
            <dd>{currentUser?.phone || 'Not added'}</dd>
          </div>
        </dl>
        <p className="member-note">
          <Icon name="bell" size={18} />
          {membershipNote}
        </p>
        <button
          className="member-text-button"
          type="button"
          onClick={() => setSection('Settings')}
        >
          Update profile &rarr;
        </button>
      </article>
    </section>
  )
  const views = {
    Membership: membershipDetails,
    'My QR': (
      <article className="card clay member-qr-page">
        <div className="member-card-heading">
          <h2>QR check-in</h2>
          <Icon name="qr" />
        </div>
        <MemberQr member={currentUser} latestEvent={latestEvent} />
        <dl className="member-details">
          <div>
            <dt>Member ID</dt>
            <dd className="member-id">
              {currentUser?.memberCode || currentUser?.id || 'Unavailable'}
            </dd>
          </div>
        </dl>
      </article>
    ),
    Attendance: (
      <article className="card clay">
        <h2>My Attendance History</h2>
        <DataTable headings={['Date & Time', 'Recorded by']} empty={!attendance.length}>
          {attendance.map((item) => (
            <tr key={item.id}>
              <td className="table-date" data-sort-value={item.date}>{time(item.date)}</td>
              <td>{item.source || 'Staff'}</td>
            </tr>
          ))}
        </DataTable>
        <details className="dashboard-disclosure">
          <summary>Activity chart</summary>
          <ActivityChart attendance={attendance} loading={loading} />
        </details>
      </article>
    ),
    Payments: (
      <article className="card clay">
        <div className="illustrated-heading">
          <div>
            <h2>My Payment History</h2>
            <p>Cash, GCash, and membership renewal records.</p>
          </div>
          <FitnessSculpture />
        </div>
        <div className="payment-actions">
          <button
            className="btn"
            type="button"
            disabled={loading || !payments.length}
            onClick={() => downloadPayments(payments)}
          >
            Export CSV
          </button>
          <small>Exports all your payment records.</small>
        </div>
        <DataTable
          headings={['Payment', 'Plan', 'Amount', 'Method', 'Date']}
          empty={!payments.length}
        >
          {payments.map((item) => (
            <tr key={item.id}>
              <td data-label="Payment">{item.type || 'Membership'}</td>
              <td data-label="Plan">{item.plan || 'Not recorded'}</td>
              <td data-label="Amount">{money(item.amount)}</td>
              <td data-label="Method">{item.method || 'Not recorded'}</td>
              <td className="table-date">{date(item.date)}</td>
            </tr>
          ))}
        </DataTable>
      </article>
    ),
    Notifications: (
      <article className="card clay">
        <h2>Notifications</h2>
        {notifications.map((notification) => (
          <div className="item clay-in" key={notification.id}>
            {notification.message}
          </div>
        ))}
      </article>
    ),
    Settings: settings,
    'Help Center': <HelpCenter role="user" onNavigate={selectSection} />
  }
  // All member views use records already scoped to this account by the API.
  const activity = mobile ? activityRows({ attendance, payments, reminders: reminderActivity.reminders, money }) : []
  const mobileViews = mobile ? {
    Activities: <MobileActivities rows={activity} loading={loading} select={selectSection} reminderError={reminderActivity.error} />
  } : {}
  return (
    <DashboardShell
      profileLoading={loading}
      className="member-app"
      role={currentUser?.role || 'user'}
      user={currentUser}
      onSignOut={onSignOut}
      activeSection={section}
      onSectionChange={selectSection}
      content={views[section]}
      mobileViews={mobileViews}
      mobileQr={<MemberQr member={currentUser} latestEvent={latestEvent} />}
      notificationCount={loading ? 0 : unreadNotificationCount}
      loading={loading}
      dataReady={recordsReady}
    >
      {error && (
        <p className="member-feedback is-error" role="alert">
          {error}
          <LoadingButton
            type="button"
            loading={loading}
            onClick={() => {
              setLoading(true)
              return load()
            }}
          >
            Retry
          </LoadingButton>
        </p>
      )}
    </DashboardShell>
  )
}
