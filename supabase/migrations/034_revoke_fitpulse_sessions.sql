BEGIN;

CREATE TABLE IF NOT EXISTS public.fitpulse_revoked_sessions (
  id uuid PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS fitpulse_revoked_sessions_expiry
  ON public.fitpulse_revoked_sessions (expires_at);

ALTER TABLE public.fitpulse_revoked_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fitpulse_revoked_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.fitpulse_revoked_sessions TO service_role;

CREATE OR REPLACE FUNCTION public.read_fitpulse_session_account(p_user_id uuid, p_session_id uuid)
RETURNS TABLE (status text, role text, auth_version integer, must_change_password boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT
    COALESCE(NULLIF(member.status::text, ''), 'active'),
    CASE lower(assigned_role.role_name::text)
      WHEN 'member' THEN 'user'
      ELSE COALESCE(lower(assigned_role.role_name::text), '')
    END,
    member.auth_version,
    member.must_change_password
  FROM public.users AS member
  LEFT JOIN public.roles AS assigned_role ON assigned_role.role_id = member.role_id
  WHERE member.id = p_user_id
    AND NOT EXISTS (SELECT 1 FROM public.fitpulse_revoked_sessions AS revoked WHERE revoked.id = p_session_id);
$$;

REVOKE ALL ON FUNCTION public.read_fitpulse_session_account(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_fitpulse_session_account(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.revoke_fitpulse_session(p_id uuid, p_expires_at timestamptz)
RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  DELETE FROM public.fitpulse_revoked_sessions WHERE expires_at <= now();
  INSERT INTO public.fitpulse_revoked_sessions (id, expires_at)
  SELECT p_id, p_expires_at
  WHERE p_expires_at > now()
  ON CONFLICT (id) DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.revoke_fitpulse_session(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_fitpulse_session(uuid, timestamptz) TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
