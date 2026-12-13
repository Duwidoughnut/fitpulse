import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { getMemberQr } from '../utils/memberQr'

export default function MemberQr({ member }) {
  const { token } = useAuth()
  const [qr, setQr] = useState(null)
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let expiryTimer

    async function loadCode() {
      setQr(null)
      setError('')
      setPending(true)
      try {
        const current = await getMemberQr(token, controller.signal)
        if (!controller.signal.aborted) {
          setQr(current)
          const clearAtExpiry = () => {
            const remaining = current.expiresAt - Date.now()
            if (remaining <= 0) {
              setQr(null)
              setError('Your membership QR has expired. Renew your membership or contact the front desk.')
              return
            }
            expiryTimer = window.setTimeout(clearAtExpiry, Math.min(remaining, 60000))
          }
          clearAtExpiry()
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause.message)
      } finally {
        if (!controller.signal.aborted) setPending(false)
      }
    }

    loadCode()
    return () => {
      controller.abort()
      window.clearTimeout(expiryTimer)
    }
  }, [token, member?.id, member?.membershipStart, member?.membershipEnd, member?.status])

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
            <a
              className="btn"
              href={qr.image}
              download="fitpulse-membership-qr.png"
              aria-label="Download your FitPulse membership QR code as a PNG"
            >
              Download QR image
            </a>
            <p className="member-qr-card-expiry">
              Keep this QR for your membership. Check-in eligibility is verified each time you scan it.
            </p>
          </div>
        </section>
      ) : (
        pending && <p role="status">Loading your member QR code...</p>
      )}
      {error && (
        <p className="photo-error" role="alert">
          {error} Reload the page or contact the front desk if your membership is active.
        </p>
      )}
      <p className="member-caption">Show this code at the front desk to check in.</p>
    </div>
  )
}
