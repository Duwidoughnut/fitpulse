import { toast } from '../utils/toast'
import LoadingButton from './LoadingButton'
import { useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { apiRequest } from '../utils/api'
import Dialog from './Dialog'
import { Icon } from './DashboardShell'
import { PulsyDeleteError } from './pulsy/PulsyAssistant'

const CATEGORIES = {
  notifications: {
    title: 'notification',
    effect:
      'Only your current alerts are dismissed. Member and equipment records are preserved.'
  },
  attendance: {
    title: 'attendance',
    effect: 'Attendance totals and charts will update.'
  },
  payments: {
    title: 'payment',
    effect: 'Recorded revenue will decrease. Membership dates stay unchanged.'
  },
  renewals: {
    title: 'renewal payment',
    effect: 'Only renewal payments are included. Membership dates stay unchanged.'
  },
  maintenance: {
    title: 'maintenance',
    effect: 'Equipment and its current condition stay unchanged.'
  },
  equipment: {
    title: 'equipment',
    effect: 'Existing maintenance history is retained.'
  }
}

export function RecordDeleteButton({ all = false, label, disabled = false, onClick }) {
  return (
    <button
      className={
        all ? 'btn report-clear-button' : 'report-icon-button is-danger record-delete-button'
      }
      type="button"
      title={label}
      aria-label={label}
      aria-haspopup="dialog"
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={all ? 'clear-data' : 'delete-data'} size={all ? 21 : 19} />
      {all && <span>Clear all data</span>}
    </button>
  )
}

export default function RecordDeleteDialog({ target, onClose, onChanged }) {
  const { token } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const actionLock = useRef(false)
  const all = target.all === true
  const details = CATEGORIES[target.category]

  const remove = async (event) => {
    event.preventDefault()
    if (actionLock.current) return
    const confirmed = new FormData(event.currentTarget).get('confirmation')
    if (all && confirmed !== 'CLEAR') {
      setError('Type CLEAR exactly to enable clearing these records.')
      return
    }
    actionLock.current = true
    setBusy(true)
    setError('')
    const notificationId = toast.loading('Deleting records…')
    try {
      const collection = target.category === 'renewals' ? 'payments' : target.category
      const base = target.category === 'equipment' ? '/admin/equipment' :
        target.category === 'notifications'
          ? '/admin/notifications'
          : `/admin/reports/${collection}`
      const result = await apiRequest(`${base}${all ? '' : `/${target.id}`}`, {
        token,
        method: 'DELETE',
        ...(all
          ? {
              body: JSON.stringify({
                category: target.category,
                group: target.group,
                confirmation: confirmed
              })
            }
          : {})
      })
      // A refresh failure must not suggest that a successful deletion failed.
      let refreshed = false
      try {
        refreshed = (await onChanged()) !== false
      } catch {
        refreshed = false
      }
      const message = all
        ? `${result.deleted} record${result.deleted === 1 ? '' : 's'} cleared.`
        : 'Record deleted.'
      toast.success(
        `${message} ${refreshed ? 'Records and totals refreshed.' : 'Refresh failed. Reload the page to see the latest records.'}`, notificationId
      )
      onClose()
    } catch (cause) {
      toast.error(cause.message || 'Unable to delete records. Please try again.', notificationId)
      setError(cause.message || 'Unable to delete records. Please try again.')
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={
        all ? `Clear all ${target.scopeLabel || `${details.title} data`}?` : 'Delete this record?'
      }
      busy={busy}
      onClose={onClose}
    >
      {error && <PulsyDeleteError message={error} />}
      <form className="mf" onSubmit={remove}>
        <p className="modal-copy">
          {all ? (
            <>
              {target.count} records loaded. This also clears records on other pages or hidden by search.
            </>
          ) : (
            <>
              Delete the {details.title} record for <strong>{target.label}</strong>?
            </>
          )}{' '}
          This cannot be undone. {details.effect}
          {all &&
            target.category !== 'notifications' &&
            ' You can cancel and export a CSV copy from Reports first.'}
        </p>
        {all && (
          <label className="field">
            Type CLEAR to confirm
            <input
              className="clay-in"
              name="confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
              pattern="CLEAR"
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              data-autofocus
            />
          </label>
        )}
        <div className="ma">
          <button className="btn ghost cancel-button" type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <LoadingButton
            className="btn danger"
            type="submit"
            disabled={busy || (all && confirmation !== 'CLEAR')}
           loading={busy}>
            <Icon name={all ? 'clear-data' : 'delete-data'} size={19} />
            {all ? 'Clear all data' : 'Delete record'}
          </LoadingButton>
        </div>
      </form>
    </Dialog>
  )
}
