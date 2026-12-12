BEGIN;

CREATE TABLE public.fitpulse_deletion_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL DEFAULT 'deletion',
  actor_id text NOT NULL,
  actor_role text NOT NULL,
  entity_kind text NOT NULL,
  entity_id text,
  deleted jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz
);
CREATE UNIQUE INDEX fitpulse_pending_account_deletion ON public.fitpulse_deletion_audit(entity_id)
  WHERE entity_kind = 'account' AND status = 'pending';
ALTER TABLE public.fitpulse_deletion_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fitpulse_deletion_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.fitpulse_deletion_audit TO service_role;

CREATE FUNCTION public.require_fitpulse_delete_admin(p_actor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.id = p_actor_id AND u.status = 'active' AND r.role_name = 'admin') THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE FUNCTION public.delete_fitpulse_record_audited(p_actor_id uuid, p_kind text, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE removed jsonb;
BEGIN
  PERFORM public.require_fitpulse_delete_admin(p_actor_id);
  CASE p_kind
    WHEN 'equipment' THEN DELETE FROM public.gym_equipment WHERE id = p_id RETURNING jsonb_build_object('id', id, 'name', name) INTO removed;
    WHEN 'payments' THEN DELETE FROM public.payments WHERE payment_id = p_id RETURNING jsonb_build_object('id', payment_id) INTO removed;
    WHEN 'attendance' THEN DELETE FROM public.attendance_logs WHERE attendance_id = p_id RETURNING jsonb_build_object('id', attendance_id) INTO removed;
    WHEN 'maintenance' THEN DELETE FROM public.gym_maintenance WHERE id = p_id RETURNING jsonb_build_object('id', id) INTO removed;
    ELSE RAISE EXCEPTION 'Invalid record type';
  END CASE;
  IF removed IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.fitpulse_deletion_audit(actor_id, actor_role, entity_kind, entity_id, deleted, status, completed_at)
  VALUES (p_actor_id::text, 'admin', p_kind, p_id::text, removed, 'completed', clock_timestamp());
  RETURN removed;
END;
$$;

CREATE FUNCTION public.clear_fitpulse_records_audited(p_actor_id uuid, p_category text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE removed integer;
BEGIN
  PERFORM public.require_fitpulse_delete_admin(p_actor_id);
  removed := public.clear_fitpulse_report_records(p_category);
  IF removed > 0 THEN
    INSERT INTO public.fitpulse_deletion_audit(actor_id, actor_role, entity_kind, deleted, status, completed_at)
    VALUES (p_actor_id::text, 'admin', p_category, jsonb_build_object('category', p_category, 'count', removed), 'completed', clock_timestamp());
  END IF;
  RETURN removed;
END;
$$;

-- Save intent before the external Auth delete. The profile cascade completes
-- this record inside the actual deletion transaction, even after a lost HTTP response.
CREATE FUNCTION public.begin_fitpulse_account_deletion(p_actor_id uuid, p_member_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE operation uuid;
BEGIN
  PERFORM public.require_fitpulse_delete_admin(p_actor_id);
  INSERT INTO public.fitpulse_deletion_audit(actor_id, actor_role, entity_kind, entity_id, deleted, status)
  VALUES (p_actor_id::text, 'admin', 'account', p_member_id::text, jsonb_build_object('id', p_member_id), 'pending')
  ON CONFLICT(entity_id) WHERE entity_kind = 'account' AND status = 'pending'
    DO NOTHING RETURNING id INTO operation;
  IF operation IS NULL THEN RAISE EXCEPTION 'An account deletion is already pending reconciliation'; END IF;
  RETURN operation;
END;
$$;

CREATE FUNCTION public.audit_fitpulse_account_deletion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE account_role text; audit_id uuid;
BEGIN
  SELECT role_name INTO account_role FROM public.roles WHERE role_id = OLD.role_id;
  UPDATE public.fitpulse_deletion_audit SET status = 'completed', completed_at = clock_timestamp(),
    deleted = jsonb_build_object('id', OLD.id, 'name', OLD.name, 'role', account_role)
  WHERE entity_kind = 'account' AND entity_id = OLD.id::text AND status = 'pending';
  IF NOT FOUND THEN
    -- This also covers admin/staff deletion from Supabase, without enabling it in the app.
    INSERT INTO public.fitpulse_deletion_audit(actor_id, actor_role, entity_kind, entity_id, deleted, status, completed_at)
    VALUES (session_user, 'database', 'account', OLD.id::text,
      jsonb_build_object('id', OLD.id, 'name', OLD.name, 'role', account_role), 'completed', clock_timestamp())
    RETURNING id INTO audit_id;
    PERFORM public.insert_rocky_notification('deletion-audit:' || audit_id::text, true, NULL,
      jsonb_build_object('type', 'info', 'eventType', 'deletion', 'title', 'Records deleted',
        'message', COALESCE(OLD.name, 'An account') || ' was deleted.',
        'actor', jsonb_build_object('id', session_user, 'role', 'database'),
        'deleted', jsonb_build_object('kind', account_role || ' account', 'id', OLD.id),
        'timestamp', clock_timestamp(), 'target', jsonb_build_object('section', 'Members')));
  END IF;
  RETURN OLD;
END;
$$;

CREATE FUNCTION public.cancel_fitpulse_account_deletion(p_actor_id uuid, p_operation_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.require_fitpulse_delete_admin(p_actor_id);
  UPDATE public.fitpulse_deletion_audit SET status = 'failed'
  WHERE id = p_operation_id AND actor_id = p_actor_id::text AND status = 'pending';
  RETURN FOUND;
END;
$$;
CREATE TRIGGER fitpulse_audit_account_deletion BEFORE DELETE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.audit_fitpulse_account_deletion();

CREATE FUNCTION public.audit_fitpulse_notification_deletion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid; item text;
BEGIN
  IF TG_TABLE_NAME = 'admin_notification_dismissals' THEN
    actor := NEW.admin_user_id; item := NEW.notification_key;
  ELSE
    IF NEW.deleted_at IS NULL OR (TG_OP = 'UPDATE' AND OLD.deleted_at IS NOT NULL) THEN RETURN NEW; END IF;
    actor := NEW.user_id; item := NEW.event_id;
  END IF;
  INSERT INTO public.fitpulse_deletion_audit(actor_id, actor_role, entity_kind, entity_id, deleted, status, completed_at)
  SELECT actor::text, r.role_name, 'notification', item, jsonb_build_object('key', item), 'completed', clock_timestamp()
  FROM public.users u JOIN public.roles r ON r.role_id = u.role_id WHERE u.id = actor;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_audit_notification_dismissal AFTER INSERT ON public.admin_notification_dismissals
FOR EACH ROW EXECUTE FUNCTION public.audit_fitpulse_notification_deletion();
CREATE TRIGGER fitpulse_audit_inbox_deletion AFTER INSERT OR UPDATE ON public.fitpulse_notification_state
FOR EACH ROW EXECUTE FUNCTION public.audit_fitpulse_notification_deletion();

DO $$ DECLARE signature text; BEGIN
  FOREACH signature IN ARRAY ARRAY['require_fitpulse_delete_admin(uuid)',
    'delete_fitpulse_record_audited(uuid,text,uuid)', 'clear_fitpulse_records_audited(uuid,text)',
    'begin_fitpulse_account_deletion(uuid,uuid)', 'cancel_fitpulse_account_deletion(uuid,uuid)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || signature || ' FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || signature || ' TO service_role';
  END LOOP;
END; $$;
REVOKE ALL ON FUNCTION public.audit_fitpulse_account_deletion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.audit_fitpulse_notification_deletion() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
