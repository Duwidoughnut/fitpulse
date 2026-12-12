import { toast } from '../utils/toast'
import LoadingButton from '../components/LoadingButton'
import { useRef, useEffect, useState } from 'react'
import { apiRequest } from '../utils/api'
import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH, passwordPolicy, passwordPolicyMessage } from '../../shared/passwordPolicy'
import PasswordToggle from '../components/PasswordToggle'
import './Login.css'
import './ResetPassword.css'

function StatusIcon({ kind = 'lock' }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'lock' ? <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>
      : kind === 'check' ? <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>
        : <><path d="m12 3 10 18H2L12 3Z" /><path d="M12 9v5m0 3h.01" /></>}
  </svg>
}

function getRecoveryError() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  if (params.get('error_code') === 'otp_expired') {
    return 'This reset link has expired or has already been used. Request a new reset link.'
  }
  if (params.get('error_code')?.startsWith('otp_')) {
    return 'This reset link could not be verified. Request a new reset link.'
  }
  return ''
}

export default function ResetPassword({ navigate }) {
  const [recoveryError, setRecoveryError] = useState(getRecoveryError)
  const [code] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('reset_token') || '')
  const [linkVerified, setLinkVerified] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submissionLock = useRef(false)
  const [visible, setVisible] = useState({ password: false, confirmPassword: false })

  useEffect(() => {
    const controller = new AbortController()
    if (!code) {
      setRecoveryError('This reset link is invalid or expired. Request a new link.')
      return () => controller.abort()
    }
    apiRequest('/auth/reset-password/session', {
      method: 'POST', body: JSON.stringify({ code }), signal: controller.signal
    }).then(() => {
      if (controller.signal.aborted) return
      setLinkVerified(true)
    }).catch(cause => {
      if (!controller.signal.aborted) setRecoveryError(cause.message)
    })
    return () => controller.abort()
  }, [code])

  const strength = passwordPolicy(password) ? 'Strong: all password requirements met.' : password ? 'Keep going: ' + passwordPolicyMessage : passwordPolicyMessage

  const submit = async (event) => {
    event.preventDefault()
    if (submissionLock.current || !linkVerified) return

    setError('')
    setMessage('')

    if (!passwordPolicy(password)) {
      setError(passwordPolicyMessage)
      return
    }

    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }

    submissionLock.current = true
    setPending(true)

    try {
      const result = await toast.promise(apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ code, password, confirmPassword })
      }), { loading: 'Resetting password…', success: result => result.message })

      setMessage(result.message)
      setPassword('')
      setConfirmPassword('')
      window.history.replaceState({}, document.title, `${window.location.pathname}?route=reset-password`)
    } catch (cause) {
      setError(cause.message || 'Unable to reset your password.')
      if (cause.status === 401) setRecoveryError(cause.message)
    } finally {
      submissionLock.current = false
      setPending(false)
    }
  }

  if (recoveryError) {
    return (
      <main id="login">
        <section className="lform clay reset-page">
          <div className="fhead">
            <StatusIcon kind="alert" />
            <h1>Reset link unavailable</h1>
          </div>
          <p className="err show" role="alert">{recoveryError}</p>
          <button
            className="btn lbtn"
            type="button"
            onClick={() => navigate('forgot-password')}
          >
            Request a new link
          </button>
        </section>
      </main>
    )
  }

  return (
    <main id="login">
      <section className="lform clay reset-page">
        <div className="fhead">
          <StatusIcon kind={message ? 'check' : 'lock'} />
          <h1>{message ? 'Password updated' : 'Choose a new password'}</h1>
          <p>Keep your FitPulse account secure.</p>
        </div>
        {message ? <><p className="reset-status" role="status"><StatusIcon kind="check" />{message}</p>
          <button className="btn lbtn" type="button" onClick={() => navigate('login')}>Back to login</button></>
          : <><p className="form-help" role="status">
            {linkVerified ? 'This link expires 5 minutes after it is requested and can only be used once.' : 'Checking reset link…'}
          </p>
        <form onSubmit={submit} aria-busy={pending || !linkVerified}>
          <label className="auth-field">
            <span className="input-label">New password</span>
            <span className="inp">
              <StatusIcon />
              <input
                aria-label="New password"
                autoComplete="new-password"
                type={visible.password ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                placeholder="New password"
                required
                disabled={pending || !linkVerified}
                aria-describedby="reset-strength"
              />
              <PasswordToggle
                visible={visible.password}
                label="new password"
                disabled={pending}
                onToggle={() =>
                  setVisible((previous) => ({ ...previous, password: !previous.password }))
                }
              />
            </span>
          </label>
          <p className="form-help reset-strength" id="reset-strength">{strength}</p>

          <label className="auth-field">
            <span className="input-label">Confirm new password</span>
            <span className="inp">
              <StatusIcon />
              <input
                aria-label="Confirm new password"
                autoComplete="new-password"
                type={visible.confirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                placeholder="Confirm new password"
                required
                disabled={pending || !linkVerified}
                aria-invalid={confirmPassword && password !== confirmPassword ? 'true' : undefined}
                aria-describedby="reset-match"
              />
              <PasswordToggle
                visible={visible.confirmPassword}
                label="confirm new password"
                disabled={pending}
                onToggle={() =>
                  setVisible((previous) => ({
                    ...previous,
                    confirmPassword: !previous.confirmPassword
                  }))
                }
              />
            </span>
          </label>
          {confirmPassword && <p className={`reset-status ${password === confirmPassword ? '' : 'err show'}`} id="reset-match" role="status">
            <StatusIcon kind={password === confirmPassword ? 'check' : 'alert'} />
            {password === confirmPassword ? 'Passwords match.' : 'The passwords do not match.'}
          </p>}

          {error && (
            <p className="err show" role="alert">
              {error}
            </p>
          )}

          <LoadingButton className="btn lbtn" disabled={pending || !linkVerified} loading={pending}>
            Update password
          </LoadingButton>
        </form></>}
      </section>
    </main>
  )
}
