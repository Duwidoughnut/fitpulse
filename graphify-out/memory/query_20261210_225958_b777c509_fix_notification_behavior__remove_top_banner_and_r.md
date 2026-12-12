---
type: "query"
date: "2026-12-10T22:59:58.006075+00:00"
question: "Fix notification behavior: remove top banner and route Pulsy or toast using the Pulsy setting"
contributor: "graphify"
outcome: "dead_end"
source_nodes: ["RockyPreference()"]
---

# Q: Fix notification behavior: remove top banner and route Pulsy or toast using the Pulsy setting

## Answer

Expanded via existing graph vocabulary [banner, notification, preference, settings]. The graph still refers to RockyPreference in src/components/gorilla/GorillaAssistant.jsx and cannot describe current Pulsy/toast code. Direct source inspection identified independent notice banners in AdminStaffPage, UserPage, and AdminReports, a shared toast store, and Pulsy store.enabled. Removed notice banner state and triggers; select Pulsy presentation through the existing provider setting in the shared toast store, and route unread live events to normal toasts only when disabled. Browser tests verify Settings toggles, persistence, pending actions, native dialog feedback, equipment actions and no page banner. No graph relationships were inferred for current source.

## Outcome

- Signal: dead_end

## Source Nodes

- RockyPreference()