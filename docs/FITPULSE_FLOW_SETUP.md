# Account flows, email verification, and Pulsy setup

## Email verification — December 12, 2026

- SMTP connection and authentication passed. With user approval, one dummy admin-reset
  email and one dummy member-credentials email were accepted for the configured admin
  inbox. Inbox/Spam arrival was not independently verified; no real passwords changed.
- Read-only Supabase checks confirmed that the configured admin is active, has a matching
  confirmed Auth email, and has no pending password operation. Required recovery,
  credential-email, and registration RPCs are present.
- The running local forgot-password endpoint responded successfully to an invalid-email
  probe, which cannot issue a reset token or send mail.
- `server/routes/passwordRecoveryRoutes.test.js` verifies the actual admin recovery HTTP
  routes, including email normalization, single-use reset links, unknown-account privacy,
  and SMTP recipient rejection. Existing registration tests cover automatic credentials,
  failed delivery, and resend without duplicate accounts. All 244 server/shared tests passed.
- Three active member accounts have no recorded credential-email acceptance. They were
  not resent automatically because a resend replaces their temporary passwords.
- The user chose to retain `APP_BASE_URL=http://localhost:5173` for local development.
  Emails opened on another device will need a reachable frontend URL before deployment.

## Required setup

1. Apply `supabase/migrations/045_account_flows_and_notification_state.sql`, then
   `046_durable_deletion_audit.sql`, then `047_password_reset_five_minute_expiry.sql`,
   after the existing migrations through 044.
   These migrations have been reviewed but have **not** been executed against your
   Supabase project in this chat. Back up the database and validate them in a test
   project before production deployment.
2. Set the API environment below. Restart the Node API after changing it.
3. Deploy the frontend and API together with the migrations. Previously issued
   Supabase reset links must be replaced with newly requested FitPulse links.

```dotenv
APP_BASE_URL=https://your-frontend.example
CORS_ORIGINS=https://your-frontend.example

REACHER_URL=http://127.0.0.1:8080
REACHER_API_SECRET=copy-the-private-value-from-your-local-env-reacher-file
REACHER_TIMEOUT_MS=12000

SMTP_HOST=your-smtp-provider
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-authorized-sender
SMTP_PASS=your-provider-password-or-app-password
SMTP_FROM=FitPulse <your-authorized-sender@example.com>
```

Keep `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, and
`JWT_SECRET` configured as before. `APP_BASE_URL` replaces the old `CLIENT_URL`
fallback. It may include a deployment path such as `/gym`; CORS uses its origin.
No backend source file has a default localhost URL. Development URLs belong in
private environment configuration too.

For the API Docker container, pass this file at runtime with `--env-file .env`
or set `APP_BASE_URL` in the container's environment settings. `.dockerignore`
excludes `.env` from the image to keep credentials out of image layers. Changing
the host `.env` or restarting an existing container does not update its environment;
recreate the API container after changing these settings. For local development,
use your actual frontend address; for shared email links, use the public frontend URL.

Do not prefix SMTP, Reacher, JWT, or Supabase secret keys with `VITE_`. The browser
calls the FitPulse API; only the Node API calls Reacher, SMTP, and privileged SQL.
All new tables have Row Level Security (RLS), which controls database access;
browser roles have no grants. Only the server's service-role client executes the
new database functions.

## Reacher Docker service

The official image was downloaded and started with user approval. The image is
pinned by digest in `compose.reacher.yml`. The running container is
`fitpulse-reacher-reacher-1` and listens only on `127.0.0.1:8080`.

The generated `.env.reacher` contains the private service secret and is ignored
by Git. Copy its `REACHER_*` API settings into the API's private `.env` or hosting
environment. Its `REACHER_HELLO_NAME` and `REACHER_FROM_EMAIL` currently use reserved
`.invalid` placeholders for testing; replace them with your mail hostname and
authorized verification sender before checking real inboxes.

```powershell
docker compose -p fitpulse-reacher --env-file .env.reacher -f compose.reacher.yml up -d
docker compose -p fitpulse-reacher --env-file .env.reacher -f compose.reacher.yml ps
docker compose -p fitpulse-reacher --env-file .env.reacher -f compose.reacher.yml stop
```

The Node API also needs `REACHER_URL`, `REACHER_API_SECRET`, and
`REACHER_TIMEOUT_MS`. A host-run API uses `http://127.0.0.1:8080`. A Docker API
must join `fitpulse-reacher_default` and use `http://reacher:8080`; loopback inside
the API container points to the API itself. Pass the matching private secret to
the API at container creation, and recreate it after changing environment values.
Both containers can then communicate privately without publishing Reacher to
other devices. The browser continues to call `/api/admin/members/email-check`.

On this machine Docker's CLI directory is not on PATH. Its executable is
`C:\Users\geeze\AppData\Local\Programs\DockerDesktop\resources\bin\docker.exe`.
Add that directory to the current PowerShell process's PATH when invoking it, so
Docker can find its credential helper. This chat did not change the system PATH.

Earlier host-side port-25 probes timed out. On December 10, 2026, fresh probes
from the API container reached both Google and Microsoft mail servers on port 25.
The configured sender inbox also returned `safe` through the real Reacher service.
Port 25 is currently reachable from Docker; recheck it when moving networks or
hosts. If it becomes blocked, use a host with port 25 allowed, a configured
SMTP-capable SOCKS5 proxy, or a hosted verification service. Reacher's official
configuration supports proxy settings; never expose its endpoint or secret to
frontend code.

After connecting the API to Reacher, live authenticated validation requests
returned 422 for a reserved invalid domain, 400 for malformed email syntax, and
409 for duplicate account details. The 31 email-verification and member-registration
tests passed. These checks did not create a member or send an email.

References: [Reacher backend](https://github.com/reacherhq/check-if-email-exists/tree/master/backend),
[configuration](https://github.com/reacherhq/check-if-email-exists/blob/master/backend/backend_config.toml).

`safe` passes; `invalid` blocks. Risky, unknown, catch-all, malformed responses,
timeouts, and service outages show warnings that require an explicit admin
acknowledgement. Reacher estimates deliverability; only possession of the inbox
can establish ownership. A signed 15-minute check ticket binds its result to the
submitted name/email; registration repeats duplicate checks and verifies the ticket.

## How the flows work

Password reset stores only a SHA-256 hash of a random 256-bit token. The database
sets a five-minute deadline from the request and consumes the token once. The form
has no countdown; the database checks expiry again on submission. The link token stays in the URL
fragment rather than the static host's query logs. Supabase Auth stores the actual
password hash. Both admin and member accounts use this same reset flow.

Password writes use database operation guards and session-version checks. Reset,
resend, member password changes, admin member password changes, and the admin
password CLI cannot overwrite each other using stale authorization. Successful
finalization invalidates sessions again. A confirmed provider rejection releases
the reset guard. A lost/uncertain Auth response deliberately keeps the guard:
an administrator must reconcile the Auth account before clearing it. Automatic
takeover could let a delayed request overwrite a newer password. Stop password
writes while performing direct maintenance in the Supabase dashboard.

Registration keeps the existing atomic SQL registration and Supabase Auth
hashing. Confirmed PostgreSQL rejection cleans up the newly created Auth account;
unknown network outcomes require reconciliation instead of deleting a possibly
committed member. Name reservations prevent concurrent duplicate registrations
without removing existing accounts that happen to share a name.

Welcome email contains the member's name, email, plan, temporary password,
membership dates in Manila `mm/dd/yyyy`, login URL, and first-login password-change
instruction. SMTP recipient acceptance is required for Done. Actual inbox arrival
can still fail later (for example, a bounce). A failed send returns a saved account
with pending delivery, and the admin sees Resend email. Resend generates a new
temporary password; no plaintext password is persisted or returned to the UI.
If the original dialog was closed, open that member's profile to resend a pending
credentials email after refresh.

Pulsy keeps per-user read/deleted state in Supabase. Event rows remain as permanent
deduplication keys; expiry keys already include membership identity and end date.
Deleting a message never deletes its event key. Stored local alerts and seed
notifications are no longer loaded. Refresh/focus/30-second polling fetches an
authoritative inbox; stale polls cannot undo successful read/delete actions.
Local storage retains only appearance, snooze, position and popup-delivery preferences.

Deletion audit records store type, actor, deleted subject and timestamp. Equipment,
report/payment/attendance/maintenance deletions save their audit in the deletion
transaction. Notification dismissals are audited in their state transaction.
Account deletion first stores intent; the actual profile cascade completes it
transactionally. Direct Supabase account deletions record the database principal
when no application actor is available. Existing restrictions on deleting
admin/staff accounts through the FitPulse UI remain enforced. Pulsy's normal
two-second popup is unchanged; its best-effort delivery cannot erase the audit.

## Verification

- Isolated HTTP/service tests cover valid/expired/replayed reset links, mismatched
  passwords, duplicate names/emails, invalid inboxes, warning acknowledgement,
  email acceptance/rejection, resend and concurrent-operation protection, deletion
  metadata, and two-device notification state with user isolation.
- Browser fixture checks use the real reset component and synthetic API responses.
  They cover password hints, mismatch, show/hide, success/expired states, and
  phone/tablet/laptop layouts in light/dark themes. No real password was changed.
- Real Reacher HTTP check: `nobody@fitpulse.invalid` returned `invalid`.
  A request without its private header was rejected with HTTP 400.
- No real welcome/reset email was sent. No production member, payment, photo,
  notification, or Supabase Auth record was created, changed or deleted.
- Live Supabase migration execution, real SMTP delivery and two physical devices
  still require a configured test project and mail credentials.
- The full test run has four existing failures in `MemberUpdateService.test.js`:
  “prepares an Auth update when the email changes”, “does not modify the original
  member object”, “rejects an email already used by another member”, and “allows
  an email that no other member uses”. These expect an older admin email-edit
  policy; the unchanged service requires members to confirm email changes in Settings.

The latest complete local run: 227 tests, 223 passed, the four existing failures
above. Production build and UI render checks passed. Live browser checks included
the former 60-second countdown expiring and the Request a new link button
navigating to Forgot password.

Run focused tests with Node's built-in test runner, `node scripts/test-ui-render.mjs`,
and `npm run build`. For a disposable browser-only reset preview, run
`node scripts/flow-preview.mjs`, then visit `http://127.0.0.1:4188/__flow/reset`.
Add `?theme=light` or `?expired=1` to the fixture URL. This preview never calls
Supabase or SMTP and is not imported by the production app.

Suggested commit: `fix: secure account recovery and sync Pulsy notification state`.

## Files changed

- `compose.reacher.yml`
- `docs/FITPULSE_FLOW_FIX_PLAN.md`
- `docs/FITPULSE_FLOW_SETUP.md`
- `scripts/admin-password.mjs`
- `scripts/flow-preview.mjs`
- `server/bootstrap/createFitPulseApp.test.js`
- `server/bootstrap/registerApiRoutes.js`
- `server/config/runtimeConfig.js`
- `server/lib/database.js`
- `server/repositories/ChangePasswordRepository.js`
- `server/repositories/MemberDeletionRepository.js`
- `server/repositories/PasswordRecoveryRepository.js`
- `server/repositories/ReportRepository.js`
- `server/routes/accounts.js`
- `server/routes/equipmentRoutes.js`
- `server/routes/events.js`
- `server/routes/memberRegistration.js`
- `server/routes/memberRegistration.test.js`
- `server/routes/memberUpdateRoutes.js`
- `server/routes/notificationState.test.js`
- `server/routes/notifications.js`
- `server/routes/passwordLogin.js`
- `server/routes/passwordLoginFace.test.js`
- `server/routes/passwordRecoveryRoutes.js`
- `server/routes/reports.js`
- `server/services/ChangePasswordService.js`
- `server/services/ChangePasswordWorkflow.js`
- `server/services/ChangePasswordWorkflow.test.js`
- `server/services/MemberDeletionWorkflow.js`
- `server/services/MemberRegistrationService.js`
- `server/services/MemberRegistrationWorkflow.js`
- `server/services/MemberRegistrationWorkflow.test.js`
- `server/services/MemberUpdateWorkflow.js`
- `server/services/ReportWorkflow.js`
- `server/services/deletionAudit.test.js`
- `server/services/emailTemplates.js`
- `server/services/emailVerification.js`
- `server/services/emailVerification.test.js`
- `server/services/fitPulseEvents.js`
- `server/services/flowFixes.test.js`
- `server/services/guardedPasswordUpdate.js`
- `server/services/guardedPasswordUpdate.test.js`
- `server/services/memberCredentialEmail.js`
- `server/services/memberCredentialEmail.test.js`
- `server/services/passwordResetLinks.js`
- `server/services/passwordResetLinks.test.js`
- `shared/memberIdentity.js`
- `src/components/MemberEmailStatus.jsx`
- `src/components/admin/AdminMemberDialogs.jsx`
- `src/components/admin/AdminStaffDialogs.jsx`
- `src/components/mobile/CreateMemberSheet.jsx`
- `src/components/pulsy/PulsyAssistant.jsx`
- `src/pages/AdminStaffPage.jsx`
- `src/pages/ResetPassword.css`
- `src/pages/ResetPassword.jsx`
- `src/utils/api.js`
- `supabase/migrations/045_account_flows_and_notification_state.sql`
- `supabase/migrations/046_durable_deletion_audit.sql`
- `supabase/migrations/047_password_reset_five_minute_expiry.sql`

Private generated configuration: `.env.reacher` (ignored by Git; secret not printed).
