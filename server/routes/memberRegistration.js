
import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { randomBytes } from 'node:crypto'
import { duplicateMemberFields } from '../../shared/memberIdentity.js'
import { composeMemberName } from '../../shared/memberName.js'
import { checkMemberEmail } from '../services/emailVerification.js'
import { sendMemberCredentials } from '../services/memberCredentialEmail.js'
import { gorillaEvents } from '../../shared/gorillaEvents.js'
import { emitPayment } from '../services/fitPulseEvents.js'
import { readEnrollmentTicket, consumeEnrollmentTicket, assertSameMember, validEmbedding } from '../services/identityProof.js'
import { BiometricError } from '../services/biometricEngine.js'

import {
  MemberRegistrationError
} from '../services/MemberRegistrationService.js'

import {
  MemberRegistrationWorkflowError
} from '../services/MemberRegistrationWorkflow.js'

export function memberRegistrationRoutes({
  authenticate,
  requireRole,
  loadDatabase,
  loadAccount,
  supabase,
  validAccountInput,
  paymentMethod,
  registrationService,
  registrationWorkflow,
  getEmailDelivery,
  rateLimit,
  clientUrl,
  emitEvent,
  publicAccount,
  jwtSecret = randomBytes(32).toString('hex'),
  verifyEmail = checkMemberEmail
}) {
  const router = Router()
  const applyRateLimit = typeof rateLimit === 'function'
    ? (options) => rateLimit(options)
    : () => (_req, _res, next) => next()

  const emailTicket = (email, name, result) => jwt.sign({ email, name, status: result.status }, jwtSecret,
    { algorithm: 'HS256', audience: 'fitpulse-email-check', expiresIn: '15m' })

  router.post(
    '/admin/members/email-check',
    authenticate,
    requireRole('admin'),
    applyRateLimit({ max: 20 }),
    async (req, res) => {
      res.set('Cache-Control', 'no-store')
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email))
        return res.status(400).json({ message: 'Enter a valid email address.', field: 'email' })

      try {
        const database = await loadDatabase(['accounts'])
        const name = composeMemberName(req.body.firstName, req.body.lastName) || String(req.body.name || '').trim()
        if (!name || name.length > 100)
          return res.status(400).json({ message: 'Enter the member’s full name.', field: 'lastName' })
        const fields = duplicateMemberFields(database.accounts, { name, email })
        if (Object.keys(fields).length) return res.status(409).json({ message: 'An account with these details already exists.', fields })
        const result = await verifyEmail(email)
        if (result.status === 'invalid')
          return res.status(422).json({ message: result.message, field: 'email', fields: { email: result.message } })
        return res.json({ valid: true, ...result, verificationTicket: emailTicket(email, name, result) })
      } catch (error) {
        console.error('Member validation failed:', error?.code || 'VALIDATION_ERROR')
        return res.status(503).json({ message: 'Unable to check for duplicate accounts. Please retry.' })
      }
    }
  )

  router.post(
    '/admin/members',
    authenticate,
    requireRole('admin'),

    async (req, res) => {
      try {
        const { mailer, from } = getEmailDelivery?.() || {}
        if (!mailer) {
          return res.status(503).json({
            message: 'Email delivery is unavailable. Configure SMTP before creating member accounts.'
          })
        }

        const body = req.body || {}

        // 1. Reject invalid input before querying Supabase.
        const preliminaryInput = validAccountInput(body)

        if (preliminaryInput.error) {
          return res.status(400).json({
            message: preliminaryInput.error,
            field: preliminaryInput.field
          })
        }

        if (
          body.recordPayment === true &&
          !paymentMethod(body)
        ) {
          return res.status(400).json({
            message: 'Choose Cash or GCash for a recorded payment.',
            field: 'method'
          })
        }

        // Member creation requires a signed, server-verified ID/face proof.
        const enrollment = readEnrollmentTicket(body.enrollmentProof, 'member_enrollment')
        if (enrollment.actorId !== req.user.id || !validEmbedding(enrollment.embedding))
          throw new BiometricError('Member ID and facial verification must finish first.', 'INVALID_VERIFICATION', 403)
        assertSameMember(enrollment, preliminaryInput)

        // 2. Load existing accounts and payment configuration.
        const database = await loadDatabase([
          'accounts',
          'payments'
        ])

        // 3. Apply registration business rules.
        const prepared = registrationService.prepare({
          body,
          database
        })

        const { input } = prepared

        // 4. Check for an existing Supabase profile.
        const {
          data: existingProfile,
          error: lookupError
        } = await supabase
          .from('users')
          .select('id')
          .eq('email', input.email)
          .maybeSingle()

        if (lookupError) {
          console.error(
            'Supabase email lookup failed:',
            lookupError.message
          )

          return res.status(500).json({
            message: 'Unable to check the member account.'
          })
        }

        if (existingProfile) {
          return res.status(409).json({
            message: 'An account with this email already exists.',
            field: 'email'
          })
        }

        let emailResult
        if (body.verificationTicket) {
          try {
            const checked = jwt.verify(body.verificationTicket, jwtSecret, {
              algorithms: ['HS256'], audience: 'fitpulse-email-check'
            })
            if (checked.email !== input.email || checked.name !== input.name) throw new Error('Details changed')
            emailResult = checked
          } catch {
            return res.status(400).json({ message: 'Member details changed or the email check expired. Repeat step one.', field: 'email' })
          }
        } else emailResult = await verifyEmail(input.email)
        if (emailResult.status === 'invalid')
          return res.status(422).json({ message: emailResult.message, field: 'email' })
        if (emailResult.status !== 'safe' && body.emailWarningAccepted !== true)
          return res.status(409).json({ message: 'Email verification is uncertain. Confirm the warning in step one before continuing.', field: 'email' })

        // 5. Create the Auth account and save the profile, membership, and optional payment.
        // Prevent two concurrent account creations from reusing an enrollment.
        consumeEnrollmentTicket(body.enrollmentProof, 'member_enrollment')
        const { persisted, authUserId, temporaryPassword } = await registrationWorkflow.execute({
          actorId: req.user.id, prepared: { ...prepared, enrollment }
        })

        // 6. Reconstruct the existing frontend-compatible member object.
        const member = {
          id: persisted.member_id,
          authUserId,
          memberCode: persisted.member_code,
          name: input.name,
          ...(input.firstName ? { firstName: input.firstName } : {}),
          ...(input.lastName ? { lastName: input.lastName } : {}),
          email: input.email,
          phone: input.phone || '',
          role: 'user',
          plan: persisted.plan_name,
          status: 'active',
          joined: persisted.created_at,
          membershipStart: persisted.start_date,
          membershipEnd: persisted.end_date,
          subscriptionId: persisted.subscription_id,
          subscriptionCreatedAt: persisted.created_at,
          planId: persisted.plan_id,
          mustChangePassword: true,
          authVersion: 0
        }

        // A committed account remains available for a safe, password-rotating retry.
        let credentialEmailSent = false
        try {
          await sendMemberCredentials({ supabase, actorId: req.user.id, member, temporaryPassword, clientUrl, getEmailDelivery })
          credentialEmailSent = true
        } catch (cause) {
          console.error('Member credentials email delivery failed:', cause.code || 'EMAIL_DELIVERY_FAILED')
        }

        // Notify after commit. The opaque ID also deduplicates the creator's local alert.
        if (prepared.recordPayment) {
          await emitPayment(emitEvent, {
            memberId: member.id, memberName: member.name,
            amount: Number(prepared.planRecord.price), method: prepared.method
          })
        }
        const notificationId = await emitEvent?.(
          { to: 'admins', databaseEvent: true },
          gorillaEvents.memberCreated(member.name, member.id)
        )

        // 7. Return safe member details and email-delivery status.
        res.set('Cache-Control', 'no-store')

        return res.status(credentialEmailSent ? 201 : 202).json({
          code: credentialEmailSent ? undefined : 'CREDENTIAL_EMAIL_FAILED',
          credentialEmailSent,
          notificationId,
          message: credentialEmailSent
            ? 'Member account created. Sign-in details were emailed to the member.'
            : 'The member was saved, but the credentials email failed. Select Resend email; do not create the member again.',
          member: {
            ...publicAccount(member),
            memberCode: persisted.member_code,
            accountStatus: 'active',
            createdAt: persisted.created_at
          }
        })

      } catch (error) {
        // Known registration errors return appropriate HTTP statuses.
        if (
          error instanceof MemberRegistrationWorkflowError &&
          error.code === 'REGISTRATION_OUTCOME_UNCERTAIN' &&
          process.env.FITPULSE_REGISTRATION_DEBUG === '1'
        ) {
          const repositoryError = error.cause
          const databaseError = repositoryError?.cause
          console.error('FitPulse registration persistence diagnostic:', {
            workflowCode: error.code,
            repositoryCode: repositoryError?.code || null,
            databaseCode: databaseError?.code || null,
            databaseMessage: databaseError?.message || null,
            databaseDetails: databaseError?.details || null,
            databaseHint: databaseError?.hint || null
          })
        }

        if (
          error instanceof MemberRegistrationError ||
          error instanceof MemberRegistrationWorkflowError ||
          error instanceof BiometricError
        ) {
          return res.status(error.status).json({
            message: error.message, code: error.code, field: error.field
          })
        }

        // Unexpected problems return a generic error.
        console.error(
          'Unable to create member:',
          error.message
        )

        return res.status(500).json({
          message: 'Unable to create the member account.'
        })
      }
    }
  )

  router.post('/admin/members/:id/resend-email', authenticate, requireRole('admin'),
    applyRateLimit({ max: 5 }), async (req, res) => {
      res.set('Cache-Control', 'no-store')
      try {
        const member = await loadAccount(req.params.id)
        if (!member || !['user', 'member'].includes(member.role))
          return res.status(404).json({ message: 'Member account not found.' })
        await sendMemberCredentials({ supabase, actorId: req.user.id, member, clientUrl, getEmailDelivery })
        return res.json({ credentialEmailSent: true, message: 'Sign-in details were emailed to the member.' })
      } catch (error) {
        console.error('Credentials resend failed:', error.code || 'EMAIL_DELIVERY_FAILED')
        return res.status(error.status || 503).json({ message: error.status ? error.message
          : 'The email could not be sent. Check SMTP and select Resend email to retry.' })
      }
    })

  return router
}
