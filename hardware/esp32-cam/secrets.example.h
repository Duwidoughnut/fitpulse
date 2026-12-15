#pragma once

// Copy this file to secrets.h and replace every placeholder before flashing.
// Keep secrets.h private; it is excluded by the repository .gitignore.
#define WIFI_SSID "*********"
#define WIFI_PASSWORD "********"

// Full HTTPS endpoint, including /api/scanner/check-in.
#define API_URL "https://semproj-group-9.onrender.com/api/scanner/check-in"

// Use the same random value as SCANNER_API_KEY on the server (at least 32 chars).
#define SCANNER_KEY "REPLACE_WITH_RANDOM_32_CHARACTER_OR_LONGER_KEY"
#define DEVICE_ID "entrance-esp32-cam"

