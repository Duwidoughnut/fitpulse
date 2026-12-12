import test from 'node:test'
import assert from 'node:assert/strict'

test('a conflicting password operation cannot reach Auth', async () => {
  const module = await import('./guardedPasswordUpdate.js').catch(() => ({}))
  assert.equal(typeof module.updatePasswordGuarded, 'function')
  let changed = false
  await assert.rejects(module.updatePasswordGuarded({ supabase: {
    rpc: async () => ({ data: false }),
    auth: { admin: { updateUserById: async () => { changed = true } } }
  }, authUserId: 'auth', attributes: { password: 'NewPassword!123' } }), { status: 409 })
  assert.equal(changed, false)
})

test('uncertain Auth requests retain their guard rather than allow a late password overwrite', async () => {
  const { updatePasswordGuarded } = await import('./guardedPasswordUpdate.js')
  const calls = []
  await assert.rejects(updatePasswordGuarded({ supabase: {
    rpc: async name => { calls.push(name); return { data: true } },
    auth: { admin: { updateUserById: async () => { throw new TypeError('Network lost') } } }
  }, authUserId: 'auth', attributes: { password: 'NewPassword!123' } }), { code: 'PASSWORD_OUTCOME_UNCERTAIN' })
  assert.deepEqual(calls, ['begin_fitpulse_password_change'])
})
