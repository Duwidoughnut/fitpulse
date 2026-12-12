BEGIN;

-- Keep expiry in the database so refreshing or bypassing the form cannot extend it.
CREATE OR REPLACE FUNCTION public.issue_fitpulse_password_reset(p_user_id uuid, p_token_hash text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE deadline timestamptz := clock_timestamp() + interval '5 minutes';
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.fitpulse_password_resets WHERE user_id = p_user_id
      AND operation_id IS NOT NULL)
    OR EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id AND (credential_email_claim IS NOT NULL OR password_operation_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'A password update is in progress';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id AND status = 'active' AND auth_user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Account is unavailable';
  END IF;
  INSERT INTO public.fitpulse_password_resets(user_id, token_hash, expires_at)
  VALUES (p_user_id, p_token_hash, deadline)
  ON CONFLICT(user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash,
    expires_at = EXCLUDED.expires_at, consumed_at = NULL, operation_id = NULL;
  RETURN deadline;
END;
$$;

COMMIT;
