import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { getMemberQr } from '../utils/memberQr'
import { downloadMemberQrCard } from '../utils/memberQrDownload'

export default function MemberQr({ member }) {
  const { token } = useAuth()
  const [qr, setQr] = useState(null)
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')
  const [downloadError, setDownloadError] = useState('')
  const [qrImageReady, setQrImageReady] = useState(false)
  const qrImageRef = useRef(null)
  const scanDialogRef = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    let expiryTimer

    async function loadCode() {
      setQr(null)
      setQrImageReady(false)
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

  function downloadPass() {
    if (!qr || !qrImageReady || !qrImageRef.current) return
    setDownloadError('')
    try {
      downloadMemberQrCard({
        qrImage: qrImageRef.current,
        memberName: member?.name || 'FitPulse member',
        expiresAt: qr.expiresAt
      })
    } catch {
      setDownloadError('Could not create the membership pass image. Please try again.')
    }
  }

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
              ref={qrImageRef}
              className="member-qr-image"
              src={qr.image}
              alt="Your FitPulse membership QR code"
              onLoad={() => setQrImageReady(true)}
              onError={() => setQrImageReady(false)}
            />
            <button
              className="btn ghost"
              type="button"
              onClick={() => scanDialogRef.current?.showModal()}
            >
              Show larger QR for scanning
            </button>
            <button
              className="btn"
              type="button"
              onClick={downloadPass}
              disabled={!qrImageReady}
              aria-label="Download your full FitPulse membership pass as a PNG"
            >
              Download QR code
            </button>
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
      {downloadError && <p className="photo-error" role="alert">{downloadError}</p>}
      {qr && (
        <dialog
          ref={scanDialogRef}
          className="member-qr-scan-dialog"
          aria-label="Enlarged membership QR code"
        >
          <button
            className="btn ghost member-qr-scan-close"
            type="button"
            autoFocus
            onClick={() => scanDialogRef.current?.close()}
          >
            Close
          </button>
          <p className="member-qr-scan-caption">
            Hold this screen steady and keep the whole QR visible to the scanner.
          </p>
          <img
            className="member-qr-scan-image"
            src={qr.image}
            alt="Enlarged FitPulse membership QR code"
          />
        </dialog>
      )}
      <p className="member-caption">Show this code at the front desk to check in.</p>
    </div>
  )
}
