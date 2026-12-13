#pragma once

// Copy this file to secrets.h and replace each value.
// Keep secrets.h private; it is excluded by the repository .gitignore.
#define WIFI_SSID "REPLACE_WITH_WIFI_NAME"
#define WIFI_PASSWORD "REPLACE_WITH_WIFI_PASSWORD"

// The deployed API endpoint. Keep HTTPS enabled.
#define API_URL "https://semproj-group-9.onrender.com/api/scanner/check-in"

// Must match SCANNER_API_KEY on the server and be at least 32 random characters.
#define SCANNER_KEY "REPLACE_WITH_RANDOM_32_CHARACTER_OR_LONGER_KEY"
#define DEVICE_ID "entrance-esp32-cam"
