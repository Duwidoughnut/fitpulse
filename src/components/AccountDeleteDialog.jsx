import { toast } from '../utils/toast'
import LoadingButton from './LoadingButton'

import { useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { apiRequest } from '../utils/api'
import Dialog from './Dialog'
import { PulsyDeleteError } from './pulsy/PulsyAssistant'

export default function AccountDeleteDialog({ account, onClose, onDeleted }) {
  const { token } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const actionLock = useRef(false)

  const remove = async (event) => {
    event.preventDefault()
    if (actionLock.current) return

    const values = new FormData(event.currentTarget)

    if (values.get('confirmation') !== 'DELETE') {
      setError('Type DELETE to confirm account deletion.')
      return
    }

    actionLock.current = true
    setBusy(true)
    setError('')

    try {
      await toast.promise(apiRequest(`/admin/members/${account.id}`, {
        token,
        method: 'DELETE',
        body: JSON.stringify({
          confirmation: values.get('confirmation'),
          currentPassword: values.get('currentPassword')
        })
      }), { loading: 'Deleting account…', success: 'Account deleted.' })
    } catch (cause) {
      setError(
        cause.message || 'Unable to delete the account. Please try again.'
      )
      actionLock.current = false
      setBusy(false)
      return
    }

    onDeleted()
  }

  return (
    <Dialog
      title="Delete member account?"
      busy={busy}
      onClose={onClose}
    >
      <form className="mf" onSubmit={remove}>
        <p className="modal-copy">
          Permanently delete <strong>{account.name}</strong> ({account.email}).
          Their login, profile, membership, payments, and attendance history will be removed. This cannot be undone.
        </p>

        <label className="field">
          Your current password
          <input
            className="clay-in"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            disabled={busy}
            data-autofocus
          />
        </label>

        <label className="field">
          Type DELETE to confirm
          <input
            className="clay-in"
            name="confirmation"
            autoComplete="off"
            spellCheck={false}
            pattern="DELETE"
            required
            disabled={busy}
          />
        </label>

        {error && <PulsyDeleteError message={error} />}

        <div className="ma">
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>

          <LoadingButton
            className="btn danger"
            type="submit"
            disabled={busy}
           loading={busy}>
            Delete account
          </LoadingButton>
        </div>
      </form>
    </Dialog>
  )
}
