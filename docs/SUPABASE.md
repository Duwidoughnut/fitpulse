# Supabase setup

FitPulse has `@supabase/supabase-js` installed and a server client factory in
`server/lib/supabase.js`. The local `.env` holds the existing SEMPROJ project's
Supabase settings. `.env` is ignored by Git and blocked by the Vite development server.

Run `npm run check:supabase` from this project to check Supabase Auth admin access
and read access to the existing `roles` table. The command does not change remote
accounts or records and does not print keys or account details. It requires Node
22 or later, as required by the installed Supabase package; this machine uses Node 24.
The package runtime requirement and GitHub Pages build both specify Node 22 or later.

The server client reads `SUPABASE_URL` and `SUPABASE_SECRET_KEY` after the environment
has loaded. Session persistence and refresh are disabled. Sign-in can still change
the client's session in memory, so keep this administrator client separate from
member sign-in operations. Sign-in and recovery use a fresh publishable-key client
for every request; the administrator client never signs in as a member.

Secret keys bypass Row Level Security (RLS), the database rules that control which
rows a user can access. Keep the secret in server code and never in a `VITE_*`
variable or Git. The API must still enforce admin, staff, and member permissions.
Future direct browser access requires a publishable key and appropriate RLS policies.

## Account integration

`ACCOUNT_PROVIDER=supabase` enables Supabase Auth and cloud profile/role reads and
writes. `ACCOUNT_PROVIDER=local` retains the local account provider for isolated
development and tests. Run `npm run migrate:supabase` to see the migration summary;
add `-- --apply` to import missing identities with their existing bcrypt hashes.
Every saved migration keeps a private database backup.

Account UUIDs remain the keys for attendance, payments, photos, and membership QR.
The shorter `memberCode` is a display/search code, not an authentication credential.
Cloud Auth and profile IDs are mapped separately, so an existing cloud profile
with a different UUID never changes historical record ownership.

Existing cloud identities are not overwritten merely because their email matches.
They remain pending until the owner verifies both accounts. Pending legacy users
can keep their current FitPulse login; their Profile page provides a cloud-account
link form. Linking explicitly chooses the existing cloud password for future
sign-in and leaves the remote password unchanged. Once linked, failed cloud login
never falls back to a local hash. Unrelated cloud accounts and retired demo accounts
cannot sign in without a real local account mapping.

New members receive a cloud login, linked profile, unique display code, automatic
membership QR, and a temporary password shown once to the administrator. The API
enforces the first-password-change flag. Welcome emails are optional when SMTP is
configured; email failure does not delete a successfully created member.

Name and contact updates keep the profile and Auth metadata in sync. Email changes
require the current password and confirmation from both email inboxes. Password changes
clear the forced-change flag and invalidate older FitPulse sessions. Recovery uses
one-use Supabase recovery hashes, or a verified recovery session whose ID is consumed
to prevent refreshed-token replay. Ordinary login tokens cannot reset passwords.
When using Supabase's built-in recovery email delivery, set the API's `CLIENT_URL`
to the frontend base URL and add the resulting recovery callback to the project's
Auth redirect allowlist. Also allow `CLIENT_URL` itself for email-change confirmations.
FitPulse sends `${CLIENT_URL}/?route=reset-password` and
supports Supabase's PKCE code callback. For local development, allow
`http://localhost:5173/?route=reset-password`. For GitHub Pages, include the
project base path, such as `https://<owner>.github.io/<repo>/?route=reset-password`.
If a custom recovery email template is used, its link must honor the requested
redirect URL (`{{ .RedirectTo }}`).

Membership dates/QR, attendance, payment ledgers, equipment, settings, and photos
remain in local storage during this account migration. Weekly costs ₱200 and lasts
exactly 7 days; all expiry timestamps use elapsed plan days and display Asia/Manila.
An active cloud identity never reactivates an inactive local membership.

Apply only migrations whose equivalent SQL is not already installed in this Supabase
project. TEAM's `034_revoke_fitpulse_sessions.sql` matches the reference session
revocation migration, and TEAM's `035_single_use_member_qr.sql` is the renumbered
reference single-use QR migration. If you already ran those SQL files, skip them.
Apply `036_qr_scan_rejections.sql` only if the reference timestamped rejection
migration is not already installed. Verify session-function permissions with the
read-only `supabase/checks/session_revocation.sql` query. Older FitPulse login tokens
without a per-session ID require users to sign in once after the session update.

Migrations 038-042 document earlier QR experiments. Apply migration 049_membership_lifetime_reusable_qr.sql after migration 048 and before deploying the matching API/web code. It clears old QR references and redemption-cache rows, but leaves attendance history untouched. Each member then receives one stable opaque QR for the current membership period. It works on later visits without a member refresh; the API and database recheck account status, membership dates, request ID, and cooldown on every scan. Members should reopen the QR page once after migration. Do not apply migration 039 after 049 because it restores single-use behavior.

Apply `037_sync_fitpulse_auth_credentials.sql` once when upgrading from the reference
Auth credential trigger. It replaces that trigger with TEAM-compatible confirmed-email
sync; it does not need to be rerun. TEAM's Tesseract OCR and ID support remain in
`server/biometrics/verify.py`.

Run `npm run test:server`, `npm run test:supabase`, and `npm run test:supabase:api`
for isolated local, provider service, and API integration checks. The API integration
check runs the real Supabase client against a simulated project. These tests do not
contact the team's cloud database or send emails. `npm run check:email` checks SMTP
connection and authentication without sending a message.
The hybrid storage is intended for one API process. Production deployment should
move remaining records to transactional database operations; cloud Auth, profile
writes, and JSON commits cannot be one atomic transaction. Supabase Storage for
photos remains a separate integration.

References: [JavaScript client initialization](https://supabase.com/docs/reference/javascript/initializing)
and [API key security](https://supabase.com/docs/guides/getting-started/api-keys).
