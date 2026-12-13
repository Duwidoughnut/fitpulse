-- Run after migration 048 in the SQL Editor. Every fixture and notification rolls back.
BEGIN;
DO $$
DECLARE
  member_id uuid := gen_random_uuid(); admin_id uuid := gen_random_uuid(); equipment_id uuid := gen_random_uuid();
  second_admin_id uuid := gen_random_uuid(); rolled_back_equipment_id uuid := gen_random_uuid();
  subscription_id uuid := gen_random_uuid(); payment_id uuid;
  member_role public.roles.role_id%TYPE; admin_role public.roles.role_id%TYPE;
  plan_id public.membership_plans.plan_id%TYPE;
  method record; inbox jsonb; event_id text; total_before bigint; total_after bigint;
BEGIN
  SELECT role_id INTO member_role FROM public.roles WHERE role_name IN ('member', 'user') LIMIT 1;
  SELECT role_id INTO admin_role FROM public.roles WHERE role_name = 'admin' LIMIT 1;
  SELECT p.plan_id INTO plan_id FROM public.membership_plans p LIMIT 1;
  IF member_role IS NULL OR admin_role IS NULL OR plan_id IS NULL THEN RAISE EXCEPTION 'Configure roles and a membership plan first'; END IF;

  INSERT INTO public.users(id, role_id, name, email, status)
  VALUES (admin_id, admin_role, 'Pulsy test admin ' || admin_id, admin_id || '@example.invalid', 'active'),
    (second_admin_id, admin_role, 'Pulsy second admin ' || second_admin_id, second_admin_id || '@example.invalid', 'active'),
    (member_id, member_role, 'Pulsy test member ' || member_id, member_id || '@example.invalid', 'active');
  ASSERT NOT has_table_privilege('anon', 'public.fitpulse_pulsy_inbox', 'SELECT'), 'Anonymous users can access the inbox view';
  ASSERT NOT has_table_privilege('authenticated', 'public.fitpulse_pulsy_inbox', 'SELECT'), 'Browser clients can access the privileged inbox view';
  ASSERT NOT has_function_privilege('authenticated', 'public.read_fitpulse_inbox(uuid)', 'EXECUTE'), 'Browser clients can supply arbitrary recipient IDs';

  BEGIN
    INSERT INTO public.gym_equipment(id, name, category, condition)
      VALUES (rolled_back_equipment_id, 'Pulsy rolled back equipment', 'Cardio', 'Good');
    ASSERT EXISTS (SELECT 1 FROM public.rocky_notifications WHERE event->>'equipmentId' = rolled_back_equipment_id::text), 'Notification was not part of the business transaction';
    RAISE SQLSTATE 'ZX001' USING MESSAGE = 'Rollback the synthetic business action';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
  END;
  ASSERT NOT EXISTS (SELECT 1 FROM public.gym_equipment WHERE id = rolled_back_equipment_id), 'Business rollback failed';
  ASSERT NOT EXISTS (SELECT 1 FROM public.rocky_notifications WHERE event->>'equipmentId' = rolled_back_equipment_id::text), 'Rolled-back action left a notification';
  ASSERT EXISTS (SELECT 1 FROM public.fitpulse_pulsy_inbox WHERE recipient_id = admin_id
    AND type = 'member_created' AND related_member_id = member_id::text), 'New member notification missing';

  UPDATE public.users SET phone_number = '09990000000' WHERE id IN (admin_id, member_id);
  ASSERT (SELECT count(*) FROM public.fitpulse_pulsy_inbox WHERE recipient_id = admin_id
    AND type = 'profile_updated' AND related_member_id IN (admin_id::text, member_id::text)) = 2, 'Profile notifications missing';

  INSERT INTO public.gym_equipment(id, name, category, condition) VALUES (equipment_id, 'Pulsy test equipment', 'Cardio', 'Good');
  UPDATE public.gym_equipment SET condition = 'Needs Maintenance' WHERE id = equipment_id;
  UPDATE public.gym_equipment SET condition = 'Good' WHERE id = equipment_id;
  ASSERT (SELECT count(*) FROM public.fitpulse_pulsy_inbox WHERE recipient_id = admin_id
    AND related_equipment_id = equipment_id::text) = 3, 'Equipment add/update/maintenance notifications missing';

  INSERT INTO public.subscriptions(subscription_id, user_id, plan_id, start_date, end_date, status)
    VALUES (subscription_id, member_id, plan_id, now() - interval '31 days', now() - interval '1 second', 'active');
  PERFORM public.publish_fitpulse_expired_memberships();
  SELECT count(*) INTO total_before FROM public.rocky_notifications WHERE event->>'memberId' = member_id::text AND event->>'eventType' = 'membership_expired';
  PERFORM public.publish_fitpulse_expired_memberships();
  SELECT count(*) INTO total_after FROM public.rocky_notifications WHERE event->>'memberId' = member_id::text AND event->>'eventType' = 'membership_expired';
  ASSERT total_before = 2 AND total_after = total_before, 'Expiry is missing or duplicated';

  FOR method IN SELECT * FROM public.payment_methods WHERE lower(method_name) IN ('cash', 'gcash') LOOP
    payment_id := gen_random_uuid();
    INSERT INTO public.payments(payment_id, subscription_id, method_id, amount_paid)
      VALUES (payment_id, subscription_id, method.method_id, 500);
    ASSERT EXISTS (SELECT 1 FROM public.fitpulse_pulsy_inbox WHERE recipient_id = admin_id
      AND type = 'payment_recorded' AND event->>'paymentId' = payment_id::text AND message LIKE '%' || method.method_name || '%'), 'Payment notification missing';
  END LOOP;
  ASSERT (SELECT count(*) FROM public.payment_methods WHERE lower(method_name) IN ('cash', 'gcash')) = 2, 'Configure both Cash and GCash to test both methods';

  INSERT INTO public.attendance_logs(user_id, member_name, check_in_time, entry_type)
    VALUES (member_id, 'Pulsy test member', clock_timestamp(), 'ESP32-CAM');
  ASSERT EXISTS (SELECT 1 FROM public.fitpulse_pulsy_inbox WHERE recipient_id = admin_id
    AND type = 'qr_checkin' AND related_member_id = member_id::text), 'QR check-in notification missing';
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.read_fitpulse_inbox(member_id)) item
    WHERE item->>'role' = 'admin'), 'Admin notifications leaked into the member inbox';

  PERFORM public.delete_fitpulse_record_audited(admin_id, 'equipment', equipment_id);
  PERFORM public.delete_fitpulse_record_audited(admin_id, 'payments', payment_id);
  DELETE FROM public.users WHERE id = member_id;
  ASSERT EXISTS (SELECT 1 FROM public.fitpulse_pulsy_inbox WHERE recipient_id = admin_id
    AND type = 'deletion' AND related_member_id = member_id::text), 'Account deletion notification missing';
  ASSERT EXISTS (SELECT 1 FROM public.fitpulse_pulsy_inbox WHERE recipient_id = admin_id
    AND type = 'deletion' AND related_equipment_id = equipment_id::text), 'Equipment deletion notification missing';

  inbox := public.read_fitpulse_inbox(admin_id);
  ASSERT jsonb_array_length(inbox) >= 7, 'Inbox did not load saved events';
  event_id := inbox->0->>'id';
  ASSERT (inbox->0->>'created_at') LIKE '%+08:00', 'Inbox timestamp is not Manila time';
  PERFORM public.set_fitpulse_notification_state(admin_id, 'read', ARRAY[event_id]);
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(public.read_fitpulse_inbox(admin_id)) item
    WHERE item->>'id' = event_id AND (item->>'is_read')::boolean), 'Read state did not persist';
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(public.read_fitpulse_inbox(second_admin_id)) item
    WHERE item->>'id' = event_id AND NOT (item->>'is_read')::boolean), 'One administrator marked another administrator inbox as read';
  PERFORM public.set_fitpulse_notification_state(admin_id, 'dismiss', ARRAY[event_id]);
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.read_fitpulse_inbox(admin_id)) item
    WHERE item->>'id' = event_id), 'Notification deletion did not persist';
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(public.read_fitpulse_inbox(second_admin_id)) item
    WHERE item->>'id' = event_id), 'One administrator cleared another administrator inbox';
  PERFORM public.set_fitpulse_notification_state(admin_id, 'restore', ARRAY[event_id]);
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(public.read_fitpulse_inbox(admin_id)) item
    WHERE item->>'id' = event_id), 'Undo deletion did not restore the notification';
  PERFORM public.set_fitpulse_notification_state(admin_id, 'dismiss', NULL);
  ASSERT public.read_fitpulse_inbox(admin_id) = '[]'::jsonb, 'Clear all did not clear the complete inbox';
  RAISE NOTICE 'PASS: all seven event categories, atomic saved rows, expiry deduplication, read/delete state, Manila timestamps, and clear all';
END;
$$;
ROLLBACK;
