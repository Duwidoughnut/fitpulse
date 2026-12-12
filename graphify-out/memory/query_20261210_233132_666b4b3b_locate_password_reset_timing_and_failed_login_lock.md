---
type: "query"
date: "2026-12-10T23:31:32.340709+00:00"
question: "Locate password reset timing and failed-login lockout logic"
contributor: "graphify"
outcome: "useful"
source_nodes: ["passwordLoginHandler()", "ResetPassword.jsx", "recoveryEmail()"]
---

# Q: Locate password reset timing and failed-login lockout logic

## Answer

Expanded via graph vocabulary: password reset login handler recovery authenticate. The existing graph identifies passwordLoginHandler() in server/routes/passwordLogin.js at L70, ResetPassword.jsx at L1, and recoveryEmail() in server/services/emailTemplates.js at L94. These locations guided direct source inspection; the graph predates the current timer changes and does not establish their final behavior.

## Outcome

- Signal: useful

## Source Nodes

- passwordLoginHandler()
- ResetPassword.jsx
- recoveryEmail()