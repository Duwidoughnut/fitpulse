---
type: "query"
date: "2026-12-15T16:11:11.190379+00:00"
question: "now set it properly so that: There is no need to keep running that command; when the sketch is uploaded, it will automatically scan no matter where device it is connected; it will be fully deployed"
contributor: "graphify"
outcome: "useful"
source_nodes: ["scannerRoutes", "AttendanceWorkflow", "AttendanceRepository"]
---

# Q: now set it properly so that: There is no need to keep running that command; when the sketch is uploaded, it will automatically scan no matter where device it is connected; it will be fully deployed

## Answer

Expanded from graph vocabulary: [scanner, camera, capture, attendance, server, api]. The existing scanner route connects to AttendanceWorkflow and AttendanceRepository; the ESP32 can post scans to the existing check-in API, leaving attendance decisions in the server workflow. This implementation adds on-device QR decoding and Wi-Fi provisioning while preserving the backend route contract.

## Outcome

- Signal: useful

## Source Nodes

- scannerRoutes
- AttendanceWorkflow
- AttendanceRepository