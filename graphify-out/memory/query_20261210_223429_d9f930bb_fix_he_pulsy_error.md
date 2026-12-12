---
type: "query"
date: "2026-12-10T22:34:29.296039+00:00"
question: "fix he pulsy error"
contributor: "graphify"
outcome: "dead_end"
source_nodes: ["apiRequest()"]
---

# Q: fix he pulsy error

## Answer

Expanded from original query via vocab: [api, event, notification, request, state]. Traversal found apiRequest() at src/utils/api.js L42 and older GorillaAssistant.jsx nodes. The graph lacks the current Pulsy component, so it cannot establish the root cause. Direct source inspection and a browser regression test identified a local toast variable shadowing the imported toast helper in PulsyAssistant.jsx; rename the local message activeToast.

## Outcome

- Signal: dead_end

## Source Nodes

- apiRequest()