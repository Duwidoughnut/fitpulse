import hashlib, os, time, uuid
import cv2, numpy as np, requests

CAMERA_URL = os.getenv("CAMERA_URL", "http://192.168.1.XX/capture")
API_URL = os.getenv("SCANNER_API_URL", "https://semproj-group-9.onrender.com/api/scanner/check-in")
DEVICE_ID = os.getenv("SCANNER_DEVICE_ID", "entrance-esp32-cam")
KEY = os.getenv("SCANNER_API_KEY", "")

if len(KEY) < 32: raise SystemExit("Set SCANNER_API_KEY to the same 32+ character key as the server.")
detector = cv2.QRCodeDetector()
last_token_hash = None
no_code_since = None
REARM_AFTER_SECONDS = 2.0
print("Scanning. Press Ctrl+C to stop.")
while True:
    try:
        response = requests.get(CAMERA_URL, headers={"Connection": "close"}, timeout=(5, 20)); response.raise_for_status()
        frame = cv2.imdecode(np.frombuffer(response.content, np.uint8), cv2.IMREAD_COLOR)
        if frame is None: raise ValueError("Camera returned an invalid JPEG")
        token, points, _ = detector.detectAndDecode(frame)
        if token:
            no_code_since = None
            token_hash = hashlib.sha256(token.encode()).hexdigest()
            if token_hash != last_token_hash:
                last_token_hash = token_hash
                payload = {"qrToken": token, "requestId": str(uuid.uuid4()), "deviceId": DEVICE_ID}
                r = requests.post(API_URL, json=payload, headers={"X-Scanner-Key": KEY}, timeout=10)
                print(f"HTTP {r.status_code}: {r.json().get('message', r.json().get('code',''))}")
        else:
            now = time.monotonic()
            if no_code_since is None:
                no_code_since = now
            elif now - no_code_since >= REARM_AFTER_SECONDS:
                last_token_hash = None
                no_code_since = now
        time.sleep(0.5)
    except KeyboardInterrupt: break
    except Exception as e:
        print(f"Waiting/retrying: {e}"); time.sleep(2)
