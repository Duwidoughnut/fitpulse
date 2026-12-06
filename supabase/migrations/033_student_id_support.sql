-- Add student and additional government ID types to member enrollment.
-- Apply after migration 032_member_terms_acceptance.sql.
BEGIN;

ALTER TABLE public.fitpulse_face_templates
  DROP CONSTRAINT IF EXISTS fitpulse_face_templates_id_type_check;

ALTER TABLE public.fitpulse_face_templates
  ADD CONSTRAINT fitpulse_face_templates_id_type_check
  CHECK (id_type IN (
    'philid', 'ephilid', 'drivers_license', 'passport', 'student_id', 'umid',
    'sss_id', 'gsis_id', 'philhealth_id', 'postal_id', 'prc_id', 'voters_id', 'nbi_clearance'
  ));

CREATE OR REPLACE FUNCTION public.register_fitpulse_member_with_face_atomic(
  p_actor_id uuid, p_auth_user_id uuid, p_name text, p_email text, p_phone text,
  p_plan_id integer, p_record_payment boolean, p_method_name text,
  p_embedding double precision[], p_id_type text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  registration jsonb;
BEGIN
  IF p_embedding IS NULL
    OR array_length(p_embedding, 1) IS DISTINCT FROM 128
    OR p_id_type IS NULL
    OR p_id_type NOT IN (
      'philid', 'ephilid', 'drivers_license', 'passport', 'student_id', 'umid',
      'sss_id', 'gsis_id', 'philhealth_id', 'postal_id', 'prc_id', 'voters_id', 'nbi_clearance'
    ) THEN
    RAISE EXCEPTION 'REGISTRATION_FACE_INVALID' USING errcode = 'P0001';
  END IF;

  SELECT to_jsonb(public.register_fitpulse_member_atomic(
    p_actor_id => p_actor_id, p_auth_user_id => p_auth_user_id,
    p_name => p_name, p_email => p_email, p_phone => p_phone,
    p_plan_id => p_plan_id, p_record_payment => p_record_payment,
    p_method_name => p_method_name
  )) INTO registration;

  IF registration IS NULL OR registration->>'member_id' IS NULL THEN
    RAISE EXCEPTION 'REGISTRATION_INVALID_RESULT' USING errcode = 'P0001';
  END IF;

  INSERT INTO public.fitpulse_face_templates (user_id, embedding, id_type)
  VALUES ((registration->>'member_id')::uuid, p_embedding, p_id_type);

  RETURN registration;
END;
$$;

REVOKE ALL ON FUNCTION public.register_fitpulse_member_with_face_atomic(
  uuid, uuid, text, text, text, integer, boolean, text, double precision[], text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_fitpulse_member_with_face_atomic(
  uuid, uuid, text, text, text, integer, boolean, text, double precision[], text
) TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
