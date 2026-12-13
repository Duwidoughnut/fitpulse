
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { issueEnrollmentTicket } from '../services/identityProof.js'

import { memberRegistrationRoutes } from './memberRegistration.js'
import { MemberRegistrationService } from '../services/MemberRegistrationService.js'
import { MemberRegistrationWorkflowError } from '../services/MemberRegistrationWorkflow.js'

const ACTOR_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const AUTH_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const MEMBER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const SUBSCRIPTION_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

const DATE = '2026-11-12T10:00:00.000Z'
const END_DATE = '2026-12-12T10:00:00.000Z'
const TEMP_PASSWORD = 'TestTemporary!456'
const FACE_TEMPLATE = Array(128).fill(0).map((_, i) => i === 0 ? 1 : 0)

// Create an isolated Express application for testing.
function createTestApp(options = {}) {
  const calls = {
    databaseLoads: 0,
    profileLookups: 0,
    workflowCalls: [],
    emailMessages: [],
    passwordUpdates: [],
    events: []
  }

  // Test version of the existing account input validator.
  const validAccountInput = (body) => {
    const name =
      typeof body.name === 'string' ? body.name.trim() : ''

    const email =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : ''

    const plan =
      typeof body.plan === 'string' ? body.plan.trim() : ''

    if (!name || !email || !plan) {
      return { error: 'Complete all required fields.' }
    }

    return {
      name,
      email,
      plan,
      phone:
        typeof body.phone === 'string' ? body.phone.trim() : ''
    }
  }

  // Test version of the payment method helper.
  const paymentMethod = (body) => {
    if (body.method === undefined) return 'Cash'

    const method =
      typeof body.method === 'string'
        ? body.method.trim().toLowerCase()
        : ''

    if (method === 'cash') return 'Cash'
    if (method === 'gcash') return 'GCash'

    return null
  }

  const availablePlan = (plan, name) =>
    plan.is_active &&
    plan.plan_name.toLowerCase() === name.toLowerCase()

  // Use the REAL registration service with test dependencies.
  const registrationService = new MemberRegistrationService({
    validAccountInput,
    paymentMethod,
    availablePlan
  })

  // Fake Supabase client.
  // It supports only the profile lookup this route performs.
  const supabase = {
    auth: { admin: { async updateUserById(id, attributes) {
      calls.passwordUpdates.push({ id, attributes })
      return { data: { user: { id } } }
    } } },
    async rpc(name) {
      return { data: name === 'claim_fitpulse_credential_email'
        ? options.deliveryAlreadyComplete ? null : { id: MEMBER_ID, auth_user_id: AUTH_ID, name: 'Mia Cruz', email: 'mia@example.test' } : true }
    },
    from(table) {
      assert.equal(table, 'users')

      return {
        select(columns) {
          assert.equal(columns, 'id')

          return {
            eq(field, value) {
              assert.equal(field, 'email')
              assert.equal(value, 'mia@example.test')

              return {
                async maybeSingle() {
                  calls.profileLookups++

                  return {
                    data: options.duplicateProfile
                      ? { id: 'already-exists' }
                      : null,

                    error: options.lookupError
                      ? { message: 'Simulated query failure' }
                      : null
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Fake registration workflow.
  const registrationWorkflow = {
    async execute(input) {
      calls.workflowCalls.push(input)

      if (options.workflowError) {
        throw options.workflowError
      }

      return {
        authUserId: AUTH_ID,
        temporaryPassword: TEMP_PASSWORD,

        persisted: {
          member_id: MEMBER_ID,
          member_code: 'FP-TEST1234',
          subscription_id: SUBSCRIPTION_ID,

          payment_id: input.prepared.recordPayment
            ? 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
            : null,

          plan_id: 2,
          plan_name: 'Monthly',
          start_date: DATE,
          end_date: END_DATE,
          created_at: DATE,

          amount: input.prepared.recordPayment ? 600 : null
        }
      }
    }
  }

  const app = express()
  app.use(express.json())

  app.use('/api', memberRegistrationRoutes({

    // Fake authentication.
    authenticate(req, res, next) {
      if (options.authenticated === false) {
        return res.status(401).json({
          message: 'Authentication is required.'
        })
      }

      req.user = {
        id: ACTOR_ID,
        role: options.role || 'admin'
      }

      next()
    },

    // Fake authorization.
    requireRole: (...roles) => (req, res, next) => {
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({
          message: 'Access denied.'
        })
      }

      next()
    },

    // Fake database loader.
    async loadDatabase(sections) {
      calls.databaseLoads++

      assert.ok(JSON.stringify(sections) === JSON.stringify(['accounts', 'payments']) || JSON.stringify(sections) === JSON.stringify(['accounts']))

      return {
        accounts: options.duplicateLoadedName ? [{ id: 'member-old', name: '  MIA   CRUZ ', email: 'other@example.test' }] : options.duplicateLoadedEmail
          ? [{
              id: 'member-old',
              email: 'MIA@example.test'
            }]
          : [],

        payments: [],

        membershipPlans: [{
          plan_id: 2,
          plan_name: 'Monthly',
          duration_days: 30,
          price: 600,
          is_active: true
        }],

        paymentMethods: [
          { method_name: 'Cash' },
          { method_name: 'GCash' }
        ]
      }
    },

    supabase,
    loadAccount: async () => ({ id: MEMBER_ID, authUserId: AUTH_ID, role: 'user', name: 'Mia Cruz', email: 'mia@example.test',
      plan: 'Monthly', membershipStart: DATE, membershipEnd: END_DATE }),
    validAccountInput,
    paymentMethod,
    registrationService,
    registrationWorkflow,
    verifyEmail: async () => options.emailVerification || { status: 'safe' },
    getEmailDelivery() {
      if (options.emailUnavailable) return { mailer: null, from: '' }
      return {
        from: 'FitPulse <no-reply@example.test>',
        mailer: {
          async sendMail(message) {
            calls.emailMessages.push(message)
            if (options.emailError) throw Object.assign(new Error('SMTP rejected'), { code: 'ERECIPIENT' })
            return { accepted: [message.to], rejected: [] }
          }
        }
      }
    },
    clientUrl: 'https://fitpulse.example',
    emitEvent(recipient, alert) {
      calls.events.push({ recipient, alert })
      return 'registration-alert'
    },

    // Simulate the existing public-account formatter.
    publicAccount(member) {
      const {
        authUserId,
        authVersion,
        subscriptionId,
        subscriptionCreatedAt,
        planId,
        ...safe
      } = member

      return safe
    }
  }))

  return { app, calls }
}

// Send a real HTTP request to a temporary local test server.
async function postRegistration(app, overrides = {}, path = '/api/admin/members') {
  const server = app.listen(0, '127.0.0.1')

  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve)
      server.once('error', reject)
    })

    const response = await fetch(
      `http://127.0.0.1:${server.address().port}${path}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },

        body: JSON.stringify({
          name: 'Mia Cruz',
          email: 'mia@example.test',
          plan: 'Monthly',
          recordPayment: false,
          enrollmentProof: issueEnrollmentTicket('member_enrollment', {
            actorId: ACTOR_ID, name: 'Mia Cruz', email: 'mia@example.test',
            idType: 'philid', embedding: FACE_TEMPLATE
          }),
          ...overrides
        })
      }
    )

    return {
      status: response.status,
      headers: response.headers,
      body: await response.json()
    }

  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) =>
        error ? reject(error) : resolve()
      )
    )
  }
}

// TEST 1: Successful registration emails credentials without exposing the password in the API response.
test('returns HTTP 201 and emails sign-in details without exposing the temporary password', async () => {
  const { app, calls } = createTestApp()
  const response = await postRegistration(app)

  assert.equal(response.status, 201)
  assert.equal(response.body.temporaryPassword, undefined)
  assert.equal(response.body.credentialEmailSent, true)
  assert.equal(response.body.message, 'Member account created. Sign-in details were emailed to the member.')
  assert.equal(response.headers.get('cache-control'), 'no-store')

  assert.equal(response.body.member.id, MEMBER_ID)
  assert.equal(response.body.member.memberCode, 'FP-TEST1234')
  assert.equal(response.body.member.mustChangePassword, true)
  assert.equal(response.body.member.accountStatus, 'active')
  assert.equal(response.body.member.createdAt, DATE)
  assert.equal(response.body.member.membershipEnd, END_DATE)

  assert.equal(response.body.member.authUserId, undefined)
  assert.equal(response.body.member.subscriptionId, undefined)
  assert.equal(response.body.notificationId, 'registration-alert')
  assert.equal(calls.emailMessages.length, 1)
  assert.equal(calls.emailMessages[0].to, 'mia@example.test')
  assert.equal(calls.emailMessages[0].from, 'FitPulse <no-reply@example.test>')
  assert.match(calls.emailMessages[0].text, new RegExp(TEMP_PASSWORD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.match(calls.emailMessages[0].text, /https:\/\/fitpulse\.example/)
  assert.deepEqual(calls.events, [{
    recipient: { to: 'admins', databaseEvent: true },
    alert: {
      type: 'success',
      title: 'New member created',
      message: 'Mia Cruz joined FitPulse.',
      target: { section: 'Members', memberId: MEMBER_ID }
    }
  }])

  assert.equal(calls.workflowCalls.length, 1)
  assert.equal(calls.workflowCalls[0].actorId, ACTOR_ID)
  assert.equal(calls.workflowCalls[0].prepared.recordPayment, false)
})

test('refuses member creation before account changes when email delivery is unavailable', async () => {
  const { app, calls } = createTestApp({ emailUnavailable: true })
  const response = await postRegistration(app)
  assert.equal(response.status, 503)
  assert.match(response.body.message, /Email delivery is unavailable/)
  assert.equal(calls.databaseLoads, 0)
  assert.equal(calls.workflowCalls.length, 0)
})

test('keeps the created account when SMTP fails and never returns its temporary password', async () => {
  const { app, calls } = createTestApp({ emailError: true })
  const response = await postRegistration(app)
  assert.equal(response.status, 202)
  assert.equal(response.body.credentialEmailSent, false)
  assert.match(response.body.message, /Resend email/)
  assert.equal(response.body.temporaryPassword, undefined)
  assert.equal(calls.workflowCalls.length, 1)
  assert.equal(calls.emailMessages.length, 1)
})

// TEST 2: Registration with GCash payment.
test('sends a GCash payment request to the workflow', async () => {
  const { app, calls } = createTestApp()

  const response = await postRegistration(app, {
    recordPayment: true,
    method: 'gcash'
  })

  assert.equal(response.status, 201)
  assert.equal(calls.workflowCalls.length, 1)

  const prepared = calls.workflowCalls[0].prepared

  assert.equal(prepared.recordPayment, true)
  assert.equal(prepared.method, 'GCash')
  assert.equal(prepared.planRecord.plan_id, 2)
})

// TEST 3: Authentication protection.
test('rejects unauthenticated registration before database access', async () => {
  const { app, calls } = createTestApp({
    authenticated: false
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 401)
  assert.equal(calls.databaseLoads, 0)
  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 4: Authorization protection.
test('rejects staff registration without admin permission', async () => {
  const { app, calls } = createTestApp({
    role: 'staff'
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 403)
  assert.equal(calls.databaseLoads, 0)
  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 5: Required input validation.
test('rejects missing name before loading the database', async () => {
  const { app, calls } = createTestApp()

  const response = await postRegistration(app, {
    name: ''
  })

  assert.equal(response.status, 400)
  assert.equal(calls.databaseLoads, 0)
  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 6: Payment method validation.
test('rejects unsupported recorded payment methods', async () => {
  const { app, calls } = createTestApp()

  const response = await postRegistration(app, {
    recordPayment: true,
    method: 'Card'
  })

  assert.equal(response.status, 400)
  assert.equal(calls.databaseLoads, 0)
  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 7: Membership plan validation.
test('rejects unavailable membership plans', async () => {
  const { app, calls } = createTestApp()

  const response = await postRegistration(app, {
    plan: 'Unknown'
  })

  assert.equal(response.status, 400)
  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 8: Duplicate email in loaded accounts.
test('rejects duplicate emails in loaded accounts', async () => {
  const { app, calls } = createTestApp({
    duplicateLoadedEmail: true
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 409)
  assert.equal(calls.profileLookups, 0)
  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 9: Duplicate email in Supabase.
test('rejects duplicate emails found directly in Supabase', async () => {
  const { app, calls } = createTestApp({
    duplicateProfile: true
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 409)
  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 10: Supabase lookup failure.
test('does not call the workflow if profile lookup fails', async () => {
  const { app, calls } = createTestApp({
    lookupError: true
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 500)

  assert.equal(
    response.body.message,
    'Unable to check the member account.'
  )

  assert.equal(calls.workflowCalls.length, 0)
})

// TEST 11: Confirmed registration conflict.
test('returns HTTP 409 for a confirmed registration conflict', async () => {
  const { app, calls } = createTestApp({
    workflowError: new MemberRegistrationWorkflowError(
      'REGISTRATION_CONFLICT',
      'A member account with conflicting details already exists.',
      { status: 409 }
    )
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 409)
  assert.match(response.body.message, /conflicting details/)
  assert.deepEqual(calls.events, [])
})

// TEST 12: Uncertain registration result.
test('returns HTTP 503 when registration outcome is uncertain', async () => {
  const { app } = createTestApp({
    workflowError: new MemberRegistrationWorkflowError(
      'REGISTRATION_OUTCOME_UNCERTAIN',
      'Registration could not be confirmed. Check the member profile and Auth account before retrying.',
      { status: 503 }
    )
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 503)
  assert.match(response.body.message, /before retrying/)
})

// TEST 13: Unexpected internal error.
test('hides unexpected internal errors from the client', async () => {
  const { app } = createTestApp({
    workflowError: new Error('Secret SQL connection information')
  })

  const response = await postRegistration(app)

  assert.equal(response.status, 500)

  assert.equal(
    response.body.message,
    'Unable to create the member account.'
  )

  assert.doesNotMatch(
    JSON.stringify(response.body),
    /Secret SQL connection information/
  )
})


test('rejects a member creation without server-verified facial enrollment', async () => {
  const { app, calls } = createTestApp()
  const response = await postRegistration(app, { enrollmentProof: '' })
  assert.equal(response.status, 403)
  assert.equal(calls.workflowCalls.length, 0)
  assert.equal(calls.databaseLoads, 0)
})

test('rejects ID/name edits after facial verification', async () => {
  const { app, calls } = createTestApp()
  const response = await postRegistration(app, { name: 'Different Member' })
  assert.equal(response.status, 422)
  assert.equal(response.body.message, 'The entered first and last names changed after ID verification. Restart the ID check so they match the ID.')
  assert.equal(calls.workflowCalls.length, 0)
})

test('step one returns both duplicate name and duplicate email errors inline', async () => {
  const { app } = createTestApp({ duplicateLoadedName: true })
  const response = await postRegistration(app, { email: 'other@example.test' }, '/api/admin/members/email-check')
  assert.equal(response.status, 409)
  assert.match(response.body.fields.lastName, /full name/)
  assert.match(response.body.fields.email, /email/)
})

test('step one blocks a fake inbox rejected by Reacher', async () => {
  const { app, calls } = createTestApp({ emailVerification: { status: 'invalid', message: 'This inbox cannot receive mail.' } })
  const response = await postRegistration(app, {}, '/api/admin/members/email-check')
  assert.equal(response.status, 422)
  assert.equal(response.body.field, 'email')
  assert.equal(calls.workflowCalls.length, 0)
})

test('uncertain inboxes require explicit admin acceptance before creation', async () => {
  const { app, calls } = createTestApp({ emailVerification: { status: 'warning', message: 'Reacher timed out.' } })
  const check = await postRegistration(app, {}, '/api/admin/members/email-check')
  assert.equal(check.status, 200)
  assert.equal(check.body.status, 'warning')
  assert.equal(typeof check.body.verificationTicket, 'string')
  const blocked = await postRegistration(app, { verificationTicket: check.body.verificationTicket })
  assert.equal(blocked.status, 409)
  const accepted = await postRegistration(app, { verificationTicket: check.body.verificationTicket, emailWarningAccepted: true })
  assert.equal(accepted.status, 201)
  assert.equal(calls.workflowCalls.length, 1)
})

test('registration rejects a duplicate normalized name even when step one is bypassed', async () => {
  const { app, calls } = createTestApp({ duplicateLoadedName: true })
  const response = await postRegistration(app)
  assert.equal(response.status, 409)
  assert.equal(response.body.field, 'lastName')
  assert.equal(calls.workflowCalls.length, 0)
})

test('resend emails replacement credentials for the saved member without creating another member', async () => {
  const { app, calls } = createTestApp()
  const response = await postRegistration(app, {}, `/api/admin/members/${MEMBER_ID}/resend-email`)
  assert.equal(response.status, 200)
  assert.equal(response.body.credentialEmailSent, true)
  assert.equal(calls.workflowCalls.length, 0)
  assert.equal(calls.passwordUpdates.length, 1)
  assert.equal(calls.emailMessages.length, 1)
  assert.match(calls.emailMessages[0].text, /Monthly/)
})

test('resend failure never returns a done response', async () => {
  const { app } = createTestApp({ emailError: true })
  const response = await postRegistration(app, {}, `/api/admin/members/${MEMBER_ID}/resend-email`)
  assert.equal(response.status, 503)
  assert.notEqual(response.body.credentialEmailSent, true)
})

test('resend refuses completed credentials before updating Auth', async () => {
  const { app, calls } = createTestApp({ deliveryAlreadyComplete: true })
  const response = await postRegistration(app, {}, `/api/admin/members/${MEMBER_ID}/resend-email`)
  assert.equal(response.status, 409)
  assert.equal(calls.passwordUpdates.length, 0)
  assert.equal(calls.emailMessages.length, 0)
})
