// Probe the same service-role function used by authenticated routes without reading an account.
export function sessionDatabaseDiagnostic(error) {
  const code = error?.code || error?.name || 'CONNECTION_ERROR'
  if (code === 'PGRST202') {
    return 'PGRST202: read_fitpulse_session_account(uuid,uuid) is missing from the Data API schema cache. Check migration 034_revoke_fitpulse_sessions.sql and reload the PostgREST schema.'
  }
  if (code === '42501' || code === 'PGRST301')
    return code + ': verify the server service key and session function permissions.'
  return (
    code + ': ' + (error?.message || 'Check the Supabase URL, network and project availability.')
  )
}

export async function checkSessionDatabase(client) {
  const { error } = await client
    .rpc('read_fitpulse_session_account', {
      p_user_id: null,
      p_session_id: null
    })
    .abortSignal(AbortSignal.timeout(8000))
  if (error) throw new Error(sessionDatabaseDiagnostic(error))
}
