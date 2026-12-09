BEGIN;

-- QR passes may last until membership expiry, but never beyond it.
ALTER TABLE public.fitpulse_qr_references
  DROP CONSTRAINT IF EXISTS fitpulse_qr_references_check;
ALTER TABLE public.fitpulse_qr_references
  ADD CONSTRAINT fitpulse_qr_references_membership_expiry
  CHECK (expires_at > issued_at AND expires_at <= membership_end);

CREATE OR REPLACE FUNCTION public.issue_fitpulse_qr_reference(
  p_token_hash text,
  p_member_id uuid,
  p_qr_token_id uuid,
  p_issued_at timestamptz,
  p_expires_at timestamptz,
  p_membership_start timestamptz,
  p_membership_end timestamptz,
  p_auth_version integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_token_hash !~ '^[a-f0-9]{64}$' OR p_qr_token_id IS NULL
     OR p_issued_at IS NULL OR p_expires_at <= p_issued_at
     OR p_membership_start IS NULL OR p_membership_end <= p_membership_start
     OR p_expires_at > p_membership_end
     OR p_auth_version IS NULL THEN
    RAISE EXCEPTION 'Invalid member QR reference';
  END IF;

  DELETE FROM public.fitpulse_qr_references WHERE expires_at <= pg_catalog.clock_timestamp();
  INSERT INTO public.fitpulse_qr_references (
    token_hash, member_id, qr_token_id, issued_at, expires_at,
    membership_start, membership_end, auth_version
  ) VALUES (
    p_token_hash, p_member_id, p_qr_token_id, p_issued_at, p_expires_at,
    p_membership_start, p_membership_end, p_auth_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_fitpulse_single_use_checkin(
  p_member_id uuid,
  p_member_name text,
  p_source text,
  p_device_id text,
  p_request_id text,
  p_qr_token_id uuid,
  p_qr_expires_at timestamptz,
  p_membership_start timestamptz,
  p_membership_end timestamptz,
  p_auth_version integer
)
RETURNS TABLE (result_code text, attendance_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  prior public.attendance_logs%ROWTYPE;
  new_id uuid;
  scanned_at timestamptz;
  current_membership_start timestamptz;
  current_membership_end timestamptz;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_device_id || ':' || p_request_id, 1));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_member_id::text, 0));

  PERFORM 1
  FROM public.users u
  JOIN public.roles r ON r.role_id = u.role_id
  WHERE u.id = p_member_id AND u.status = 'active'
    AND NOT u.must_change_password AND u.auth_version = p_auth_version
    AND pg_catalog.lower(r.role_name) IN ('member', 'user')
  FOR UPDATE OF u;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'MEMBERSHIP_INACTIVE'::text, NULL::uuid;
    RETURN;
  END IF;

  SELECT s.start_date, s.end_date INTO current_membership_start, current_membership_end
  FROM public.subscriptions s
  WHERE s.user_id = p_member_id
  ORDER BY s.created_at DESC
  LIMIT 1
  FOR SHARE OF s;

  scanned_at := pg_catalog.clock_timestamp();
  IF NOT FOUND OR p_qr_token_id IS NULL OR p_qr_expires_at IS NULL OR p_qr_expires_at <= scanned_at
     OR p_membership_start IS NULL OR p_membership_end IS NULL
     OR p_qr_expires_at > pg_catalog.date_trunc('second', p_membership_end)
     OR current_membership_start IS NULL OR current_membership_end IS NULL
     OR current_membership_start > scanned_at OR current_membership_end <= scanned_at
     OR pg_catalog.date_trunc('milliseconds', current_membership_start) IS DISTINCT FROM p_membership_start
     OR pg_catalog.date_trunc('milliseconds', current_membership_end) IS DISTINCT FROM p_membership_end THEN
    RETURN QUERY SELECT 'QR_INVALID_OR_EXPIRED'::text, NULL::uuid;
    RETURN;
  END IF;

  SELECT * INTO prior FROM public.attendance_logs
  WHERE device_id = p_device_id AND request_id = p_request_id;
  IF FOUND THEN
    IF prior.qr_token_id::text = p_qr_token_id::text AND prior.user_id = p_member_id THEN
      RETURN QUERY SELECT 'ALREADY_RECORDED'::text, prior.attendance_id;
    ELSE
      RETURN QUERY SELECT 'REQUEST_CONFLICT'::text, NULL::uuid;
    END IF;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.fitpulse_qr_redemptions WHERE id = p_qr_token_id) THEN
    RETURN QUERY SELECT 'QR_ALREADY_USED'::text, NULL::uuid;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.attendance_logs
    WHERE user_id = p_member_id AND check_in_time > scanned_at - INTERVAL '60 seconds'
  ) THEN
    RETURN QUERY SELECT 'CHECK_IN_COOLDOWN'::text, NULL::uuid;
    RETURN;
  END IF;

  DELETE FROM public.fitpulse_qr_redemptions WHERE expires_at <= scanned_at;
  INSERT INTO public.fitpulse_qr_redemptions (id, expires_at)
  VALUES (p_qr_token_id, p_qr_expires_at)
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'QR_ALREADY_USED'::text, NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO public.attendance_logs (
    user_id, member_name, check_in_time, entry_type, device_id, request_id, qr_token_id
  ) VALUES (
    p_member_id, p_member_name, scanned_at, p_source, p_device_id, p_request_id, p_qr_token_id::text
  ) RETURNING attendance_logs.attendance_id INTO new_id;

  RETURN QUERY SELECT 'CHECK_IN_RECORDED'::text, new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_fitpulse_qr_reference(text, uuid, uuid, timestamptz, timestamptz, timestamptz, timestamptz, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_fitpulse_qr_reference(text, uuid, uuid, timestamptz, timestamptz, timestamptz, timestamptz, integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.record_fitpulse_single_use_checkin(
  uuid, text, text, text, text, uuid, timestamptz, timestamptz, timestamptz, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_fitpulse_single_use_checkin(
  uuid, text, text, text, text, uuid, timestamptz, timestamptz, timestamptz, integer
) TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
