import { toast, suppressToasts } from '../../utils/toast'
import LoadingButton from '../LoadingButton'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { createPortal } from 'react-dom'
import { pulsyEvents, pulsyTitles } from '../../../shared/pulsyEvents'
import { badge, expressionFor, acceptEvent, isRecordDeletionAlert } from '../../../shared/pulsyPresentation'
import { displayUSDate } from '../../utils/displayDate'
import { apiRequest, apiUrl } from '../../utils/api'
import { useAuth } from '../../auth/AuthContext'
import PulsyArt from './PulsyArt'
import './pulsy.css'
import '../SettingsCards.css'

export { pulsyEvents }

const PulsyContext = createContext(null)
const HOUR_MS = 60 * 60 * 1000
const MAX_ALERTS = 100
const VISIBLE_ALERTS = 5

const DESTINATIONS = {
  [pulsyTitles.memberCreated]: 'Members',
  [pulsyTitles.memberDeleted]: 'Members',
  [pulsyTitles.welcome]: 'Membership',
  [pulsyTitles.payment]: 'Payments',
  [pulsyTitles.qrCheckIn]: 'Attendance',
  [pulsyTitles.expiring]: 'Notifications',
  [pulsyTitles.expired]: 'Notifications',
  [pulsyTitles.equipmentBroken]: 'Equipment',
  [pulsyTitles.equipmentAdded]: 'Equipment',
  [pulsyTitles.equipmentUpdated]: 'Equipment'
}
const HAPPY = [pulsyTitles.memberCreated]
const TABS = [['all', 'All'], ['unread', 'Unread'], ['expiring', 'Expiring'], ['payments', 'Payments']]
const ADMIN_ONLY_TITLES = new Set([
  pulsyTitles.memberCreated,
  pulsyTitles.memberDeleted,
  pulsyTitles.equipmentAdded,
  pulsyTitles.equipmentUpdated,
  pulsyTitles.equipmentBroken
])

export function usePulsy() {
  return useContext(PulsyContext)
}

export function PulsyNotificationButton({ Icon }) {
  const pulsy = usePulsy()
  if (!pulsy) return null
  return (
    <button
      type="button"
      className="ib pulsy-notification-button"
      aria-label={pulsy.unread ? `Notifications, ${pulsy.unread} unread` : 'Notifications'}
      aria-expanded={pulsy.listOpen}
      aria-controls={pulsy.listOpen ? pulsy.bubbleId : undefined}
      onClick={pulsy.toggleList}
    >
      <Icon name="bell" />
      {pulsy.enabled && pulsy.unread > 0 && (
        <span className="pulsy-badge" aria-hidden="true">{badge(pulsy.unread)}</span>
      )}
    </button>
  )
}

export function PulsyDeleteError({ message }) {
  const pulsy = usePulsy()
  return (
    <div className="form-error pulsy-delete-error" role="alert">
      {pulsy?.enabled && <PulsyArt expression="sad" />}
      <span>{message}</span>
    </div>
  )
}

export function PulsyPreference() {
  const pulsy = usePulsy()
  const descriptionId = useId()
  if (!pulsy) return null
  return (
    <article className="card clay pulsy-preference settings-utility-card">
      <div className="settings-utility-heading">
        <h2>Notifications</h2>
        <p>Choose how you receive FitPulse notifications.</p>
      </div>
      <label className="settings-utility-control">
        <span className="settings-utility-copy">
          <span>Show Pulsy</span>
          <span id={descriptionId}>When Pulsy is off, notifications appear as toasts.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Show Pulsy"
          className="settings-pulsy-switch"
          aria-describedby={descriptionId}
          checked={pulsy.enabled}
          onChange={(event) => pulsy.setEnabled(event.target.checked)}
        />
      </label>
    </article>
  )
}

function readStore(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Alerts still work for this session if browser storage is blocked.
  }
}

const positionKey = (userId) => `fitpulse-pulsy-position:${userId}`

function readPosition(userId) {
  try {
    const value = JSON.parse(localStorage.getItem(positionKey(userId)))
    if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) return clampPosition(value)
  } catch {
    // Fall back to the default resting place.
  }
  return null
}

function writePosition(userId, value) {
  try {
    localStorage.setItem(positionKey(userId), JSON.stringify(value))
  } catch {
    // Dragging still works for this session.
  }
}

const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

function clampPosition({ x, y }) {
  const mobile = window.matchMedia('(max-width: 768px)').matches
  return {
    x: clamp(x, 8, window.innerWidth - 80),
    y: clamp(y, 8, window.innerHeight - 80 - (mobile ? 84 : 16))
  }
}

function manilaDayKey(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date)
  const part = (type) => parts.find((item) => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

function dayLabel(iso) {
  const key = manilaDayKey(new Date(iso))
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  if (key === manilaDayKey(new Date())) return 'Today'
  if (key === manilaDayKey(yesterday)) return 'Yesterday'
  return 'Earlier'
}

function timeOnly(iso) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit'
  }).format(new Date(iso))
}

function greetingWord() {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila', hour: 'numeric', hour12: false
  }).format(new Date()))
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 18) return 'afternoon'
  return 'evening'
}

function firstName(user) {
  const name = user?.firstName || user?.name || ''
  return name.trim().split(/\s+/)[0] || 'there'
}

function urgentExpression(alerts) {
  if (alerts.some((alert) => !alert.read && alert.title === pulsyTitles.expired)) return 'sad'
  if (alerts.some((alert) => !alert.read && HAPPY.includes(alert.title))) return 'happy'
  return 'wink'
}

function useEventStream(eventsUrl, notify, onSnapshot, onError, generation) {
  const { token } = useAuth()
  useEffect(() => {
    if (!token || !eventsUrl) return
    const controller = new AbortController()
    let retry
    let retryDelay = 1200
    let source
    const path = eventsUrl.replace(/^\/api(?=\/)/, '')
    let syncing = false

    async function syncHistory() {
      if (syncing) return
      syncing = true
      try {
        const requestedGeneration = generation.current
        const page = await apiRequest(`${path}/inbox`, { token, signal: controller.signal })
        if (!controller.signal.aborted && requestedGeneration === generation.current) onSnapshot(page.alerts)
      } catch (cause) {
        if (!controller.signal.aborted) onError(cause.message || 'Unable to sync notifications. Please retry.')
      } finally {
        syncing = false
      }
    }

    const reconnect = () => {
      if (controller.signal.aborted) return
      window.clearTimeout(retry)
      retry = window.setTimeout(connect, retryDelay)
      retryDelay = Math.min(60000, retryDelay * 2)
    }
    const connect = async () => {
      try {
        const { ticket, expiresAt } = await apiRequest(`${path}/ticket`, {
          method: 'POST',
          token,
          signal: controller.signal
        })
        if (controller.signal.aborted) return
        const url = new URL(apiUrl(path), window.location.origin)
        url.searchParams.set('ticket', ticket)
        source = new EventSource(url.href)
        source.onopen = () => { retryDelay = 1200; void syncHistory() }
        source.onmessage = (event) => {
          try {
            generation.current += 1
            notify(JSON.parse(event.data), event.lastEventId)
            void syncHistory()
          } catch {
            // The next valid event can still be displayed.
          }
        }
        source.onerror = () => {
          if (source.readyState !== EventSource.CLOSED && Date.now() < expiresAt) return
          source.close()
          reconnect()
        }
      } catch (error) {
        if (!controller.signal.aborted && ![401, 403, 404].includes(error.status)) reconnect()
      }
    }
    void syncHistory()
    if (typeof EventSource !== 'undefined') void connect()
    const historyTimer = window.setInterval(syncHistory, 5000)
    const syncOnFocus = () => { if (!document.hidden) void syncHistory() }
    window.addEventListener('focus', syncOnFocus)
    document.addEventListener('visibilitychange', syncOnFocus)
    return () => {
      controller.abort()
      window.clearTimeout(retry)
      window.clearInterval(historyTimer)
      window.removeEventListener('focus', syncOnFocus)
      document.removeEventListener('visibilitychange', syncOnFocus)
      source?.close()
    }
  }, [eventsUrl, notify, token, onSnapshot, onError, generation])
}

export function PulsyProvider({ side = 'right', eventsUrl = '/api/events', children }) {
  const { user, token, role } = useAuth()
  const isStaff = role === 'admin' || role === 'staff'
  const userId = user?.id
  const storeKey = `fitpulse-pulsy:${role}:${userId}`
  const [store, setStore] = useState(() => {
    const preferences = readStore(storeKey)
    // Never hydrate old local or seeded inbox content; Supabase is authoritative.
    return { enabled: preferences.enabled, snoozedUntil: preferences.snoozedUntil,
      delivered: preferences.delivered, alerts: [] }
  })
  const alerts = Array.isArray(store.alerts) ? store.alerts : []
  const enabled = store.enabled !== false
  const enabledRef = useRef(enabled)
  const snoozedUntil = Number(store.snoozedUntil) || 0

  const [now, setNow] = useState(Date.now())
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const [showEarlier, setShowEarlier] = useState(false)
  const [greeting, setGreeting] = useState(null)
  const [freshGreeting, setFreshGreeting] = useState(null)
  const [toastQueue, setToastQueue] = useState([])
  const toastId = toastQueue[0] || null
  const [toastLeaving, setToastLeaving] = useState(false)
  const [inboxError, setInboxError] = useState('')
  const [latestEvent, setLatestEvent] = useState(null)
  const [attention, setAttention] = useState(false)
  const [removing, setRemoving] = useState(() => new Set())
  const [undo, setUndo] = useState(null)
  const [anchor, setAnchor] = useState(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  // No stored position means Pulsy rests in his default place on first start.
  const [position, setPosition] = useState(() => readPosition(userId))
  const [dragging, setDragging] = useState(false)

  const trigger = useRef(null)
  const drag = useRef(null)
  const ignoreClick = useRef(false)
  const navigate = useRef(null)
  const seen = useRef(new Set())
  const dismissed = useRef(new Set(Array.isArray(store.dismissed) ? store.dismissed : []))
  const delivered = useRef(new Set())
  const snoozedRef = useRef(false)
  const attentionTimer = useRef(null)
  const undoTimer = useRef(null)
  const bubbleId = useId()
  const inboxGeneration = useRef(0)
  const inboxLoaded = useRef(false)

  const snoozed = snoozedUntil > now
  const unread = alerts.filter((alert) => !alert.read).length
  const mood = toastId ? expressionFor(alerts.find(alert => alert.id === toastId)) : greeting?.expression || urgentExpression(alerts)

  useLayoutEffect(() => {
    enabledRef.current = enabled
    if (userId && token && enabled) return suppressToasts()
  }, [enabled, userId, token])

  useEffect(() => { snoozedRef.current = snoozed }, [snoozed])
  useEffect(() => {
    delivered.current = new Set(Array.isArray(store.delivered) ? store.delivered : [])
  }, []) // one-time hydration; the store effect below keeps writing this set
  useEffect(() => {
    dismissed.current = new Set(Array.isArray(store.dismissed) ? store.dismissed : [])
  }, [store.dismissed])
  useEffect(() => {
    for (const alert of alerts) {
      seen.current.add(alert.id)
    }
  }, []) // hydrate deduplication keys once per login

  const notify = useCallback((alert, eventId) => {
    if (
      !alert ||
      typeof alert.title !== 'string' ||
      typeof alert.message !== 'string' ||
      !['info', 'success', 'warning', 'error'].includes(alert.type)
    ) return
    if (isStaff && isRecordDeletionAlert(alert)) return
    if (!isStaff && (alert.role === 'admin' || ADMIN_ONLY_TITLES.has(alert.title))) return
    const id = typeof eventId === 'string' && eventId
      ? eventId
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    if (alert.dismissed) {
      dismissed.current.add(id)
      seen.current.add(id)
      setStore(previous => ({
        ...previous,
        alerts: (previous.alerts || []).filter(item => item.id !== id),
        dismissed: [...new Set([...(previous.dismissed || []), id])].slice(-1000)
      }))
      return
    }
    if (dismissed.current.has(id)) {
      seen.current.add(id)
      return
    }
    if (!acceptEvent(seen.current, id)) {
      // History carries the server's per-account state, including changes from another browser.
      if (typeof alert.read === 'boolean' || alert.dismissed) setStore(previous => ({
        ...previous,
        alerts: alert.dismissed ? (previous.alerts || []).filter(item => item.id !== id)
          : (previous.alerts || []).map(item => item.id === id ? { ...item, read: alert.read } : item)
      }))
      return
    }
    const receivedAt = Number.isFinite(Date.parse(alert.receivedAt))
      ? new Date(alert.receivedAt).toISOString()
      : new Date().toISOString()
    const item = { ...alert, id, receivedAt, read: alert.read === true }
    setLatestEvent(item)
    setStore((previous) => ({
      ...previous,
      alerts: [item, ...(previous.alerts || [])]
        .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
        .slice(0, MAX_ALERTS)
    }))

    if (!delivered.current.has(id)) {
      delivered.current.add(id)
      if (!snoozedRef.current && !alert.read) {
        if (!enabledRef.current) {
          toast.show(alert.type, `${alert.title}: ${alert.message}`)
          return
        }
        setGreeting(null)
        setToastLeaving(false)
        setToastQueue(previous => [...previous, id])
        setAttention(true)
        window.clearTimeout(attentionTimer.current)
        attentionTimer.current = window.setTimeout(() => setAttention(false), 1600)
      }
    }
  }, [isStaff])

  const syncInbox = useCallback((snapshot) => {
    const items = (snapshot || []).filter(alert =>
      !(isStaff && isRecordDeletionAlert(alert)) &&
      !(!isStaff && (alert.role === 'admin' || ADMIN_ONLY_TITLES.has(alert.title))))
    for (const item of [...items].reverse()) {
      dismissed.current.delete(item.id)
      if (inboxLoaded.current) notify(item, item.id)
      else {
        seen.current.add(item.id)
        delivered.current.add(item.id)
      }
    }
    inboxLoaded.current = true
    setStore(previous => ({ ...previous, alerts: items }))
    setInboxError('')
  }, [isStaff, notify])

  useEventStream(eventsUrl, notify, syncInbox, setInboxError, inboxGeneration)

  useEffect(() => {
    writeStore(storeKey, {
      enabled,
      snoozedUntil,
      delivered: [...delivered.current].slice(-1000)
    })
  }, [storeKey, alerts, enabled, snoozedUntil, store.dismissed])

  // Snooze ends on its own even if the tab stays open.
  useEffect(() => {
    if (!snoozedUntil || snoozedUntil <= Date.now()) return
    const timer = window.setTimeout(() => setNow(Date.now()), snoozedUntil - Date.now() + 50)
    return () => window.clearTimeout(timer)
  }, [snoozedUntil])

  // Greeting: once per login session, with Asia/Manila wording.
  useEffect(() => {
    if (!userId || !token) return
    const key = `fitpulse-pulsy-greeting:${userId}`
    if (sessionStorage.getItem(key) === '1' || !enabled || snoozedRef.current) return
    sessionStorage.setItem(key, '1')
    const count = alerts.filter((alert) => !alert.read).length
    const time = greetingWord()
    const line1 = isStaff ? `Good ${time}!` : `Good ${time}, ${firstName(user)}!`
    const line2 = isStaff
      ? (count ? `${count} items need your attention.` : 'All clear today.')
      : (count ? `You have ${count} updates.` : "You're all set today.")
    setGreeting({ line1, line2, expression: urgentExpression(alerts), leaving: false })
    const fade = window.setTimeout(() => setGreeting((current) => current && { ...current, leaving: true }), 3000)
    const done = window.setTimeout(() => setGreeting(null), 3300)
    return () => {
      window.clearTimeout(fade)
      window.clearTimeout(done)
    }
  }, [userId, token]) // deliberately once per login session

  useEffect(() => {
    const read = () => {
      const active = Boolean(document.querySelector('dialog.experience-modal[open]'))
      setSheetOpen(active)
      if (active) setOpen(false)
    }
    read()
    window.addEventListener('fitpulse:dialog-change', read)
    return () => window.removeEventListener('fitpulse:dialog-change', read)
  }, [])

  const registerNavigation = useCallback((handler) => {
    navigate.current = handler
    return () => {
      if (navigate.current === handler) navigate.current = null
    }
  }, [])

  const setEnabled = useCallback((value) => {
    enabledRef.current = value
    setStore((previous) => ({ ...previous, enabled: value }))
    if (!value) {
      setGreeting(null)
      setToastQueue([])
    }
  }, [])

  const persistState = useCallback(async (action, ids) => {
    setInboxError('')
    try {
      inboxGeneration.current += 1
      await toast.promise(apiRequest('/events/state', { token, method: 'PATCH', body: JSON.stringify({ action, ids }) }), { loading: 'Updating notifications…', success: 'Notifications updated.' })
      inboxGeneration.current += 1
      return true
    } catch (cause) {
      setInboxError(cause.message || 'Unable to save notification changes. Please retry.')
      return false
    }
  }, [token])

  const markRead = useCallback(async (ids) => {
    if (!await persistState('read', ids)) return
    const wanted = new Set(ids)
    setStore((previous) => ({
      ...previous,
      alerts: previous.alerts.map((alert) => wanted.has(alert.id) ? { ...alert, read: true } : alert)
    }))
  }, [persistState])

  const markAllRead = useCallback(async () => {
    if (!await persistState('read')) return
    setStore((previous) => ({
      ...previous,
      alerts: previous.alerts.map((alert) => alert.read ? alert : { ...alert, read: true })
    }))
  }, [persistState])

  const openChat = useCallback(() => {
    const rect = trigger.current?.getBoundingClientRect()
    if (rect) {
      const width = Math.min(360, window.innerWidth - 24)
      const left = clamp(rect.left, 12, window.innerWidth - width - 12)
      const above = rect.top > 480
      const maxHeight = above ? rect.top - 24 : window.innerHeight - rect.bottom - 24
      setAnchor({
        width,
        left,
        top: above ? undefined : rect.bottom + 10,
        bottom: above ? window.innerHeight - rect.top + 10 : undefined,
        maxHeight: Math.max(180, maxHeight)
      })
    }
    const time = greetingWord()
    const count = alerts.filter((alert) => !alert.read).length
    setFreshGreeting(isStaff
      ? `Good ${time}! ${count ? `${count} items need your attention.` : 'All clear today.'}`
      : `Good ${time}! ${count ? `You have ${count} updates.` : "You're all set today."}`)
    setGreeting(null)
    setToastQueue([])
    setOpen(true)
  }, [alerts, isStaff])

  useLayoutEffect(() => {
    if (!open) return
    openChat()
    window.addEventListener('resize', openChat)
    return () => window.removeEventListener('resize', openChat)
  }, [open, position, openChat])

  const closeChat = useCallback(() => {
    setOpen(false)
    setFreshGreeting(null)
    trigger.current?.focus()
  }, [])

  const toggleList = useCallback(() => {
    if (open) closeChat()
    else openChat()
  }, [open, openChat, closeChat])

  // Drag the launcher; a small movement becomes a drag, not a click.
  useEffect(() => {
    if (!position) return
    const onResize = () => setPosition((current) => current && clampPosition(current))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [position])

  const startDrag = useCallback((event) => {
    if (event.button !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    drag.current = {
      id: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      startX: event.clientX,
      startY: event.clientY,
      moved: false
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }, [])

  const moveDrag = useCallback((event) => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    const moved = state.moved || Math.hypot(event.clientX - state.startX, event.clientY - state.startY) > 4
    drag.current = { ...state, moved }
    if (!moved) return
    setDragging(true)
    setPosition(clampPosition({
      x: event.clientX - state.offsetX,
      y: event.clientY - state.offsetY
    }))
  }, [])

  const endDrag = useCallback((event) => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    drag.current = null
    if (state.moved) {
      ignoreClick.current = true
      window.setTimeout(() => { ignoreClick.current = false }, 0)
      setPosition((current) => {
        if (!current) return current
        const next = clampPosition(current)
        writePosition(userId, next)
        return next
      })
    }
    setDragging(false)
  }, [userId])

  useEffect(() => () => {
    window.clearTimeout(attentionTimer.current)
    window.clearTimeout(undoTimer.current)
  }, [])

  useEffect(() => {
    if (!toastId) return undefined
    setToastLeaving(false)
    const fade = window.setTimeout(() => setToastLeaving(true), 1800)
    const done = window.setTimeout(() => setToastQueue(previous => previous.slice(1)), 2000)
    return () => { window.clearTimeout(fade); window.clearTimeout(done) }
  }, [toastId])

  useEffect(() => {
    if (!open) return
    const outside = (event) => {
      if (!event.target.closest?.('.pulsy-bubble, .pulsy')) closeChat()
    }
    const onKey = (event) => {
      if (event.key === 'Escape') closeChat()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, closeChat])

  useEffect(() => {
    if (open) setGreeting(null)
  }, [open])

  const snooze = useCallback(() => {
    setStore((previous) => ({ ...previous, snoozedUntil: Date.now() + HOUR_MS }))
    setNow(Date.now() + HOUR_MS)
    setOpen(false)
    setFreshGreeting(null)
    setGreeting(null)
    setToastQueue([])
  }, [])

  const clearAll = useCallback(async () => {
    const ids = alerts.map(alert => alert.id)
    if (!ids.length || !await persistState('dismiss')) return
    dismissed.current = new Set([...dismissed.current, ...ids].slice(-1000))
    setStore(previous => ({ ...previous, alerts: previous.alerts.filter(item => !ids.includes(item.id)), dismissed: [...dismissed.current] }))
    setToastQueue([])
  }, [alerts, persistState])

  const deleteGroup = useCallback(async (group) => {
    const removedItems = group.items
    if (!await persistState('dismiss', group.items.map(item => item.id))) return
    const ids = new Set(group.items.map((item) => item.id))
    setRemoving((prev) => new Set([...prev, group.id]))
    window.setTimeout(() => {
      setStore((previous) => {
        const removed = removedItems
        dismissed.current = new Set([...dismissed.current, ...ids].slice(-1000))
        if (removed.length) {
          setUndo({ items: removed })
          window.clearTimeout(undoTimer.current)
          undoTimer.current = window.setTimeout(() => setUndo(null), 3000)
        }
        return {
          ...previous,
          alerts: previous.alerts.filter((a) => !ids.has(a.id)),
          dismissed: [...dismissed.current]
        }
      })
      setRemoving((prev) => {
        const next = new Set(prev)
        next.delete(group.id)
        return next
      })
    }, 220)
  }, [persistState])

  const undoDelete = useCallback(async () => {
    if (!undo || !await persistState('restore', undo.items.map(item => item.id))) return
    const restoredIds = new Set(undo.items.map(item => item.id))
    dismissed.current = new Set([...dismissed.current].filter(id => !restoredIds.has(id)))
    setUndo((current) => {
      if (!current) return null
      setStore((previous) => ({
        ...previous,
        dismissed: [...dismissed.current],
        alerts: [...current.items, ...previous.alerts.filter(item => !restoredIds.has(item.id))]
          .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
          .slice(0, MAX_ALERTS)
      }))
      window.clearTimeout(undoTimer.current)
      return null
    })
  }, [undo, persistState])

  const summary = useMemo(() => {
    const expired = alerts.filter((alert) => !alert.read && alert.title === pulsyTitles.expired).length
    const expiring = alerts.filter((alert) => !alert.read && alert.title === pulsyTitles.expiring).length
    if (expired && expiring) return `${expired} expired, ${expiring} expiring soon.`
    if (expired) return `${expired} ${expired === 1 ? 'membership' : 'memberships'} need your attention.`
    if (expiring) return `${expiring} ${expiring === 1 ? 'membership' : 'memberships'} expiring soon.`
    return unread ? `${unread} ${unread === 1 ? 'update' : 'updates'} to review.` : 'All caught up.'
  }, [alerts, unread])

  const groups = useMemo(() => {
    const sorted = alerts
      .filter((alert) => {
        if (filter === 'unread') return !alert.read
        if (filter === 'expiring') return alert.title === pulsyTitles.expiring
        if (filter === 'payments') return alert.title === pulsyTitles.payment
        return true
      })
      .sort((a, b) =>
        Date.parse(b.receivedAt) - Date.parse(a.receivedAt)
      )
    return sorted.map(alert => ({ id: alert.id, items: [alert], alert }))
  }, [alerts, filter])

  const visibleGroups = showEarlier ? groups : groups.slice(0, VISIBLE_ALERTS)
  const activeToast = toastId ? alerts.find((alert) => alert.id === toastId) : null
  const showBadge = enabled && unread > 0
  const launcherStyle = position ? {
    left: position.x, top: position.y, right: 'auto', bottom: 'auto',
    '--pulsy-popup-left': position.x < window.innerWidth / 2 ? '0px' : 'auto',
    '--pulsy-popup-right': position.x < window.innerWidth / 2 ? 'auto' : '0px',
    '--pulsy-popup-top': position.y < 180 ? 'calc(100% + 10px)' : 'auto',
    '--pulsy-popup-bottom': position.y < 180 ? 'auto' : 'calc(100% + 10px)'
  } : undefined

  const context = useMemo(() => ({
    notify,
    latestEvent,
    unread,
    enabled,
    setEnabled,
    registerNavigation,
    listOpen: open,
    toggleList,
    bubbleId
  }), [notify, latestEvent, unread, enabled, setEnabled, registerNavigation, open, toggleList, bubbleId])

  if (!userId || !token) return <>{children}</>

  const openGroup = (group) => {
    markRead(group.items.map((item) => item.id))
    const target = group.alert.target?.section
      ? group.alert.target
      : { section: DESTINATIONS[group.alert.title] || 'Notifications' }
    closeChat()
    navigate.current?.(target)
  }

  return (
    <PulsyContext.Provider value={context}>
      {children}
      <div
        className={`pulsy${dragging ? ' is-dragging' : ''}${!enabled ? ' is-disabled' : ''}${attention && enabled ? ' is-attention' : ''}`}
        hidden={sheetOpen || !enabled}
        style={launcherStyle}
      >
        {enabled && (
          <button
            ref={trigger}
            type="button"
            className="pulsy-launcher"
            aria-label="Open Pulsy notifications"
            aria-expanded={open}
            aria-controls={open ? bubbleId : undefined}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onClick={() => {
              if (ignoreClick.current) return
              toggleList()
            }}
          >
            <span className="pulsy-figure"><PulsyArt expression={mood} /></span>
            {showBadge && (
              <span className="pulsy-badge" aria-label={`${unread} unread`}>{badge(unread)}</span>
            )}
          </button>
        )}

        {greeting && enabled && !open && !snoozed && (
          <div className={`pulsy-greeting${greeting.leaving ? ' is-leaving' : ''}`} role="status">
            <strong>{greeting.line1}</strong>
            <span>{greeting.line2}</span>
          </div>
        )}
        {enabled && activeToast && !open && !snoozed && (
          <button key={activeToast.id} type="button" className={`pulsy-toast${toastLeaving ? ' is-leaving' : ''}`} onClick={openChat} aria-live="polite">
            {enabled && <PulsyArt expression={expressionFor(activeToast)} />}
            <span>
              <strong>{activeToast.title}</strong>
              <small>{activeToast.message}</small>
              <time dateTime={activeToast.receivedAt}>{timeOnly(activeToast.receivedAt)}</time>
            </span>
          </button>
        )}
      </div>

      {open && anchor && createPortal(
        <div id={bubbleId} className="pulsy-bubble" style={{
          width: anchor.width,
          left: anchor.left,
          top: anchor.top,
          bottom: anchor.bottom,
          maxHeight: anchor.maxHeight
        }}>
          <div className="pulsy-header">
            <PulsyArt expression={mood} />
            <span className="pulsy-header-name">
              Pulsy <span className="pulsy-online" role="img" aria-label="Online" />
            </span>
            <div className="pulsy-header-actions">
              <button
                type="button"
                className="pulsy-icon-btn"
                aria-label={enabled ? 'Hide Pulsy notifications' : 'Show Pulsy notifications'}
                aria-pressed={enabled}
                title={enabled ? 'Hide Pulsy' : 'Show Pulsy'}
                onClick={() => setEnabled(!enabled)}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {enabled ? (
                    <>
                      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                    </>
                  ) : (
                    <>
                      <path d="M3 3l18 18M10.6 10.7a2 2 0 0 0 2.7 2.7M9.5 5.1A11 11 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-4 4.3M6.2 6.3C3.3 8.2 2 12 2 12s4 7 10 7a11 11 0 0 0 5.4-1.3" />
                    </>
                  )}
                </svg>
              </button>
              <button
                type="button"
                className="pulsy-icon-btn pulsy-close"
                aria-label="Close Pulsy chat"
                title="Close"
                onClick={closeChat}
              >
                ×
              </button>
            </div>
          </div>

          <p className="pulsy-summary">{summary}</p>
          {inboxError && <p className="form-error" role="alert">{inboxError}</p>}

          <div className="pulsy-list" aria-live="polite">
            {freshGreeting && <p className="pulsy-greeting-row">{freshGreeting}</p>}
            {!visibleGroups.length && <p className="pulsy-greeting-row">No notifications yet.</p>}
            {visibleGroups.map((group, index) => {
              const alert = group.alert
              const latest = group.items.at(-1)
              const read = group.items.every((item) => item.read)
              const label = group.items.length > 1
                ? `${group.items.length} memberships expired`
                : alert.title
              const previous = visibleGroups[index - 1]
              const lastDate = previous && displayUSDate(previous.alert.receivedAt)
              const thisDate = displayUSDate(alert.receivedAt)
              const divider = !previous || lastDate !== thisDate ? dayLabel(alert.receivedAt) : null
              const detail = alert.membershipEnd
                ? `${alert.message} Expires ${displayUSDate(alert.membershipEnd)}.`
                : alert.message

              return (
                <div key={group.id}>
                  {divider && <p className="pulsy-date">{divider}</p>}
                  <article
                    className={`pulsy-message${removing.has(group.id) ? ' is-removing' : ''}`}
                    data-tone={alert.type}
                    data-kind={alert.title === pulsyTitles.expired
                      ? 'expired'
                      : alert.title === pulsyTitles.expiring
                        ? 'expiring'
                        : HAPPY.includes(alert.title) ? 'member' : undefined}
                    data-read={read}
                    role="button"
                    tabIndex={0}
                    aria-label={`${label}. ${detail}`}
                    onClick={() => openGroup(group)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        openGroup(group)
                      }
                    }}
                  >
                    <PulsyArt expression={expressionFor(alert)} />
                    <div>
                      <div className="pulsy-msg-title">
                        {!read && <span className="pulsy-unread-dot" aria-hidden="true" />}
                        <strong>{label}</strong>
                      </div>
                      <p className="pulsy-msg-text">{detail}</p>
                      <div className="pulsy-msg-meta">
                        <time dateTime={latest.receivedAt}>
                          {displayUSDate(latest.receivedAt)} · {timeOnly(latest.receivedAt)}
                        </time>
                        <span className="pulsy-chip">View</span>
                        {!isStaff && alert.title === pulsyTitles.expired && (
                          <LoadingButton
                            type="button"
                            className="pulsy-renew"
                            onClick={async (event) => {
                              event.stopPropagation()
                              await markRead(group.items.map((item) => item.id))
                              closeChat()
                              navigate.current?.({ section: 'Payments' })
                            }}
                          >
                            Renew
                          </LoadingButton>
                        )}
                        <LoadingButton
                            type="button"
                            className="pulsy-delete-btn"
                            aria-label="Delete notification"
                            title="Delete"
                            onClick={(event) => {
                              event.stopPropagation()
                              return deleteGroup(group)
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6m5 4v6m4-6v6" />
                            </svg>
                        </LoadingButton>
                      </div>
                    </div>
                  </article>
                </div>
              )
            })}

          </div>

          <div className="pulsy-list-actions">
            <button type="button" className="pulsy-link" onClick={() => setShowEarlier((value) => !value)}>
              {showEarlier ? 'Show latest' : 'Load earlier'}
            </button>
            <LoadingButton type="button" className="pulsy-link"
              onClick={async () => {
                await markRead(alerts.map((alert) => alert.id))
                closeChat()
                navigate.current?.({ section: 'Notifications' })
              }}>
              See all
            </LoadingButton>
          </div>

          {undo && (
            <div className="pulsy-undo" role="status">
              <span>Message removed.</span>
              <LoadingButton type="button" className="pulsy-link" onClick={undoDelete}>Undo</LoadingButton>
            </div>
          )}

          <div className="pulsy-tabs" role="group" aria-label="Filter notifications">
            {TABS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={filter === value}
                onClick={() => setFilter(value)}>{label}</button>
            ))}
          </div>
          <div className="pulsy-footer">
            <LoadingButton type="button" className="pulsy-link" onClick={markAllRead}>Mark all as read</LoadingButton>
            <LoadingButton type="button" className="pulsy-link" onClick={clearAll}>Clear all</LoadingButton>
            <button type="button" className="pulsy-link" onClick={snooze}>Snooze 1 hour</button>
          </div>
        </div>,
        document.body
      )}
    </PulsyContext.Provider>
  )
}
