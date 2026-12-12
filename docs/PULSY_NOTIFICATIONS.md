# Pulsy notification changes

## Deployment status

The user chose to apply the SQL manually later. Migration 048 and the rollback-only SQL test have **not been verified as applied/executed** against the live database. Do not claim all seven live database events have passed yet.

1. Apply migrations through `047_password_reset_five_minute_expiry.sql`, then apply `supabase/migrations/048_pulsy_business_notifications.sql`.
2. Run `supabase/tests/pulsy_notifications.sql` in the SQL Editor. It checks all seven event categories, Cash and GCash, expiry deduplication, atomic rollback, permissions, independent administrator state, and read/delete/restore/clear behavior. It ends with `ROLLBACK`; test data is never committed. If SQL Editor stops on an error, run `ROLLBACK;` before retrying.
3. Run `node scripts/check-pulsy.mjs`. All four probes must pass.
4. Restart the Node API and deploy the updated frontend with it.

Do not delete the existing `pulsy_notifications` object. Read-only inspection found it already exists with the older event columns. The new normalized view is named `fitpulse_pulsy_inbox` to avoid overwriting that object.

## Confirmed problems

- The React provider explicitly discarded every admin payment notification in both live delivery and inbox snapshots.
- The API broadcast an unsaved event when database persistence failed, creating temporary notifications that disappeared after refresh.
- Profile updates had no notification hook. Several other hooks started asynchronous work without waiting for it.
- Concurrent events replaced the active popup, expiry priority overrode chronological ordering, and clear-all only dismissed the currently loaded IDs.
- The expiry email and the new expiry worker initially produced different deduplication IDs. A failing regression test reproduced the duplicate; the expiry worker is now the single owner of expired inbox alerts.

No uncaught Pulsy exception was reproduced in the original isolated browser suite. The original live inbox returned HTTP 200 with the old fields. Later checks exposed the existing object-name conflict described above. A successful table-presence probe alone does not prove migration 048 is installed; the diagnostic now requires the new view's columns.

## How it works

Admin/staff Pulsy hides generic record-deletion notices in live popups, fallback toasts,
unread counts, and saved inbox snapshots. Both deletion metadata and older
"Records deleted" titles are recognized. The saved events and deletion audit remain intact.

`rocky_notifications` retains the existing event history. Database triggers save new business events in the same transaction as account creation, profile changes, equipment writes, payment inserts, QR attendance, and completed deletion audits. A failed transaction cannot leave a successful event behind. Record and account deletion notifications retain names and IDs after the original records are gone.

`fitpulse_notification_state` stores each recipient's read/deleted state. Marking a shared admin event read or deleted does not change another administrator's state. Notification dismissal remains audited but does not create a new notification that would immediately refill an emptied inbox.

The private `fitpulse_pulsy_inbox` view exposes `id`, business `type`, `message`, `related_member_id`, `related_equipment_id`, `role`, `is_read`, and `created_at`, together with the existing event JSON and recipient key. Timestamps are stored as PostgreSQL `timestamptz` and returned/displayed in Asia/Manila (`+08:00`). The existing API's `type` remains its visual severity; `notification_type` carries the business type.

API actions send an SSE refresh hint after their database write instead of inserting a second notification. The frontend also polls every five seconds and refreshes on focus. This keeps browser refreshes, re-login, missed SSE messages, and multiple API instances consistent. The current inbox loads the newest 100 records; clear-all applies to the recipient's complete saved history.

The existing backend worker calls `publish_fitpulse_expired_memberships()` at startup and every minute. The function saves one admin event and one member event per expired membership period. Unique event IDs prevent duplicate inserts. Successful expiry emails save their delivery receipt without creating a second expiry notification.

The SQL view and RPCs are private to the backend service role. The backend uses the authenticated recipient ID, and SQL checks that recipient's actual database role. Member inboxes receive their own payment/check-in/expiry events and never the shared admin feed.

## Existing API endpoints

| Action | Endpoint/body |
| --- | --- |
| Load saved notifications | `GET /api/events/inbox` |
| Mark one read | `PATCH /api/events/state` with `{ "action": "read", "ids": ["event-id"] }` |
| Mark all read | Same endpoint with `{ "action": "read" }` |
| Delete one | Same endpoint with `{ "action": "dismiss", "ids": ["event-id"] }` |
| Clear all | Same endpoint with `{ "action": "dismiss" }` |
| Undo deletion | Same endpoint with `{ "action": "restore", "ids": ["event-id"] }` |
| Live delivery | Existing `/api/events/ticket` and `/api/events` stream |

## Verification

| Check | Result |
| --- | --- |
| Core Node tests plus reminder tests | 255 passed, zero failed |
| Production build | Passed |
| UI render checks | Passed |
| Real browser checks with isolated API fixtures | Passed |
| Seven categories, Cash/GCash display, happy/sad/wink | Passed in browser fixtures |
| Two-second queued popups, timestamp display, 9+ badge, newest first | Passed in browser fixtures |
| Read/delete/clear after reload, member isolation, panel dragging | Passed in browser fixtures |
| Live schema/read-only API diagnostics | Existing tables/inbox reachable; new normalized columns were not active at the last check |
| Seven events saved by live SQL triggers | Pending manual migration and rollback SQL test |

Browser fixtures do not count as proof that the production SQL triggers ran. No real gym accounts, payments, attendance, or equipment were created/deleted by these checks; no real email was sent.

## Files edited

| Files | Change |
| --- | --- |
| `supabase/migrations/048_pulsy_business_notifications.sql` | New atomic event triggers, expiry publisher, private normalized view, Manila inbox metadata |
| `supabase/tests/pulsy_notifications.sql` | Rollback-only database verification |
| `server/services/fitPulseEvents.js` | Database refresh hints, awaited payment hooks, no unsaved fallback |
| `server/services/rockyMembershipAlerts.js` | Call the database expiry publisher every minute |
| `server/services/membershipReminders.js` | Await upcoming events; prevent duplicate expired events after email acceptance |
| `server/services/EquipmentWorkflow.js`, `AttendanceWorkflow.js`, `ReportWorkflow.js` | Await notification hooks |
| `server/bootstrap/createFitPulseApp.js`, `registerApiRoutes.js` | Wire the expiry database client and profile refresh hooks |
| `server/routes/memberRegistration.js`, `activityPaymentRoutes.js`, `membershipRenewal.js` | Await saved-event refresh hints for membership/payment actions |
| `server/routes/equipmentRoutes.js`, `scanner.js` | Refresh the atomic equipment/QR events |
| `server/routes/profileUpdateRoutes.js`, `memberUpdateRoutes.js` | Refresh after successful profile updates |
| `server/routes/events.js` | Controlled 503 responses and useful server diagnostics for unavailable inbox storage |
| `src/components/pulsy/PulsyAssistant.jsx` | Show admin payments, queue popups, use newest-first ordering, keep individual expiry messages, clear all saved records, attach the panel during dragging |
| `src/components/pulsy/pulsy.css` | Timestamp styling using existing color tokens |
| `server/services/fitPulseEvents.test.js`, `rockyMembershipAlerts.test.js`, `server/routes/notificationState.test.js` | Persistence, expiry retry, and schema-error coverage |
| `server/routes/events.test.js`, `memberRegistration.test.js` | Align existing event-hook tests with database refresh hints |
| `scripts/test-ui-feedback-browser.mjs`, `ui-feedback-fixture.jsx` | Seven-event browser coverage, expressions, persistence, queue timing, role isolation, dragging, and reliable reloads |
| `scripts/test-membership-reminders.mjs` | Test current admin-only inbox rules, actual email receipts, and expiry deduplication |
| `scripts/check-pulsy.mjs` | Read-only schema/connection diagnostic |
| `docs/superpowers/plans/2026-12-11-pulsy-notifications.md`, this file | Implementation and deployment records |

Suggested commit after SQL verification: `fix: persist Pulsy business notifications and sync admin inbox`.
