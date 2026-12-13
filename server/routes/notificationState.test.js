import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { eventRoutes } from './events.js'
import { createFitPulseEvents } from '../services/fitPulseEvents.js'

test('missing inbox schema returns an actionable service error instead of an unhandled 500', async (t) => {
  const logs = t.mock.method(console, 'error', () => {})
  const app = express()
  app.use('/api', eventRoutes({
    authenticate: (req, _res, next) => { req.user = { id: 'admin', role: 'admin' }; next() },
    authenticateEventStream: (_req, _res, next) => next(),
    events: {},
    supabase: { rpc: async () => ({ error: { code: 'PGRST202', message: 'Missing function' } }) }
  }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/events/inbox`)
    assert.equal(response.status, 503)
    assert.equal((await response.json()).code, 'NOTIFICATIONS_UNAVAILABLE')
    assert.match(logs.mock.calls[0].arguments.join(' '), /048/)
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
})

test('persisted events retain deletion actor, subject, and timestamp', async () => {
  let saved
  const events = createFitPulseEvents({ rpc: async (_name, input) => { saved = input.p_event; return { data: '2026-12-09T00:00:00Z' } } })
  const event = { type: 'info', title: 'Records deleted', message: 'Payment deleted.',
    eventType: 'deletion', actor: { id: 'admin', role: 'admin' },
    deleted: { kind: 'payment', id: 'payment-1' }, timestamp: '2026-12-09T00:00:00Z' }
  await events.emitEvent({ to: 'admins' }, event)
  assert.deepEqual(saved, event)
})

test('two devices share read/deleted state and cannot write state as a different user', async () => {
  const states = new Map()
  const event = { id: 'expiry:member:2026-12-09', type: 'warning', title: 'Membership expired', message: 'Expired.' }
  const supabase = { rpc: async (name, input) => {
    if (name === 'read_fitpulse_inbox') {
      const state = states.get(input.p_user_id) || {}
      return { data: state.dismissed ? [] : [{ ...event, read: state.read || false }] }
    }
    assert.equal(name, 'set_fitpulse_notification_state')
    const state = states.get(input.p_user_id) || {}
    if (input.p_action === 'dismiss') state.dismissed = true
    if (input.p_action === 'restore') state.dismissed = false
    if (input.p_action === 'read') state.read = true
    states.set(input.p_user_id, state)
    return { data: 1 }
  } }
  const app = express()
  app.use(express.json())
  app.use('/api', eventRoutes({
    authenticateEventStream: (_req, _res, next) => next(),
    authenticate: (req, _res, next) => { req.user = { id: req.headers['x-test-user'] || 'member-a', role: 'member' }; next() },
    events: { emitEvent: async () => 'delete-event' }, supabase, rateLimit: () => (_req, _res, next) => next()
  }))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api/events`
  const inbox = async user => {
    const response = await fetch(`${base}/inbox`, { headers: { 'x-test-user': user } })
    assert.equal(response.status, 200)
    return response.json()
  }
  const action = async (value, ids = [event.id]) => {
    const response = await fetch(`${base}/state`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: value, ids, userId: 'member-b' }) })
    assert.equal(response.status, 200)
  }
  try {
    assert.equal((await inbox('member-a')).alerts.length, 1)
    await action('read')
    assert.equal((await inbox('member-a')).alerts[0].read, true)
    assert.equal((await inbox('member-b')).alerts[0].read, false)
    await action('dismiss')
    assert.deepEqual((await inbox('member-a')).alerts, [])
    assert.equal((await inbox('member-b')).alerts.length, 1)
    await action('restore')
    assert.equal((await inbox('member-a')).alerts.length, 1)
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
})
