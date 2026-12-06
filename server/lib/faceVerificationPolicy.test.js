import test from 'node:test'
import assert from 'node:assert/strict'
import { FACE_VERIFICATION_INTERVAL_MS, faceVerificationRequired, isFaceVerificationFresh, isMissingFaceVerificationTimestampColumn } from './faceVerificationPolicy.js'

test('a face check is fresh only while less than 14 days have elapsed', () => {
  const now = Date.parse('2026-12-06T00:00:00.000Z')
  assert.equal(isFaceVerificationFresh(new Date(now - FACE_VERIFICATION_INTERVAL_MS + 1).toISOString(), now), true)
  assert.equal(faceVerificationRequired(new Date(now - FACE_VERIFICATION_INTERVAL_MS).toISOString(), now), true)
  assert.equal(faceVerificationRequired(new Date(now - FACE_VERIFICATION_INTERVAL_MS - 1).toISOString(), now), true)
})

test('missing, invalid, and future verification timestamps require a face check', () => {
  const now = Date.parse('2026-12-06T00:00:00.000Z')
  assert.equal(faceVerificationRequired(null, now), true)
  assert.equal(faceVerificationRequired('not-a-date', now), true)
  assert.equal(faceVerificationRequired(new Date(now + 1).toISOString(), now), true)
})

test('only explicit missing-column database errors trigger compatibility mode', () => {
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: '42703', message: 'column users.face_verified_at does not exist' }), true)
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: 'PGRST204', message: "Could not find the 'face_verified_at' column in the schema cache" }), true)
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: '08006', message: 'database connection failed' }), false)
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: '42703', message: 'column member_terms_version does not exist' }), false)
})
