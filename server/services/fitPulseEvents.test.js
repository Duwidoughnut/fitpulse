import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createFitPulseEvents } from './fitPulseEvents.js'

function subscriber(events) {
  const frames = []
  const response = Object.assign(new EventEmitter(), { write: frame => { frames.push(frame); return true } })
  events.subscribe({ id: 'admin', role: 'admin' }, response)
  return frames
}

test('a failed notification save rejects without broadcasting an unsaved alert', async () => {
  const failure = { code: '42P01', message: 'Notification table missing' }
  const events = createFitPulseEvents({ rpc: async () => ({ error: failure }) }, async () => true)
  const frames = subscriber(events)
  await assert.rejects(events.emitEvent({ to: 'admins' }, {
    type: 'info', title: 'Saved event', message: 'An event occurred.'
  }), error => error === failure)
  assert.deepEqual(frames, [])
})

test('a database-backed action sends a refresh hint without inserting a duplicate', async () => {
  let writes = 0
  const events = createFitPulseEvents({ rpc: async () => { writes += 1; return { data: 'now' } } }, async () => true)
  const frames = subscriber(events)
  const id = await events.emitEvent({ to: 'admins', databaseEvent: true }, {
    type: 'success', title: 'Payment recorded', message: 'A payment was recorded.'
  })
  assert.equal(writes, 0)
  assert.equal(id, undefined)
  assert.equal(frames.length, 1)
  assert.match(frames[0], /inbox_refresh/)
})
