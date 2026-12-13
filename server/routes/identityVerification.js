import { Router } from 'express'
import { verifyBiometric, BiometricError } from '../services/biometricEngine.js'
import { ensurePhoto, ensureIdPdf, ensureFrames, ensureMotion, issueProof, readProof, issueEnrollmentTicket, readEnrollmentTicket, consumeFaceChallenge, validEmbedding } from '../services/identityProof.js'
import { composeMemberName, normalizeNamePart } from '../../shared/memberName.js'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'
import { isMissingFaceVerificationTimestampColumn } from '../lib/faceVerificationPolicy.js'

const TYPE_SET = new Set([
  'philid', 'ephilid', 'drivers_license', 'passport', 'student_id', 'umid',
  'sss_id', 'gsis_id', 'philhealth_id', 'postal_id', 'prc_id', 'voters_id', 'nbi_clearance'
])

function respondFailure(res, error) {
  if (error instanceof BiometricError)
    return res.status(error.status).json({ message: error.message, code: error.code })
  console.error('Identity verification failed:', error?.name || 'UnknownError')
  return res.status(503).json({ message: 'Verification is temporarily unavailable.', code: 'BIOMETRIC_UNAVAILABLE' })
}

/** All evidence is ephemeral. Only a normalized face embedding is stored after registration. */
export function identityVerificationRoutes({ authenticate, requireRole, rateLimit, jwtSecret, supabase, loadAccount, createSession, engine = verifyBiometric }) {
  const router = Router()
  let activeFaceJobs = 0
  async function runMemberFaceCheck(payload) {
    if (activeFaceJobs >= 2)
      throw new BiometricError('Face verification is busy. Keep the camera open; scanning will continue.', 'BIOMETRIC_BUSY', 503)
    activeFaceJobs += 1
    try { return await engine(payload) }
    finally { activeFaceJobs -= 1 }
  }
  function readMemberFaceProof(challenge) {
    const proof = readProof(challenge, 'face_login', jwtSecret)
    if (proof.termsVersion !== MEMBER_TERMS_VERSION)
      throw new BiometricError('Accept the current member terms before facial verification.', 'TERMS_REQUIRED', 403)
    return proof
  }

  router.post('/auth/face-login/start', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email))
        return res.status(400).json({ message: 'Enter your member email address to use face login.' })
      if (!jwtSecret) throw new BiometricError('Face login is temporarily unavailable. Log in with a password or use Forgot Password.', 'BIOMETRIC_UNAVAILABLE', 503)
      const { data: profile, error } = await supabase.from('users').select('id').eq('email', email).maybeSingle()
      if (error) throw error
      const account = profile ? await loadAccount(profile.id) : null
      const unavailable = () => res.status(403).json({
        code: 'FACE_LOGIN_UNAVAILABLE',
        message: 'Face login is available only for active members with an enrolled face. Log in with a password or use Forgot Password.'
      })
      if (!account || account.status !== 'active' || account.role !== 'user' || account.email?.trim().toLowerCase() !== email)
        return unavailable()
      const { data: enrollment, error: enrollmentError } = await supabase.from('fitpulse_face_templates')
        .select('embedding').eq('user_id', account.id).maybeSingle()
      if (enrollmentError) throw enrollmentError
      if (!validEmbedding(enrollment?.embedding)) return unavailable()
      res.set('Cache-Control', 'no-store')
      // This challenge permits scanning only; a face match must precede terms or a session.
      return res.json({ challenge: issueProof({
        purpose: 'face_login', memberId: account.id,
        authVersion: account.authVersion || 0, termsVersion: MEMBER_TERMS_VERSION
      }, jwtSecret, '3m') })
    } catch (error) { return respondFailure(res, error) }
  })
  // Live previews run in memory; they do not enroll members or write camera images.
  router.post('/admin/identity/id-guidance', authenticate, requireRole('admin'), rateLimit({ max: 400 }), async (req, res) => {
    try {
      const result = await engine({
        task: 'id-guidance',
        image: ensurePhoto(req.body?.image),
        idType: req.body?.idType,
        side: req.body?.side,
        firstName: req.body?.firstName,
        lastName: req.body?.lastName ?? req.body?.surname
      })
      res.set('Cache-Control', 'no-store')
      return res.json(result)
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/admin/identity/face-guidance', authenticate, requireRole('admin'), rateLimit({ max: 400 }), async (req, res) => {
    try {
      const proof = readEnrollmentTicket(req.body?.ticket, 'id_verified')
      if (proof.actorId !== req.user.id) return res.status(403).json({ message: 'ID check does not belong to this admin.' })
      const result = await engine({ task: 'face-guidance', image: ensurePhoto(req.body?.image) })
      res.set('Cache-Control', 'no-store')
      return res.json(result)
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/auth/face-guidance', async (req, res) => {
    try {
      readMemberFaceProof(req.body?.challenge)
      const result = await runMemberFaceCheck({ task: 'face-guidance', image: ensurePhoto(req.body?.image) })
      res.set('Cache-Control', 'no-store')
      return res.json(result)
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/admin/identity/verify-id', authenticate, requireRole('admin'), rateLimit({ max: 20 }), async (req, res) => {
    try {
      const { name: submittedName, firstName: submittedFirstName, email, idType, consent, image, backImage, document } = req.body || {}
      const submittedLastName = req.body?.lastName ?? req.body?.surname
      const hasSplitName = submittedFirstName !== undefined || submittedLastName !== undefined
      const firstName = normalizeNamePart(submittedFirstName)
      const lastName = normalizeNamePart(submittedLastName)
      const name = hasSplitName
        ? composeMemberName(firstName, lastName)
        : normalizeNamePart(submittedName)
      const nameParts = hasSplitName ? { firstName, lastName } : {}
      if (consent !== true) return res.status(400).json({ message: 'Member consent is required before capturing their ID.' })
      if (!TYPE_SET.has(idType)) return res.status(400).json({ message: 'Choose a supported ID type.' })
      if (hasSplitName && !firstName) return res.status(400).json({ message: "Enter the member's first name." })
      if (hasSplitName && !lastName) return res.status(400).json({ message: "Enter the member's last name." })
      if (typeof name !== 'string' || name.trim().length < 3 || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email))
        return res.status(400).json({ message: 'Enter the member details first.' })
      if (name.length > 100) return res.status(400).json({ message: 'First name and last name must total 100 characters or fewer.' })
      // Card photos require two separately uploaded/captured sides, except for
      // student IDs whose reverse side is optional. Passports use their details
      // page. A PDF is a single submitted document decoded locally by the worker.
      const backRequired = !['passport', 'student_id'].includes(idType)
      const source = document
        ? { document: ensureIdPdf(document) }
        : {
          image: ensurePhoto(image),
          ...(backRequired || (idType === 'student_id' && backImage) ? { backImage: ensurePhoto(backImage) } : {})
        }
      const result = await engine({ task: 'id', ...source, name, ...nameParts, idType })
      if (result?.ok !== true || result.idType !== idType)
        throw new BiometricError('The name and ID type could not be confirmed. Check the entered details and retake a clear photo.', 'ID_DETAILS_MISMATCH', 422)
      if (!validEmbedding(result.embedding)) throw new BiometricError('ID portrait verification could not finish.')
      const ticket = issueEnrollmentTicket('id_verified', { actorId: req.user.id, name, ...nameParts, email: email.trim().toLowerCase(), idType, embedding: result.embedding })
      res.set('Cache-Control', 'no-store')
      return res.json({
        ticket,
        details: { name, idType: result.idType, nameMatched: true },
        message: 'Every entered name part matches the ID. The selected ID type and portrait also passed verification.'
      })
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/admin/identity/verify-face', authenticate, requireRole('admin'), rateLimit({ max: 20 }), async (req, res) => {
    try {
      const { ticket, frames, motion } = req.body || {}
      const proof = readEnrollmentTicket(ticket, 'id_verified')
      if (proof.actorId !== req.user.id || !validEmbedding(proof.embedding))
        return res.status(403).json({ message: 'ID verification does not belong to this admin.' })
      const result = await engine({ task: 'face', frames: ensureFrames(frames), motion: ensureMotion(motion), embedding: proof.embedding })
      if (!validEmbedding(result.embedding)) throw new BiometricError('Face enrollment could not finish.')
      const enrollmentProof = issueEnrollmentTicket('member_enrollment', {
        actorId: req.user.id,
        name: proof.name,
        ...(proof.firstName ? { firstName: proof.firstName } : {}),
        ...((proof.lastName ?? proof.surname) ? { lastName: proof.lastName ?? proof.surname } : {}),
        email: proof.email,
        idType: proof.idType,
        embedding: result.embedding
      })
      res.set('Cache-Control', 'no-store')
      return res.json({ enrollmentProof, message: 'The live face matches the ID portrait.' })
    } catch (error) { return respondFailure(res, error) }
  })

  router.post('/auth/face-login', async (req, res) => {
    try {
      const { challenge, frames, motion } = req.body || {}
      const proof = readMemberFaceProof(challenge)
      const account = await loadAccount(proof.memberId)
      if (!account || account.status !== 'active' || account.role !== 'user' || (account.authVersion || 0) !== proof.authVersion)
        return res.status(403).json({ message: 'The member account is no longer available.' })
      const { data: enrollment, error } = await supabase.from('fitpulse_face_templates').select('embedding').eq('user_id', account.id).maybeSingle()
      if (error || !validEmbedding(enrollment?.embedding))
        return res.status(503).json({ message: 'Registered face unavailable. Contact the gym administrator.' })
      await runMemberFaceCheck({ task: 'face', frames: ensureFrames(frames), motion: ensureMotion(motion), embedding: enrollment.embedding })
      consumeFaceChallenge(proof.nonce, proof.exp)
      let { data: verifiedMember, error: verificationSaveError } = await supabase
        .from('users')
        .update({ face_verified_at: new Date().toISOString() })
        .eq('id', account.id)
        .eq('status', 'active')
        .select('id, member_terms_version')
        .maybeSingle()
      if (verificationSaveError) {
        if (isMissingFaceVerificationTimestampColumn(verificationSaveError)) {
          console.warn('Face verification timestamp column is unavailable; checking member terms separately.')
          const fallback = await supabase.from('users').select('id, member_terms_version')
            .eq('id', account.id).eq('status', 'active').maybeSingle()
          if (fallback.error) throw fallback.error
          verifiedMember = fallback.data
        } else {
          console.error('Face verification timestamp could not be saved:', verificationSaveError.code || verificationSaveError.name || 'database_error')
          return res.status(503).json({ message: 'Face verification could not be saved. Please try again.', code: 'FACE_VERIFICATION_SAVE_FAILED' })
        }
      }
      if (!verifiedMember)
        return res.status(403).json({ message: 'The member account is no longer available.' })
      res.set('Cache-Control', 'no-store')
      if (verifiedMember.member_terms_version !== MEMBER_TERMS_VERSION) {
        return res.json({
          requiresTerms: true,
          termsTicket: issueEnrollmentTicket('member_login_terms', {
            memberId: account.id, authVersion: account.authVersion || 0
          })
        })
      }
      return res.json(createSession(account, proof.termsVersion))
    } catch (error) { return respondFailure(res, error) }
  })
  return router
}
