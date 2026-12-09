-- Remove the short-lived inbox-code system. Member registration now validates
-- the admin-entered address format, account uniqueness, and recipient domain.
BEGIN;

DROP FUNCTION IF EXISTS public.invalidate_fitpulse_member_email_verification(text, uuid);
DROP FUNCTION IF EXISTS public.consume_fitpulse_member_email_verification(text, uuid);
DROP FUNCTION IF EXISTS public.verify_fitpulse_member_email_verification(text, uuid, text);
DROP FUNCTION IF EXISTS public.issue_fitpulse_member_email_verification(text, uuid, text);
DROP TABLE IF EXISTS public.fitpulse_member_email_verifications;

COMMIT;
NOTIFY pgrst, 'reload schema';
