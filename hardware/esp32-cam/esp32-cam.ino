#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <esp_camera.h>
#include "secrets.h"

// AI Thinker ESP32-CAM with OV3660. Serves one JPEG at /capture; the PC does QR decoding.
static constexpr int PWDN_GPIO_NUM = 32;
static constexpr int RESET_GPIO_NUM = -1;
static constexpr int XCLK_GPIO_NUM = 0;
static constexpr int SIOD_GPIO_NUM = 26;
static constexpr int SIOC_GPIO_NUM = 27;
static constexpr int Y9_GPIO_NUM = 35;
static constexpr int Y8_GPIO_NUM = 34;
static constexpr int Y7_GPIO_NUM = 39;
static constexpr int Y6_GPIO_NUM = 36;
static constexpr int Y5_GPIO_NUM = 21;
static constexpr int Y4_GPIO_NUM = 19;
static constexpr int Y3_GPIO_NUM = 18;
static constexpr int Y2_GPIO_NUM = 5;
static constexpr int VSYNC_GPIO_NUM = 25;
static constexpr int HREF_GPIO_NUM = 23;
static constexpr int PCLK_GPIO_NUM = 22;

WebServer server(80);

void captureJpeg() {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) { server.send(503, "text/plain", "Camera capture failed"); return; }
  const size_t frameLength = fb->len;
  WiFiClient client = server.client();
  server.sendHeader("Connection", "close");
  server.setContentLength(frameLength);
  server.send(200, "image/jpeg", "");

  size_t sent = 0;
  const uint32_t transferStartedAt = millis();
  while (sent < frameLength && client.connected() && millis() - transferStartedAt < 15000) {
    const size_t remaining = frameLength - sent;
    const size_t chunkSize = remaining > 1024 ? 1024 : remaining;
    const size_t written = client.write(fb->buf + sent, chunkSize);
    if (written > 0) sent += written;
    else delay(1);
  }
  client.flush();
  client.stop();
  esp_camera_fb_return(fb);
  if (sent != frameLength) {
    Serial.printf("Camera JPEG transfer incomplete (%u of %u bytes).\n",
                  static_cast<unsigned>(sent), static_cast<unsigned>(frameLength));
  }
}

void setup() {
  Serial.begin(115200);
  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_0; c.ledc_timer = LEDC_TIMER_0;
  c.pin_d0=Y2_GPIO_NUM; c.pin_d1=Y3_GPIO_NUM; c.pin_d2=Y4_GPIO_NUM; c.pin_d3=Y5_GPIO_NUM;
  c.pin_d4=Y6_GPIO_NUM; c.pin_d5=Y7_GPIO_NUM; c.pin_d6=Y8_GPIO_NUM; c.pin_d7=Y9_GPIO_NUM;
  c.pin_xclk=XCLK_GPIO_NUM; c.pin_pclk=PCLK_GPIO_NUM; c.pin_vsync=VSYNC_GPIO_NUM; c.pin_href=HREF_GPIO_NUM;
  c.pin_sccb_sda=SIOD_GPIO_NUM; c.pin_sccb_scl=SIOC_GPIO_NUM;
  c.pin_pwdn=PWDN_GPIO_NUM; c.pin_reset=RESET_GPIO_NUM;
  c.xclk_freq_hz=20000000; c.pixel_format=PIXFORMAT_JPEG;
  c.frame_size=FRAMESIZE_VGA; c.jpeg_quality=12; c.fb_count=2;
  c.fb_location=CAMERA_FB_IN_PSRAM; c.grab_mode=CAMERA_GRAB_LATEST;
  if (esp_camera_init(&c) != ESP_OK) { Serial.println("Camera init failed"); return; }
  sensor_t *s=esp_camera_sensor_get();
  if (s && s->id.PID==OV3660_PID) { s->set_vflip(s,1); s->set_hmirror(s,0); }
  WiFi.mode(WIFI_STA); WiFi.begin(WIFI_SSID,WIFI_PASSWORD);
  Serial.print("Connecting WiFi");
  while (WiFi.status()!=WL_CONNECTED) { delay(500); Serial.print('.'); }
  Serial.print("\nCamera capture URL: http://"); Serial.print(WiFi.localIP()); Serial.println("/capture");
  server.on("/", [](){ server.send(200,"text/plain","OV3660 camera ready. GET /capture for a JPEG."); });
  server.on("/capture", HTTP_GET, captureJpeg); server.begin();
}

void loop() { server.handleClient(); delay(2); }
