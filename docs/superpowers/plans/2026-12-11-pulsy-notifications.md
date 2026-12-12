# Pulsy notifications implementation plan

**Goal:** Persist all seven requested event categories and show them in the existing admin Pulsy inbox.

**Architecture:** Retain `rocky_notifications` and per-user `fitpulse_notification_state`. Database triggers record business events atomically; API actions send refresh hints instead of duplicate notifications. The existing expiry worker saves deduplicated membership alerts. A service-only view exposes normalized fields with Manila timestamps. React uses the existing inbox/state APIs, SSE, and polling.

**Constraints:** Preserve the current design, plain CSS, role boundaries, existing work, and dependencies. Never test deletions against real gym records. Keep timestamp storage as `timestamptz`; display Asia/Manila.

## Investigation

- Both notification tables and `read_fitpulse_inbox` exist and return HTTP 200 in the configured Supabase project.
- Existing browser suite passes; a current crash has not been reproduced.
- Confirmed defects: admin payment filtering, missing profile events, unawaited event writes, live-only fallback after persistence errors, overwritten pop-ups, priority-based rather than newest-first ordering, and clear-all affecting only the visible page.

## Tasks

- [x] Add failing backend and browser checks for admin payments, persistence failures, saved event categories, unread state, role isolation, burst pop-ups, ordering, and clear-all.
- [x] Add migration 048 with atomic business-event triggers, normalized inbox fields, and private permissions. Add a rollback-only SQL verification script for the seven categories.
- [x] Change existing API event hooks to refresh database-backed events, await asynchronous hooks, retain durable scheduled expiry writes, and make missing-schema errors actionable in server logs.
- [x] Repair Pulsy filtering, queued two-second pop-ups, newest-first ordering, all-record clearing, and drag attachment without changing the palette or layout.
- [x] Run focused/full Node tests, build, existing/new browser checks, and live read-only diagnostics.
- [ ] Apply and execute the rollback-only SQL test in Supabase. User explicitly deferred manual SQL application until later.

## Verification ledger

- Baseline: existing browser suite passed; existing live admin inbox returned 30 saved alerts with valid timestamps.
- Ruling: use database triggers rather than a second notifications table so successful business writes cannot lose notifications when a browser closes or the API exits between writes.
- Ruling: clearing notifications must not create another notification; business-record deletion still does.
- Review: corrected the SQL test's numeric plan/role declarations to column `%TYPE`; a failing regression reproduced duplicate expiry emails/inbox alerts and now passes with the database expiry worker as the sole persistence owner.
- Live inspection found an existing `pulsy_notifications` compatibility object, so the new normalized view is `fitpulse_pulsy_inbox`; existing objects/history remain intact. The last live inbox still returned older fields, so deployment is pending.
- Verification: 255 Node/reminder tests passed, production build passed, UI render checks passed, browser checks passed for all seven categories, expressions, ordering, badge, queue, drag attachment, persistence, and member isolation. Browser APIs are isolated fixtures and do not establish live SQL trigger execution.
