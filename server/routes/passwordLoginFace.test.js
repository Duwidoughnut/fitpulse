import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { passwordLoginHandler } from './passwordLogin.js'
import { MEMBER_TERMS_VERSION } from '../../shared/memberTerms.js'

test('five wrong passwords block sign-in for one minute from the fifth failure', async (t) => {
  let now = 1_800_000_000_000
  let passwordChecks = 0
  t.mock.method(Date, 'now', () => now)
  const handler = passwordLoginHandler({
    createAuthClient: () => ({ auth: { signInWithPassword: async () => {
      passwordChecks += 1
      return { data: { user: null }, error: { code: 'invalid_credentials' } }
    } } })
  })
  const attempt = async () => {
    const response = {
      headers: {}, statusCode: 200,
      set(name, value) { this.headers[name] = value; return this },
      status(code) { this.statusCode = code; return this },
      json(body) { this.body = body; return this }
    }
    await handler({ ip: '127.0.0.1', body: { email: 'member@example.test', password: 'wrong-password' } }, response)
    return response
  }
  for (let index = 1; index <= 4; index += 1) {
    const response = await attempt()
    assert.equal(response.statusCode, 401)
    assert.equal(response.body.remainingAttempts, 5 - index)
  }
  now += 1000
  const locked = await attempt()
  assert.equal(locked.statusCode, 429)
  assert.equal(locked.body.code, 'LOGIN_LOCKED')
  assert.equal(locked.body.retryAfterSeconds, 60)
  assert.equal(locked.headers['Retry-After'], '60')
  now += 59_999
  assert.equal((await attempt()).statusCode, 429)
  assert.equal(passwordChecks, 5)
  now += 1
  const retried = await attempt()
  assert.equal(retried.statusCode, 401)
  assert.equal(retried.body.remainingAttempts, 4)
  assert.equal(passwordChecks, 6)
})

const fakeAccount = {
  id: 'member-123', role: 'user', status: 'active', authVersion: 0,
  email: 'member@example.test', authUserId: 'auth-1', joined: '2026-12-01T00:00:00Z'
}
function fakeSupabase({ faceVerifiedAt = null, missingTimestampColumn = false, termsVersion = MEMBER_TERMS_VERSION, role = 'member' } = {}) {
  return { from(table) {
    if (table === 'users') return { select: columns => ({ eq: () => ({ maybeSingle: async () => {
      if (missingTimestampColumn && columns.includes('face_verified_at'))
        return { data: null, error: { code: '42703', message: 'column users.face_verified_at does not exist' } }
      return { data: { id: 'member-123', auth_user_id: 'auth-1', role_id: 'role-member', status: 'active', member_terms_version: termsVersion, face_verified_at: faceVerifiedAt } }
    } }) }) }
    if (table === 'roles') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role_name: role } }) }) }) }
    throw new Error(`Unexpected table ${table}`)
  } }
}
async function login({ faceVerifiedAt = null, missingTimestampColumn = false, termsVersion = MEMBER_TERMS_VERSION, role = 'member', authError = null, readPasswordState } = {}) {
  const app = express()
  app.use(express.json())
  app.post('/api/auth/login', passwordLoginHandler({
    createAuthClient: () => ({ auth: { signInWithPassword: async () => authError
      ? ({ data: { user: null }, error: authError })
      : ({ data: { user: { id: 'auth-1' } } }) } }),
    supabase: fakeSupabase({ faceVerifiedAt, missingTimestampColumn, termsVersion, role }),
    loadAccount: async () => ({ ...fakeAccount, role: role === 'member' ? 'user' : role }),
    createSession: account => ({ token: 'session-token', user: { role: account.role } }),
    readPasswordState
  }))
  const server = app.listen(0, '127.0.0.1')
  try {
    await new Promise(resolve => server.once('listening', resolve))
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'member@example.test', password: 'correct-password' })
    })
    return { status: response.status, data: await response.json() }
  } finally { await new Promise(resolve => server.close(resolve)) }
}

test('member password login returns a session without querying face enrollment', async () => {
  const result = await login()
  assert.equal(result.status, 200)
  assert.equal(result.data.requiresFace, undefined)
  assert.equal(result.data.challenge, undefined)
  assert.equal(result.data.token, 'session-token')
})

test('wrong password returns a clear 401 without creating a face challenge or session', async () => {
  const result = await login({ authError: { code: 'invalid_credentials' } })
  assert.equal(result.status, 401)
  assert.equal(result.data.code, 'INVALID_CREDENTIALS')
  assert.match(result.data.message, /Invalid email or password/)
  assert.equal(result.data.token, undefined)
  assert.equal(result.data.challenge, undefined)
})

test('password login ignores recent, old, missing, invalid and future face timestamps', async () => {
  for (const faceVerifiedAt of [new Date().toISOString(), '2020-01-01T00:00:00Z', null, 'invalid', '2099-01-01T00:00:00Z']) {
    const result = await login({ faceVerifiedAt })
    assert.equal(result.status, 200)
    assert.equal(result.data.token, 'session-token')
    assert.equal(result.data.challenge, undefined)
  }
})

test('password login does not depend on the face timestamp column', async () => {
  const result = await login({ missingTimestampColumn: true })
  assert.equal(result.status, 200)
  assert.equal(result.data.token, 'session-token')
  assert.equal(result.data.challenge, undefined)
})

test('members still accept current terms after password authentication', async () => {
  const result = await login({ termsVersion: 'outdated' })
  assert.equal(result.status, 200)
  assert.equal(result.data.requiresTerms, true)
  assert.ok(result.data.termsTicket)
  assert.equal(result.data.token, undefined)
  assert.equal(result.data.challenge, undefined)
})

test('admin password login returns an admin session without member terms or face checks', async () => {
  const result = await login({ role: 'admin', termsVersion: null })
  assert.equal(result.status, 200)
  assert.equal(result.data.user.role, 'admin')
  assert.equal(result.data.token, 'session-token')
  assert.equal(result.data.requiresTerms, undefined)
  assert.equal(result.data.challenge, undefined)
})

test('password operations block login until they complete', async () => {
  const result = await login({ readPasswordState: async () => ({ id: fakeAccount.id, authVersion: 0, busy: true }) })
  assert.equal(result.status, 409)
  assert.equal(result.data.token, undefined)
  assert.match(result.data.message, /update is in progress/)
})

test('password version changes during authentication cannot create a session', async () => {
  const result = await login({ readPasswordState: async () => ({ id: fakeAccount.id, authVersion: -1, busy: false }) })
  assert.equal(result.status, 409)
  assert.equal(result.data.token, undefined)
  assert.match(result.data.message, /changed during sign-in/)
})
