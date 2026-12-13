# Supabase setup

1. Run `migrations/001_fitpulse_database.sql` in the SQL Editor. It extends the existing `users` and `roles` tables and uses the existing membership, payment, and attendance tables.
2. Run `migrations/008_reusable_qr_token.sql` after migration 001. Reusable unexpired member QR tokens are allowed; request IDs prevent duplicate scans.
3. Copy the project settings into `.env`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, the server-only `SUPABASE_SECRET_KEY`, and a stable random `JWT_SECRET`.
4. Run `npm install`, then start the API with `npm run server` and the web app with `npm run dev`.

The API stores profiles in `users`, memberships in `subscriptions`, attendance in `attendance_logs`, payments through `payments.subscription_id`, equipment and repair history in their Supabase tables, and photos in Supabase Storage.

Equipment categories use the list in `shared/equipmentCategories.js`. The Add Equipment form and Equipment Monitoring dropdown use the same values; older categories remain visible until edited.

To import records from an older `server/data.json`, run `npm run migrate:json-data` after configuring `.env`. The importer links accounts to existing Supabase Auth users by email, copies related records and local photos, and does not import password hashes. Keep the source file private until you verify the imported records.

## In-app notifications

Apply `migrations/005_admin_notifications.sql` after migration 001 to enable private notification dismissals. Set the expiry window in **Settings → Gym Preferences**.

Apply `migrations/029_rocky_notifications.sql` to persist Rocky's inbox and enable member expiry alerts. The admin analytics dashboard reads attendance, membership, revenue, and payment-method totals from the existing tables; it does not need another SQL migration.

Apply `migrations/030_member_name_parts.sql` and then `migrations/031_member_last_name.sql` after 029 to store `first_name` and `last_name` while keeping `users.name` as the combined display value. Migration 031 upgrades the earlier `surname` column/RPC name and should be applied before deploying the app version that sends `lastName`.

Apply `migrations/032_member_terms_acceptance.sql` after 031 to persist member terms acceptance. Apply `migrations/033_student_id_support.sql` after 032 and before deploying the updated ID choices; it allows the new student and government ID types in the face-template table and registration RPC.

Apply only migrations whose equivalent SQL is not already installed in the same Supabase project. TEAM's 034 session-revocation and 035 single-use-QR files are renumbered/adapted copies of reference migrations; skip them if you already ran their SQL. Apply 036 only if the reference's timestamped QR-rejection migration is absent. Use `checks/session_revocation.sql` to verify session-function grants. Migration 037 is a one-time upgrade from the reference Auth credential trigger for TEAM's confirmed-email flow; do not rerun it after it has been installed. These changes do not replace TEAM's Tesseract ID scanner or its recovery workflow.

Migrations 038-042 document earlier QR experiments. Apply migration 049_membership_lifetime_reusable_qr.sql after migration 048 and before deploying the matching API/web code. It clears old QR references and redemption-cache rows, but leaves attendance history untouched. Each member then receives one stable opaque QR for the current membership period. It works on later visits without a member refresh; the API and database recheck account status, membership dates, request ID, and cooldown on every scan. Members should reopen the QR page once after migration. Do not apply migration 039 after 049 because it restores single-use behavior.

FitPulse hands the one-time password to the administrator when a member is created. **Forgot password** uses Supabase Auth recovery. Set the API's `CLIENT_URL` to the frontend base URL and add `${CLIENT_URL}/?route=reset-password` to the project's Auth redirect allow list. Include the repository path for GitHub Pages project sites; custom recovery email templates should use `{{ .RedirectTo }}`.

Migration 009 retires Unlimited Monthly for new memberships. Historical subscriptions and payments keep their original plan.

Apply `migrations/026_configure_gcash_payment_method.sql` if GCash is missing from `payment_methods`. The migration adds it once and leaves an existing case-insensitive match intact.

## Clear a report category

Run `migrations/004_clear_report_records.sql` after migration 001 to enable the administrator-only **Clear all data** controls. These controls clear the selected report history after the administrator types `CLEAR` and confirms. Export a CSV copy first if you need the history.

Each clear is transactional. Payment clears affect all payments; Renewal clears affect payments linked to subscriptions after a member's first subscription. Member accounts, membership dates, equipment, and reminder receipts are preserved.

## Permanent member account deletion

Migrations 001 and 006 provide the Auth-to-profile cascade, linked-record cleanup, and a private readiness check. Migration 024 extends this cleanup to legacy accounts whose role is named `user`. Account deletion removes the member's payments, subscriptions, attendance, notifications, and QR credentials while retaining unrelated payment and maintenance history.

## Existing schema cleanup

Apply `migrations/025_remove_identity_verification.sql` after the existing migrations to remove the retired face and ID verification schema. It permanently deletes stored face templates, ID captures, and verification review history. This migration does not change member profiles, login, memberships, payments, or check-ins.

## Webcam QR check-in

In **Attendance**, use **Scan QR with webcam**. The browser needs QR support through the Barcode Detection API. The authenticated API verifies the membership QR and records the check-in. Members and unauthenticated callers cannot use the staff scanner route.
