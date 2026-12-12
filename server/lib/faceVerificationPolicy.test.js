import test from 'node:test'
import assert from 'node:assert/strict'
import { isMissingFaceVerificationTimestampColumn } from './faceVerificationPolicy.js'

test('only explicit missing-column database errors trigger compatibility mode', () => {
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: '42703', message: 'column users.face_verified_at does not exist' }), true)
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: 'PGRST204', message: "Could not find the 'face_verified_at' column in the schema cache" }), true)
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: '08006', message: 'database connection failed' }), false)
  assert.equal(isMissingFaceVerificationTimestampColumn({ code: '42703', message: 'column member_terms_version does not exist' }), false)
})
