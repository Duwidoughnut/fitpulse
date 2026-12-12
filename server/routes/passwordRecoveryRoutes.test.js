import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import express from 'express'
import { registerPasswordRecoveryRoutes } from './passwordRecoveryRoutes.js'

async function fixture(t, { rejectEmail = false } = {}) {
  const profile = {
    id: 'admin-profile', auth_user_id: 'admin-auth', role: 'admin',
    name: 'Test Admin', email: 'admin@example.test', status: 'active'
  }
  const messages = []
  const passwordUpdates = []
  let reset
  let matchedEmail
  const supabase = {
    from(table) {
      assert.equal(table, 'users')
      return {
        select() { return this },
        ilike(_column, email) { matchedEmail = email; return this },
        async maybeSingle() { return { data: matchedEmail === profile.email ? profile : null } }
      }
    },
    async rpc(name, input) {
      if (name === 'issue_fitpulse_password_reset') {
        assert.equal(input.p_user_id, profile.id)
        reset = { hash: input.p_token_hash, expiresAt: new Date(Date.now() + 300_000).toISOString() }
        return { data: reset.expiresAt }
      }
      if (name === 'read_fitpulse_password_reset') {
        return { data: reset?.hash === input.p_token_hash
          ? { expiresAt: reset.expiresAt, serverNow: new Date().toISOString() } : null }
      }
      if (name === 'consume_fitpulse_password_reset') {
        if (reset?.hash !== input.p_token_hash || reset.used) return { data: null }
        reset.used = true
        return { data: profile }
      }
      assert.equal(name, 'complete_fitpulse_password_reset')
      return { data: true }
    },
    auth: { admin: { async updateUserById(id, attributes) {
      passwordUpdates.push({ id, ...attributes })
      return { data: { user: { id } } }
    } } }
  }
  const app = express()
  app.use(express.json())
  registerPasswordRecoveryRoutes(app, {
    supabase, clientUrl: 'http://localhost:5173',
    rateLimit: () => (_req, _res, next) => next(),
    getEmailDelivery: () => ({ from: 'FitPulse <mail@example.test>', mailer: {
      async sendMail(message) {
        messages.push(message)
        return { accepted: rejectEmail ? [] : [message.to], rejected: rejectEmail ? [message.to] : [] }
      }
    } })
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  })
  const post = async (route, body) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    })
    return { status: response.status, body: await response.json() }
  }
  return { post, messages, passwordUpdates, getReset: () => reset }
}

test('admin forgot-password emails a link that the reset routes accept exactly once', async t => {
  const { post, messages, passwordUpdates, getReset } = await fixture(t)
  const requested = await post('forgot-password', { email: ' ADMIN@EXAMPLE.TEST ' })
  assert.equal(requested.status, 200)
  assert.equal(messages.length, 1)
  assert.equal(messages[0].to, 'admin@example.test')
  const link = new URL(messages[0].text.match(/Reset password: (\S+)/)[1])
  assert.equal(link.origin, 'http://localhost:5173')
  assert.equal(link.searchParams.get('route'), 'reset-password')
  const code = new URLSearchParams(link.hash.slice(1)).get('reset_token')
  assert.equal(getReset().hash, createHash('sha256').update(code).digest('hex'))
  assert.ok(!JSON.stringify(requested.body).includes(code), 'Recovery tokens belong only in the email.')
  assert.equal((await post('reset-password/session', { code })).status, 200)
  const input = { code, password: 'AdminReset!1234', confirmPassword: 'AdminReset!1234' }
  assert.equal((await post('reset-password', input)).status, 200)
  assert.deepEqual(passwordUpdates, [{ id: 'admin-auth', password: input.password }])
  assert.equal((await post('reset-password', input)).status, 401)
  assert.equal(passwordUpdates.length, 1)
})

test('unknown accounts get the same response without generating or emailing a reset token', async t => {
  const { post, messages, getReset } = await fixture(t)
  const unknown = await post('forgot-password', { email: 'unknown@example.test' })
  assert.equal(messages.length, 0)
  assert.equal(getReset(), undefined)
  const known = await post('forgot-password', { email: 'admin@example.test' })
  assert.deepEqual(unknown, known)
})

test('an SMTP recipient rejection cannot report that the admin reset email succeeded', async t => {
  t.mock.method(console, 'error', () => {})
  const { post } = await fixture(t, { rejectEmail: true })
  const response = await post('forgot-password', { email: 'admin@example.test' })
  assert.equal(response.status, 500)
  assert.equal(response.body.message, 'Unable to process your request. Please try again.')
})
