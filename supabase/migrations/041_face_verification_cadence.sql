BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS face_verified_at timestamptz;

COMMENT ON COLUMN public.users.face_verified_at IS
  'Most recent successful member face-login verification; the timestamp controls the 14-day verification interval.';

COMMIT;
NOTIFY pgrst, 'reload schema';
