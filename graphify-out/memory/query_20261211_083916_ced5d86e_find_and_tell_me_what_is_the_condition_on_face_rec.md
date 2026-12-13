---
type: "query"
date: "2026-12-11T08:39:16.777835+00:00"
question: "find and tell me what is the condition on face recognition validation. I forgot it"
contributor: "graphify"
outcome: "useful"
source_nodes: ["verify_face()", "check_motion_evidence()", "best_face()", "passwordLoginHandler()"]
---

# Q: find and tell me what is the condition on face recognition validation. I forgot it

## Answer

Expanded via graph vocabulary: face validation verification match enrollment capture. Graph located verify_face(), check_motion_evidence(), best_face(), passwordLoginHandler(); graph source locations are stale. Current source verified: server/lib/faceVerificationPolicy.js L1-L10 requires verification when timestamp is missing, invalid, future, or at least 14 days old. passwordLogin.js L176-L223 applies this to enrolled member/user accounts with jwtSecret; admins skip this branch. verify.py L647-L667 requires right/left opposite signed yaw beyond 0.18, front absolute yaw at most 0.25, cross-view cosine at least 0.36, mandatory motion evidence, and reference/front cosine at least 0.45. Motion evidence at L483-L506 requires neutral absolute yaw at most 0.17, turned at least 0.18, movement at least 0.19, same turn direction and within 0.18 of captured turn, and same-person cosine at least 0.36. These are similarity scores, not accuracy percentages. Current backend does not enforce blinks. Motion checks are not robust replay-attack detection. Identity routes L138-L158 save face_verified_at after successful member verification.

## Outcome

- Signal: useful

## Source Nodes

- verify_face()
- check_motion_evidence()
- best_face()
- passwordLoginHandler()