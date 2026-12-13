# FitPulse account and notification fixes

The user’s six-part request is the implementation specification. Preserve React,
Express, Supabase Auth, plain CSS, the existing enrollment checks and clay theme.
No dependencies, live data changes, mail to real members, or destructive commands.

- [x] Reset: require APP_BASE_URL; issue random hashed single-use reset tokens with
  a database-enforced five-minute deadline; reuse password policy and eye controls.
  Check valid, expired, replayed and missing tokens and matching passwords. No form countdown.
- [x] Step one: check normalized names and emails together; call private Reacher
  with a bounded timeout. Invalid blocks; uncertain/unavailable needs an explicit
  admin acknowledgement. Repeat validation at creation and protect name races in SQL.
- [x] Email: keep Supabase Auth hashing and atomic registration; include plan and
  Manila dates in mm/dd/yyyy. Track delivery in the database; resend rotates the
  password and refuses already completed accounts. Done requires SMTP acceptance.
- [x] Pulsy: retain event rows as deduplication keys; persist read/deleted state
  per user; load authoritative state on refresh/focus; never hydrate seeded local
  alerts. Log successful delete actions with actor, subject, type and timestamp.
- [ ] Verify with isolated HTTP/service tests and production build; inspect the
  reset page at phone/tablet/laptop sizes in both themes where browser is available.
  Record any unavailable Docker, SMTP, port 25 or live Supabase checks honestly.

Local verification complete: 223/227 tests pass (four unchanged email-policy test
failures), build and render checks pass, real Reacher HTTP invalid-address check
passes, and browser reset countdown/expiry/themes were checked. Full live
verification remains pending a configured Supabase test project and SMTP sender.

An email and a database transaction cannot commit atomically. Save the account
first, then report mail failure as pending delivery with a retry. Never delete a
possibly committed account after a transport timeout. PostgreSQL rejections roll
back all member records and the newly created Auth account is cleaned up.

Progress and verification results are recorded in docs/FITPULSE_FLOW_SETUP.md.
