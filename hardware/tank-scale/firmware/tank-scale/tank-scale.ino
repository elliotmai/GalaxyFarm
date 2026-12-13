// Tank scale: weighs up to two liquid nitrogen tanks and reports over WiFi.
//
// The board does as little as it can. Every second it reads each HX711, and
// at the end of each reporting window it sends the MEDIAN raw count plus the
// 5th and 95th percentile (so the server can tell "somebody is handling the
// tank" from "the tank changed"). It sends raw counts, never kilograms: zero,
// scale factor, filtering, refill detection and alerts all live on the
// server, so changing any of them never means reflashing this.
//
// Needs: ESP32 board package (Espressif, Arduino core 3.x), library "HX711"
// by Rob Tillaart or by bogde ("HX711 Arduino Library"). See
// docs/tank-scale/README.md for wiring and setup.
//
// Not yet run on real hardware. Test with the bench steps in the README
// before trusting it with a tank.

#include <Arduino.h>
#include <HTTPClient.h>
#include <HX711.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_task_wdt.h>

#include "secrets.h"

#define FIRMWARE "1.0"

// Set to 1 to check the server's certificate against the ESP32 core's bundled
// root certificates. Needs a recent Espressif core (3.x); if it does not
// compile on yours, leave it at 0.
#define USE_CERT_BUNDLE 0
#if USE_CERT_BUNDLE
extern const uint8_t rootca_crt_bundle_start[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t rootca_crt_bundle_end[] asm("_binary_x509_crt_bundle_end");
#endif

// HX711 pins. Change to suit your wiring; these avoid the ESP32's boot pins.
struct Channel {
  uint8_t dout;
  uint8_t sck;
  const char *key;
};
static Channel CHANNELS[] = {
    {16, 17, KEY_TANK_1},
    {18, 19, KEY_TANK_2},
};
static const int N_CHANNELS = sizeof(CHANNELS) / sizeof(CHANNELS[0]);

static const uint32_t SETUP_INTERVAL_S = 30;   // until the server says it is calibrated
static const uint32_t NORMAL_INTERVAL_S = 300; // 5-minute reports afterwards
static const int MAX_SAMPLES = 320;            // one per second for a 5 minute window
static const int MAX_QUEUE = 48;               // reports kept while WiFi is down

struct Report {
  uint32_t takenAtMs;
  long raw;
  long lo;
  long hi;
};

struct State {
  HX711 hx;
  bool present = false;
  long samples[MAX_SAMPLES];
  int count = 0;
  Report queue[MAX_QUEUE];
  int queued = 0;
  uint32_t windowStartMs = 0;
  uint32_t intervalS = SETUP_INTERVAL_S;
};
static State states[2];

static long percentile(long *values, int n, float p) {
  // Insertion sort: n is a few hundred, once per window.
  for (int i = 1; i < n; i++) {
    long v = values[i];
    int j = i - 1;
    while (j >= 0 && values[j] > v) {
      values[j + 1] = values[j];
      j--;
    }
    values[j + 1] = v;
  }
  int index = (int)(p * (n - 1) + 0.5f);
  return values[index];
}

static void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(250);
    esp_task_wdt_reset();
  }
}

// Sends everything queued for one channel. Returns true when the server took it.
static bool post(int ch) {
  State &s = states[ch];
  if (s.queued == 0) return true;
  connectWifi();
  if (WiFi.status() != WL_CONNECTED) return false;

  String body = "{\"fw\":\"" FIRMWARE "\",\"rssi\":" + String(WiFi.RSSI()) + ",\"points\":[";
  uint32_t now = millis();
  for (int i = 0; i < s.queued; i++) {
    if (i > 0) body += ",";
    body += "{\"agoS\":" + String((now - s.queue[i].takenAtMs) / 1000) +
            ",\"raw\":" + String(s.queue[i].raw) +
            ",\"min\":" + String(s.queue[i].lo) +
            ",\"max\":" + String(s.queue[i].hi) + "}";
  }
  body += "]}";

  WiFiClientSecure client;
#if USE_CERT_BUNDLE
  client.setCACertBundle(rootca_crt_bundle_start, rootca_crt_bundle_end - rootca_crt_bundle_start);
#else
  // Encrypted but the server's certificate is not checked. The worst someone
  // on your WiFi could do with the key is post made-up weights for one tank.
  client.setInsecure();
#endif

  HTTPClient http;
  http.setTimeout(15000);
  if (!http.begin(client, String("https://") + SERVER_HOST + "/api/scale/ingest")) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + CHANNELS[ch].key);
  int code = http.POST(body);
  String answer = code > 0 ? http.getString() : "";
  http.end();

  if (code == 200) {
    s.queued = 0;
    // {"ok":true,"nextS":300}
    int at = answer.indexOf("\"nextS\":");
    if (at >= 0) {
      long next = answer.substring(at + 8).toInt();
      if (next >= 10 && next <= 900) s.intervalS = (uint32_t)next;
    }
    return true;
  }
  // 401 means the key is wrong; 400 means the report was malformed. Neither
  // gets better by retrying the same report, so drop it and say so.
  if (code == 400 || code == 401) {
    Serial.printf("[tank %d] server said %d, dropping %d report(s)\n", ch + 1, code, s.queued);
    s.queued = 0;
  }
  return false;
}

static void closeWindow(int ch) {
  State &s = states[ch];
  if (s.count >= 5) {
    Report r;
    r.takenAtMs = millis();
    // percentile() sorts in place, so take the median last.
    r.lo = percentile(s.samples, s.count, 0.05f);
    r.hi = percentile(s.samples, s.count, 0.95f);
    r.raw = percentile(s.samples, s.count, 0.5f);
    if (s.queued == MAX_QUEUE) {
      memmove(&s.queue[0], &s.queue[1], sizeof(Report) * (MAX_QUEUE - 1));
      s.queued--;
    }
    s.queue[s.queued++] = r;
    Serial.printf("[tank %d] median %ld  p5 %ld  p95 %ld  (%d samples)\n", ch + 1, r.raw, r.lo, r.hi,
                  s.count);
  }
  s.count = 0;
  s.windowStartMs = millis();
  post(ch);
}

void setup() {
  Serial.begin(115200);
  esp_task_wdt_init(60, true);
  esp_task_wdt_add(NULL);

  for (int ch = 0; ch < N_CHANNELS; ch++) {
    if (strlen(CHANNELS[ch].key) == 0) continue;
    states[ch].hx.begin(CHANNELS[ch].dout, CHANNELS[ch].sck);
    states[ch].present = true;
    states[ch].windowStartMs = millis();
  }
  connectWifi();
  Serial.printf("Tank scale %s, WiFi %s\n", FIRMWARE, WiFi.status() == WL_CONNECTED ? "up" : "down");
}

void loop() {
  static uint32_t lastSampleMs = 0;
  esp_task_wdt_reset();

  if (millis() - lastSampleMs >= 1000) {
    lastSampleMs = millis();
    for (int ch = 0; ch < N_CHANNELS; ch++) {
      State &s = states[ch];
      if (!s.present) continue;
      if (s.hx.wait_ready_timeout(200)) {
        long v = s.hx.read();
        // A saturated or all-zero read is a loose wire, not a weight.
        if (v != 0 && v != -1 && v < 8388000 && v > -8388000 && s.count < MAX_SAMPLES) {
          s.samples[s.count++] = v;
        }
      }
      if (millis() - s.windowStartMs >= s.intervalS * 1000UL) closeWindow(ch);
    }
  }

  // Retry anything left over from a WiFi outage once a minute.
  static uint32_t lastRetryMs = 0;
  if (millis() - lastRetryMs > 60000) {
    lastRetryMs = millis();
    for (int ch = 0; ch < N_CHANNELS; ch++) {
      if (states[ch].present && states[ch].queued > 0) post(ch);
    }
  }
  delay(5);
}
