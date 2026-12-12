import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

async function fixture({ authError, complete = true } = {}) {
  const module = await import('./passwordResetLinks.js').catch(() => ({}))
  assert.equal(typeof module.createPasswordResetService, 'function', 'Password reset service must be implemented')
  let row
  let now = 1_800_000_000_000
  const emails = []
  const passwords = []
  const supabase = {
    from: () => ({ select() { return this }, ilike() { return this },
      maybeSingle: async () => ({ data: { id: 'member', auth_user_id: 'auth', name: 'Mia', email: 'mia@example.test', status: 'active' } }) }),
    async rpc(name, args) {
      if (name === 'issue_fitpulse_password_reset') {
        row = { hash: args.p_token_hash, expires_at: new Date(now + 300_000).toISOString(), consumed: false }
        return { data: row.expires_at }
      }
      if (name === 'read_fitpulse_password_reset') return { data: row && row.hash === args.p_token_hash && !row.consumed && Date.parse(row.expires_at) > now
        ? { expiresAt: row.expires_at, serverNow: new Date(now).toISOString() } : null }
      if (name === 'consume_fitpulse_password_reset') {
        if (!row || row.hash !== args.p_token_hash || row.consumed || Date.parse(row.expires_at) <= now) return { data: null }
        row.consumed = true
        return { data: { id: 'member', auth_user_id: 'auth' } }
      }
      if (name === 'complete_fitpulse_password_reset') return { data: complete }
      if (name === 'abort_fitpulse_password_reset') { row.aborted = true; return { data: true } }
      throw new Error(`Unexpected RPC ${name}`)
    },
    auth: { admin: { updateUserById: async (id, input) => { passwords.push([id, input.password]); return { error: authError } } } }
  }
  const service = module.createPasswordResetService({ supabase, clientUrl: 'https://fitpulse.example/gym',
    getEmailDelivery: () => ({ from: 'gym@example.test', mailer: { sendMail: async email => {
      emails.push(email); return { accepted: [email.to] }
    } } }) })
  await service.forgotPassword({ email: 'mia@example.test' })
  const link = new URL(emails[0].text.match(/Reset password: (\S+)/)[1])
  const token = new URLSearchParams(link.hash.slice(1)).get('reset_token')
  return { service, link, token, emails, passwords, row, advance: ms => { now += ms } }
}

test('reset link uses the configured path and stores only its hash', async () => {
  const { link, token, row, service } = await fixture()
  assert.equal(link.origin, 'https://fitpulse.example')
  assert.equal(link.pathname, '/gym/')
  assert.equal(link.searchParams.get('route'), 'reset-password')
  assert.equal(row.hash, createHash('sha256').update(token).digest('hex'))
  const status = await service.inspect({ code: token })
  assert.equal(Date.parse(status.expiresAt) - Date.parse(status.serverNow), 300_000)
})

test('reset email tells members their single-use link expires in five minutes', async () => {
  const { emails } = await fixture()
  for (const content of [emails[0].text, emails[0].html]) {
    assert.match(content, /5 minutes/)
    assert.match(content, /only be used once/)
  }
})

test('valid reset changes Auth password once and rejects replay', async () => {
  const { service, token, passwords } = await fixture()
  const input = { code: token, password: 'NewPassword!123', confirmPassword: 'NewPassword!123' }
  await service.resetPassword(input)
  assert.deepEqual(passwords, [['auth', input.password]])
  await assert.rejects(service.resetPassword(input), { status: 401 })
})

test('a reset remains valid just before five minutes and expires at the deadline', async () => {
  const { service, token, advance, passwords } = await fixture()
  advance(299_999)
  await service.inspect({ code: token })
  advance(1)
  await assert.rejects(service.inspect({ code: token }), { status: 401 })
  await assert.rejects(service.resetPassword({ code: token, password: 'NewPassword!123', confirmPassword: 'NewPassword!123' }), { status: 401 })
  assert.equal(passwords.length, 0)
})

test('mismatch and ordinary login tokens cannot change passwords', async () => {
  const { service, token, passwords } = await fixture()
  await assert.rejects(service.resetPassword({ code: token, password: 'NewPassword!123', confirmPassword: 'Different!123' }), { status: 400 })
  await assert.rejects(service.resetPassword({ code: 'ordinary-login-token', password: 'NewPassword!123', confirmPassword: 'NewPassword!123' }), { status: 401 })
  assert.equal(passwords.length, 0)
})

test('a confirmed Auth rejection releases its reset operation', async () => {
  const { service, token, row } = await fixture({ authError: { status: 422, code: 'weak_password' } })
  await assert.rejects(service.resetPassword({ code: token, password: 'NewPassword!123', confirmPassword: 'NewPassword!123' }), { status: 400 })
  assert.equal(row.aborted, true)
})

test('failed finalization cannot report a successful reset', async () => {
  const { service, token } = await fixture({ complete: false })
  await assert.rejects(service.resetPassword({ code: token, password: 'NewPassword!123', confirmPassword: 'NewPassword!123' }), { status: 503 })
})
