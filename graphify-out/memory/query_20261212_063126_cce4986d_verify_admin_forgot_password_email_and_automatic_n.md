---
type: "query"
date: "2026-12-12T06:31:26.479370+00:00"
question: "Verify admin forgot-password email and automatic new-member credential emails, fixing failures if needed."
contributor: "graphify"
outcome: "useful"
source_nodes: ["emailDelivery.js", "recoveryEmail()", "memberRegistration.js"]
---

# Q: Verify admin forgot-password email and automatic new-member credential emails, fixing failures if needed.

## Answer

Expanded graph vocabulary: admin password recovery email member registration delivery. Current source uses createPasswordResetService in passwordResetLinks.js through registerPasswordRecoveryRoutes, and sendMemberCredentials after committed member registration. Restricted sandbox DNS failed for SMTP and a control domain; unsandboxed SMTP verification passed. Read-only live checks confirmed active admin Auth/email linkage, no pending admin password operation, and presence of recovery, credential-email, and registration RPCs. Added real HTTP route tests for admin normalized email, usable single-use reset links, unknown-account privacy and SMTP rejection. All 244 server/shared tests passed; focused email tests passed. With explicit user approval sent exactly two dummy template emails to configured admin inbox; both accepted by SMTP, inbox arrival not independently verified. Local API invalid-email probe returned HTTP 200. User retained localhost URL for development. Three existing active members lack recorded credential-email acceptance; did not resend or rotate real credentials. No production code defect reproduced.

## Outcome

- Signal: useful

## Source Nodes

- emailDelivery.js
- recoveryEmail()
- memberRegistration.js