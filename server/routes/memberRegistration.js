
import { Router } from 'express'
import { createHmac, randomInt } from 'node:crypto'
import { gorillaEvents } from '../../shared/gorillaEvents.js'
import { emitPayment } from '../services/fitPulseEvents.js'
import { readEnrollmentTicket, consumeEnrollmentTicket, assertSameMember, validEmbedding } from '../services/identityProof.js'
import { BiometricError } from '../services/biometricEngine.js'
import { memberEmailVerificationCodeEmail, welcomeEmail } from '../services/emailTemplates.js'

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
  supabase,
  validAccountInput,
  paymentMethod,
  registrationService,
  registrationWorkflow,
  getEmailDelivery,
  rateLimit,
  jwtSecret,
  clientUrl,
  emitEvent,
  publicAccount
}) {
  const router = Router()
  const applyRateLimit = typeof rateLimit === 'function'
    ? (options) => rateLimit(options)
    : (_req, _res, next) => next()

  function emailCodeHash(email, actorId, code) {
    return createHmac('sha256', jwtSecret)
      .update(`${actorId}\0${email}\0${code}`)
      .digest('hex')
  }

  router.post(
    '/admin/members/email-verification/send',
    authenticate,
    requireRole('admin'),
    applyRateLimit({ max: 5 }),
    async (req, res) => {
      res.set('Cache-Control', 'no-store')
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email))
        return res.status(400).json({ message: 'Enter a valid email address.', field: 'email' })

      const { mailer, from } = getEmailDelivery?.() || {}
      if (!mailer)
        return res.status(503).json({ message: 'Email delivery is unavailable. Configure SMTP before verifying an email.' })

      try {
        const database = await loadDatabase(['accounts'])
        const existing = database.accounts.some(account => String(account.email || '').trim().toLowerCase() === email)
        if (existing)
          return res.status(409).json({ message: 'An account with this email already exists.', field: 'email' })

        const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
        const codeHash = emailCodeHash(email, req.user.id, code)
        const { data: issued, error: issueError } = await supabase.rpc('issue_fitpulse_member_email_verification', {
          p_email: email,
          p_actor_id: req.user.id,
          p_code_hash: codeHash
        })
        if (issueError) {
          console.error('Member email verification storage failed:', issueError.code || 'DATABASE_ERROR')
          return res.status(503).json({ message: 'Email verification is not ready. Apply the latest Supabase migration and try again.' })
        }
        if (issued !== true)
          return res.status(429).json({ message: 'A code was sent recently. Wait a minute before requesting another.' })

        try {
          await mailer.sendMail({
            from,
            to: email,
            ...memberEmailVerificationCodeEmail({ name: req.body?.name, code })
          })
        } catch (cause) {
          await supabase.rpc('invalidate_fitpulse_member_email_verification', {
            p_email: email,
            p_actor_id: req.user.id
          })
          .then(() => {})
          .catch(() => {})
          console.error('Member email verification delivery failed:', cause?.code || 'SMTP_ERROR')
          return res.status(503).json({ message: 'Could not send the verification code. Check the email and try again.' })
        }
        return res.json({ message: 'Verification code sent. Check the inbox and spam folder.' })
      } catch (error) {
        console.error('Member email verification request failed:', error?.code || 'UNKNOWN_ERROR')
        return res.status(503).json({ message: 'Unable to start email verification right now.' })
      }
    }
  )

  router.post(
    '/admin/members/email-verification/confirm',
    authenticate,
    requireRole('admin'),
    applyRateLimit({ max: 10 }),
    async (req, res) => {
      res.set('Cache-Control', 'no-store')
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : ''
      if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email) || !/^\d{6}$/.test(code))
        return res.status(400).json({ message: 'Enter the email address and six-digit code.', field: 'code' })
      try {
        const { data: verified, error } = await supabase.rpc('verify_fitpulse_member_email_verification', {
          p_email: email,
          p_actor_id: req.user.id,
          p_code_hash: emailCodeHash(email, req.user.id, code)
        })
        if (error) {
          console.error('Member email verification check failed:', error.code || 'DATABASE_ERROR')
          return res.status(503).json({ message: 'Unable to check the verification code. Apply the latest Supabase migration and try again.' })
        }
        if (verified !== true)
          return res.status(400).json({ message: 'That code is incorrect or expired. Request a new code and try again.', field: 'code' })
        return res.json({ verified: true, message: 'Email verified.' })
      } catch (error) {
        console.error('Member email confirmation failed:', error?.code || 'UNKNOWN_ERROR')
        return res.status(503).json({ message: 'Unable to confirm this email right now.' })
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

        // A message accepted by SMTP does not prove the member can access this
        // inbox. Require the short-lived code sent before ID enrollment.
        const { data: emailVerified, error: emailVerificationError } = await supabase.rpc(
          'consume_fitpulse_member_email_verification',
          { p_email: input.email, p_actor_id: req.user.id }
        )
        if (emailVerificationError) {
          console.error('Member email verification consume failed:', emailVerificationError.code || 'DATABASE_ERROR')
          return res.status(503).json({ message: 'Email verification is not ready. Apply the latest Supabase migration and try again.' })
        }
        if (emailVerified !== true) {
          return res.status(403).json({
            message: 'Verify this email address before creating the member account.',
            code: 'EMAIL_VERIFICATION_REQUIRED',
            field: 'email'
          })
        }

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

        // The account is already committed. Never return the temporary password to the UI.
        // If SMTP fails after commit, keep the account and direct the member to password reset.
        let credentialEmailSent = false
        try {
          await mailer.sendMail({
            from,
            to: member.email,
            ...welcomeEmail({
              name: member.name,
              email: member.email,
              temporaryPassword,
              loginUrl: clientUrl
            })
          })
          credentialEmailSent = true
        } catch (cause) {
          const code = /^[A-Z_]{2,40}$/.test(cause?.code || '') ? cause.code : 'SMTP_ERROR'
          console.error('Member credentials email delivery failed:', code)
        }

        // Notify after commit. The opaque ID also deduplicates the creator's local alert.
        if (prepared.recordPayment) {
          emitPayment(emitEvent, {
            memberId: member.id, memberName: member.name,
            amount: Number(prepared.planRecord.price), method: prepared.method
          })
        }
        const notificationId = emitEvent?.(
          { to: 'admins' },
          gorillaEvents.memberCreated(member.name, member.id)
        )

        // 7. Return safe member details and email-delivery status.
        res.set('Cache-Control', 'no-store')

        return res.status(201).json({
          credentialEmailSent,
          notificationId,
          message: credentialEmailSent
            ? 'Member account created. Sign-in details were emailed to the member.'
            : 'Member account created, but the credentials email could not be confirmed. Ask the member to use Forgot password.',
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

  return router
}
