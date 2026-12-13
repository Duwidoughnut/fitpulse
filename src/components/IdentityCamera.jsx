import LoadingButton from './LoadingButton'
import { useEffect, useRef, useState } from 'react'
import { apiRequest } from '../utils/api'
import { recordBlink } from '../../shared/faceMotion.js'
import './IdentityCamera.css'

// Live previews are sampled in memory. Nothing is stored, and server guidance
// never substitutes for final OCR, matching, or server-verified motion evidence.
function idCropBounds(video) {
  if (!video?.videoWidth || !video?.videoHeight) return null
  const preview = video.getBoundingClientRect()
  const mobile = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 500px)')?.matches
  const frameFraction = mobile ? .86 : .82
  const frameCssWidth = Math.min(preview.width * frameFraction, 760)
  const sourceRatio = preview.width > 0 ? frameCssWidth / preview.width : frameFraction
  let width = video.videoWidth * sourceRatio
  let height = width / 1.586
  if (height > video.videoHeight) {
    height = video.videoHeight
    width = height * 1.586
  }
  return {
    x: (video.videoWidth - width) / 2,
    y: (video.videoHeight - height) / 2,
    width,
    height
  }
}

function photograph(video, width = 640, quality = .76, cropId = false) {
  if (!video?.videoWidth || !video?.videoHeight) return null
  const canvas = document.createElement('canvas')
  const crop = cropId ? idCropBounds(video) : null
  const sourceX = crop?.x ?? 0
  const sourceY = crop?.y ?? 0
  const sourceWidth = crop?.width ?? video.videoWidth
  const sourceHeight = crop?.height ?? video.videoHeight
  const scale = Math.min(1, width / sourceWidth)
  canvas.width = Math.max(1, Math.round(sourceWidth * scale))
  canvas.height = Math.max(1, Math.round(sourceHeight * scale))
  canvas.getContext('2d').drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality)
}

function signature(video, cropId = false) {
  if (!video?.videoWidth) return null
  const crop = cropId ? idCropBounds(video) : null
  const canvas = document.createElement('canvas')
  canvas.width = 48
  canvas.height = 30
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(video, crop?.x ?? 0, crop?.y ?? 0, crop?.width ?? video.videoWidth, crop?.height ?? video.videoHeight, 0, 0, 48, 30)
  const pixels = ctx.getImageData(0, 0, 48, 30).data
  const result = new Float32Array(48 * 30)
  for (let i = 0; i < result.length; i++) result[i] = .299 * pixels[i * 4] + .587 * pixels[i * 4 + 1] + .114 * pixels[i * 4 + 2]
  return result
}

function changeFromPrevious(current, last) {
  if (!current || !last) return Infinity
  let change = 0
  for (let i = 0; i < current.length; i++) change += Math.abs(current[i] - last[i])
  return change / current.length
}

/** Live guidance is verified by the existing backend before automatic capture.
 * Auto-capture takes a photo once per mounted camera, after successive positive checks.
 * Back-side ID scanning requires a separate explicit action in CreateMemberSheet.
 */
export default function IdentityCamera({ instruction, facingMode = 'user', onCapture, disabled = false, overlay = '', side = '', captureLabel = 'Capture photo', guide = null, autoCapture = false, onChallengeExpired }) {
  const video = useRef(null)
  const stream = useRef(null)
  const motion = useRef({ neutral: null, neutralYaw: null, turned: null, count: 0, yaw: null, lastSignature: null, steady: 0 })
  const captureSent = useRef(false)
  const onCaptureRef = useRef(onCapture)
  onCaptureRef.current = onCapture
  const onChallengeExpiredRef = useRef(onChallengeExpired)
  onChallengeExpiredRef.current = onChallengeExpired
  const autoCaptureRef = useRef(autoCapture)
  autoCaptureRef.current = autoCapture
  const [error, setError] = useState('')
  const [devices, setDevices] = useState([])
  const [deviceId, setDeviceId] = useState('')
  const [cameraAspectRatio, setCameraAspectRatio] = useState(null)
  const [ready, setReady] = useState(false)
  const [liveReady, setLiveReady] = useState(false)
  const [liveMessage, setLiveMessage] = useState('Starting live image check…')

  useEffect(() => {
    let active = true
    let videoElement
    let syncAspectRatio
    setReady(false)
    setError('')
    setCameraAspectRatio(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access needs HTTPS or localhost and a supported browser.')
      return
    }
    const start = async () => {
      try {
        const current = await navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } } })
        if (!active) { current.getTracks().forEach(t => t.stop()); return }
        stream.current = current
        if (video.current) {
          videoElement = video.current
          syncAspectRatio = () => {
            if (!active || !videoElement.videoWidth || !videoElement.videoHeight) return
            setCameraAspectRatio(videoElement.videoWidth / videoElement.videoHeight)
          }
          videoElement.addEventListener('resize', syncAspectRatio)
          videoElement.srcObject = current
          await videoElement.play()
          syncAspectRatio()
        }
        if (active) {
          setReady(true)
          const cameras = await navigator.mediaDevices.enumerateDevices()
          if (active) setDevices(cameras.filter(d => d.kind === 'videoinput'))
        }
      } catch (cause) {
        stream.current?.getTracks().forEach(t => t.stop())
        stream.current = null
        if (active) {
          const message = cause?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser and retry.'
            : cause?.name === 'NotFoundError'
              ? 'No camera was found. Connect a camera and retry.'
              : 'Unable to access the camera. Check browser permission and camera selection.'
          setError(message)
        }
      }
    }
    void start()
    return () => {
      active = false
      if (videoElement && syncAspectRatio) videoElement.removeEventListener('resize', syncAspectRatio)
      stream.current?.getTracks().forEach(t => t.stop())
      stream.current = null
    }
  }, [deviceId, facingMode])

  const guideType = guide?.type
  const guideStage = guide?.stage
  const guideTicket = guide?.ticket
  const guideChallenge = guide?.challenge
  const guideToken = guide?.token
  const guideIdType = guide?.idType
  const guideFirstName = guide?.firstName
  const guideLastName = guide?.lastName ?? guide?.surname
  const oppositeYaw = guide?.oppositeYaw

  useEffect(() => { captureSent.current = false }, [guideType, guideStage, guideTicket, guideChallenge, guideIdType, guideFirstName, guideLastName, deviceId])

  useEffect(() => {
    motion.current = { neutral: null, neutralYaw: null, turned: null, count: 0, yaw: null, lastSignature: null, steady: 0, blinks: [], open: null, closed: null }
    setLiveReady(!guideType)
    setLiveMessage('Starting live image check…')
    if (!ready || !guideType || disabled) return

    let active = true
    let polling = false
    const endpoint = guideType === 'id'
      ? '/admin/identity/id-guidance'
      : guideChallenge ? '/auth/face-guidance' : '/admin/identity/face-guidance'

    const captureAutomatically = (evidence = null) => {
      if (!autoCaptureRef.current || captureSent.current || !active || disabled) return
       const image = photograph(video.current, guideType === 'id' ? 1600 : 1280, guideType === 'id' ? .9 : .87, guideType === 'id')
      if (!image) return
      captureSent.current = true  // Prevent duplicate capture during async parent transitions.
      setLiveMessage('Captured automatically. Processing…')
      onCaptureRef.current(image, evidence)
    }

    const poll = async () => {
      if (!active || polling || captureSent.current || !video.current?.videoWidth) return
      polling = true
       const photo = photograph(video.current, guideType === 'id' ? 1024 : 640, guideType === 'id' ? .84 : .72, guideType === 'id')
      if (!photo) { polling = false; return }
      try {
        const result = await apiRequest(endpoint, {
          ...(guideToken ? { token: guideToken } : {}),
          method: 'POST',
          body: JSON.stringify({ image: photo, ...(guideTicket ? { ticket: guideTicket } : {}), ...(guideChallenge ? { challenge: guideChallenge } : {}), ...(guideIdType ? { idType: guideIdType } : {}), ...(guideType === 'id' && side ? { side } : {}), ...(guideFirstName ? { firstName: guideFirstName } : {}), ...(guideLastName ? { lastName: guideLastName } : {}) })
        })
        if (!active) return
        const state = motion.current
        if (guideType === 'id') {
          const next = signature(video.current, true)
          const delta = changeFromPrevious(next, state.lastSignature)
          state.lastSignature = next
          state.steady = result.ready && delta < 7.5 ? state.steady + 1 : 0
          const stable = state.steady >= 2
          setLiveReady(stable)
          setLiveMessage(!result.ready ? result.message || result.error || 'Show the selected ID clearly inside the frame.' : stable ? 'ID positioned. Capturing automatically…' : 'Hold still… Checking focus and movement.')
          if (stable) captureAutomatically()
        } else if (!result.found || !Number.isFinite(result.yaw)) {
          state.count = 0
          state.open = null
          state.closed = null
          if (guideStage === 'blinks') state.blinks = []
          setLiveReady(false)
          setLiveMessage(result.message || 'Move closer so your face is visible.')
        } else if (!result.centered || !result.closeReady) {
          state.count = 0
          state.neutral = null
          state.neutralYaw = null
          state.turned = null
          state.blinks = []
          state.open = null
          state.closed = null
          setLiveReady(false)
          setLiveMessage(!result.centered
            ? 'Center your face inside the oval.'
            : result.message || 'Move a little closer to the camera.')
        } else {
          const angle = result.yaw
          if (guideStage === 'blinks') {
            if (Math.abs(angle) > .15) {
              state.open = null; state.closed = null; state.blinks = []
              setLiveReady(false)
              setLiveMessage('Look straight ahead before blinking.')
            } else {
              const count = recordBlink(state, result.eyeRatio, photo)
              setLiveMessage(`Blink slowly, holding eyes closed briefly: ${count} of 3 completed.`)
              setLiveReady(count === 3)
              if (count === 3) captureAutomatically({ blinks: state.blinks })
            }
          } else if (guideStage === 'front') {
            state.count = Math.abs(angle) < .15 && result.closeReady ? state.count + 1 : 0
            setLiveReady(state.count >= 2)
            setLiveMessage(state.count >= 2
              ? 'Face aligned. Capturing automatically…'
              : Math.abs(angle) >= .15 ? 'Look straight ahead at the camera.' : 'Hold still…')
            if (state.count >= 2) captureAutomatically()
          } else if (!state.neutral) {
            if (Math.abs(angle) < .13) {
              state.neutral = photo
              state.neutralYaw = angle
              setLiveMessage(`Face centered. Now turn ${guideStage.toUpperCase()} slowly.`)
            } else setLiveMessage('Look straight at the camera first, then turn your head.')
          } else {
            const turned = Math.abs(angle) > .20 && Math.abs(angle - state.neutralYaw) >= .20
            const opposite = oppositeYaw == null || angle * oppositeYaw < 0
            if (turned && opposite) {
              state.count++
              state.turned = photo
              state.yaw = angle
              setLiveReady(state.count >= 2)
              setLiveMessage(state.count >= 2 ? 'Motion confirmed. Capturing automatically…' : 'Turn detected. Hold still…')
              if (state.count >= 2) captureAutomatically({ neutral: state.neutral, turned: state.turned, yaw: state.yaw })
            } else {
              state.count = 0
              state.turned = null
              setLiveReady(false)
              setLiveMessage(turned && !opposite ? 'Turn the opposite direction from your first scan.' : `Turn your head ${guideStage.toUpperCase()} and hold still.`)
            }
          }
        }
      } catch (cause) {
        if (active) {
          if (cause?.code === 'INVALID_VERIFICATION' && guideChallenge)
            onChallengeExpiredRef.current?.()
          setLiveReady(false)
          setLiveMessage(cause?.message || 'Live check is unavailable. Please check the backend.')
        }
      } finally { polling = false }
    }
    void poll()
    const interval = setInterval(poll, guideType === 'id' ? 700 : guideStage === 'blinks' ? 250 : 1150)
    return () => { active = false; clearInterval(interval) }
  }, [ready, disabled, guideType, guideStage, guideTicket, guideChallenge, guideToken, guideIdType, guideFirstName, guideLastName, side, oppositeYaw])

  const capture = () => {
    if (!ready || disabled || captureSent.current || !video.current || (guideType && guideType !== 'id' && !liveReady)) return
    const photo = photograph(video.current, guideType === 'id' ? 1600 : 1280, guideType === 'id' ? .9 : .87, guideType === 'id')
    if (!photo) return
    const evidence = guideStage === 'blinks' ? { blinks: motion.current.blinks } : guideType === 'face' && guideStage !== 'front'
      ? { neutral: motion.current.neutral, turned: motion.current.turned, yaw: motion.current.yaw }
      : null
    captureSent.current = true
    return onCaptureRef.current(photo, evidence)
  }

  return (
    <div className={`fitpulse-identity-camera ${overlay ? `fp-camera-${overlay}` : ''}`}>
      {devices.length > 1 && (
        <label className="field">Camera
          <select className="clay-in" value={deviceId} onChange={event => setDeviceId(event.target.value)} disabled={disabled}>
            <option value="">Default camera</option>
            {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
          </select>
        </label>
      )}
      <div className="fp-camera-preview" style={overlay && cameraAspectRatio ? { aspectRatio: cameraAspectRatio } : undefined}>
        <video ref={video} autoPlay muted playsInline style={{ transform: facingMode === 'user' ? 'scaleX(-1)' : undefined }} aria-label="Live identity camera preview" />
        {overlay && (
          <div className="fp-camera-guides" aria-hidden="true">
            <div className="fp-camera-live"><span className="fp-live-dot" /> LIVE · {side ? `${side.toUpperCase()} of ID` : 'Face motion check'}</div>
            {overlay === 'id' ? <div className="fp-id-frame" /> : <div className="fp-face-oval" />}
            <p>{instruction}</p>
          </div>
        )}
      </div>
      {guideType && <div className={`fp-live-feedback ${liveReady ? 'is-ready' : ''}`} role="status" aria-live="polite"><span className="fp-live-pulse" />{liveMessage}</div>}
      {!overlay && <p className="form-help">{instruction}</p>}
      {error && <p className="form-error" role="alert">{error}{guide?.challenge ? ' Use Back to login to log in with a password or choose Forgot Password.' : ''}</p>}
      {autoCapture ? (
        <p className="fp-auto-capture-status" role="status">
          {captureSent.current ? 'Photo captured automatically.' : guideType === 'id' ? 'Auto-capture is on. You can also capture the ID now if needed.' : 'Auto-capture is on. Follow the live instructions; no button press needed.'}
        </p>
      ) : (
        <LoadingButton className="btn" type="button" disabled={!ready || disabled || captureSent.current || (Boolean(guideType) && !liveReady)} onClick={capture} loading={!ready || disabled}>
          {captureLabel}
        </LoadingButton>
      )}
      {autoCapture && guideType === 'id' && !captureSent.current && (
        <LoadingButton className="btn" type="button" disabled={!ready || disabled} onClick={capture} loading={!ready || disabled}>
          Capture ID now
        </LoadingButton>
      )}
    </div>
  )
}
