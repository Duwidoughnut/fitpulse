import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { passwordPolicy, passwordPolicyMessage } from '../../shared/passwordPolicy.js'
import { assertEmailAccepted } from './emailDelivery.js'
import { recoveryEmail } from './emailTemplates.js'
import { passwordOutcomeUncertain } from './guardedPasswordUpdate.js'

const hashToken = token => createHash('sha256').update(token).digest('hex')
const invalidLink = () => Object.assign(new Error('This reset link is invalid, expired, or already used. Request a new link.'), { status: 401 })

export function createPasswordResetService({ supabase, clientUrl, getEmailDelivery }) {
  function tokenHash(body) {
    if (typeof body?.code !== 'string' || !/^[a-f0-9]{64}$/.test(body.code)) throw invalidLink()
    return hashToken(body.code)
  }

  async function call(name, args) {
    const { data, error } = await supabase.rpc(name, args)
    if (error) throw Object.assign(new Error('Password recovery is unavailable. Please try again or contact the gym.'), { status: 503 })
    return data
  }

  async function forgotPassword(body) {
    const response = { message: 'If that email exists, a reset link was sent.' }
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return response
    const { mailer, from } = getEmailDelivery?.() || {}
    if (!mailer) throw Object.assign(new Error('Password recovery email is unavailable. Contact the gym.'), { status: 503 })
    // Exact matching avoids treating '%' and '_' in an email as database wildcards.
    const { data: profile, error } = await supabase.from('users')
      .select('id,auth_user_id,name,email,status').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle()
    if (error) throw Object.assign(new Error('Unable to process your request. Please try again.'), { status: 503 })
    if (!profile || profile.status !== 'active' || !profile.auth_user_id) return response

    const token = randomBytes(32).toString('hex')
    await call('issue_fitpulse_password_reset', { p_user_id: profile.id, p_token_hash: hashToken(token) })
    const link = new URL(clientUrl)
    if (!link.pathname.endsWith('/')) link.pathname += '/'
    link.searchParams.set('route', 'reset-password')
    // Fragments are not sent as HTTP referrers or recorded in static host request logs.
    link.hash = new URLSearchParams({ reset_token: token }).toString()
    assertEmailAccepted(await mailer.sendMail({ from, to: profile.email,
      ...recoveryEmail({ name: profile.name, recoveryUrl: link.href }) }))
    return response
  }

  async function inspect(body) {
    const result = await call('read_fitpulse_password_reset', { p_token_hash: tokenHash(body) })
    if (!result) throw invalidLink()
    return result
  }

  async function resetPassword(body) {
    if (!passwordPolicy(body?.password)) throw Object.assign(new Error(passwordPolicyMessage), { status: 400 })
    if (body.password !== body.confirmPassword) throw Object.assign(new Error('The passwords do not match.'), { status: 400 })
    // One database operation checks the deadline, consumes the token and revokes
    // FitPulse sessions. Concurrent submissions cannot use the same link twice.
    const operationId = randomUUID()
    const profile = await call('consume_fitpulse_password_reset', { p_token_hash: tokenHash(body), p_operation_id: operationId })
    if (!profile) throw invalidLink()
    let result
    try {
      result = await supabase.auth.admin.updateUserById(profile.auth_user_id, { password: body.password })
    } catch { throw passwordOutcomeUncertain() }
    if (result.error) {
      if (result.error.status >= 400 && result.error.status < 500) {
        await call('abort_fitpulse_password_reset', { p_token_hash: tokenHash(body), p_operation_id: operationId })
        throw Object.assign(new Error('The password provider rejected this password. Request a new link and choose another password.'), { status: 400 })
      }
      throw passwordOutcomeUncertain()
    }
    const completed = await call('complete_fitpulse_password_reset', {
      p_user_id: profile.id, p_token_hash: tokenHash(body), p_operation_id: operationId
    })
    if (!completed) throw Object.assign(new Error('Password update could not be finalized. Request a new link before signing in.'), { status: 503 })
    return { message: 'Password reset successfully. Please log in with your new password.' }
  }

  return { forgotPassword, inspect, resetPassword }
}
