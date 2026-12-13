import test from 'node:test'
import assert from 'node:assert/strict'
import { isRecordDeletionAlert } from './pulsyPresentation.js'
import { pulsyEvents } from './pulsyEvents.js'

test('record deletion notices match current metadata and older saved titles', () => {
  assert.equal(isRecordDeletionAlert({ eventType: 'deletion' }), true)
  assert.equal(isRecordDeletionAlert({ notification_type: 'deletion' }), true)
  assert.equal(isRecordDeletionAlert(pulsyEvents.deleted('notification')), true)
})

test('record deletion filtering preserves other Pulsy notification categories', () => {
  for (const alert of [
    pulsyEvents.payment('Member', 500, 'Cash'),
    pulsyEvents.expired('Member'),
    pulsyEvents.equipmentBroken('Treadmill'),
    pulsyEvents.memberDeleted('Member'),
    { type: 'info', title: 'Profile updated', message: 'Your profile was updated.' }
  ]) {
    assert.equal(isRecordDeletionAlert(alert), false, alert.title)
  }
})
