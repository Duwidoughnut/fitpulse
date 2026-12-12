import { randomUUID } from 'node:crypto'
import { generateTemporaryPassword } from '../lib/temporaryPassword.js'
import { assertEmailAccepted } from './emailDelivery.js'
import { welcomeEmail } from './emailTemplates.js'
import { passwordOutcomeUncertain } from './guardedPasswordUpdate.js'

export async function sendMemberCredentials({
  supabase, actorId, member, temporaryPassword, clientUrl, getEmailDelivery,
  generatePassword = generateTemporaryPassword
}) {
  const { mailer, from } = getEmailDelivery?.() || {}
  if (!mailer) throw Object.assign(new Error('Email delivery is unavailable. Configure SMTP and retry.'), { status: 503 })
  const claim = randomUUID()
  const { data: profile, error } = await supabase.rpc('claim_fitpulse_credential_email', {
    p_actor_id: actorId, p_member_id: member.id, p_claim: claim
  })
  if (error) throw Object.assign(new Error('Unable to prepare the credentials email. Check migration 045 and retry.'), { status: 503 })
  if (!profile) throw Object.assign(new Error('Credentials were already sent, the member changed their password, or another email attempt is running. Refresh before retrying.'), { status: 409 })
  let accepted = false
  let authPending = false
  try {
    const password = temporaryPassword || generatePassword()
    if (!temporaryPassword) {
      // Password hashes cannot be retrieved. A retry issues a fresh temporary password.
      authPending = true
      const updated = await supabase.auth.admin.updateUserById(profile.auth_user_id, { password })
      if (updated.error && (!updated.error.status || updated.error.status >= 500)) throw passwordOutcomeUncertain()
      authPending = false
      if (updated.error) throw new Error('Unable to generate replacement credentials.')
    }
    assertEmailAccepted(await mailer.sendMail({ from, to: profile.email, ...welcomeEmail({
      ...member, name: profile.name, email: profile.email, temporaryPassword: password, loginUrl: clientUrl
    }) }))
    accepted = true
  } finally {
    if (authPending) throw passwordOutcomeUncertain()
    const result = await supabase.rpc('finish_fitpulse_credential_email', {
      p_member_id: member.id, p_claim: claim, p_sent: accepted
    })
    if (result.error || !result.data)
      throw Object.assign(new Error('The email delivery status could not be confirmed. Refresh before retrying.'), { status: 503 })
  }
}
