# Optional Face Login Implementation Plan

**Goal:** Password login goes straight to the appropriate page, subject to the existing member terms step. Enrolled members can explicitly choose face login instead.

**Architecture:** Keep React, Express and the existing biometric worker. Add an email-based challenge endpoint that never issues a session. Reuse the existing face verification endpoint; after a successful match, check current terms before issuing a session. Keep updating `face_verified_at` as history only.

**Constraints:** No dependencies or schema changes. Preserve enrollment, password reset, five-attempt password lockout, existing styling, and biometric matching/head-turn behavior. The existing login scanner has no active blink stage; do not introduce an unverified one. Email selects the member account; no search across biometric templates.

**Approach:** Reuse the existing scanner and signed challenge, rather than building a separate scanner or searching all member faces. Terms tickets may only follow password authentication or successful face authentication. New challenge creation and face attempts are rate limited.

## Tasks

- [x] Add regression tests and remove password-login timestamp/enrollment gating, leaving admin and terms behavior intact.
- [x] Test and add optional member face challenge creation, preserving server-only templates, expiry, account/version checks, replay prevention and timestamp writes. Check terms after face authentication.
- [x] Add Login with Face beside Forgot password, reuse scanner with retry and always-available Back to login; ignore canceled requests and stop camera tracks. Add camera-error messages and scoped responsive/theme styles.
- [x] Run route/service tests, build, browser interaction and viewport checks; review security boundaries and report real-camera limitations.

## Review focus

- Missing, old, future and invalid face timestamps never interrupt password login.
- Admin, inactive, unknown and unenrolled accounts cannot obtain optional face access.
- No session or terms-acceptance ticket is issued on failed facial recognition.
- Closing a scanner while verification is pending cannot log the member in later.
- Camera denial/no device, long messages and landscape viewports keep recovery actions usable.

## Progress

- Baseline: 24 password/identity route tests pass before changes.
- Ruling: Work in the existing feature checkout because the requested UI and account flows include substantial uncommitted work. Do not stash, reset, move, or commit unrelated work.
- Verified: 238 Node tests under `server/` and `shared/` pass; `npm run build` passes; `node scripts/test-face-login-browser.mjs` passes with a simulated camera and API.
- Browser coverage: normal password login, password reset, email validation, unenrolled member, denied/missing camera, mismatch/retry, successful face login with/without terms, cancellation of pending verification, camera cleanup and the OOPS lockout dialog. Scanner checked at 320x640, 390x844, 768x1024, 1024x768, 1440x900 and 844x390 in light/dark themes. Camera controls are at least 44px tall; no horizontal overflow.
- Independent review: fixed rotating-challenge preview budget bypass with an IP-wide limit and a failing-then-passing regression. Reviewer confirmed the fix; no other new must-fix issues found.
- Unchanged: biometric worker and matching thresholds, admin enrollment, Supabase schema/migrations. No dependencies installed. No real-person/camera matching or live Supabase sign-in performed.
- Risk: the existing head-turn verifier has no active blink stage and can be bypassed by prerecorded video. Face-only login inherits this limitation; production use needs stronger presentation-attack detection.

## Design gate result

`GATE: OPEN 14 (rounds used up)` — no waivers were added. The full gate evaluated the built login page; the functional browser tests separately evaluated the scanner and recovery behavior. The first gate opened the built file as an unrecognized application route; the second could not reach a separately started preview. The third used an in-process preview and inspected the actual login page. Preview servers were closed afterwards.

The user explicitly requested keeping the existing design. These open findings were recorded instead of expanding this feature into a page redesign:

1. `copy-headline`: existing “Make every session count.” heading does not name the category expected by the marketing-page checker.
2. `text-contrast`: existing Forgot password link has insufficient contrast in dark mode (3.24:1).
3. `focus-visible`: existing email input has no detected focus change.
4. `focus-visible`: existing password input has no detected focus change.
5. `focus-visible`: existing show-password control has insufficient detected focus contrast.
6. `focus-visible`: existing Remember me checkbox has insufficient detected focus contrast.
7. `hero-enter`: existing hero has no skill-specific entrance markup.
8. `moment-none`: login has no marketing-page visual moment.
9. `one-heading`: the two-panel login layout includes a Welcome back h2 alongside the hero.
10. `container-edges`: existing React root is outside the marketing template's prescribed structure.
11. `container-edges`: existing decorative background spans the page rather than the marketing template's content container.
12. `container-edges`: the existing Welcome back heading starts on the form panel's edge.
13. `container-edges`: the existing hero heading uses the hero panel's padding.
14. `container`: the existing application uses `.lwrap`, not the marketing template's `.wrap`.

The gate also retained warnings about assets, button contrast, font loading, skip-link, share metadata, form fields, heading scale, orphan words and fold cuts. The font/style system, copy, split layout, backgrounds and icons were retained; no new photographs, palettes, effects, assumptions or dependencies were introduced. Performance tooling was not separately run. The open focus/contrast findings mean this is not a claim of a full accessibility audit passing.

## Changed files

- Backend: `server/routes/passwordLogin.js`, `server/routes/identityVerification.js`, `server/bootstrap/registerApiRoutes.js`, `server/lib/faceVerificationPolicy.js`.
- Frontend: `src/pages/Login.jsx`, `src/pages/Login.css`, `src/components/FacialLoginChallenge.jsx`, `src/components/IdentityCamera.jsx`, `src/components/VerificationFlow.css`.
- Regression tests: `server/routes/passwordLoginFace.test.js`, `server/routes/identityVerification.test.js`, `server/lib/faceVerificationPolicy.test.js`, `scripts/test-face-login-browser.mjs`, `scripts/face-login-fixture.jsx`.
- Plan and verification notes: this document. Graphify query memory and local design-check artifacts were also generated.

Suggested commit: `feat: make member face login an optional alternative`.

## Follow-up: unlimited face retries

The user subsequently requested removing the retry button and all face attempt limits. This supersedes the earlier per-email, per-challenge and per-IP request budgets recorded above.

- Removed the Retry face login / Restart scan control. A failed face match resets the three capture stages and obtains a fresh challenge automatically; the failure message remains visible until the next capture.
- Expired member preview challenges renew automatically. Signed challenge expiry, replay prevention, member eligibility, matching thresholds, terms checks and password five-attempt lockout remain intact.
- Face start, preview and final verification have no attempt quota or cooldown. At most two public biometric jobs run simultaneously; capacity is released in `finally`, so a busy server does not create a member lockout.
- Verified: 242 server/shared/motion tests, full face-login browser fixture (automatic retry, expired-challenge renewal, cancellation, terms and OOPS), and production build. Independent review found no new must-fix issues.
- The local API was restarted to load this policy. Functional verification used fixture identities and simulated images; no real biometric match was performed.
