import { toast } from '../utils/toast'
import LoadingButton from '../components/LoadingButton'
import { useRef, useState } from 'react'
import { apiRequest } from '../utils/api'
import './Login.css'

export default function ForgotPassword({ navigate }) {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submissionLock = useRef(false)
  const submit = async (event) => {
    event.preventDefault()
    if (submissionLock.current) return
    setError('')
    setMessage('')
    submissionLock.current = true
    setPending(true)
    try {
      const result = await toast.promise(apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() })
      }), { loading: 'Sending reset link…', success: result => result.message })
      setMessage(result.message)
    } catch (cause) {
      setError(cause.message)
    } finally {
      submissionLock.current = false
      setPending(false)
    }
  }
  return (
    <main id="login">
      <section className="lform clay reset-page">
        <div className="fhead">
          <h2>Reset password</h2>
          <p>Enter your account email and we'll send a reset link.</p>
        </div>
        <form onSubmit={submit} aria-busy={pending}>
          <label className="auth-field">
            <span className="input-label">Email address</span>
            <span className="inp">
              <input
                aria-label="Email address"
                autoComplete="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="john123@gmail.com"
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'forgot-error' : undefined}
              />
            </span>
          </label>
          {error && (
            <p className="err show" id="forgot-error" role="alert">
              {error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
          <LoadingButton className="btn lbtn" disabled={pending} loading={pending}>
            Send reset link
          </LoadingButton>
          <button className="btn ghost cancel-button" type="button" onClick={() => navigate('login')}>
            Back to login
          </button>
        </form>
      </section>
    </main>
  )
}
