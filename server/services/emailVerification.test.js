import test from 'node:test'
import assert from 'node:assert/strict'

async function checker(options) {
  const module = await import('./emailVerification.js').catch(() => ({}))
  assert.equal(typeof module.checkMemberEmail, 'function', 'Reacher check must be implemented')
  return module.checkMemberEmail('mia@example.test', { url: 'http://reacher:8080', ...options })
}

for (const [result, expected] of [['safe', 'safe'], ['invalid', 'invalid'], ['risky', 'warning'], ['unknown', 'warning']]) {
  test(`Reacher ${result} maps to ${expected}`, async () => {
    const response = await checker({ fetchImplementation: async (url, options) => {
      assert.equal(url, 'http://reacher:8080/v0/check_email')
      assert.deepEqual(JSON.parse(options.body), { to_email: 'mia@example.test' })
      return { ok: true, json: async () => ({ is_reachable: result }) }
    } })
    assert.equal(response.status, expected)
  })
}

test('catch-all never passes as safe', async () => {
  const result = await checker({ fetchImplementation: async () => ({
    ok: true, json: async () => ({ is_reachable: 'safe', smtp: { is_catch_all: true } })
  }) })
  assert.equal(result.status, 'warning')
})

test('unreachable and timed-out Reacher produce actionable warnings', async () => {
  for (const name of ['TypeError', 'TimeoutError']) {
    const result = await checker({ fetchImplementation: async () => { throw Object.assign(new Error('offline'), { name }) } })
    assert.equal(result.status, 'warning')
    assert.match(result.message, /Reacher|timed out/)
  }
})

test('Reacher request gets a timeout signal and never exposes credentials', async () => {
  const result = await checker({ timeoutMs: 10, secret: 'private-secret', fetchImplementation: async (_url, options) => {
    assert.equal(options.headers['x-reacher-secret'], 'private-secret')
    assert.ok(options.signal instanceof AbortSignal)
    await new Promise(resolve => setTimeout(resolve, 20))
    options.signal.throwIfAborted()
  } })
  assert.equal(result.status, 'warning')
  assert.doesNotMatch(JSON.stringify(result), /private-secret/)
})
