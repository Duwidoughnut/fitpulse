#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ESP32QRCodeReader.h>
#include "esp_camera.h"
#include <esp_system.h>
#include <time.h>
#include <ctype.h>
#include <stdio.h>
#include <string.h>

#include "secrets.h"
#include "isrgrootx1.h"

#if !defined(WIFI_SSID) || !defined(WIFI_PASSWORD) || !defined(API_URL) || !defined(SCANNER_KEY) || !defined(DEVICE_ID)
#error "Copy secrets.example.h to secrets.h and define all scanner settings."
#endif

static constexpr uint32_t WIFI_RETRY_MS = 15000;
static constexpr uint32_t NTP_RETRY_MS = 30000;
static constexpr uint32_t HTTP_TIMEOUT_MS = 9000;
static constexpr uint32_t RETRY_BASE_MS = 1000;
static constexpr uint32_t RETRY_MAX_MS = 30000;
static constexpr uint32_t QR_REARM_MS = 2000;
static constexpr time_t MIN_VALID_TIME = 1700000000;

// VGA provides twice the pixels per dimension as QVGA, helping the decoder resolve small QR modules.
ESP32QRCodeReader qrReader(CAMERA_MODEL_AI_THINKER, FRAMESIZE_VGA);
QRCodeData qrData = {};

struct PendingScan {
  bool active = false;
  uint8_t token[sizeof(qrData.payload)] = {};
  size_t tokenLength = 0;
  char requestId[33] = {};
  uint8_t retryCount = 0;
  uint32_t retryAt = 0;
};

PendingScan pendingScan;
uint8_t lastTerminalToken[sizeof(qrData.payload)] = {};
size_t lastTerminalTokenLength = 0;
bool hasLastTerminalToken = false;
uint32_t lastWifiAttempt = 0;
uint32_t lastNtpAttempt = 0;
uint32_t lastQrObservedAt = 0;
uint32_t lastScannerStatusAt = 0;
uint32_t lastInvalidQrMessageAt = 0;
bool wifiWasConnected = false;
bool clockWasReady = false;

bool timeReached(uint32_t now, uint32_t deadline) {
  return static_cast<int32_t>(now - deadline) >= 0;
}

bool clockIsReady() {
  return time(nullptr) >= MIN_VALID_TIME;
}

void stopWithError(const char *message) {
  Serial.println(message);
  while (true) delay(1000);
}

void configureCameraForQrDecoding() {
  sensor_t *sensor = esp_camera_sensor_get();
  if (sensor == nullptr) {
    stopWithError("QR camera setup failed: camera sensor is unavailable.");
  }

  Serial.printf("Camera sensor PID: 0x%04X.\n", sensor->id.PID);

  // OV3660 modules can deliver a mirrored frame. Quirc may find the QR
  // finder patterns but cannot decode the mirrored data modules.
  if (sensor->id.PID == OV3660_PID) {
    if (sensor->set_vflip == nullptr || sensor->set_hmirror == nullptr ||
        sensor->set_vflip(sensor, 1) != 0 || sensor->set_hmirror(sensor, 0) != 0) {
      stopWithError("QR camera setup failed: could not correct OV3660 orientation.");
    }
    Serial.println("OV3660 orientation corrected for QR decoding (vertical flip on, horizontal mirror off).");
  }
}

void appendJsonString(String &output, const uint8_t *bytes, size_t length) {
  output += '"';
  char escaped[7];

  for (size_t i = 0; i < length; ++i) {
    const uint8_t value = bytes[i];
    if (value == '"' || value == '\\') {
      output += '\\';
      output += static_cast<char>(value);
    } else if (value < 0x20) {
      snprintf(escaped, sizeof(escaped), "\\u%04x", value);
      output += escaped;
    } else {
      output += static_cast<char>(value);
    }
  }

  output += '"';
}

void createRequestId(char *output, size_t outputSize) {
  uint8_t randomBytes[16];
  esp_fill_random(randomBytes, sizeof(randomBytes));

  if (outputSize < 33) {
    if (outputSize > 0) output[0] = '\0';
    return;
  }

  for (size_t i = 0; i < sizeof(randomBytes); ++i) {
    snprintf(output + (i * 2), 3, "%02x", randomBytes[i]);
  }
  output[32] = '\0';
}

bool responseAllowsCheckIn(const String &body) {
  const char *cursor = strstr(body.c_str(), "\"allowed\"");
  if (!cursor) return false;

  cursor = strchr(cursor, ':');
  if (!cursor) return false;
  ++cursor;

  while (*cursor && isspace(static_cast<unsigned char>(*cursor))) ++cursor;
  if (strncmp(cursor, "true", 4) != 0) return false;

  const char next = cursor[4];
  return next == '\0' || next == ',' || next == '}' ||
         isspace(static_cast<unsigned char>(next));
}

void rememberTerminalToken() {
  memcpy(lastTerminalToken, pendingScan.token, pendingScan.tokenLength);
  lastTerminalTokenLength = pendingScan.tokenLength;
  hasLastTerminalToken = true;
  pendingScan.active = false;
}

void rearmAfterQrLeavesView() {
  if (!hasLastTerminalToken || lastQrObservedAt == 0) return;
  if (millis() - lastQrObservedAt < QR_REARM_MS) return;

  hasLastTerminalToken = false;
  lastTerminalTokenLength = 0;
  lastQrObservedAt = 0;
  Serial.println("QR left the camera view. Ready to scan the same membership QR again.");
}
void scheduleRetry(const char *reason) {
  const uint8_t exponent = pendingScan.retryCount < 5 ? pendingScan.retryCount : 5;
  uint32_t delayMs = RETRY_BASE_MS << exponent;
  if (delayMs > RETRY_MAX_MS) delayMs = RETRY_MAX_MS;
  if (pendingScan.retryCount < 255) ++pendingScan.retryCount;
  pendingScan.retryAt = millis() + delayMs;
  Serial.printf("%s; retrying this scan in %lu ms with the same request ID.\n",
                reason, static_cast<unsigned long>(delayMs));
}

void maintainNetworkAndClock() {
  const uint32_t now = millis();

  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiWasConnected) {
      wifiWasConnected = true;
      Serial.print("Wi-Fi connected. Device IP: ");
      Serial.println(WiFi.localIP());
    }

    if (clockIsReady()) {
      if (!clockWasReady) {
        clockWasReady = true;
        Serial.println("Network time is ready. HTTPS verification can run.");
      }
    } else if (lastNtpAttempt == 0 || now - lastNtpAttempt >= NTP_RETRY_MS) {
      configTime(0, 0, "pool.ntp.org", "time.cloudflare.com");
      lastNtpAttempt = now;
      Serial.println("Requesting network time for HTTPS certificate validation.");
    }
    return;
  }

  if (wifiWasConnected) {
    wifiWasConnected = false;
    Serial.println("Wi-Fi disconnected. Scanning continues; check-ins wait for reconnection.");
  }

  if (lastWifiAttempt == 0 || now - lastWifiAttempt >= WIFI_RETRY_MS) {
    lastWifiAttempt = now;
    WiFi.reconnect();
    Serial.println("Trying to reconnect to Wi-Fi.");
  }
}

String makeRequestBody() {
  String body;
  body.reserve((pendingScan.tokenLength * 6) + 160);
  body += "{\"qrToken\":";
  appendJsonString(body, pendingScan.token, pendingScan.tokenLength);
  body += ",\"requestId\":\"";
  body += pendingScan.requestId;
  body += "\",\"deviceId\":";
  appendJsonString(body, reinterpret_cast<const uint8_t *>(DEVICE_ID), strlen(DEVICE_ID));
  body += '}';
  return body;
}

void sendPendingScan() {
  if (!pendingScan.active || !timeReached(millis(), pendingScan.retryAt)) return;

  if (WiFi.status() != WL_CONNECTED) {
    scheduleRetry("Wi-Fi is unavailable; no access is granted locally");
    return;
  }

  if (!clockIsReady()) {
    scheduleRetry("Network time is not ready, so HTTPS verification cannot run");
    return;
  }

  WiFiClientSecure tlsClient;
  tlsClient.setCACert(ISRG_ROOT_X1);

  HTTPClient http;
  http.setConnectTimeout(HTTP_TIMEOUT_MS);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.setReuse(false);

  if (!http.begin(tlsClient, API_URL)) {
    scheduleRetry("Could not start the HTTPS request");
    return;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("Accept", "application/json");
  http.addHeader("Cache-Control", "no-store");
  http.addHeader("X-Scanner-Key", SCANNER_KEY);

  const String requestBody = makeRequestBody();
  const int status = http.POST(requestBody);
  String responseBody;
  if (status > 0) responseBody = http.getString();
  http.end();

  if ((status == 200 || status == 201) && responseAllowsCheckIn(responseBody)) {
    Serial.printf("SERVER CONFIRMED check-in (HTTP %d).\n", status);
    rememberTerminalToken();
    return;
  }

  if (status <= 0 || status == 408 || status == 429 || status >= 500) {
    scheduleRetry(status > 0 ? "Server did not confirm the check-in" : "Network/TLS request failed");
    return;
  }

  Serial.printf("CHECK-IN DENIED by server (HTTP %d). Show a fresh member QR if appropriate.\n", status);
  rememberTerminalToken();
}

void queueDecodedQr() {
  if (pendingScan.active) return;
  if (!qrData.valid) return;

  const size_t length = qrData.payloadLen;
  if (length == 0 || length >= sizeof(qrData.payload)) {
    Serial.println("QR payload is empty or too large; ignored.");
    return;
  }

  if (hasLastTerminalToken &&
      length == lastTerminalTokenLength &&
      memcmp(qrData.payload, lastTerminalToken, length) == 0) {
    return;
  }

  memcpy(pendingScan.token, qrData.payload, length);
  pendingScan.tokenLength = length;
  pendingScan.retryCount = 0;
  pendingScan.retryAt = millis();
  createRequestId(pendingScan.requestId, sizeof(pendingScan.requestId));
  pendingScan.active = true;

  Serial.println("QR decoded. Waiting for the server to verify it.");
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.println("FitPulse standalone ESP32-CAM QR scanner starting.");

  if (!psramFound()) {
    stopWithError("PSRAM is required by the QR decoder. Check the board selection and PSRAM setting.");
  }

  if (strlen(WIFI_SSID) == 0 || strncmp(WIFI_SSID, "REPLACE_", 8) == 0) {
    stopWithError("Set WIFI_SSID in secrets.h before uploading.");
  }
  if (strlen(SCANNER_KEY) < 32 ||
      strncmp(SCANNER_KEY, "REPLACE_", 8) == 0) {
    stopWithError("Set SCANNER_KEY to the same random 32+ character key used by the server.");
  }
  if (strncmp(API_URL, "https://", 8) != 0) {
    stopWithError("API_URL must use HTTPS. Plain HTTP is not allowed.");
  }

  const QRCodeReaderSetupErr cameraSetup = qrReader.setup();
  if (cameraSetup == SETUP_NO_PSRAM_ERROR) {
    stopWithError("QR camera setup failed: PSRAM is unavailable. Check board PSRAM settings.");
  }
  if (cameraSetup == SETUP_CAMERA_INIT_ERROR) {
    stopWithError("QR camera setup failed: camera initialization error. Check camera ribbon and AI Thinker pin configuration.");
  }
  if (cameraSetup != SETUP_OK) {
    stopWithError("QR camera setup failed with an unknown error.");
  }
  configureCameraForQrDecoding();
  Serial.println("QR camera initialized successfully at VGA (640x480).");
  qrReader.setDebug(true);
  Serial.println("QR decoder diagnostics enabled; payload output is redacted.");
  qrReader.beginOnCore(1);

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiAttempt = millis();
  Serial.println("Wi-Fi connection started. QR decoding runs on the ESP32.");
}

void loop() {
  maintainNetworkAndClock();

  const bool receivedQr = qrReader.receiveQrCode(&qrData, 100);
  if (receivedQr && qrData.valid) {
    lastQrObservedAt = millis();
    queueDecodedQr();
  } else if (receivedQr) {
    const uint32_t now = millis();
    if (lastInvalidQrMessageAt == 0 || now - lastInvalidQrMessageAt >= 3000) {
      lastInvalidQrMessageAt = now;
      Serial.println("Camera saw a QR-like image, but it could not decode a valid code. Adjust size, focus, or lighting.");
    }
  } else {
    rearmAfterQrLeavesView();
  }

  if (!pendingScan.active && !hasLastTerminalToken &&
      (lastScannerStatusAt == 0 || millis() - lastScannerStatusAt >= 10000)) {
    lastScannerStatusAt = millis();
    Serial.println("Scanner active; waiting for a valid QR code.");
  }

  sendPendingScan();
  delay(5);
}
