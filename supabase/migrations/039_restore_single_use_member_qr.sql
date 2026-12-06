BEGIN;

-- Restore the original single-use attendance RPC grants if migration 038
-- previously switched the backend back to the reusable-QR function.
REVOKE ALL ON FUNCTION public.record_fitpulse_checkin(
  uuid, text, timestamptz, text, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
  IF to_regprocedure(
    'public.record_fitpulse_single_use_checkin(uuid,text,text,text,text,uuid,timestamptz,timestamptz,timestamptz,integer)'
  ) IS NULL THEN
    RAISE EXCEPTION 'Migration 035 must be installed before restoring the single-use QR function.';
  END IF;

  EXECUTE 'REVOKE ALL ON FUNCTION public.record_fitpulse_single_use_checkin(uuid, text, text, text, text, uuid, timestamptz, timestamptz, timestamptz, integer) FROM PUBLIC, anon, authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.record_fitpulse_single_use_checkin(uuid, text, text, text, text, uuid, timestamptz, timestamptz, timestamptz, integer) TO service_role';
END;
$$;

COMMIT;
NOTIFY pgrst, 'reload schema';
