#pragma once

// Copy this file to secrets.h and replace every placeholder before flashing.
// Keep secrets.h private; it is excluded by the repository .gitignore.
#define WIFI_SSID "PLDTHOMEFIBRCWjv8"
#define WIFI_PASSWORD "PLDTWIFIH2qj3"

// Full HTTPS endpoint, including /api/scanner/check-in.
#define API_URL "https://tacky-diffusive-plank.ngrok-free.dev/api/scanner/check-in"

// Use the same random value as SCANNER_API_KEY on the server (at least 32 chars).
#define SCANNER_KEY "bc26b0206160df7ed3986624705ade8cfc71fac417220c665edc2116ece8b94e"
#define DEVICE_ID "entrance-esp32-cam"

