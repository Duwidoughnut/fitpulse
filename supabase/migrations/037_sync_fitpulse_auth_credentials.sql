BEGIN;

-- Replace the reference revision, which also bumped auth_version during password
-- changes. TEAM's password workflows already manage that version themselves.
DROP TRIGGER IF EXISTS fitpulse_sync_auth_credentials ON auth.users;
DROP FUNCTION IF EXISTS public.sync_fitpulse_auth_credentials();
DROP TRIGGER IF EXISTS fitpulse_sync_auth_email ON auth.users;

-- Keep linked FitPulse profiles aligned with confirmed Auth email updates.
CREATE OR REPLACE FUNCTION public.sync_fitpulse_auth_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.users
  SET email = COALESCE(NULLIF(pg_catalog.lower(pg_catalog.btrim(NEW.email)), ''), email),
      auth_version = COALESCE(auth_version, 0) + 1
  WHERE auth_user_id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_fitpulse_auth_email() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER fitpulse_sync_auth_email
AFTER UPDATE OF email ON auth.users
FOR EACH ROW
WHEN (
  NEW.email IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email
)
EXECUTE FUNCTION public.sync_fitpulse_auth_email();

-- Snapshot-based writes must not overwrite the verified Auth email with stale data.
CREATE OR REPLACE FUNCTION public.keep_fitpulse_login_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  login_email text;
BEGIN
  SELECT pg_catalog.lower(pg_catalog.btrim(email))
  INTO login_email
  FROM auth.users
  WHERE id = OLD.auth_user_id;
  NEW.email := COALESCE(NULLIF(login_email, ''), NEW.email);
  NEW.auth_version := GREATEST(COALESCE(NEW.auth_version, 0), COALESCE(OLD.auth_version, 0));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.keep_fitpulse_login_email() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS fitpulse_keep_login_email ON public.users;
CREATE TRIGGER fitpulse_keep_login_email
BEFORE UPDATE OF email ON public.users
FOR EACH ROW
WHEN (
  OLD.auth_user_id IS NOT NULL
  AND NEW.auth_user_id = OLD.auth_user_id
  AND NEW.email IS DISTINCT FROM OLD.email
)
EXECUTE FUNCTION public.keep_fitpulse_login_email();

COMMIT;
