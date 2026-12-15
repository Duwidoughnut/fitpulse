import hashlib, os, time, uuid
from pathlib import Path
import cv2, numpy as np, requests

def load_scanner_settings():
    """Load only scanner settings from the repository's ignored .env file."""
    env_path = Path(__file__).resolve().parents[2] / ".env"
    allowed = {"CAMERA_URL", "SCANNER_API_URL", "SCANNER_DEVICE_ID", "SCANNER_API_KEY"}
    try:
        lines = env_path.read_text(encoding="utf-8-sig").splitlines()
    except OSError:
        return

    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name = name.strip()
        if name not in allowed or name in os.environ:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        os.environ[name] = value


load_scanner_settings()

CAMERA_URL = os.getenv("CAMERA_URL", "http://192.168.1.32/capture")
API_URL = os.getenv("SCANNER_API_URL", "https://semproj-group-9.onrender.com/api/scanner/check-in")
DEVICE_ID = os.getenv("SCANNER_DEVICE_ID", "entrance-esp32-cam")
KEY = os.getenv("SCANNER_API_KEY", "")

if len(KEY) < 32: raise SystemExit("Set SCANNER_API_KEY in the local .env to the same 32+ character key as the server.")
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
