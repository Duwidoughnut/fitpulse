import test from 'node:test'
import assert from 'node:assert/strict'
import { sendPasswordRecovery } from './passwordRecovery.js'

test('password recovery sends the provider-generated reset link by email', async () => {
  const messages = []
  let generatedWith
  await sendPasswordRecovery({
    supabaseAdmin: { auth: { admin: { generateLink: async options => {
      generatedWith = options
      return { data: { properties: { action_link: 'https://auth.example.test/recovery?token=one-time' } }, error: null }
    } } } },
    mailer: { sendMail: async message => {
      messages.push(message)
      return { accepted: [message.to], rejected: [] }
    } },
    email: 'member@example.test',
    name: 'Mia Cruz',
    redirectTo: 'https://fitpulse.example/?route=reset-password',
    from: 'FitPulse <no-reply@example.test>'
  })

  assert.deepEqual(generatedWith, {
    type: 'recovery',
    email: 'member@example.test',
    options: { redirectTo: 'https://fitpulse.example/?route=reset-password' }
  })
  assert.equal(messages.length, 1)
  assert.equal(messages[0].to, 'member@example.test')
  assert.match(messages[0].text, /https:\/\/auth\.example\.test\/recovery\?token=one-time/)
})

test('password recovery treats a rejected recipient as a delivery failure', async () => {
  await assert.rejects(sendPasswordRecovery({
    supabaseAdmin: { auth: { admin: { generateLink: async () => ({
      data: { properties: { action_link: 'https://auth.example.test/recovery' } }, error: null
    }) } } },
    mailer: { sendMail: async () => ({ accepted: [], rejected: ['member@example.test'] }) },
    email: 'member@example.test',
    redirectTo: 'https://fitpulse.example/reset',
    from: 'FitPulse <no-reply@example.test>'
  }), { code: 'ERECIPIENT' })
})
