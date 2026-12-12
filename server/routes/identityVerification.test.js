import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { identityVerificationRoutes } from './identityVerification.js'
import { issueProof, readProof } from '../services/identityProof.js'
import { acceptMemberTermsHandler } from './passwordLogin.js'
import { createSessionAuth } from '../middleware/sessionAuth.js'
import { BiometricError } from '../services/biometricEngine.js'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'

const secret = 'test-only-secret-with-good-entropy'
const actorId = 'admin-test'
const memberId = 'member-test'
const image = 'data:image/jpeg;base64,' + Buffer.from('test image bytes').toString('base64')
const embedding = Array.from({ length: 128 }, (_, n) => n === 0 ? 1 : 0)
const frames = { right: image, left: image, front: image }
const motion = { right: { neutral: image, turned: image }, left: { neutral: image, turned: image } }

function setup({ faceTemplate = embedding, role = 'admin', memberRole = 'user', memberStatus = 'active', termsVersion = MEMBER_TERMS_VERSION, unknown = false, engineError = false, engineWait = null, authVersion = 0, verificationSaveError = null, idTypeResponse } = {}) {
  const app = express()
  app.use(express.json({ limit: '1mb' }))
  const called = []
  const persisted = []
  const dependencies = {
    jwtSecret: secret,
    authenticate(req, res, next) { req.user = { id: actorId, role }; next() },
    requireRole: (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'Forbidden' }),
    rateLimit: createSessionAuth({ jwtSecret: secret }).rateLimit,
    loadAccount: async id => id === memberId ? { id, email: 'member@example.test', role: memberRole, status: memberStatus, authVersion } : null,
    createSession: () => ({ user: { id: memberId }, token: 'session-token' }),
    supabase: { from: table => {
      if (table === 'users') return {
        select: () => ({
          matched: false,
          eq(column, value) {
            if (column === 'email') this.matched = !unknown && value === 'member@example.test'
            if (column === 'id') this.matched = value === memberId
            return this
          },
          async maybeSingle() { return { data: this.matched ? { id: memberId, member_terms_version: termsVersion } : null } }
        }),
        update(fields) {
          persisted.push(fields)
          return {
            eq() { return this },
            select() { return { maybeSingle: async () => ({ data: verificationSaveError ? null : { id: memberId, member_terms_version: termsVersion }, error: verificationSaveError }) } }
          }
        }
      }
      assert.equal(table, 'fitpulse_face_templates')
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: faceTemplate ? { embedding: faceTemplate } : null, error: null }) }) }) }
    } },
    async engine(input) {
      called.push(input)
      if (engineWait) await engineWait
      if (engineError) throw new BiometricError('The face does not match the registered member.', 'FACE_MISMATCH')
      return { ok: true, embedding, idType: idTypeResponse ?? input.idType }
    }
  }
  app.use('/api', identityVerificationRoutes(dependencies))
  app.post('/api/auth/member-terms', acceptMemberTermsHandler(dependencies))
  app.use((_req, res) => res.status(404).json({ message: 'Route not found' }))
  return { app, called, persisted }
}

async function post(app, endpoint, body) {
  const server = app.listen(0, '127.0.0.1')
  try {
    await new Promise(resolve => server.once('listening', resolve))
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${endpoint}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
    return { status: response.status, data: await response.json() }
  } finally { await new Promise(resolve => server.close(resolve)) }
}

test('ID scan requires explicit member consent before opening the engine', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', image })
  assert.equal(result.status, 400)
  assert.equal(called.length, 0)
})

test('ID and facial scans issue verified enrollment proof tied to member details', async () => {
  const { app, called } = setup()
  const first = await post(app, '/admin/identity/verify-id', { name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, image, backImage: 'data:image/jpeg;base64,' + Buffer.from('different back image bytes').toString('base64') })
  assert.equal(first.status, 200)
  assert.deepEqual(first.data.details, { name: 'Mia Cruz', idType: 'philid', nameMatched: true })
  assert.match(first.data.message, /Every entered name part matches the ID/)
  const second = await post(app, '/admin/identity/verify-face', { ticket: first.data.ticket, frames, motion })
  assert.equal(second.status, 200)
  assert.equal(called.length, 2)
  assert.ok(called[0].backImage, 'Card ID verification forwards the separately captured back')
  assert.ok(second.data.enrollmentProof)
  assert.equal(second.data.enrollmentProof.split('.').length, 1, 'Enrollment evidence must be an opaque ticket, never a readable JWT')
})

test('ID verification does not issue a ticket when the returned ID type differs from the selected type', async () => {
  const { app, called } = setup({ idTypeResponse: 'passport' })
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true,
    image, backImage: 'data:image/jpeg;base64,' + Buffer.from('different back image bytes').toString('base64')
  })
  assert.equal(result.status, 422)
  assert.equal(result.data.code, 'ID_DETAILS_MISMATCH')
  assert.equal(result.data.ticket, undefined)
  assert.equal(called.length, 1)
})

test('member face-login challenge is required for a session, not a caller-supplied flag', async () => {
  const { app, called, persisted } = setup()
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const noFrames = await post(app, '/auth/face-login', { challenge, frames: {} })
  assert.equal(noFrames.status, 400)
  assert.equal(called.length, 0)
  const valid = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(valid.status, 200)
  assert.equal(valid.data.token, 'session-token')
  assert.equal(persisted.length, 1)
  assert.ok(Number.isFinite(Date.parse(persisted[0].face_verified_at)))
  assert.equal(called.length, 1)
  const replay = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(replay.status, 403)
})

test('face login does not create a session if the verification timestamp cannot be saved', async () => {
  const { app, called } = setup({ verificationSaveError: { code: 'DB_DOWN' } })
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(result.status, 503)
  assert.equal(result.data.code, 'FACE_VERIFICATION_SAVE_FAILED')
  assert.equal(result.data.token, undefined)
  assert.equal(called.length, 1)
})

test('face login preserves compatibility with a missing timestamp column', async () => {
  const { app } = setup({ verificationSaveError: { code: '42703', message: 'column users.face_verified_at does not exist' } })
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(result.status, 200)
  assert.equal(result.data.token, 'session-token')
})

test('optional face login starts with email alone and exposes no session or face template', async () => {
  const { app, called, persisted } = setup()
  const start = await post(app, '/auth/face-login/start', { email: ' MEMBER@example.test ' })
  assert.equal(start.status, 200)
  assert.equal(start.data.token, undefined)
  assert.equal(start.data.embedding, undefined)
  assert.equal(start.data.termsTicket, undefined)
  assert.equal(persisted.length, 0)
  assert.equal(called.length, 0)
  const proof = readProof(start.data.challenge, 'face_login', secret)
  assert.equal(proof.memberId, memberId)
  assert.equal(proof.embedding, undefined)
  assert.equal(proof.exp - proof.iat, 180)
  const complete = await post(app, '/auth/face-login', { challenge: start.data.challenge, frames, motion })
  assert.equal(complete.status, 200)
  assert.equal(complete.data.token, 'session-token')
  assert.ok(persisted[0].face_verified_at)
})

test('unknown, inactive, admin and unenrolled accounts cannot start face login', async () => {
  for (const options of [{ unknown: true }, { memberStatus: 'inactive' }, { memberRole: 'admin' }, { faceTemplate: null }, { faceTemplate: [1] }]) {
    const { app, called } = setup(options)
    const result = await post(app, '/auth/face-login/start', { email: 'member@example.test' })
    assert.equal(result.status, 403)
    assert.equal(result.data.challenge, undefined)
    assert.equal(result.data.token, undefined)
    assert.match(result.data.message, /password.*Forgot Password/i)
    assert.equal(called.length, 0)
  }
})

test('optional face login validates email before querying the database', async () => {
  const { app } = setup()
  for (const email of [null, {}, 'invalid', 'a'.repeat(255) + '@test.com']) {
    const result = await post(app, '/auth/face-login/start', { email })
    assert.equal(result.status, 400)
    assert.equal(result.data.challenge, undefined)
  }
})

test('members can start face login repeatedly without an attempt quota', async () => {
  const { app } = setup()
  for (let index = 0; index < 30; index++)
    assert.equal((await post(app, '/auth/face-login/start', { email: 'member@example.test' })).status, 200)
})

test('face preview continues beyond the previous request quota', async () => {
  const { app, called } = setup()
  const first = await post(app, '/auth/face-login/start', { email: 'member@example.test' })
  const second = await post(app, '/auth/face-login/start', { email: 'member@example.test' })
  for (let index = 0; index < 405; index++) {
    const preview = await post(app, '/auth/face-guidance', { challenge: first.data.challenge, image })
    assert.equal(preview.status, 200)
  }
  const continued = await post(app, '/auth/face-guidance', { challenge: second.data.challenge, image })
  assert.equal(continued.status, 200)
  assert.equal(called.length, 406)
})

test('failed face matching issues neither a session nor a terms ticket', async () => {
  const { app, persisted } = setup({ engineError: true, termsVersion: 'old' })
  const start = await post(app, '/auth/face-login/start', { email: 'member@example.test' })
  assert.equal(start.status, 200)
  for (let index = 0; index < 30; index++) {
    const result = await post(app, '/auth/face-login', { challenge: start.data.challenge, frames, motion })
    assert.equal(result.status, 422)
    assert.equal(result.data.code, 'FACE_MISMATCH')
    assert.equal(result.data.token, undefined)
    assert.equal(result.data.termsTicket, undefined)
  }
  assert.equal(persisted.length, 0)
})

test('face workers limit simultaneous jobs without locking out later attempts', async () => {
  let release
  const engineWait = new Promise(resolve => { release = resolve })
  const { app, called } = setup({ engineWait })
  const start = await post(app, '/auth/face-login/start', { email: 'member@example.test' })
  const body = { challenge: start.data.challenge, image }
  const inFlight = Promise.all([
    post(app, '/auth/face-guidance', body),
    post(app, '/auth/face-guidance', body)
  ])
  try {
    for (let index = 0; called.length < 2 && index < 100; index++)
      await new Promise(resolve => setTimeout(resolve, 5))
    assert.equal(called.length, 2)
    let capacityTimer
    const busy = await Promise.race([
      post(app, '/auth/face-guidance', body),
      new Promise((_resolve, reject) => {
        capacityTimer = setTimeout(() => reject(new Error('A third worker ran instead of reporting capacity.')), 500)
      })
    ]).finally(() => clearTimeout(capacityTimer))
    assert.equal(busy.status, 503)
    assert.equal(busy.data.code, 'BIOMETRIC_BUSY')
    assert.equal(called.length, 2)
  } finally {
    release()
    await inFlight
  }
  assert.equal((await post(app, '/auth/face-guidance', body)).status, 200)
})

test('face authentication precedes terms acceptance when member terms are outdated', async () => {
  const { app, persisted } = setup({ termsVersion: 'old' })
  const start = await post(app, '/auth/face-login/start', { email: 'member@example.test' })
  assert.equal(start.status, 200)
  const verified = await post(app, '/auth/face-login', { challenge: start.data.challenge, frames, motion })
  assert.equal(verified.status, 200)
  assert.equal(verified.data.token, undefined)
  assert.equal(verified.data.requiresTerms, true)
  assert.ok(verified.data.termsTicket)
  assert.ok(persisted[0].face_verified_at)
  const accepted = await post(app, '/auth/member-terms', { termsTicket: verified.data.termsTicket, accepted: true, version: MEMBER_TERMS_VERSION })
  assert.equal(accepted.status, 200)
  assert.equal(accepted.data.session.token, 'session-token')
  assert.equal(accepted.data.challenge, undefined)
  const replay = await post(app, '/auth/member-terms', { termsTicket: verified.data.termsTicket, accepted: true, version: MEMBER_TERMS_VERSION })
  assert.equal(replay.status, 403)
})

test('face login rejects a challenge with an outdated account version', async () => {
  const { app, called } = setup({ authVersion: 1 })
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(result.status, 403)
  assert.equal(called.length, 0)
  assert.equal(result.data.token, undefined)
})

test('face login refuses accounts without an enrolled template', async () => {
  const { app, called } = setup({ faceTemplate: null })
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-login', { challenge, frames, motion })
  assert.equal(result.status, 503)
  assert.equal(called.length, 0)
})

test('card ID verification requires an explicitly captured back-side image', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, image
  })
  assert.equal(result.status, 400)
  assert.equal(result.data.code, 'INVALID_IMAGE')
  assert.equal(called.length, 0, 'Biometrics must not run without the second capture')
})

test('passport accepts its photo page without an ID-card back', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'passport', consent: true, image
  })
  assert.equal(result.status, 200)
  assert.equal(called.length, 1)
  assert.equal(called[0].backImage, undefined)
})

test('live preview requires authenticated admin and only supplies transient guidance', async () => {
  const { app, called } = setup()
  const response = await post(app, '/admin/identity/id-guidance', { image })
  assert.equal(response.status, 200)
  assert.equal(called[0].task, 'id-guidance')
  assert.equal(called[0].image, image)
})

test('facial login rejects static three-photo submission without motion evidence', async () => {
  const { app, called } = setup()
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const response = await post(app, '/auth/face-login', { challenge, frames })
  assert.equal(response.status, 400)
  assert.equal(response.data.code, 'MOTION_REQUIRED')
  assert.equal(called.length, 0)
})

test('face preview requires signed login challenge before calling the model', async () => {
  const { app, called } = setup()
  const blocked = await post(app, '/auth/face-guidance', { image, challenge: 'fake' })
  assert.equal(blocked.status, 403)
  assert.equal(called.length, 0)
  const challenge = issueProof({ purpose: 'face_login', memberId, authVersion: 0, termsVersion: MEMBER_TERMS_VERSION }, secret)
  const result = await post(app, '/auth/face-guidance', { image, challenge })
  assert.equal(result.status, 200)
  assert.equal(called[0].task, 'face-guidance')
})

test('a single PDF document is accepted without a separate back image', async () => {
  const { app, called } = setup()
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7\nmock PDF').toString('base64')
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, document: pdf
  })
  assert.equal(result.status, 200)
  assert.equal(called[0].document, pdf)
  assert.equal(called[0].backImage, undefined)
  assert.equal(called[0].image, undefined)
})

test('PDF uploads reject non-PDF data and do not reach biometrics', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, document: image
  })
  assert.equal(result.status, 400)
  assert.equal(result.data.code, 'INVALID_PDF')
  assert.equal(called.length, 0)
})

test('uploaded image IDs still require both front and back', async () => {
  const { app, called } = setup()
  const result = await post(app, '/admin/identity/verify-id', {
    name: 'Mia Cruz', email: 'mia@example.test', idType: 'philid', consent: true, image
  })
  assert.equal(result.status, 400)
  assert.equal(called.length, 0)
})
