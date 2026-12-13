import { useEffect, useRef, useState } from 'react'
import Dialog from './Dialog'
import IdentityCamera from './IdentityCamera'
import { apiRequest } from '../utils/api'
import './VerificationFlow.css'

const STAGES = [
  { id: 'right', title: 'Turn right' },
  { id: 'left', title: 'Turn left' },
  { id: 'front', title: 'Look forward' }
]

// Email selects the account; the server must match its enrolled face before login.
export default function FacialLoginChallenge({ email, onVerified, onCancel }) {
  const [challenge, setChallenge] = useState('')
  const [scanVersion, setScanVersion] = useState(0)
  const [starting, setStarting] = useState(true)
  const request = useRef(null)
  const [stage, setStage] = useState('right')
  const [frames, setFrames] = useState({})
  const [motion, setMotion] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    setStarting(true)
    setChallenge('')
    const start = async () => {
      try {
        const result = await apiRequest('/auth/face-login/start', {
          method: 'POST', signal: controller.signal, body: JSON.stringify({ email })
        })
        if (controller.signal.aborted) return
        if (!result.challenge) throw new Error('Unable to start face login. Return to login and try again.')
        setChallenge(result.challenge)
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause.message || 'Face login is unavailable. Log in with a password or use Forgot Password.')
      } finally {
        if (!controller.signal.aborted) setStarting(false)
      }
    }
    void start()
    return () => { controller.abort(); request.current?.abort() }
  }, [email, scanVersion])

  const cancel = () => {
    request.current?.abort()
    onCancel()
  }
  const resetScan = () => {
    setStage('right')
    setFrames({})
    setMotion({})
    setBusy(false)
    setScanVersion(value => value + 1)
  }

  const capture = async (image, evidence) => {
    setError('')
    if (stage === 'right' || stage === 'left') {
      if (!evidence?.neutral || !evidence?.turned) {
        setError('Complete the live movement before capturing.')
        resetScan()
        return
      }
      setMotion(old => ({ ...old, [stage]: evidence }))
      setFrames(old => ({ ...old, [stage]: image }))
      setStage(stage === 'right' ? 'left' : 'front')
      return
    }
    setBusy(true)
    const controller = new AbortController()
    request.current = controller
    try {
      const session = await apiRequest('/auth/face-login', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({ challenge, frames: { ...frames, front: image }, motion })
      })
      if (controller.signal.aborted) return
      if (!(session?.token && session?.user) && !(session?.requiresTerms && session?.termsTicket))
        throw new Error('Face login could not finish. Please try again.')
      onVerified(session)
    } catch (cause) {
      if (controller.signal.aborted) return
      setError(cause.message || 'Facial verification failed.')
      resetScan()
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }

  const activeIndex = STAGES.findIndex(item => item.id === stage)
  const instruction = stage === 'right'
    ? 'Fit your face inside the oval, turn RIGHT, and hold still for automatic capture.'
    : stage === 'left'
      ? 'Keep your face inside the oval, turn LEFT, and hold still for automatic capture.'
      : 'Look STRAIGHT at the camera for automatic final face matching.'
  return (
    <Dialog title="Login with Face" onClose={cancel} className="fitpulse-face-login-dialog fp-verification-dialog">
      <p className="fp-verification-subtitle">Face check · Step {activeIndex + 1} of 3</p>
      <div className="fp-verification-progress" aria-label="Facial login steps">
        {STAGES.map(({ id, title }, i) => (
          <div key={id} className={`fp-verification-progress-item ${i === activeIndex ? 'is-current' : ''} ${i < activeIndex ? 'is-complete' : ''}`} aria-current={i === activeIndex ? 'step' : undefined}>
            <div className="fp-verification-track" /><span>{title}</span>
          </div>
        ))}
      </div>
      <div className="fp-verification-content">
        <h3>{STAGES[activeIndex].title}</h3>
        <p className="fp-verification-hint">Your face must match the registered member's facial template. Complete both head turns and a frontal capture.</p>
        {starting && <p role="status">Preparing your face login…</p>}
        {busy && <p role="status">Checking your face…</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {challenge && !starting && <IdentityCamera key={`${scanVersion}-${stage}`} autoCapture disabled={busy} overlay="face" guide={{ type: 'face', stage, challenge, oppositeYaw: stage === 'left' ? motion.right?.yaw : undefined }} instruction={instruction} captureLabel={stage === 'front' ? 'Verify face and log in' : `Capture ${stage} turn`} onCapture={capture} onChallengeExpired={resetScan} />}
        <div className="fp-verification-checks">
          <div className={frames.right ? 'done' : stage === 'right' ? 'current' : ''}>{frames.right ? '✓' : '○'} Right turn</div>
          <div className={frames.left ? 'done' : stage === 'left' ? 'current' : ''}>{frames.left ? '✓' : '○'} Left turn</div>
          <div className={stage === 'front' ? 'current' : ''}>○ Normal view</div>
        </div>
        <div className="fp-verification-footer">
          <p>Face login is optional. Use Back to login for your password or Forgot Password.</p>
          <button className="btn ghost" type="button" onClick={cancel}>Back to login</button>
        </div>
      </div>
    </Dialog>
  )
}
