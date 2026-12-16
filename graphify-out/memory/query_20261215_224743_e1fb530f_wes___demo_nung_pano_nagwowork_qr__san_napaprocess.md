---
type: "query"
date: "2026-12-15T22:47:43.937976+00:00"
question: "Wes - Demo nung pano nagwowork qr, san napaprocess; give me scripts, my part is implementation and demonstration"
contributor: "graphify"
outcome: "useful"
source_nodes: ["scannerRoutes", "AttendanceWorkflow", "AttendanceRepository"]
---

# Q: Wes - Demo nung pano nagwowork qr, san napaprocess; give me scripts, my part is implementation and demonstration

## Answer

Expanded from graph vocabulary: [scanner, camera, capture, scan, token, api, server, attendance, workflow, repository, validation, member]. In the current pre-standalone setup, ESP32-CAM serves JPEG frames at /capture. The PC Python script polls those frames and OpenCV decodes the QR. It posts qrToken, requestId, and deviceId to the scanner API; scannerRoutes authenticates the device and passes the request to AttendanceWorkflow, which validates the QR and membership and calls AttendanceRepository to record attendance through Supabase.

## Outcome

- Signal: useful

## Source Nodes

- scannerRoutes
- AttendanceWorkflow
- AttendanceRepository