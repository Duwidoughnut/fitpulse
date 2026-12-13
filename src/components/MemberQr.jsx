import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { getMemberQr } from '../utils/memberQr'
import { pulsyTitles } from '../../shared/pulsyEvents'
import LoadingButton from './LoadingButton'

export default function MemberQr({ member, latestEvent }) {
  const { token } = useAuth()
  const [qr, setQr] = useState(null)
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')
  const [refreshCount, setRefreshCount] = useState(0)
  const lastEventId = useRef(latestEvent?.id)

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

  const refresh = () => {
    setPending(true)
    setRefreshCount((count) => count + 1)
  }
  const refreshButton = (
    <LoadingButton className="btn" type="button" loading={pending} onClick={refresh}>
      Refresh QR code
    </LoadingButton>
  )

  useEffect(() => {
    if (
      latestEvent?.id &&
      lastEventId.current &&
      latestEvent.id !== lastEventId.current &&
      latestEvent.title === pulsyTitles.qrCheckIn
    ) refresh()
    lastEventId.current = latestEvent?.id
  }, [latestEvent?.id, latestEvent?.title])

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
              Single use. Expires with your membership and refreshes after check-in.
            </p>
            {refreshButton}
          </div>
        </section>
      ) : (
        pending && <p role="status">Loading your member QR code...</p>
      )}
      {error && <p className="photo-error" role="alert">{error}</p>}
      {!qr && refreshButton}
      <p className="member-caption">Show this code at the front desk to check in.</p>
    </div>
  )
}
