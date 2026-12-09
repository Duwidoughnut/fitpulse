-- Verify control of a member email inbox before creating the account and
-- sending its temporary credentials. Codes are HMAC hashes in this table.
BEGIN;

CREATE TABLE IF NOT EXISTS public.fitpulse_member_email_verifications (
  email text PRIMARY KEY CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  actor_id uuid NOT NULL,
  code_hash text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  verified_at timestamptz,
  consumed_at timestamptz
);

ALTER TABLE public.fitpulse_member_email_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fitpulse_member_email_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fitpulse_member_email_verifications TO service_role;

CREATE OR REPLACE FUNCTION public.issue_fitpulse_member_email_verification(
  p_email text,
  p_actor_id uuid,
  p_code_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  issued boolean := false;
BEGIN
  IF p_email IS NULL OR p_email <> lower(btrim(p_email)) OR char_length(p_email) NOT BETWEEN 3 AND 254
    OR p_actor_id IS NULL OR p_code_hash IS NULL OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  DELETE FROM public.fitpulse_member_email_verifications
  WHERE expires_at <= pg_catalog.now() - interval '1 day'
     OR consumed_at <= pg_catalog.now() - interval '1 day';

  INSERT INTO public.fitpulse_member_email_verifications (
    email, actor_id, code_hash, created_at, expires_at, attempts, verified_at, consumed_at
  ) VALUES (
    p_email, p_actor_id, p_code_hash, pg_catalog.now(), pg_catalog.now() + interval '15 minutes', 0, NULL, NULL
  )
  ON CONFLICT (email) DO UPDATE SET
    actor_id = EXCLUDED.actor_id,
    code_hash = EXCLUDED.code_hash,
    created_at = EXCLUDED.created_at,
    expires_at = EXCLUDED.expires_at,
    attempts = 0,
    verified_at = NULL,
    consumed_at = NULL
  WHERE public.fitpulse_member_email_verifications.created_at <= pg_catalog.now() - interval '60 seconds'
     OR public.fitpulse_member_email_verifications.expires_at <= pg_catalog.now()
     OR public.fitpulse_member_email_verifications.consumed_at IS NOT NULL
  RETURNING true INTO issued;

  RETURN coalesce(issued, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_fitpulse_member_email_verification(
  p_email text,
  p_actor_id uuid,
  p_code_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  verification public.fitpulse_member_email_verifications%ROWTYPE;
BEGIN
  IF p_email IS NULL OR p_email <> lower(btrim(p_email)) OR p_actor_id IS NULL
    OR p_code_hash IS NULL OR p_code_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  SELECT * INTO verification
  FROM public.fitpulse_member_email_verifications
  WHERE email = p_email AND actor_id = p_actor_id
  FOR UPDATE;

  IF NOT FOUND OR verification.consumed_at IS NOT NULL OR verification.expires_at <= pg_catalog.now()
    OR verification.attempts >= 5 THEN
    RETURN false;
  END IF;
  IF verification.verified_at IS NOT NULL THEN
    RETURN true;
  END IF;

  IF verification.code_hash <> p_code_hash THEN
    UPDATE public.fitpulse_member_email_verifications
    SET attempts = attempts + 1
    WHERE email = p_email AND actor_id = p_actor_id;
    RETURN false;
  END IF;

  UPDATE public.fitpulse_member_email_verifications
  SET verified_at = pg_catalog.now()
  WHERE email = p_email AND actor_id = p_actor_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_fitpulse_member_email_verification(
  p_email text,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  consumed boolean := false;
BEGIN
  IF p_email IS NULL OR p_email <> lower(btrim(p_email)) OR p_actor_id IS NULL THEN
    RETURN false;
  END IF;
  UPDATE public.fitpulse_member_email_verifications
  SET consumed_at = pg_catalog.now()
  WHERE email = p_email AND actor_id = p_actor_id
    AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at > pg_catalog.now()
  RETURNING true INTO consumed;
  RETURN coalesce(consumed, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.invalidate_fitpulse_member_email_verification(
  p_email text,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  removed boolean := false;
BEGIN
  DELETE FROM public.fitpulse_member_email_verifications
  WHERE email = p_email AND actor_id = p_actor_id
  RETURNING true INTO removed;
  RETURN coalesce(removed, false);
END;
$$;

REVOKE ALL ON FUNCTION public.issue_fitpulse_member_email_verification(text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_fitpulse_member_email_verification(text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_fitpulse_member_email_verification(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.invalidate_fitpulse_member_email_verification(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_fitpulse_member_email_verification(text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_fitpulse_member_email_verification(text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_fitpulse_member_email_verification(text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.invalidate_fitpulse_member_email_verification(text, uuid) TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
