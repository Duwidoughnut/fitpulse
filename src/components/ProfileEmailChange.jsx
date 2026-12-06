import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { apiRequest } from '../utils/api'
import Spinner from './Spinner'

export default function ProfileEmailChange({ email, showCurrentEmail = true }) {
  const { token } = useAuth()
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState(null)

  async function submit(event) {
    event.preventDefault()
    if (pending) return

    const form = event.currentTarget
    const { email: newEmail, currentPassword } = Object.fromEntries(new FormData(form))
    form.elements.currentPassword.value = ''
    setStatus(null)
    setPending(true)

    try {
      const result = await apiRequest('/profile/email-change', {
        token,
        method: 'POST',
        body: JSON.stringify({ email: newEmail, currentPassword })
      })
      form.reset()
      setStatus({ message: result.message })
    } catch (cause) {
      setStatus({ error: cause.message || 'Unable to request an email change.' })
    } finally {
      setPending(false)
    }
  }

  if (!email) return null

  return (
    <>
      {showCurrentEmail && <p className="form-help">Signed in as {email}</p>}
      <details>
        <summary>Change email</summary>
        <form className="mf" onSubmit={submit} aria-busy={pending}>
          <label className="field">
            New email
            <input className="clay-in" type="email" name="email" autoComplete="email" maxLength={254} required disabled={pending} />
          </label>
          <label className="field">
            Current password
            <input className="clay-in" type="password" name="currentPassword" autoComplete="current-password" required disabled={pending} />
          </label>
          {status?.error && <p className="form-error" role="alert">{status.error}</p>}
          {status?.message && <p className="form-success" role="status">{status.message}</p>}
          <button className="btn" type="submit" disabled={pending}>
            {pending && <Spinner />}
            {pending ? 'Sending…' : 'Send confirmation links'}
          </button>
        </form>
      </details>
    </>
  )
}
