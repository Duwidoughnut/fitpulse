// Isolated interaction fixture: real components, no accounts or network mutations.
import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import LoadingButton from '../src/components/LoadingButton'
import BottomNav from '../src/components/mobile/BottomNav'
import { DatePickerField } from '../src/components/admin/AdminOperationsDialogs'
import Toaster from '../src/components/Toaster'
import ButtonPressFeedback from '../src/components/ButtonPressFeedback'
import Login from '../src/pages/Login'
import { ThemeProvider } from '../src/components/brand/useTheme'
import { toast } from '../src/utils/toast'
import { AuthProvider } from '../src/auth/AuthContext'
import { pulsyEvents, PulsyPreference, PulsyProvider, usePulsy } from '../src/components/pulsy/PulsyAssistant'
import AdminStaffPage from '../src/pages/AdminStaffPage'
import '../src/styles/fitpulse-v3.css'
import '../src/styles/experience.css'
import '../src/styles/controls.css'
import '../src/components/mobile/mobile.css'

const Icon = () => (
  <svg width="20" height="20" aria-hidden="true">
    <circle cx="10" cy="10" r="7" fill="currentColor" />
  </svg>
)
function Fixture() {
  const [selection, setSelection] = useState('Dashboard')
  const [calls, setCalls] = useState(0)
  const dialog = useRef(null)
  async function save() {
    setCalls((value) => value + 1)
    try {
      await toast.promise(
        new Promise((resolve, reject) => {
          window.finishSave = resolve
          window.failSave = () => reject(new Error('Saving failed.'))
        }),
        { loading: 'Saving…', success: 'Saved.' }
      )
    } catch {
      /* The toaster reports the fixture's intentional failure. */
    }
  }
  return (
    <>
      <div className="app admin-app fitpulse-mobile" style={{ '--bar-height': '66px' }}>
        <main className="fitpulse-mobile-scroll">
          <div style={{ padding: 24, display: 'grid', gap: 24 }}>
            <h1>UI feedback checks</h1>
            <div>
              <LoadingButton id="save" className="btn" type="button" onClick={save}>
                Save changes
              </LoadingButton>
            </div>
            <p id="calls">{calls}</p>
            <p id="selection">{selection}</p>
            <DatePickerField label="Purchase date" name="purchaseDate" defaultValue="2026-12-10" />
            <button
              id="open-dialog"
              type="button"
              className="btn ghost"
              onClick={() => dialog.current.showModal()}
            >
              Open dialog
            </button>
            <button id="outside" type="button">
              Outside target
            </button>
          </div>
        </main>
        <BottomNav
          active="Dashboard"
          select={setSelection}
          createMember={() => setSelection('Create member')}
          showQr={() => {}}
          admin
          Icon={Icon}
          onLogout={() => setSelection('Log out')}
        />
      </div>
      <dialog ref={dialog} style={{ margin: 'auto', padding: 24 }}>
        <LoadingButton id="dialog-save" className="btn" type="button" onClick={save}>
          Save changes
        </LoadingButton>
        <button id="close-dialog" type="button" onClick={() => dialog.current.close()}>
          Close
        </button>
      </dialog>
      <Toaster />
      <ButtonPressFeedback />
    </>
  )
}

function PulsyFixture() {
  const pulsy = usePulsy()
  const dialog = useRef(null)
  return (
    <>
    <PulsyPreference />
    <button id="notify-pulsy" onClick={() => pulsy.notify({
      type: 'warning', title: 'Membership expiring', message: 'Live fixture notification.',
      receivedAt: new Date().toISOString(), read: false
    }, `fixture-${Date.now()}`)}>Receive live notification</button>
    <button id="notify-action" onClick={() => toast.success('Condition updated.')}>Save fixture condition</button>
    <button id="notify-pending" onClick={() => toast.promise(
      new Promise(resolve => { window.finishNotification = resolve }),
      { loading: 'Saving fixture…', success: 'Fixture saved.' }
    )}>Start pending action</button>
    <button id="open-pulsy-dialog" onClick={() => dialog.current.showModal()}>Open notification dialog</button>
    <dialog ref={dialog}>
      <button id="dialog-notify" onClick={() => toast.success('Dialog saved.')}>Save dialog</button>
      <button id="close-pulsy-dialog" onClick={() => dialog.current.close()}>Close dialog</button>
    </dialog>
    <button id="open-pulsy" onClick={() => {
      pulsy.notify({
        type: 'warning', title: 'Membership expiring', message: 'Fixture membership expires soon.',
        receivedAt: new Date().toISOString(), read: false
      }, 'fixture-alert')
      pulsy.setEnabled(false)
      pulsy.toggleList()
    }}>Open fixture notifications</button>
    </>
  )
}

const view = new URLSearchParams(location.search).get('view')
const memberView = new URLSearchParams(location.search).get('role') === 'member'
const fixtureUser = { id: memberView ? 'pulsy-fixture-member' : 'pulsy-fixture', role: memberView ? 'user' : 'admin', name: 'Test Account' }
if (['pulsy', 'admin-notifications', 'pulsy-inbox'].includes(view)) {
  localStorage.setItem('fitpulse-session', JSON.stringify({
    token: 'isolated-fixture', user: fixtureUser
  }))
}
if (view === 'admin-notifications' || view === 'pulsy-inbox') {
  const equipment = [{ id: 'fixture-equipment', name: 'Fixture treadmill', condition: 'Good', category: 'Cardio' }]
  const fixtureStore = `pulsy-test-inbox:${fixtureUser.id}`
  let alerts = JSON.parse(sessionStorage.getItem(fixtureStore) || '[]')
  const saveAlerts = () => sessionStorage.setItem(fixtureStore, JSON.stringify(alerts))
  window.fixtureRequests = []
  window.fixturePublish = (input) => {
    const alert = { role: 'admin', read: false, receivedAt: new Date().toISOString(), ...input }
    alerts.unshift(alert)
    saveAlerts()
    eventStream?.onmessage({ data: JSON.stringify(alert), lastEventId: alert.id })
  }
  let eventStream
  window.EventSource = class {
    constructor() { eventStream = this }
    close() { eventStream = null }
  }
  window.fetch = async (url, options = {}) => {
    window.fixtureRequests.push({ url, method: options.method || 'GET', body: options.body && JSON.parse(options.body) })
    if (url.endsWith('/events/inbox')) return Response.json({ alerts })
    if (url.endsWith('/events/state')) {
      const { action, ids } = JSON.parse(options.body)
      const matches = alert => !ids || ids.includes(alert.id)
      if (action === 'read') alerts = alerts.map(alert => matches(alert) ? { ...alert, read: true } : alert)
      if (action === 'dismiss') alerts = alerts.filter(alert => !matches(alert))
      saveAlerts()
      return Response.json({ changed: ids?.length || alerts.length })
    }
    if (url.endsWith('/events/ticket')) return Response.json({ ticket: 'fixture-ticket', expiresAt: Date.now() + 60_000 })
    if (options.method === 'PATCH') {
      Object.assign(equipment[0], JSON.parse(options.body))
      if (equipment[0].condition === 'Out of Service') {
        const alert = { ...pulsyEvents.equipmentBroken(equipment[0].name), id: 'fixture-out-of-service', receivedAt: new Date().toISOString(), read: false }
        alerts.push(alert)
        eventStream?.onmessage({ data: JSON.stringify(alert), lastEventId: alert.id })
      }
      return new Response(JSON.stringify({ message: 'Condition updated.' }), { status: 200 })
    }
    return new Response(JSON.stringify({
      user: fixtureUser, members: [], membershipPlans: [], attendance: [], payments: [], equipment,
      maintenance: [], notifications: [], canDismiss: true, settings: { gym: 'FitPulse Gym', remind: 7 },
      events: [], valid: 0, expired: 0, invalid: 0, months: [], days: [], total: 0, methods: [], totalAmount: 0
    }), { status: 200 })
  }
}
const loginView = view === 'login'
createRoot(document.getElementById('root')).render(
  view === 'admin-notifications' ? (
    <ThemeProvider><AuthProvider>
      <PulsyProvider><AdminStaffPage user={fixtureUser} /></PulsyProvider>
      <Toaster />
    </AuthProvider></ThemeProvider>
  ) : view === 'pulsy-inbox' ? (
    <ThemeProvider><AuthProvider>
      <PulsyProvider><PulsyFixture /></PulsyProvider>
      <Toaster />
    </AuthProvider></ThemeProvider>
  ) : view === 'pulsy' ? (
    <AuthProvider>
      <PulsyProvider eventsUrl=""><PulsyFixture /></PulsyProvider>
      <Toaster />
    </AuthProvider>
  ) : loginView ? (
    <ThemeProvider>
      <Login
        onLogin={(session) => {
          window.fixtureSession = session
        }}
      />
      <Toaster />
      <ButtonPressFeedback />
    </ThemeProvider>
  ) : (
    <Fixture />
  )
)
