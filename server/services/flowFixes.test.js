import test from 'node:test'
import assert from 'node:assert/strict'
import { welcomeEmail } from './emailTemplates.js'
import { MemberRegistrationService } from './MemberRegistrationService.js'

test('welcome email includes membership and formal mm/dd/yyyy dates', () => {
  const message = welcomeEmail({
    name: 'Mia Cruz', email: 'mia@example.test', temporaryPassword: 'Temporary!123',
    plan: 'Monthly', membershipStart: '2026-11-12T10:00:00Z',
    membershipEnd: '2026-12-12T10:00:00Z', loginUrl: 'https://fitpulse.example'
  })
  for (const content of [message.text, message.html]) {
    assert.match(content, /Monthly/)
    assert.match(content, /11\/12\/2026/)
    assert.match(content, /12\/12\/2026/)
    assert.match(content, /Mia Cruz/)
  }
})

test('duplicate normalized full names block registration before persistence', () => {
  const service = new MemberRegistrationService({
    validAccountInput: body => body, paymentMethod: () => 'Cash', availablePlan: () => true
  })
  assert.throws(() => service.prepare({
    body: { name: 'Mia   Cruz', email: 'new@example.test', plan: 'Monthly' },
    database: { accounts: [{ name: ' mia cruz ', email: 'old@example.test' }],
      membershipPlans: [{}], paymentMethods: [] }
  }), error => error.status === 409 && ['name', 'lastName'].includes(error.field))
})
