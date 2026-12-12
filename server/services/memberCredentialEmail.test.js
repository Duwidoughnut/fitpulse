import test from 'node:test'
import assert from 'node:assert/strict'

async function fixture({ failMail = false, accepted = true, claimed = true } = {}) {
  const module = await import('./memberCredentialEmail.js').catch(() => ({}))
  assert.equal(typeof module.sendMemberCredentials, 'function', 'Credential email retry must be implemented')
  const calls = []
  const member = { id: 'member', authUserId: 'auth', name: 'Mia', email: 'mia@example.test', plan: 'Monthly',
    membershipStart: '2026-11-12', membershipEnd: '2026-12-12' }
  const options = {
    actorId: 'admin', member, clientUrl: 'https://fitpulse.example', generatePassword: () => 'Replacement!123',
    supabase: {
      rpc: async (name, input) => { calls.push([name, input]); return { data: name.startsWith('claim_')
        ? claimed ? { id: member.id, auth_user_id: member.authUserId, name: member.name, email: member.email } : null : true } },
      auth: { admin: { updateUserById: async (id, values) => { calls.push(['password', id, values]); return {} } } }
    },
    getEmailDelivery: () => ({ from: 'gym@example.test', mailer: { sendMail: async message => {
      calls.push(['email', message]); if (failMail) throw new Error('SMTP offline')
      return { accepted: accepted ? [message.to] : [], rejected: accepted ? [] : [message.to] }
    } } })
  }
  return { send: extra => module.sendMemberCredentials({ ...options, ...extra }), calls }
}

test('resend rotates temporary credentials and marks delivery only after SMTP accepts', async () => {
  const { send, calls } = await fixture()
  await send()
  assert.deepEqual(calls.map(call => call[0]), ['claim_fitpulse_credential_email', 'password', 'email', 'finish_fitpulse_credential_email'])
  assert.equal(calls.at(-1)[1].p_sent, true)
  assert.match(calls[2][1].text, /Replacement!123/)
})

test('mail failure releases the claim without marking delivery successful', async () => {
  const { send, calls } = await fixture({ failMail: true })
  await assert.rejects(send())
  assert.equal(calls.at(-1)[1].p_sent, false)
})

test('rejected recipients never count as successful mail', async () => {
  const { send, calls } = await fixture({ accepted: false })
  await assert.rejects(send())
  assert.equal(calls.at(-1)[1].p_sent, false)
})

test('completed accounts and simultaneous retries cannot reset the password', async () => {
  const { send, calls } = await fixture({ claimed: false })
  await assert.rejects(send(), { status: 409 })
  assert.equal(calls.length, 1)
})
