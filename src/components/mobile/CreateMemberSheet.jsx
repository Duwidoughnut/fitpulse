import { useState } from 'react'
import { Modal } from '../admin/AdminDialogParts'
import IdentityCamera from '../IdentityCamera'
import { apiRequest } from '../../utils/api'
import { composeMemberName, normalizeNamePart } from '../../../shared/memberName.js'
import '../VerificationFlow.css'

const ID_TYPES = [
  ['philid', 'Philippine National ID (PhilID)'],
  ['ephilid', 'ePhilID / Digital National ID'],
  ['drivers_license', "Driver's License"],
  ['passport', 'Philippine Passport'],
  ['umid', 'UMID']
]

const PROGRESS = ['details', 'id', 'face', 'closeup']

const EMPTY_DETAILS = { firstName: '', lastName: '', email: '', phone: '', plan: '' }
const MAX_UPLOAD_BYTES = 4_000_000
// HTML email validity with the API's required dotted domain: https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address
const MEMBER_EMAIL_PATTERN = /^[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/

export function isMemberDetailsReady(details, plans, reEnrolling = false) {
  return Boolean(
    normalizeNamePart(details.firstName) && normalizeNamePart(details.lastName) &&
    composeMemberName(details.firstName, details.lastName).length <= 100 &&
    MEMBER_EMAIL_PATTERN.test(details.email.trim()) &&
    (reEnrolling || (details.plan.trim() && details.plan.trim().length <= 100 && plans.some(plan => plan.plan_name === details.plan)))
  )
}

function readIdentityFile(file, format) {
  if (!file) return Promise.resolve(null)
  if (file.size > MAX_UPLOAD_BYTES) return Promise.reject(new Error('Choose a file smaller than 4 MB.'))
  const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  if (format === 'pdf' ? !pdf : pdf || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    return Promise.reject(new Error(format === 'pdf' ? 'Upload a PDF document.' : 'Upload a JPEG, PNG, or WebP photo.'))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(format === 'pdf' ? String(reader.result).replace(/^data:[^,]*,/, 'data:application/pdf;base64,') : reader.result)
    reader.onerror = () => reject(new Error('Unable to read the selected file.'))
    reader.readAsDataURL(file)
  })
}

/**
 * Four-stage enrollment. Original ID/camera photos remain only in browser memory until
 * verification and are never sent to the member-registration endpoint.
 * Front/back camera actions remain explicitly separate; PDF upload is one file.
 */
export default function CreateMemberSheet({ plans, planError, onRetryPlans, planOptionLabel, pending, error, fieldError, onClose, onCreate, token, member }) {
  const [step, setStep] = useState('details')
  const [details, setDetails] = useState(() => member
    ? { ...EMPTY_DETAILS, firstName: member.firstName || '', lastName: member.lastName || '', email: member.email || '' }
    : EMPTY_DETAILS)
  const [method, setMethod] = useState('Cash')
  const [idType, setIdType] = useState('')
  const [consent, setConsent] = useState(false)
  const [idConfigured, setIdConfigured] = useState(false)
  const [idSide, setIdSide] = useState('front')
  const [idInputMode, setIdInputMode] = useState('camera')
  const [idPdf, setIdPdf] = useState(null)
  const [idPdfName, setIdPdfName] = useState('')
  const [idFront, setIdFront] = useState(null)
  const [idBack, setIdBack] = useState(null)
  const [idTicket, setIdTicket] = useState('')
  const [idDetails, setIdDetails] = useState(null)
  const [faceTurn, setFaceTurn] = useState('right')
  const [faceAttempts, setFaceAttempts] = useState(0)
  const [faceFrames, setFaceFrames] = useState({})
  const [faceMotion, setFaceMotion] = useState({})
  const [localPending, setLocalPending] = useState(false)
  const [localError, setLocalError] = useState('')
  const [detailsAttempted, setDetailsAttempted] = useState(false)
  const [emailVerified, setEmailVerified] = useState(Boolean(member))
  const [emailCodeSent, setEmailCodeSent] = useState(false)
  const [emailCode, setEmailCode] = useState('')
  const [emailVerificationMessage, setEmailVerificationMessage] = useState('')
  const busy = pending || localPending
  const requiresBackSide = idType && idType !== 'passport'
  const uploadReady = Boolean(idPdf || (idFront && (!requiresBackSide || idBack)))
  const memberFullName = composeMemberName(details.firstName, details.lastName)
  const detailsReady = isMemberDetailsReady(details, plans, Boolean(member)) && (Boolean(member) || emailVerified)
  const detailErrors = {
    firstName: !normalizeNamePart(details.firstName) ? 'Enter the first name.' : '',
    lastName: !normalizeNamePart(details.lastName) ? 'Enter the last name.' : '',
    email: !details.email.trim() ? 'Enter an email address.' : !MEMBER_EMAIL_PATTERN.test(details.email.trim()) ? 'Enter a valid email address.' : '',
    plan: member || (details.plan.trim() && plans.some(plan => plan.plan_name === details.plan)) ? '' : 'Select a plan.'
  }
  const showDetailError = (name) => (detailsAttempted || Boolean(details[name]?.trim?.() ?? details[name])) && detailErrors[name]

  function moveTo(next) {
    setLocalError('')
    setStep(next)
  }

  function resetIdScan() {
    setIdConfigured(false)
    setIdFront(null)
    setIdBack(null)
    setIdPdf(null)
    setIdPdfName('')
    setIdTicket('')
    setIdDetails(null)
    setIdSide('front')
    setFaceFrames({})
    setFaceMotion({})
    setFaceTurn('right')
    moveTo('id')
  }

  function goBack() {
    if (busy) return
    if (step === 'details') return onClose()
    if (step === 'id') return idConfigured ? resetIdScan() : moveTo('details')
    if (step === 'review') return resetIdScan()
    if (step === 'face') return resetIdScan()
    if (step === 'closeup') {
      setFaceFrames({})
      setFaceMotion({})
      setFaceTurn('right')
      return moveTo('face')
    }
    return resetIdScan()
  }

  function submitDetails(event) {
    event.preventDefault()
    if (busy) return
    setDetailsAttempted(true)
    const firstInvalid = ['firstName', 'lastName', 'email', ...(member ? [] : ['plan'])].find((name) => detailErrors[name])
    if (firstInvalid) {
      setLocalError(detailErrors[firstInvalid])
      event.currentTarget.elements.namedItem(firstInvalid)?.focus()
      return
    }
    if (memberFullName.length > 100) {
      setLocalError('First name and last name must total 100 characters or fewer.')
      return
    }
    if (!member && !emailVerified) {
      setLocalError('Verify the member’s email address before continuing.')
      return
    }
    setLocalError('')
    setDetails(current => ({
      ...current,
      firstName: normalizeNamePart(current.firstName),
      lastName: normalizeNamePart(current.lastName),
      email: current.email.trim().toLowerCase(),
      phone: current.phone.trim().replace(/\s+/g, ' ')
    }))
    resetIdScan()
  }

  async function sendEmailVerificationCode() {
    const email = details.email.trim().toLowerCase()
    if (busy || !MEMBER_EMAIL_PATTERN.test(email)) {
      setDetailsAttempted(true)
      setLocalError('Enter a valid email address before requesting a code.')
      return
    }
    setLocalPending(true)
    setLocalError('')
    setEmailVerificationMessage('')
    try {
      const result = await apiRequest('/admin/members/email-verification/send', {
        token,
        method: 'POST',
        body: JSON.stringify({ email, name: memberFullName })
      })
      setEmailCodeSent(true)
      setEmailCode('')
      setEmailVerificationMessage(result.message || 'Check the inbox and spam folder. The code expires in 15 minutes.')
    } catch (cause) {
      setLocalError(cause.message || 'Unable to send the email verification code.')
    } finally {
      setLocalPending(false)
    }
  }

  async function confirmEmailVerificationCode() {
    const email = details.email.trim().toLowerCase()
    const code = emailCode.trim()
    if (busy || !/^\d{6}$/.test(code)) {
      setLocalError('Enter the six-digit code from the email.')
      return
    }
    setLocalPending(true)
    setLocalError('')
    setEmailVerificationMessage('')
    try {
      const result = await apiRequest('/admin/members/email-verification/confirm', {
        token,
        method: 'POST',
        body: JSON.stringify({ email, code })
      })
      setEmailVerified(result.verified === true)
      setEmailVerificationMessage(result.message || 'Email verified.')
    } catch (cause) {
      setLocalError(cause.message || 'The email verification code could not be confirmed.')
    } finally {
      setLocalPending(false)
    }
  }

  function captureFront(image) {
    setIdPdf(null)
    setIdFront(image)
    setIdBack(null)
    setIdSide('done') // Stay on ID page; the admin must explicitly start the back camera.
    setLocalError('')
  }

  function captureBack(image) {
    setIdBack(image)
    setIdSide('done') // No automatic verification or navigation.
    setLocalError('')
  }

  function changeIdMode(mode) {
    if (busy || mode === idInputMode) return
    setIdInputMode(mode)
    setIdFront(null)
    setIdBack(null)
    setIdPdf(null)
    setIdPdfName('')
    setIdSide(mode === 'camera' ? 'front' : 'done')
    setLocalError('')
  }

  async function uploadIdFile(event, kind) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy) return
    setLocalError('')
    try {
      const value = await readIdentityFile(file, kind)
      if (!value) return
      if (kind === 'pdf') {
        setIdPdf(value)
        setIdPdfName(file.name)
        setIdFront(null)
        setIdBack(null)
      } else if (kind === 'front') {
        setIdPdf(null)
        setIdPdfName('')
        setIdFront(value)
        setIdBack(null)
      } else {
        setIdBack(value)
      }
      setIdSide('done')
    } catch (cause) {
      setLocalError(cause.message || 'Unable to read this ID file.')
    }
  }

  function validateIdInputs() {
    if (idPdf) return true
    if (!idFront) {
      setLocalError(idInputMode === 'upload' ? 'Upload the front of the ID before continuing.' : 'Capture the front of the ID before continuing.')
      return false
    }
    if (requiresBackSide && !idBack) {
      setLocalError(idInputMode === 'upload' ? 'Upload the back of the ID before continuing.' : 'Capture the back of the ID before continuing.')
      return false
    }
    return true
  }

  async function verifyId(frontImage, backImage, pdfDocument = null) {
    setLocalPending(true)
    setLocalError('')
    try {
      const result = await apiRequest('/admin/identity/verify-id', {
        token,
        method: 'POST',
        body: JSON.stringify({
          firstName: details.firstName,
          lastName: details.lastName,
          email: details.email,
          idType,
          consent,
          ...(pdfDocument ? { document: pdfDocument } : { image: frontImage, ...(backImage ? { backImage } : {}) })
        })
      })
      setIdTicket(result.ticket)
      setIdDetails(result.details || {})
      setIdFront(null)
      setIdBack(null)
      setIdPdf(null)
      setIdPdfName('')
      setFaceFrames({})
      setFaceMotion({})
      setFaceTurn('right')
      moveTo('review')
    } catch (cause) {
      setLocalError(cause.message || 'The ID could not be verified. Retake the image.')
    } finally {
      setLocalPending(false)
    }
  }

  function captureTurn(image, evidence) {
    // Both samples were taken from the continuous live view, not upload controls.
    if (!evidence?.neutral || !evidence?.turned) {
      setLocalError('Look forward and complete the live head turn before capturing.')
      return
    }
    setFaceMotion(old => ({ ...old, [faceTurn]: evidence }))
    if (faceTurn === 'right') {
      setFaceFrames({ right: image })
      setFaceTurn('left')
    } else {
      setFaceFrames(old => ({ ...old, left: image }))
      moveTo('closeup')
    }
  }

  async function captureCloseup(image) {
    setLocalPending(true)
    setLocalError('')
    try {
      const result = await apiRequest('/admin/identity/verify-face', {
        token,
        method: 'POST',
        body: JSON.stringify({ ticket: idTicket, frames: { ...faceFrames, front: image }, motion: faceMotion })
      })
      // The existing registration handler owns password display and database errors.
      moveTo('creating')
      await onCreate({ ...details, method, recordPayment: !member, enrollmentProof: result.enrollmentProof })
    } catch (cause) {
      setLocalError(cause.message || 'Face verification could not be completed.')
      setFaceAttempts(count => count + 1)
      setFaceFrames({})
      setFaceMotion({})
      setFaceTurn('right')
      moveTo('face')
      setLocalError(cause.message || 'Face verification could not be completed.')
    } finally {
      setLocalPending(false)
    }
  }

  const active = step === 'creating' ? 'closeup' : step === 'review' ? 'id' : step
  const stepNumber = PROGRESS.indexOf(active) + 1
  const subtitle = {
    details: member ? 'Confirm the existing member details' : 'Member details and payment',
    id: 'Verify ID',
    review: 'Confirm ID check',
    face: 'Head turns',
    closeup: 'Face close-up',
    creating: member ? 'Update facial verification' : 'Create account'
  }[step]

  return (
    <Modal
      title={member ? 'Re-enroll member face' : 'Create member account'}
      className="fitpulse-onboarding-dialog fp-verification-dialog fp-member-form"
      busy={busy}
      showPending={false}
      error={localError || error}
      invalidField={fieldError}
      onClose={onClose}
      dismissOnBackdrop={false}
      dismissOnEscape={false}
    >
      <p className="fp-verification-subtitle" role="status">Step {stepNumber} of {PROGRESS.length} · {subtitle}</p>
      <ol className="fp-member-progress" aria-label="Member enrollment progress">
        {['Details', 'ID check', 'Head turns', 'Face photo'].map((label, index) => (
          <li key={label} aria-current={index === stepNumber - 1 ? 'step' : undefined}
            className={index < stepNumber - 1 ? 'is-complete' : ''}>
            <span aria-hidden="true">{index < stepNumber - 1 ? '✓' : index + 1}</span>{label}
          </li>
        ))}
      </ol>

      {step === 'details' && (
        <form className="fp-verification-content" onSubmit={submitDetails} noValidate>
          <p className="fp-verification-hint">Enter the member’s names as shown on their ID.</p>
          <fieldset className="fp-member-group">
            <legend>Member details</legend>
          <div className="fp-verification-form-grid">
            <label className="field"><span className="fp-field-label">First name <span className="fp-required">*</span></span>
              <input className="clay-in" name="firstName" autoComplete="given-name" value={details.firstName} onChange={e => { setDetails(d => ({ ...d, firstName: e.target.value })); if (localError) setLocalError('') }} maxLength={80} required data-autofocus aria-invalid={showDetailError('firstName') ? 'true' : undefined} />
              {showDetailError('firstName') && <small className="form-error" role="alert">{detailErrors.firstName}</small>}
            </label>
            <label className="field"><span className="fp-field-label">Last name <span className="fp-required">*</span></span>
              <input className="clay-in" name="lastName" autoComplete="family-name" value={details.lastName} onChange={e => { setDetails(d => ({ ...d, lastName: e.target.value })); if (localError) setLocalError('') }} maxLength={80} required aria-invalid={showDetailError('lastName') ? 'true' : undefined} />
              {showDetailError('lastName') && <small className="form-error" role="alert">{detailErrors.lastName}</small>}
            </label>
            <label className="field fp-form-grid-span"><span className="fp-field-label">Email <span className="fp-required">*</span></span>
              <input className="clay-in" name="email" type="email" autoComplete="email" value={details.email} readOnly={Boolean(member)} disabled={busy} onChange={e => { setDetails(d => ({ ...d, email: e.target.value })); setEmailVerified(false); setEmailCodeSent(false); setEmailCode(''); setEmailVerificationMessage(''); if (localError) setLocalError('') }} required aria-invalid={showDetailError('email') ? 'true' : undefined} />
              {showDetailError('email') && <small className="form-error" role="alert">{detailErrors.email}</small>}
              {!member && !emailVerified && (
                <div className="fp-member-email-check">
                  <button className="btn ghost" type="button" disabled={busy || !MEMBER_EMAIL_PATTERN.test(details.email.trim())} onClick={sendEmailVerificationCode}>
                    {emailCodeSent ? 'Resend verification code' : 'Send verification code'}
                  </button>
                  {emailCodeSent && <>
                    <label className="field"><span className="fp-field-label">Six-digit email code</span>
                      <input className="clay-in" name="emailCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={emailCode} onChange={e => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-label="Six-digit email verification code" />
                    </label>
                    <button className="btn ghost" type="button" disabled={busy || !/^\d{6}$/.test(emailCode)} onClick={confirmEmailVerificationCode}>Verify email</button>
                  </>}
                </div>
              )}
              {(emailVerificationMessage || emailVerified) && !member && <small className="fp-member-email-status" role="status">{emailVerified ? 'Email inbox verified.' : emailVerificationMessage}</small>}
            </label>
          </div>
          </fieldset>
          {!member && <fieldset className="fp-member-group">
            <legend>Membership and payment</legend>
          <div className="fp-verification-form-grid">
            <label className="field"><span className="fp-field-label">Plan <span className="fp-required">*</span></span>
              <select className="clay-in" name="plan" value={details.plan} onChange={e => { setDetails(d => ({ ...d, plan: e.target.value })); if (localError) setLocalError('') }} required aria-invalid={showDetailError('plan') ? 'true' : undefined}>
                <option value="" disabled>Select a plan</option>
                {plans.map(plan => <option key={plan.plan_id} value={plan.plan_name}>{planOptionLabel(plan)}</option>)}
              </select>
              {showDetailError('plan') && <small className="form-error" role="alert">{detailErrors.plan}</small>}
              {/student/i.test(details.plan) && !/non[-\s]?student/i.test(details.plan) &&
                <small>Check the member’s school ID.</small>}
            </label>
            <label className="field">
              Payment received by
              <select className="clay-in" value={method} onChange={e => setMethod(e.target.value)}>
                <option>Cash</option>
                <option>GCash</option>
              </select>
            </label>
          </div>
          </fieldset>}
          {/* A failed plan request can be retried without losing the typed member details. */}
          {planError && <div className="dashboard-feedback is-error" role="alert">
            {planError}<button type="button" onClick={onRetryPlans}>Reload plans</button>
          </div>}
          {!member && <details className="fp-optional-details" open={details.phone ? true : undefined}>
            <summary>Optional contact number</summary>
            <label className="field">
              Contact number
              <input className="clay-in" name="phone" type="tel" autoComplete="tel" value={details.phone} onChange={e => setDetails(d => ({ ...d, phone: e.target.value }))} />
            </label>
          </details>}
          <div className="fp-verification-footer">
            <button className="btn ghost" type="button" onClick={onClose}>Cancel</button>
            <button className="btn" type="submit" disabled={busy || !detailsReady}>Continue to ID check</button>
          </div>
        </form>
      )}

      {step === 'id' && !idConfigured && (
        <form className="fp-verification-content" noValidate onSubmit={(event) => {
          event.preventDefault()
          if (!idType || !consent || busy) return
          setIdConfigured(true)
        }}>
          <label className="field"><span className="fp-field-label">ID type <span className="fp-required">*</span></span>
            <select className="clay-in" value={idType} onChange={e => setIdType(e.target.value)} required>
              <option value="" disabled>Select an ID type</option>
              {ID_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="fp-consent-row">
            <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} required />
            <span>The member agrees to an ID and face check, and to storing a facial template for sign-in.</span>
          </label>
          <details className="fp-privacy-details">
            <summary>Privacy notice</summary>
            The ID and webcam images are processed for verification and are not saved by the verification worker. A facial template is stored with the member account for sign-in.
          </details>
          <div className="fp-verification-footer">
            <button className="btn ghost" type="button" onClick={goBack}>Back</button>
            <button className="btn" type="submit" disabled={busy || !idType || !consent}>Continue to capture</button>
          </div>
        </form>
      )}

      {step === 'id' && idConfigured && (
        <div className="fp-verification-content">
          <h3>Verify the member's ID</h3>
          <div className="fp-payment-switch fp-id-mode-switch" role="group" aria-label="ID verification source">
            <button type="button" className={idInputMode === 'camera' ? 'selected' : ''} aria-pressed={idInputMode === 'camera'} disabled={busy} onClick={() => changeIdMode('camera')}>Live camera</button>
            <button type="button" className={idInputMode === 'upload' ? 'selected' : ''} aria-pressed={idInputMode === 'upload'} disabled={busy} onClick={() => changeIdMode('upload')}>Upload ID</button>
          </div>
          {idInputMode === 'upload' && (
            <details className="fp-id-pdf-option" open={idPdf ? true : undefined}>
              <summary>Use a PDF instead</summary>
              <label className="field"><span className="fp-field-label">ID document (PDF)</span>
                <input className="clay-in fp-id-file" type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => uploadIdFile(event, 'pdf')} />
              </label>
              <p className="fp-verification-hint">Unlocked PDF, up to 4 MB. Page 1 must show the ID name, type, and portrait. {requiresBackSide ? 'Include the back on page 2.' : 'A second page is optional.'}</p>
            </details>
          )}
          <div className="fp-id-side-by-side" aria-label="Front and back ID capture status">
            <div className={`fp-id-side-card ${idInputMode === 'camera' && idSide === 'front' ? 'is-active' : ''}`}>
              <div className="fp-id-card-heading"><strong>Front of ID</strong><span>{idPdf ? '✓ PDF uploaded' : idFront ? '✓ Captured' : idSide === 'front' && idInputMode === 'camera' ? '● Live' : 'Not captured'}</span></div>
              {idPdf ? <div className="fp-id-card-empty fp-id-pdf-preview"><strong>PDF document</strong><span title={idPdfName}>{idPdfName}</span></div> : idFront ? <img src={idFront} alt="Front of ID" /> : <div className="fp-id-card-empty">Front · name and portrait</div>}
              {idInputMode === 'upload' && (
                <label className="fp-id-upload-label">{idFront ? 'Replace front image' : 'Upload front image'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => uploadIdFile(event, 'front')} />
                </label>
              )}
              {idInputMode === 'camera' && idFront && <button type="button" className="fp-id-inline-action" disabled={busy} onClick={() => { setIdFront(null); setIdBack(null); setIdSide('front') }}>Retake front</button>}
            </div>
            {requiresBackSide && !idPdf && <div className={`fp-id-side-card ${idInputMode === 'camera' && idSide === 'back' ? 'is-active' : ''}`}>
              <div className="fp-id-card-heading"><strong>{idType === 'passport' ? 'Photo/details page' : 'Back of ID'}</strong><span>{idPdf ? 'Included in PDF' : idType === 'passport' ? 'Not required' : idBack ? '✓ Captured' : idSide === 'back' && idInputMode === 'camera' ? '● Live' : 'Not captured'}</span></div>
              {idPdf ? <div className="fp-id-card-empty">PDF is checked as a single document</div> : idType === 'passport' ? <div className="fp-id-card-empty">No back scan required</div> : idBack ? <img src={idBack} alt="Back of ID" /> : <div className="fp-id-card-empty">Back · reverse side</div>}
              {idInputMode === 'upload' && idType !== 'passport' && !idPdf && (
                <label className="fp-id-upload-label">{idBack ? 'Replace back image' : 'Upload back image'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => uploadIdFile(event, 'back')} />
                </label>
              )}
              {idInputMode === 'camera' && idBack && <button type="button" className="fp-id-inline-action" disabled={busy} onClick={() => { setIdBack(null); setIdSide('back') }}>Retake back</button>}
              {idInputMode === 'camera' && idType !== 'passport' && idFront && !idBack && idSide !== 'back' && <button type="button" className="fp-id-inline-action" disabled={busy} onClick={() => setIdSide('back')}>Scan back of ID</button>}
            </div>}
          </div>
          {idInputMode === 'camera' && (idSide === 'front' || idSide === 'back') && (
            <IdentityCamera
              key={`id-${idSide}`}
              autoCapture
              facingMode="environment"
              overlay="id"
              side={idSide}
              disabled={busy}
              guide={{ type: 'id', token, idType, firstName: details.firstName, lastName: details.lastName }}
              instruction={idSide === 'front' ? 'Show the FRONT of your ID and hold still; the camera captures it automatically.' : 'Show the BACK of your ID and hold still for automatic capture.'}
              onCapture={idSide === 'front' ? captureFront : captureBack}
            />
          )}
          {idInputMode === 'camera' && idFront && requiresBackSide && !idBack && idSide === 'done' && (
            <p className="fp-verification-hint" role="status">Front captured. Select “Scan back of ID” when ready.</p>
          )}
          <div className="fp-verification-footer">
            {idInputMode === 'upload' && !uploadReady && <p>{requiresBackSide ? 'Upload both sides or one PDF.' : 'Upload the passport photo page or one PDF.'}</p>}
            <button className="btn ghost" type="button" disabled={busy} onClick={goBack}>Back</button>
            <button className="btn" type="button" disabled={busy || !uploadReady} onClick={() => { if (!busy && validateIdInputs()) verifyId(idFront, idBack, idPdf) }}>
              {busy ? 'Checking ID…' : 'Verify ID and continue'}
            </button>
          </div>
        </div>
      )}

      {step === 'review' && (
        <div className="fp-verification-content">
          <h3>ID details checked</h3>
          <p>Every entered name part matches the name read from the ID. The selected ID type and portrait also passed verification.</p>
          <dl>
            <dt>Entered name</dt><dd>{idDetails?.name || 'Name not available — retake the scan'}</dd>
            <dt>ID type</dt><dd>{ID_TYPES.find(([value]) => value === idDetails?.idType)?.[1] || 'Not confirmed — retake the scan'}</dd>
            <dt>Name match</dt><dd>{idDetails?.nameMatched === true ? 'Matched' : 'Not confirmed'}</dd>
          </dl>
          <div className="fp-verification-footer">
            <button className="btn ghost" type="button" onClick={resetIdScan}>Retake ID</button>
            <button className="btn" type="button" disabled={!idTicket || !idDetails?.name || idDetails?.nameMatched !== true || idDetails?.idType !== idType}
              onClick={() => moveTo('face')}>Continue to face check</button>
          </div>
        </div>
      )}

      {faceAttempts >= 5 && <div role="alert"><p>OOPS, refresh the page. Five face verification attempts failed.</p>
        <button className="btn" type="button" onClick={() => window.location.reload()}>Refresh page</button></div>}

      {step === 'face' && faceAttempts < 5 && (
        <div className="fp-verification-content">
          <h3>Face check · {faceTurn === 'right' ? 'turn right' : 'turn left'}</h3>
          <IdentityCamera
            key={faceTurn}
            autoCapture
            overlay="face"
            guide={{ type: 'face', stage: faceTurn, token, ticket: idTicket, oppositeYaw: faceTurn === 'left' ? faceMotion.right?.yaw : undefined }}
            disabled={busy}
            instruction={faceTurn === 'right' ? 'Look forward, then TURN RIGHT and hold still for automatic capture.' : 'Look forward, then TURN LEFT and hold still for automatic capture.'}
            captureLabel={faceTurn === 'right' ? 'Capture right turn' : 'Capture left turn'}
            onCapture={captureTurn}
          />
          <div className="fp-verification-checks">
            <div className={faceFrames.right ? 'done' : 'current'}>{faceFrames.right ? '✓' : '○'} Turn right</div>
            <div className={faceFrames.left ? 'done' : faceTurn === 'left' ? 'current' : ''}>{faceFrames.left ? '✓' : '○'} Turn left</div>
            <div>○ Normal-view close-up next</div>
          </div>
          <div className="fp-verification-footer">
            <button className="btn ghost" type="button" disabled={busy} onClick={goBack}>Back</button>
            {faceTurn === 'left' && <button className="btn ghost" type="button" disabled={busy} onClick={() => { setFaceFrames({}); setFaceMotion({}); setFaceTurn('right') }}>Restart turns</button>}
          </div>
        </div>
      )}

      {step === 'closeup' && (
        <div className="fp-verification-content">
          <h3>Face check · normal view</h3>
          <IdentityCamera
            key="face-closeup"
            autoCapture
            overlay="face"
            guide={{ type: 'face', stage: 'front', token, ticket: idTicket }}
            disabled={busy}
            instruction="Look straight ahead and fit your face in the oval. The camera automatically captures a clear frontal image and checks it against the ID portrait."
            captureLabel={busy ? 'Verifying…' : 'Capture close-up and verify'}
            onCapture={captureCloseup}
          />
          <div className="fp-verification-footer">
            <button type="button" className="btn ghost" disabled={busy} onClick={goBack}>Back</button>
          </div>
        </div>
      )}

      {step === 'creating' && (
        <div className="fp-verification-content">
          <h3>{member ? 'Confirming face enrollment' : 'Confirming account'}</h3>
          <p role="status">{member
            ? busy ? 'Saving the new facial enrollment…' : 'The update was not confirmed. Check the member’s sign-in before starting another verification.'
            : busy ? 'Saving member details, payment, and face enrollment…' : 'Account creation was not confirmed. Check the Auth account and member profile before retrying.'}</p>
          {!busy && <button className="btn ghost" type="button" onClick={goBack}>Restart identity verification</button>}
        </div>
      )}
    </Modal>
  )
}
