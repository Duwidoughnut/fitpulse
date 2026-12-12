import test from 'node:test'
import assert from 'node:assert/strict'
import { startRockyMembershipAlerts } from './rockyMembershipAlerts.js'

test('the background worker saves due expiry alerts without an open page and retries after failure', async () => {
  let calls = 0
  let retry
  let finish
  let fail = true
  let completed = new Promise(resolve => { finish = resolve })
  const stop = startRockyMembershipAlerts({
    supabase: { rpc: async name => {
      assert.equal(name, 'publish_fitpulse_expired_memberships')
      calls += 1
      return { error: fail ? { code: 'PGRST202' } : null }
    } },
    loadDatabase: async () => ({ accounts: [], settings: {} }),
    emitEvent: async () => assert.fail('The database must own expiry deduplication.'),
    logger: { error() {} },
    setTimer(callback, delay) { assert.equal(delay, 60000); retry = callback; finish(); return 1 },
    clearTimer() {}
  })
  await completed
  assert.equal(calls, 1)
  fail = false
  completed = new Promise(resolve => { finish = resolve })
  await retry()
  await completed
  assert.equal(calls, 2)
  stop()
})
