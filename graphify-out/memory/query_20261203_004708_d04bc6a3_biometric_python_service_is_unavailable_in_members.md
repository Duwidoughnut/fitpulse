---
type: "query"
date: "2026-12-03T00:47:08.085488+00:00"
question: "Biometric Python service is unavailable in membership login"
contributor: "graphify"
outcome: "useful"
source_nodes: ["verifyBiometric()", "main()"]
---

# Q: Biometric Python service is unavailable in membership login

## Answer

Expanded graph vocabulary: biometric verify python login. Graph nodes verifyBiometric at server/services/biometricEngine.js:L16 and main at server/biometrics/verify.py:L542 located the worker boundary. Runtime checks confirmed .env referenced a nonexistent Python executable under C:/Users/Admin. Configured the project-local Python 3.12 environment, installed requirements with user approval, and downloaded YuNet and SFace models. Node worker launch and actual model inference pass. Fourteen Node login/verification tests pass. Python tests pass 15/16; existing dark-ID fixture lacks required idType. Tesseract remains absent and affects ID OCR, not facial login. Backend restart needed to reload .env.

## Outcome

- Signal: useful

## Source Nodes

- verifyBiometric()
- main()