import test from 'node:test'
import assert from 'node:assert/strict'
import { passwordPolicy } from './passwordPolicy.js'

test('password policy accepts 12–16 characters with upper, lower, number, and symbol', () => {
  assert.equal(passwordPolicy('StrongPass1!'), true)
  assert.equal(passwordPolicy('StrongPassword1!'), true)
})

test('password policy rejects missing requirements and lengths outside 12–16', () => {
  for (const password of [
    'short1!Aa',
    'ThisPasswordIsWayTooLong1!',
    'lowercaseonly1!',
    'UPPERCASEONLY1!',
    'NoNumberHere!!',
    'NoSymbolHere123'
  ]) assert.equal(passwordPolicy(password), false, password)
})
