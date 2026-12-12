import { randomUUID } from 'node:crypto'

export const passwordOutcomeUncertain = () => Object.assign(new Error(
  'The password update could not be confirmed. Contact the administrator to reconcile the pending operation before retrying.'
), { status: 503, code: 'PASSWORD_OUTCOME_UNCERTAIN' })

/** Serialize all application password writers across API instances. */
export async function updatePasswordGuarded({ supabase, authUserId, attributes, expectedAuthVersion }) {
  const operationId = randomUUID()
  const started = await supabase.rpc('begin_fitpulse_password_change', {
    p_auth_user_id: authUserId, p_operation_id: operationId, p_expected_version: expectedAuthVersion ?? null
  })
  if (started.error) throw passwordOutcomeUncertain()
  if (!started.data) throw Object.assign(new Error('A password update or credentials delivery is already in progress. Please retry later.'), { status: 409 })
  let result
  try {
    result = await supabase.auth.admin.updateUserById(authUserId, attributes)
  } catch {
    // Keep the guard: a lost response does not prove that the provider stopped writing.
    throw passwordOutcomeUncertain()
  }
  if (result.error && (!result.error.status || result.error.status >= 500)) throw passwordOutcomeUncertain()
  const finished = await supabase.rpc('finish_fitpulse_password_change', {
    p_auth_user_id: authUserId, p_operation_id: operationId, p_succeeded: !result.error
  })
  if (finished.error || !Number.isInteger(finished.data)) throw passwordOutcomeUncertain()
  return { ...result, authVersion: finished.data }
}
