BEGIN;

CREATE TABLE IF NOT EXISTS public.fitpulse_qr_references (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  member_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  qr_token_id uuid NOT NULL UNIQUE,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  membership_start timestamptz NOT NULL,
  membership_end timestamptz NOT NULL,
  auth_version integer NOT NULL,
  CHECK (expires_at > issued_at AND expires_at <= issued_at + INTERVAL '120 seconds')
);
CREATE INDEX IF NOT EXISTS fitpulse_qr_references_expiry
  ON public.fitpulse_qr_references (expires_at);

ALTER TABLE public.fitpulse_qr_references ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fitpulse_qr_references FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.fitpulse_qr_references TO service_role;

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
     OR p_expires_at > p_issued_at + INTERVAL '120 seconds'
     OR p_membership_start IS NULL OR p_membership_end <= p_membership_start
     OR p_auth_version IS NULL THEN
    RAISE EXCEPTION 'Invalid short QR reference';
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

REVOKE ALL ON FUNCTION public.issue_fitpulse_qr_reference(text, uuid, uuid, timestamptz, timestamptz, timestamptz, timestamptz, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_fitpulse_qr_reference(text, uuid, uuid, timestamptz, timestamptz, timestamptz, timestamptz, integer)
  TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
