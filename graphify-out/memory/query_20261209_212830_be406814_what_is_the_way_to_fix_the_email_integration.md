---
type: "query"
date: "2026-12-09T21:28:30.123154+00:00"
question: "what is the way to fix the email integration"
contributor: "graphify"
outcome: "useful"
source_nodes: ["emailConfiguration()", "check-email.mjs"]
---

# Q: what is the way to fix the email integration

## Answer

Expanded graph vocabulary: email delivery nodemailer configuration recovery. The existing graph locates emailConfiguration() in server/services/emailDelivery.js:L3 and check-email.mjs at scripts/check-email.mjs:L1. Current source inspection confirms delivery uses Nodemailer SMTP. Current local configuration inspection found no .env and no APP_BASE_URL or SMTP settings in this process environment. Reacher checks deliverability separately. No live email was sent.

## Outcome

- Signal: useful

## Source Nodes

- emailConfiguration()
- check-email.mjs