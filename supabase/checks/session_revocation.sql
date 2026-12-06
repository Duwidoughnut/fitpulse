-- Read-only setup checks: no account data, session IDs, or tokens are returned.
SELECT
  required.signature,
  routine.oid IS NOT NULL AS installed,
  pg_catalog.pg_get_function_arguments(routine.oid) AS arguments,
  routine.prosecdef AS security_definer,
  pg_catalog.has_function_privilege('service_role', routine.oid, 'EXECUTE')
    AS server_can_execute,
  pg_catalog.has_function_privilege('anon', routine.oid, 'EXECUTE')
    AS anonymous_can_execute,
  pg_catalog.has_function_privilege('authenticated', routine.oid, 'EXECUTE')
    AS signed_in_client_can_execute
FROM (VALUES
  ('public.read_fitpulse_session_account(uuid,uuid)'),
  ('public.revoke_fitpulse_session(uuid,timestamp with time zone)')
) AS required(signature)
LEFT JOIN pg_catalog.pg_proc AS routine
  ON routine.oid = pg_catalog.to_regprocedure(required.signature);

SELECT
  required.table_name,
  session_table.oid IS NOT NULL AS installed,
  session_table.relrowsecurity AS row_level_security,
  pg_catalog.has_table_privilege('service_role', session_table.oid, 'SELECT')
    AS server_can_read,
  pg_catalog.has_table_privilege('service_role', session_table.oid, 'INSERT')
    AS server_can_revoke,
  pg_catalog.has_table_privilege('service_role', session_table.oid, 'DELETE')
    AS server_can_remove_expired,
  pg_catalog.has_table_privilege(
    'anon', session_table.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
  ) AS anonymous_has_access,
  pg_catalog.has_table_privilege(
    'authenticated', session_table.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
  ) AS signed_in_client_has_access
FROM (VALUES ('public.fitpulse_revoked_sessions')) AS required(table_name)
LEFT JOIN pg_catalog.pg_class AS session_table
  ON session_table.oid = pg_catalog.to_regclass(required.table_name);
