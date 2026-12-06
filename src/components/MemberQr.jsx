import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { getMemberQr } from '../utils/memberQr'

export default function MemberQr({ member }) {
  const { token } = useAuth()
  const [qr, setQr] = useState(null)
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let timer

    async function loadCode() {
      setQr(null)
      setError('')
      setPending(true)
      try {
        const next = await getMemberQr(token, controller.signal)
        if (controller.signal.aborted) return
        setQr(next)
        timer = window.setTimeout(loadCode, Math.max(0, next.expiresAt - Date.now()))
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause.message)
      } finally {
        if (!controller.signal.aborted) setPending(false)
      }
    }

    loadCode()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [token, member?.id, member?.membershipStart, member?.membershipEnd, member?.status, refreshCount])

  const refresh = () => setRefreshCount((count) => count + 1)

  return (
    <div className="member-qr-content">
      {qr ? (
        <section className="member-qr-card" aria-label="FitPulse member pass">
          <header className="member-qr-card-header">
            <strong>FITPULSE</strong>
            <span>MEMBER CHECK-IN</span>
          </header>
          <div className="member-qr-card-panel">
            <span className="member-qr-card-tag">MEMBER CHECK-IN PASS</span>
            <strong className="member-qr-card-name">{member?.name || 'FitPulse member'}</strong>
            <img
              className="member-qr-image"
              src={qr.image}
              alt="Your FitPulse membership QR code"
            />
            <p className="member-qr-card-expiry">
              Single use. Refreshes every two minutes.
            </p>
            <button className="btn" type="button" onClick={refresh}>Refresh QR code</button>
          </div>
        </section>
      ) : (
        pending && <p role="status">Loading your member QR code...</p>
      )}
      {error && (
        <>
          <p className="photo-error" role="alert">{error}</p>
          <button className="btn" type="button" onClick={refresh}>Retry</button>
        </>
      )}
      <p className="member-caption">Show this code at the front desk to check in.</p>
    </div>
  )
}
