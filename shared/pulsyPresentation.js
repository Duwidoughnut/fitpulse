import { pulsyTitles } from './pulsyEvents.js'

export const badge = (count) => (count > 9 ? '9+' : String(count))

export function isRecordDeletionAlert(alert) {
  return alert?.eventType === 'deletion' || alert?.notification_type === 'deletion' ||
    alert?.title === pulsyTitles.deleted
}

export function expressionFor(alert) {
  if (alert?.title === pulsyTitles.expired) return 'sad'
  if (alert?.title === pulsyTitles.memberCreated) return 'happy'
  return 'wink'
}

export function acceptEvent(seen, id) {
  if (seen.has(id)) return false
  seen.add(id)
  return true
}
