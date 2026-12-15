---
type: "query"
date: "2026-12-15T10:47:53.866274+00:00"
question: "revert our system to how it was before we made the scanner a standalone. make sure to not damage any other logic or backend."
contributor: "graphify"
outcome: "useful"
source_nodes: ["scannerRoutes()", "AttendanceWorkflow", "AttendanceRepository", "PhysicalQrScanner()", "WebcamQrScanner()"]
---

# Q: revert our system to how it was before we made the scanner a standalone. make sure to not damage any other logic or backend.

## Answer

Expanded from original query via vocab: [scanner, camera, capture, physical, webcam, attendance, server, api]. The graph links scannerRoutes() in server/routes/scanner.js at L34 to AttendanceWorkflow and AttendanceRepository; the existing frontend scanner nodes remain PhysicalQrScanner() and WebcamQrScanner(). The rollback is confined to hardware/esp32-cam and restores its pre-standalone snapshot.

## Outcome

- Signal: useful

## Source Nodes

- scannerRoutes()
- AttendanceWorkflow
- AttendanceRepository
- PhysicalQrScanner()
- WebcamQrScanner()