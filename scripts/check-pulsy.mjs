// Read-only diagnostics. No accounts, notifications, or read states are changed.
import { supabase } from '../server/lib/supabase.js'

const probes = ['rocky_notifications', 'fitpulse_notification_state', 'fitpulse_pulsy_inbox'].map(table => ({
  name: table, query: () => supabase.from(table).select(table === 'fitpulse_pulsy_inbox'
    ? 'id,recipient_id,type,message,related_member_id,related_equipment_id,role,is_read,created_at'
    : '*').limit(0)
}))
probes.push({ name: 'inbox function', query: () => supabase.rpc('read_fitpulse_inbox', { p_user_id: null }) })
const results = await Promise.all(probes.map(async ({ name, query }) => {
  let result = await query().abortSignal(AbortSignal.timeout(10000))
  if (result.status === 0) result = await query().abortSignal(AbortSignal.timeout(10000))
  console.log(`${result.error ? 'FAIL' : 'PASS'}: ${name} (HTTP ${result.status}${result.error?.code ? `, ${result.error.code}` : ''})`)
  return result
}))
if (results.some(result => result.status === 0)) console.error('Database connection failed. Check connectivity and retry; this does not prove a migration is missing.')
if (results.some(result => ['42P01', '42703', 'PGRST202', 'PGRST205'].includes(result.error?.code)))
  console.error('Apply migrations 029, 045, 046, and 048 in order, then reload the PostgREST schema.')
process.exitCode = results.some(result => result.error) ? 1 : 0
