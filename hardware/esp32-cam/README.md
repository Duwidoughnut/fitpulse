# FitPulse ESP32-CAM QR scanner

The ESP32 firmware decodes member QR codes on the camera and sends them directly to the existing HTTPS scanner API. The API remains responsible for token verification, membership eligibility, replay protection, and recording attendance.

After the sketch is compiled and uploaded once, the ESP32-CAM runs by itself. Arduino IDE is only needed to build/upload firmware or change it. The Python/OpenCV scanner remains available as a PC-based fallback; it is not required by the standalone firmware.

## Server configuration

1. Set a private, random SCANNER_API_KEY of at least 32 characters in the API host's environment. Generate one locally with the command below.

       node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

2. Set SCANNER_DEVICE_ID=entrance-esp32-cam for the API. The value must match DEVICE_ID in the firmware.
3. Keep the API reachable at the HTTPS URL in secrets.h. The scanner sends only the QR token, a random request ID, and the device ID.
4. Apply the existing Supabase schema and keep the deployed API's JWT and database secrets configured as they are for the web application. No server attendance logic was changed for this firmware.

A key embedded in a physical device can be extracted by someone with possession of the board. Use a scanner-only key, restrict who can change the server setting, and rotate the key if the device is lost.

## Device setup

### Hardware and Arduino setup

1. Use an AI Thinker ESP32-CAM with PSRAM. The QR library is documented for that camera model and has been tested with OV2640. This project has an OV3660 camera note in its previous sketch; verify camera initialization and focus on the actual module before relying on it.
2. Install Arduino IDE and the Espressif Arduino ESP32 board package. Start with ESP32 core 2.0.17 because the QR library uses older ESP32 camera APIs.
3. Install the ESP32QRCodeReader library from [its upstream repository](https://github.com/alvarowolfx/ESP32QRCodeReader). Select the AI Thinker ESP32-CAM board and enable PSRAM.
4. **Patch the installed QR library before compiling.** In `src/ESP32QRCodeReader.cpp`, immediately before `qrCodeData.dataType = data.data_type`, add a payload bounds check so oversized QR payloads are rejected before the library copies them into its fixed-size buffer:

       if (data.payload_len < 0 || data.payload_len >= sizeof(qrCodeData.payload)) {
         Serial.printf("QR decoder rejected oversized payload (%d bytes).\n", data.payload_len);
         continue;
       }

   In `dumpData()`, replace the line that prints `data->payload` with `Serial.println("Payload: [redacted]");`. The sketch enables decoder diagnostics, and this keeps membership tokens out of Serial Monitor. Keep a pinned, patched copy of the library.
5. Copy secrets.example.h to secrets.h. Fill in Wi-Fi name/password and the same scanner key and device ID configured on the API. The public ISRG Root X1 certificate used for TLS verification is in isrgrootx1.h; the firmware does not disable certificate validation.
6. Open esp32-cam.ino, select the board and port, then upload. Many ESP32-CAM boards need a USB-to-UART adapter: connect TX to U0R, RX to U0T, and GND to GND; use a stable 5 V supply. For upload mode, GPIO0 is usually connected to GND while resetting; remove that connection and reset again to run the firmware. Follow the adapter and board maker's pinout.
7. Open Serial Monitor at 115200 baud. Confirm the detected camera sensor PID and `QR camera initialized successfully at VGA (640x480)`, Wi-Fi, and `Network time is ready. HTTPS verification can run.` The sketch automatically applies the QR-safe orientation when it detects an OV3660 sensor; other sensors keep their default orientation. The device waits for trusted network time before making HTTPS requests. If no QR is decoded, it reports `Scanner active; waiting for a valid QR code.` The QR library’s `No QR pattern detected in this frame` diagnostic is normal when no code is in view and is rate-limited; a detected but undecodable code produces a separate hint about QR size, focus, or lighting. The firmware never prints the QR token. If camera initialization fails, the sketch stops with the specific setup error instead of claiming the reader is ready.
8. The standalone reader captures at VGA (640x480) to give the QR decoder more image detail. Test with the member QR filling most of the camera view, keep its full white quiet zone in frame, clean the lens, and avoid glare. Check the server's attendance record and device serial output. Do not connect an access relay based on firmware messages alone until the whole installation is verified.

### Required runtime behavior

- The ESP32 camera decodes the QR locally and posts to /api/scanner/check-in over HTTPS with X-Scanner-Key.
- The same requestId is reused when retrying after Wi-Fi, TLS, timeout, rate-limit, or server failures. A new decoded scan gets a new random ID.
- A scan is successful only when the server returns HTTP 200 or 201 and JSON allowed: true.
- Other responses are denied. Network failure never grants access offline.
- Repeated copies of a terminally processed QR are suppressed in device memory. The API still validates every new QR and remains the final authority.
- If Wi-Fi is unavailable, the camera can continue decoding, but the pending scan is not accepted locally.

## API contract

The firmware posts JSON to the existing scanner endpoint:

    {
      "deviceId": "entrance-esp32-cam",
      "requestId": "a-new-random-32-character-id",
      "qrToken": "the-decoded-QR-text"
    }

The scanner API authenticates X-Scanner-Key and delegates the request to the existing AttendanceWorkflow. The workflow checks QR authenticity and expiry, reloads membership status, enforces replay/cooldown rules, and writes attendance through the existing repository. The firmware does not make membership decisions.

| API result | Device behavior |
| --- | --- |
| HTTP 201 or 200 with allowed: true | Report server-confirmed check-in once |
| HTTP 401, 403, 409, or another non-retryable response | Deny; operator can scan a fresh QR |
| Network/TLS error, HTTP 408 or 429, or HTTP 5xx | Retry with backoff and the same request ID |
| No Wi-Fi or trusted time | Keep the scan pending; never grant access |

A member receives one stable QR for the current membership period. It can be scanned on later visits without refreshing; membership status and expiry are checked by the server every time. The device suppresses repeat detections until it sees no QR for 2 seconds, and the server applies its attendance cooldown. A copied code can be used by someone else until the membership ends, so members should keep it private and staff should compare the person with their account photo when required.

## PC fallback

The Python/OpenCV script is unchanged. To use it, open pc-capture/pc-capture.ino as a separate Arduino sketch, copy pc-capture/secrets.example.h to pc-capture/secrets.h, fill in Wi-Fi, and upload that capture-only firmware. Then configure CAMERA_URL in qr_pc_scanner.py to the camera's printed http://IP/capture URL and run the script on a computer with Python, OpenCV, NumPy, and Requests installed. The standalone QR firmware does not expose /capture and does not require the Python process.

## Hardware verification still required

The sketch has not been compiled or flashed against the physical camera in this workspace. Confirm the exact ESP32 board, PSRAM, OV3660 initialization, lighting/focus, Wi-Fi, Render TLS chain, and attendance response on the device before putting it into service. The API's live certificate chain was not verified here; if it does not chain to ISRG Root X1, update the firmware trust anchor to the provider's valid root CA. Do not replace certificate validation with an insecure TLS mode.
