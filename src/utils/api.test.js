import test from 'node:test'
import assert from 'node:assert/strict'
import { apiResponse } from './api.js'

test('reports a clear network error when Wi-Fi or the API connection is lost', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
  try {
    await assert.rejects(apiResponse('/me'), error => {
      assert.equal(error.kind, 'network')
      assert.equal(error.message, 'Could not reach the FitPulse server. Is it running?')
      assert.ok(error.cause instanceof TypeError)
      return true
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})
