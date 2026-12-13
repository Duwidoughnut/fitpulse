BEGIN;

-- Only the Node API can read recovery hashes or alter inbox state.
CREATE TABLE public.fitpulse_password_resets (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  operation_id uuid
);
ALTER TABLE public.fitpulse_password_resets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fitpulse_password_resets FROM PUBLIC, anon, authenticated;

ALTER TABLE public.users ADD COLUMN credential_email_sent_at timestamptz;
ALTER TABLE public.users ADD COLUMN credential_email_claim uuid;
ALTER TABLE public.users ADD COLUMN credential_email_claimed_at timestamptz;
ALTER TABLE public.users ADD COLUMN password_operation_id uuid;

CREATE FUNCTION public.issue_fitpulse_password_reset(p_user_id uuid, p_token_hash text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE deadline timestamptz := clock_timestamp() + interval '60 seconds';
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

CREATE FUNCTION public.read_fitpulse_password_reset(p_token_hash text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('expiresAt', expires_at, 'serverNow', clock_timestamp())
  FROM public.fitpulse_password_resets
  WHERE token_hash = p_token_hash AND consumed_at IS NULL AND expires_at > clock_timestamp();
$$;

CREATE FUNCTION public.consume_fitpulse_password_reset(p_token_hash text, p_operation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE target uuid; profile jsonb;
BEGIN
  SELECT user_id INTO target FROM public.fitpulse_password_resets WHERE token_hash = p_token_hash;
  PERFORM 1 FROM public.users WHERE id = target FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = target AND (credential_email_claim IS NOT NULL OR password_operation_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'A password update is in progress';
  END IF;
  UPDATE public.fitpulse_password_resets SET consumed_at = clock_timestamp(), operation_id = p_operation_id
  WHERE token_hash = p_token_hash AND consumed_at IS NULL AND expires_at > clock_timestamp()
  RETURNING user_id INTO target;
  IF target IS NULL THEN RETURN NULL; END IF;
  UPDATE public.users SET auth_version = COALESCE(auth_version, 0) + 1,
    must_change_password = true, credential_email_claim = NULL, credential_email_claimed_at = NULL
  WHERE id = target AND status = 'active'
  RETURNING jsonb_build_object('id', id, 'auth_user_id', auth_user_id) INTO profile;
  RETURN profile;
END;
$$;

CREATE FUNCTION public.complete_fitpulse_password_reset(p_user_id uuid, p_token_hash text, p_operation_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_user_id FOR UPDATE;
  UPDATE public.users SET must_change_password = false, auth_version = COALESCE(auth_version, 0) + 1
  WHERE id = p_user_id AND EXISTS (
    SELECT 1 FROM public.fitpulse_password_resets
    WHERE user_id = p_user_id AND token_hash = p_token_hash AND consumed_at IS NOT NULL AND operation_id = p_operation_id
  );
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.fitpulse_password_resets SET operation_id = NULL WHERE user_id = p_user_id;
  RETURN true;
END;
$$;

CREATE FUNCTION public.abort_fitpulse_password_reset(p_token_hash text, p_operation_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE target uuid;
BEGIN
  SELECT user_id INTO target FROM public.fitpulse_password_resets WHERE token_hash = p_token_hash;
  PERFORM 1 FROM public.users WHERE id = target FOR UPDATE;
  UPDATE public.fitpulse_password_resets SET operation_id = NULL
  WHERE token_hash = p_token_hash AND operation_id = p_operation_id;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.users SET auth_version = COALESCE(auth_version, 0) + 1 WHERE id = target;
  RETURN true;
END;
$$;

-- Existing duplicate names remain untouched; reserve each existing name once.
-- The unique reservation serializes new registrations, including concurrent requests.
CREATE TABLE public.fitpulse_name_reservations (
  name_key text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
-- Configure RLS before the backfill queues deferred foreign-key checks.
ALTER TABLE public.fitpulse_name_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fitpulse_name_reservations FROM PUBLIC, anon, authenticated;

INSERT INTO public.fitpulse_name_reservations(name_key, user_id)
SELECT DISTINCT ON (lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')))
  lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')), id
FROM public.users WHERE NULLIF(btrim(name), '') IS NOT NULL ORDER BY 1, id;

CREATE FUNCTION public.reserve_fitpulse_account_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE normalized text := lower(regexp_replace(btrim(NEW.name), '[[:space:]]+', ' ', 'g'));
BEGIN
  IF TG_OP = 'UPDATE' AND normalized = lower(regexp_replace(btrim(OLD.name), '[[:space:]]+', ' ', 'g')) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE id <> NEW.id
    AND lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')) = normalized) THEN
    RAISE EXCEPTION 'REGISTRATION_NAME_EXISTS' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.fitpulse_name_reservations(name_key, user_id) VALUES (normalized, NEW.id);
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM public.fitpulse_name_reservations WHERE user_id = NEW.id AND name_key <> normalized;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_reserve_name AFTER INSERT OR UPDATE OF name ON public.users
FOR EACH ROW EXECUTE FUNCTION public.reserve_fitpulse_account_name();

CREATE FUNCTION public.claim_fitpulse_credential_email(p_actor_id uuid, p_member_id uuid, p_claim uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE profile jsonb;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_member_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.id = p_actor_id AND u.status = 'active' AND r.role_name = 'admin') THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.users u SET credential_email_claim = p_claim, credential_email_claimed_at = clock_timestamp(),
    auth_version = COALESCE(auth_version, 0) + 1
  WHERE u.id = p_member_id AND u.must_change_password AND u.auth_user_id IS NOT NULL
    AND u.credential_email_sent_at IS NULL AND u.status = 'active'
    AND u.credential_email_claim IS NULL AND u.password_operation_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.fitpulse_password_resets WHERE user_id = u.id
      AND operation_id IS NOT NULL)
    AND EXISTS (SELECT 1 FROM public.roles WHERE role_id = u.role_id AND role_name IN ('member', 'user'))
  RETURNING jsonb_build_object('id', u.id, 'auth_user_id', u.auth_user_id, 'name', u.name, 'email', u.email) INTO profile;
  RETURN profile;
END;
$$;

CREATE FUNCTION public.finish_fitpulse_credential_email(p_member_id uuid, p_claim uuid, p_sent boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.users SET credential_email_sent_at = CASE WHEN p_sent THEN clock_timestamp() ELSE credential_email_sent_at END,
    auth_version = COALESCE(auth_version, 0) + 1,
    credential_email_claim = NULL, credential_email_claimed_at = NULL
  WHERE id = p_member_id AND credential_email_claim = p_claim;
  RETURN FOUND;
END;
$$;

-- All password-writing API paths use this shared operation guard. Do not take
-- over an uncertain operation automatically: a delayed Auth write could still commit.
CREATE FUNCTION public.begin_fitpulse_password_change(p_auth_user_id uuid, p_operation_id uuid, p_expected_version integer DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE target uuid;
BEGIN
  SELECT id INTO target FROM public.users WHERE auth_user_id = p_auth_user_id FOR UPDATE;
  UPDATE public.users SET password_operation_id = p_operation_id, auth_version = COALESCE(auth_version, 0) + 1
  WHERE id = target AND password_operation_id IS NULL AND credential_email_claim IS NULL
    AND (p_expected_version IS NULL OR auth_version = p_expected_version)
    AND NOT EXISTS (SELECT 1 FROM public.fitpulse_password_resets WHERE user_id = target AND operation_id IS NOT NULL);
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.finish_fitpulse_password_change(p_auth_user_id uuid, p_operation_id uuid, p_succeeded boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE version integer; target uuid;
BEGIN
  UPDATE public.users SET password_operation_id = NULL, auth_version = COALESCE(auth_version, 0) + 1,
    must_change_password = CASE WHEN p_succeeded THEN false ELSE must_change_password END
  WHERE auth_user_id = p_auth_user_id AND password_operation_id = p_operation_id
  RETURNING auth_version, id INTO version, target;
  IF p_succeeded THEN
    UPDATE public.fitpulse_password_resets SET consumed_at = COALESCE(consumed_at, clock_timestamp()) WHERE user_id = target;
  END IF;
  RETURN version;
END;
$$;

CREATE FUNCTION public.read_fitpulse_password_state(p_email text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('id', u.id, 'authVersion', u.auth_version, 'busy',
    u.credential_email_claim IS NOT NULL OR u.password_operation_id IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.fitpulse_password_resets WHERE user_id = u.id AND operation_id IS NOT NULL
    )) FROM public.users u WHERE lower(u.email) = lower(p_email);
$$;

CREATE TABLE public.fitpulse_notification_state (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  event_id text NOT NULL REFERENCES public.rocky_notifications(event_id),
  read_at timestamptz,
  deleted_at timestamptz,
  PRIMARY KEY(user_id, event_id)
);
ALTER TABLE public.fitpulse_notification_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fitpulse_notification_state FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.read_fitpulse_inbox(p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(item ORDER BY sequence_id DESC), '[]'::jsonb) FROM (
    SELECT n.sequence_id, n.event || jsonb_build_object('id', n.event_id, 'receivedAt', n.created_at,
      'read', s.read_at IS NOT NULL) AS item
    FROM public.rocky_notifications n
    JOIN public.users u ON u.id = p_user_id JOIN public.roles r ON r.role_id = u.role_id
    LEFT JOIN public.fitpulse_notification_state s ON s.event_id = n.event_id AND s.user_id = u.id
    WHERE s.deleted_at IS NULL AND ((n.staff_only AND r.role_name IN ('admin', 'staff'))
      OR (NOT n.staff_only AND n.user_id = u.id))
    ORDER BY n.sequence_id DESC LIMIT 30
  ) inbox;
$$;

CREATE FUNCTION public.set_fitpulse_notification_state(p_user_id uuid, p_action text, p_ids text[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE changed integer;
BEGIN
  IF p_action NOT IN ('read', 'dismiss', 'restore') OR cardinality(p_ids) > 100 THEN
    RAISE EXCEPTION 'Invalid notification action';
  END IF;
  INSERT INTO public.fitpulse_notification_state(user_id, event_id, read_at, deleted_at)
  SELECT u.id, n.event_id,
    CASE WHEN p_action IN ('read', 'dismiss') THEN clock_timestamp() END,
    CASE WHEN p_action = 'dismiss' THEN clock_timestamp() END
  FROM public.rocky_notifications n
  JOIN public.users u ON u.id = p_user_id JOIN public.roles r ON r.role_id = u.role_id
  WHERE (p_ids IS NULL OR n.event_id = ANY(p_ids)) AND ((n.staff_only AND r.role_name IN ('admin', 'staff'))
    OR (NOT n.staff_only AND n.user_id = u.id))
  ON CONFLICT(user_id, event_id) DO UPDATE SET
    read_at = COALESCE(public.fitpulse_notification_state.read_at, EXCLUDED.read_at),
    deleted_at = CASE WHEN p_action = 'read' THEN public.fitpulse_notification_state.deleted_at ELSE EXCLUDED.deleted_at END;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END;
$$;

-- Function access is limited to the privileged API, which supplies the authenticated actor.
DO $$
DECLARE signature text;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'issue_fitpulse_password_reset(uuid,text)', 'read_fitpulse_password_reset(text)',
    'consume_fitpulse_password_reset(text,uuid)', 'complete_fitpulse_password_reset(uuid,text,uuid)',
    'abort_fitpulse_password_reset(text,uuid)',
    'read_fitpulse_password_state(text)',
    'begin_fitpulse_password_change(uuid,uuid,integer)', 'finish_fitpulse_password_change(uuid,uuid,boolean)',
    'claim_fitpulse_credential_email(uuid,uuid,uuid)', 'finish_fitpulse_credential_email(uuid,uuid,boolean)',
    'read_fitpulse_inbox(uuid)', 'set_fitpulse_notification_state(uuid,text,text[])'
  ] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || signature || ' FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || signature || ' TO service_role';
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_fitpulse_account_name() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
