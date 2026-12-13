BEGIN;

-- Business writes and their notifications commit together. Existing inbox history is retained.
CREATE FUNCTION public.queue_fitpulse_notification(p_event jsonb, p_user_id uuid DEFAULT NULL, p_id text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.insert_rocky_notification(COALESCE(p_id, pg_catalog.gen_random_uuid()::text),
    p_user_id IS NULL, p_user_id, p_event);
END;
$$;

CREATE FUNCTION public.notify_fitpulse_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE account_role text; alert jsonb;
BEGIN
  SELECT role_name INTO account_role FROM public.roles WHERE role_id = NEW.role_id;
  IF TG_OP = 'INSERT' THEN
    IF account_role NOT IN ('user', 'member') THEN RETURN NEW; END IF;
    alert := jsonb_build_object('type', 'success', 'eventType', 'member_created',
      'title', 'New member created', 'message', NEW.name || ' joined FitPulse.',
      'memberId', NEW.id, 'target', jsonb_build_object('section', 'Members', 'memberId', NEW.id));
  ELSE
    IF (NEW.name, NEW.email, NEW.phone_number, NEW.avatar_path) IS NOT DISTINCT FROM
      (OLD.name, OLD.email, OLD.phone_number, OLD.avatar_path) THEN RETURN NEW; END IF;
    alert := jsonb_build_object('type', 'info', 'eventType', 'profile_updated',
      'title', 'Profile updated', 'message', NEW.name || ' updated their profile.',
      'memberId', NEW.id, 'target', jsonb_build_object('section', 'Members', 'memberId', NEW.id));
  END IF;
  PERFORM public.queue_fitpulse_notification(alert);
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_notify_profile AFTER INSERT OR UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.notify_fitpulse_profile();

CREATE FUNCTION public.notify_fitpulse_equipment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE kind text; heading text; detail text; severity text := 'success';
BEGIN
  IF TG_OP = 'INSERT' THEN
    kind := 'equipment_added'; heading := 'Equipment added'; detail := NEW.name || ' was added.';
  ELSE
    IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
    kind := 'equipment_updated'; heading := 'Equipment updated'; detail := NEW.name || ' was updated.';
    IF NEW.condition IS DISTINCT FROM OLD.condition THEN
      detail := NEW.name || ': ' || NEW.condition || '.';
      IF NEW.condition = 'Needs Maintenance' THEN kind := 'equipment_maintenance'; severity := 'warning'; END IF;
      IF NEW.condition = 'Out of Service' THEN heading := 'Equipment out of service'; severity := 'error'; END IF;
    END IF;
  END IF;
  PERFORM public.queue_fitpulse_notification(jsonb_build_object('type', severity, 'eventType', kind,
    'title', heading, 'message', detail, 'equipmentId', NEW.id, 'target', jsonb_build_object('section', 'Equipment')));
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_notify_equipment AFTER INSERT OR UPDATE ON public.gym_equipment
FOR EACH ROW EXECUTE FUNCTION public.notify_fitpulse_equipment();

CREATE FUNCTION public.notify_fitpulse_maintenance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Condition and inspection changes already have an equipment-row event.
  IF NEW.note LIKE 'Condition set to %' OR NEW.note = 'Inspection completed' THEN RETURN NEW; END IF;
  PERFORM public.queue_fitpulse_notification(jsonb_build_object('type', 'info', 'eventType', 'equipment_maintenance',
    'title', 'Equipment updated', 'message', NEW.item || ': maintenance recorded.',
    'equipmentId', NEW.equipment_id, 'target', jsonb_build_object('section', 'Equipment')));
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_notify_maintenance AFTER INSERT ON public.gym_maintenance
FOR EACH ROW EXECUTE FUNCTION public.notify_fitpulse_maintenance();

CREATE FUNCTION public.notify_fitpulse_payment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE member_id uuid; member_name text; method_name text; alert jsonb;
BEGIN
  SELECT u.id, u.name INTO member_id, member_name FROM public.subscriptions s
    JOIN public.users u ON u.id = s.user_id WHERE s.subscription_id = NEW.subscription_id;
  SELECT m.method_name INTO method_name FROM public.payment_methods m WHERE m.method_id = NEW.method_id;
  alert := jsonb_build_object('type', 'success', 'eventType', 'payment_recorded', 'title', 'Payment recorded',
    'message', COALESCE(member_name, 'Member') || ' paid PHP ' || to_char(NEW.amount_paid, 'FM999999999990.00') ||
      ' by ' || COALESCE(method_name, 'unspecified method') || '.',
    'memberId', member_id, 'paymentId', NEW.payment_id, 'target', jsonb_build_object('section', 'Payments'));
  PERFORM public.queue_fitpulse_notification(alert);
  IF member_id IS NOT NULL THEN PERFORM public.queue_fitpulse_notification(alert, member_id); END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_notify_payment AFTER INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.notify_fitpulse_payment();

CREATE FUNCTION public.notify_fitpulse_checkin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE alert jsonb;
BEGIN
  alert := jsonb_build_object('type', 'success', 'eventType', 'qr_checkin', 'title', 'QR check-in recorded',
    'message', COALESCE(NULLIF(NEW.member_name, ''), 'Member') || ' checked in using QR.',
    'memberId', NEW.user_id, 'attendanceId', NEW.attendance_id, 'target', jsonb_build_object('section', 'Attendance'));
  PERFORM public.queue_fitpulse_notification(alert);
  PERFORM public.queue_fitpulse_notification(alert, NEW.user_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_notify_checkin AFTER INSERT ON public.attendance_logs
FOR EACH ROW EXECUTE FUNCTION public.notify_fitpulse_checkin();

CREATE FUNCTION public.notify_fitpulse_deletion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE section_name text; subject text;
BEGIN
  IF NEW.status <> 'completed' OR NEW.entity_kind = 'notification' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'completed' THEN RETURN NEW; END IF;
  END IF;
  section_name := CASE NEW.entity_kind WHEN 'account' THEN 'Members' WHEN 'equipment' THEN 'Equipment' ELSE 'Reports' END;
  subject := COALESCE(NEW.deleted->>'name', NEW.entity_kind || ' ' || COALESCE(NEW.entity_id, 'records'));
  PERFORM public.queue_fitpulse_notification(jsonb_build_object('type', 'info', 'eventType', 'deletion',
    'title', 'Records deleted', 'message', subject || ' deleted.',
    'memberId', CASE WHEN NEW.entity_kind = 'account' THEN NEW.entity_id END,
    'equipmentId', CASE WHEN NEW.entity_kind = 'equipment' THEN NEW.entity_id END,
    'actor', jsonb_build_object('id', NEW.actor_id, 'role', NEW.actor_role), 'deleted', NEW.deleted,
    'target', jsonb_build_object('section', section_name)), NULL, 'deletion-audit:' || NEW.id::text);
  RETURN NEW;
END;
$$;
CREATE TRIGGER fitpulse_notify_deletion AFTER INSERT OR UPDATE OF status ON public.fitpulse_deletion_audit
FOR EACH ROW EXECUTE FUNCTION public.notify_fitpulse_deletion();

CREATE FUNCTION public.publish_fitpulse_expired_memberships()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE member record; alert jsonb; event_key text;
BEGIN
  FOR member IN
    SELECT u.id, u.name, s.subscription_id, s.end_date FROM public.users u
    JOIN public.roles r ON r.role_id = u.role_id
    JOIN LATERAL (SELECT * FROM public.subscriptions latest WHERE latest.user_id = u.id
      ORDER BY latest.created_at DESC, latest.subscription_id DESC LIMIT 1) s ON true
    WHERE u.status = 'active' AND r.role_name IN ('user', 'member') AND s.end_date <= clock_timestamp()
  LOOP
    event_key := 'membership-expired:' || member.subscription_id::text || ':' || extract(epoch FROM member.end_date)::text;
    alert := jsonb_build_object('type', 'warning', 'eventType', 'membership_expired',
      'title', 'Membership expired', 'message', member.name || ' membership has expired.',
      'memberId', member.id, 'target', jsonb_build_object('section', 'Members', 'memberId', member.id));
    PERFORM public.queue_fitpulse_notification(alert, NULL, event_key || ':admin');
    PERFORM public.queue_fitpulse_notification(alert || jsonb_build_object('target',
      jsonb_build_object('section', 'Membership')), member.id, event_key || ':member');
  END LOOP;
END;
$$;

-- Read state belongs to the recipient, never to the shared admin event row.
CREATE VIEW public.fitpulse_pulsy_inbox AS
SELECT n.sequence_id, n.event_id AS id, u.id AS recipient_id,
  COALESCE(n.event->>'eventType', n.event->>'title') AS type, n.event->>'message' AS message,
  COALESCE(n.event->>'memberId', n.event#>>'{target,memberId}') AS related_member_id,
  n.event->>'equipmentId' AS related_equipment_id,
  CASE WHEN n.staff_only THEN 'admin' ELSE 'member' END AS role,
  s.read_at IS NOT NULL AS is_read, n.created_at, n.event, s.deleted_at
FROM public.rocky_notifications n
JOIN public.users u ON true JOIN public.roles r ON r.role_id = u.role_id
LEFT JOIN public.fitpulse_notification_state s ON s.user_id = u.id AND s.event_id = n.event_id
WHERE (n.staff_only AND r.role_name IN ('admin', 'staff')) OR (NOT n.staff_only AND n.user_id = u.id);
REVOKE ALL ON public.fitpulse_pulsy_inbox FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.fitpulse_pulsy_inbox TO service_role;

CREATE OR REPLACE FUNCTION public.read_fitpulse_inbox(p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(item ORDER BY sequence_id DESC), '[]'::jsonb) FROM (
    SELECT v.sequence_id, v.event || jsonb_build_object('id', v.id, 'read', v.is_read,
      'is_read', v.is_read, 'role', v.role, 'notification_type', v.type,
      'related_member_id', v.related_member_id, 'related_equipment_id', v.related_equipment_id,
      'receivedAt', to_char(v.created_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || '+08:00',
      'created_at', to_char(v.created_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || '+08:00') AS item
    FROM public.fitpulse_pulsy_inbox v WHERE v.recipient_id = p_user_id AND v.deleted_at IS NULL
    ORDER BY v.sequence_id DESC LIMIT 100
  ) inbox;
$$;

REVOKE ALL ON FUNCTION public.queue_fitpulse_notification(jsonb,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_fitpulse_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_fitpulse_equipment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_fitpulse_maintenance() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_fitpulse_payment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_fitpulse_checkin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_fitpulse_deletion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.publish_fitpulse_expired_memberships() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_fitpulse_expired_memberships() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
