---
type: "query"
date: "2026-12-11T09:04:09.900739+00:00"
question: "Change FitPulse to optional face login without periodic face verification"
contributor: "graphify"
outcome: "useful"
source_nodes: ["passwordLoginHandler()", "FacialLoginChallenge()", "IdentityCamera()", "identityVerificationRoutes()"]
---

# Q: Change FitPulse to optional face login without periodic face verification

## Answer

Expanded graph tokens: login face challenge terms camera. Implemented optional email-selected enrolled-member face login via POST /auth/face-login/start, reusing existing verifier. passwordLoginHandler no longer reads face_verified_at or enrollment or returns requiresFace. Cadence helper functions removed. Successful face login updates timestamp as history and only issues session after current terms; outdated terms get existing terms ticket after face match. Login UI has Login with Face, retry, Back to login, camera-denied/no-camera guidance and ignores canceled verification results. Existing biometric model and head-turn thresholds unchanged; no active blink enforcement or robust replay protection. 238 server/shared tests, build and simulated camera/API browser flow tests pass. IP-wide preview rate limit prevents rotating challenges from resetting budget. Graph source locations may be stale; verified current files.

## Outcome

- Signal: useful

## Source Nodes

- passwordLoginHandler()
- FacialLoginChallenge()
- IdentityCamera()
- identityVerificationRoutes()