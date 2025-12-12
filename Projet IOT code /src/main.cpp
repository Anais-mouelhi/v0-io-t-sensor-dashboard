#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <SensirionI2cScd30.h>
#include <Wire.h>
#include <Adafruit_PN532.h>
#include <Adafruit_NeoPixel.h>

// WiFi
const char* ssid = "DCGuest";
const char* password = "St33veJobs!";

// Supabase
const char* supabaseUrl = "https://drswqwopidvifkmbnhxj.supabase.co";
const char* supabaseKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRyc3dxd29waWR2aWZrbWJuaHhqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc2NTM2NDkxMywiZXhwIjoyMDgwOTQwOTEzfQ.IkNVmG-mTVEKB9cWIvFapp4XfM_t4bGNh2CVfxB96Yk";
const char* ADMIN_ID = "ADMIN_MASTER";

// Configuration device
String deviceMAC;
String deviceUUID;
String roomUUID;
String roomName;
bool isConfigured = false;

// Pins capteurs
#define SOUND_PIN 34
#define LIGHT_PIN 35
#define NEOPIXEL_PIN 25
#define NUM_PIXELS 16

// Capteurs
SensirionI2cScd30 scd30;
Adafruit_PN532 nfc(-1, -1, &Wire);
Adafruit_NeoPixel pixels(NUM_PIXELS, NEOPIXEL_PIN, NEO_GRB + NEO_KHZ800);

// État
String lastBadgeUID = "";
unsigned long lastBadgeTime = 0;
unsigned long lastSensorSend = 0;
unsigned long lastConfigReload = 0;
bool roomIsBooked = false;

void setRingColor(uint32_t color) {
  for(int i=0; i<NUM_PIXELS; i++) {
    pixels.setPixelColor(i, color);
  }
  pixels.show();
}

void setRingGreen() {
  setRingColor(pixels.Color(0, 255, 0));
}

void setRingRed() {
  setRingColor(pixels.Color(255, 0, 0));
}

void setRingYellow() {
  setRingColor(pixels.Color(255, 255, 0));
}

void setRingBlue() {
  setRingColor(pixels.Color(0, 0, 255));
}

void ringBlink(uint32_t color, int times) {
  for(int i=0; i<times; i++) {
    setRingColor(color);
    delay(200);
    setRingColor(pixels.Color(0, 0, 0));
    delay(200);
  }
}

void connectWiFi() {
  Serial.println("\n🔌 Connexion WiFi...");
  WiFi.begin(ssid, password);
  
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ WiFi connecté!");
    Serial.print("📍 IP: ");
    Serial.println(WiFi.localIP());
    
    deviceMAC = WiFi.macAddress();
    deviceMAC.replace(":", "");
    Serial.println("📱 MAC Address: " + deviceMAC);
  } else {
    Serial.println("\n❌ Echec connexion WiFi");
  }
}

bool registerDevice() {
  Serial.println("\n📝 Auto-enregistrement du device...");
  
  HTTPClient http;
  String url = String(supabaseUrl) + "/rest/v1/devices";
  
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  http.addHeader("Prefer", "return=representation");
  
  String deviceName = "ESP32_" + deviceMAC.substring(6);
  String jsonData = "{\"device_mac\":\"" + deviceMAC + 
                   "\",\"device_name\":\"" + deviceName + 
                   "\",\"status\":\"active\"}";
  
  int httpCode = http.POST(jsonData);
  
  if (httpCode == 201) {
    String response = http.getString();
    StaticJsonDocument<512> doc;
    
    if (deserializeJson(doc, response) == DeserializationError::Ok) {
      if (doc.size() > 0) {
        deviceUUID = doc[0]["id"].as<String>();
        Serial.println("✅ Device enregistré avec UUID: " + deviceUUID);
        Serial.println("⚠️  Aucune salle assignée");
        Serial.println("   → Configurez via le dashboard admin");
        http.end();
        return true;
      }
    }
  } else {
    Serial.printf("❌ Erreur enregistrement: %d\n", httpCode);
  }
  
  http.end();
  return false;
}

bool loadDeviceConfig() {
  Serial.println("\n🔄 Chargement configuration...");
  
  HTTPClient http;
  String url = String(supabaseUrl) + "/rest/v1/rpc/get_device_config";
  
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  
  String jsonData = "{\"mac_address\":\"" + deviceMAC + "\"}";
  
  int httpCode = http.POST(jsonData);
  
  if (httpCode == 200) {
    String payload = http.getString();
    StaticJsonDocument<1024> doc;
    
    if (deserializeJson(doc, payload) == DeserializationError::Ok) {
      if (doc.size() > 0) {
        deviceUUID = doc[0]["device_id"].as<String>();
        
        if (!doc[0]["room_id"].isNull()) {
          roomUUID = doc[0]["room_id"].as<String>();
          roomName = doc[0]["room_name"].as<String>();
          isConfigured = true;
          
          Serial.println("✅ Configuration chargée:");
          Serial.println("   Device UUID: " + deviceUUID);
          Serial.println("   Room: " + roomName);
          Serial.println("   Room UUID: " + roomUUID);
          
          http.end();
          return true;
        } else {
          Serial.println("⚠️  Device trouvé mais non configuré");
          Serial.println("   Device UUID: " + deviceUUID);
          Serial.println("   → Assignez une salle via le dashboard");
          
          http.end();
          return false;
        }
      } else {
        Serial.println("⚠️  Device non trouvé en BDD");
        http.end();
        return registerDevice();
      }
    }
  } else {
    Serial.printf("❌ Erreur chargement config: %d\n", httpCode);
  }
  
  http.end();
  return false;
}

void updateLastSeen() {
  if (!isConfigured || deviceUUID.isEmpty()) return;
  
  HTTPClient http;
  String url = String(supabaseUrl) + "/rest/v1/devices?id=eq." + deviceUUID;
  
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  http.addHeader("Prefer", "return=minimal");
  
  String jsonData = "{\"last_seen\":\"now()\"}";
  
  http.PATCH(jsonData);
  http.end();
}

int readSoundLevel() {
  int soundRaw = analogRead(SOUND_PIN);
  return map(soundRaw, 0, 4095, 0, 100);
}

int readLightLevel() {
  int lightRaw = analogRead(LIGHT_PIN);
  return map(lightRaw, 0, 4095, 0, 100);
}

void sendToSupabase(float co2, float temp, float humidity, int soundLevel, int lightLevel) {
  Serial.println("\n🔄 Tentative envoi Supabase...");
  
  if(WiFi.status() != WL_CONNECTED) {
    Serial.println("❌ WiFi déconnecté");
    return;
  }
  
  if(!isConfigured) {
    Serial.println("❌ Device non configuré");
    return;
  }

  Serial.println("✅ WiFi OK, Device configuré");
  Serial.println("   Device UUID: " + deviceUUID);
  Serial.println("   Room UUID: " + roomUUID);

  HTTPClient http;
  String url = String(supabaseUrl) + "/rest/v1/sensor_data";
  
  Serial.println("📡 URL: " + url);
  
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  http.addHeader("Prefer", "return=minimal");
  
  bool isOccupied = roomIsBooked;
  
  StaticJsonDocument<512> doc;
  doc["device_id"] = deviceUUID;
  doc["room_id"] = roomUUID;
  doc["co2"] = round(co2 * 100) / 100.0;
  doc["temperature"] = round(temp * 100) / 100.0;
  doc["humidity"] = round(humidity * 100) / 100.0;
  doc["is_occupied"] = isOccupied;
  doc["sound_level"] = soundLevel;
  doc["light_level"] = lightLevel;
  
  String jsonData;
  serializeJson(doc, jsonData);
  
  Serial.println("📦 JSON:");
  Serial.println(jsonData);
  
  int httpCode = http.POST(jsonData);
  
  Serial.printf("📥 HTTP Code: %d\n", httpCode);
  
  if(httpCode == 201) {
    Serial.println("✅ Données envoyées (is_occupied=" + String(isOccupied ? "true" : "false") + ")");
  } else if (httpCode > 0) {
    String response = http.getString();
    Serial.println("❌ Erreur: " + response);
  } else {
    Serial.printf("❌ Erreur HTTP: %s\n", http.errorToString(httpCode).c_str());
  }
  
  http.end();
}

bool enrollNewAdmin(String badgeUID) {
  HTTPClient http;
  http.begin(String(supabaseUrl) + "/rest/v1/nfc_badges");
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  http.addHeader("Prefer", "return=minimal");
  
  String jsonData = "{\"badge_uid\":\"" + badgeUID + 
                   "\",\"custom_id\":\"" + String(ADMIN_ID) + 
                   "\",\"user_name\":\"Admin User\",\"role\":\"ADMIN\"}";
  
  int httpCode = http.POST(jsonData);
  http.end();
  return (httpCode == 201);
}

bool checkActiveBooking() {
  if(WiFi.status() != WL_CONNECTED || !isConfigured) return false;

  HTTPClient http;
  String url = String(supabaseUrl) + "/rest/v1/bookings?room_id=eq." + roomUUID + 
               "&status=eq.CONFIRMED&end_time=gte.now()&select=*";
  
  http.begin(url);
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  
  int httpCode = http.GET();
  bool hasBooking = false;
  
  if (httpCode == 200) {
    String payload = http.getString();
    StaticJsonDocument<1024> doc;
    
    if (deserializeJson(doc, payload) == DeserializationError::Ok) {
      hasBooking = (doc.size() > 0);
    }
  }
  
  http.end();
  return hasBooking;
}

bool createBooking() {
  if(WiFi.status() != WL_CONNECTED || !isConfigured) return false;

  if (checkActiveBooking()) {
    Serial.println("⚠️  Salle déjà réservée!");
    return false;
  }
  
  HTTPClient http;
  http.begin(String(supabaseUrl) + "/rest/v1/bookings");
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  http.addHeader("Prefer", "return=representation");
  
  String jsonData = "{\"room_id\":\"" + roomUUID + 
                   "\",\"user_name\":\"" + String(ADMIN_ID) + 
                   "\",\"purpose\":\"NFC Quick Booking\"" +
                   ",\"status\":\"CONFIRMED\"}";
  
  int httpCode = http.POST(jsonData);
  
  if (httpCode == 201) {
    Serial.println("✅ Réservation créée!");
    http.end();
    return true;
  }
  
  http.end();
  return false;
}

void handleNFCBadge(String badgeUID) {
  if (!isConfigured) {
    Serial.println("⚠️  Device non configuré - NFC désactivé");
    ringBlink(pixels.Color(255, 128, 0), 3);
    return;
  }
  
  Serial.println("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  Serial.println("🎫 Badge: " + badgeUID);
  
  setRingBlue();
  
  HTTPClient http;
  http.begin(String(supabaseUrl) + "/rest/v1/nfc_badges?badge_uid=eq." + badgeUID);
  http.addHeader("apikey", supabaseKey);
  http.addHeader("Authorization", "Bearer " + String(supabaseKey));
  
  int httpCode = http.GET();
  bool badgeExists = false;
  
  if (httpCode == 200) {
    String payload = http.getString();
    StaticJsonDocument<512> doc;
    if (deserializeJson(doc, payload) == DeserializationError::Ok) {
      badgeExists = (doc.size() > 0);
    }
  }
  http.end();
  
  if (!badgeExists) {
    Serial.println("🆕 Nouveau badge - Enregistrement...");
    if (enrollNewAdmin(badgeUID)) {
      Serial.println("✅ Badge enregistré: " + String(ADMIN_ID));
      ringBlink(pixels.Color(0, 255, 0), 3);
    } else {
      Serial.println("❌ Erreur enregistrement");
      ringBlink(pixels.Color(255, 0, 0), 3);
      setRingGreen();
      Serial.println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
      return;
    }
  } else {
    Serial.println("✅ Badge reconnu: " + String(ADMIN_ID));
  }
  
  Serial.println("\n🔄 Création réservation 1h...");
  
  if (createBooking()) {
    Serial.println("🎉 Salle réservée et OCCUPÉE!");
    roomIsBooked = true;
    setRingRed();
  } else {
    Serial.println("❌ Salle déjà réservée ou erreur");
    ringBlink(pixels.Color(255, 128, 0), 3);
    
    if (checkActiveBooking()) {
      Serial.println("   → Salle déjà en réservation");
      roomIsBooked = true;
      setRingRed();
    } else {
      setRingGreen();
    }
  }
  
  Serial.println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
}

void setup() {
  Serial.begin(115200);
  delay(2000);
  
  Serial.println("\n========================================");
  Serial.println("🚀 IoT Room System - Dynamic Config");
  Serial.println("   📊 CO2 + 🔊 Son + 💡 Lumière + 🎫 NFC");
  Serial.println("========================================\n");
  
  pixels.begin();
  pixels.setBrightness(50);
  setRingYellow();
  Serial.println("✅ NeoPixel Ring (GPIO 25)");
  
  pinMode(SOUND_PIN, INPUT);
  pinMode(LIGHT_PIN, INPUT);
  Serial.println("✅ Capteur Son (GPIO 34)");
  Serial.println("✅ Capteur Lumière (GPIO 35)");
  
  connectWiFi();
  
  if (WiFi.status() == WL_CONNECTED) {
    IPAddress dns1(8, 8, 8, 8);
    IPAddress dns2(8, 8, 4, 4);
    WiFi.config(WiFi.localIP(), WiFi.gatewayIP(), WiFi.subnetMask(), dns1, dns2);
    
    isConfigured = loadDeviceConfig();
    
    if (isConfigured) {
      setRingGreen();
      
      roomIsBooked = checkActiveBooking();
      if (roomIsBooked) {
        setRingRed();
        Serial.println("📅 Réservation active détectée");
      }
    } else {
      setRingYellow();
    }
  }
  
  Wire.begin();
  
  scd30.begin(Wire, 0x61);
  uint16_t error;
  
  error = scd30.stopPeriodicMeasurement();
  delay(500);
  error = scd30.startPeriodicMeasurement(0);
  
  if (!error) {
    Serial.println("✅ Capteur CO2 (SCD30)");
  }
  
  nfc.begin();
  uint32_t versiondata = nfc.getFirmwareVersion();
  if (versiondata) {
    Serial.println("✅ Module NFC");
    nfc.SAMConfig();
  }
  
  Serial.println("\n🎯 Système prêt!");
  
  if (isConfigured) {
    Serial.println("💚 Ring vert = Disponible");
    Serial.println("🔴 Ring rouge = Réservé/Occupé");
    Serial.println("📍 Room: " + roomName);
  } else {
    Serial.println("🟡 Ring jaune = En attente de configuration");
    Serial.println("   → Assignez une salle via le dashboard admin");
  }
  Serial.println();
}

void loop() {
  unsigned long currentTime = millis();
  
  unsigned long reloadInterval = isConfigured ? 300000 : 30000;
  
  if (currentTime - lastConfigReload >= reloadInterval) {
    bool wasConfigured = isConfigured;
    isConfigured = loadDeviceConfig();
    
    if (!wasConfigured && isConfigured) {
      Serial.println("🎉 Configuration détectée !");
      setRingGreen();
      
      roomIsBooked = checkActiveBooking();
      if (roomIsBooked) setRingRed();
    }
    
    if (isConfigured) {
      updateLastSeen();
    }
    
    lastConfigReload = currentTime;
  }
  
  if (!isConfigured) {
    static unsigned long lastBlink = 0;
    static bool blinkState = false;
    
    if (currentTime - lastBlink >= 1000) {
      blinkState = !blinkState;
      if (blinkState) {
        setRingYellow();
      } else {
        setRingColor(pixels.Color(0, 0, 0));
      }
      lastBlink = currentTime;
    }
    
    delay(100);
    return;
  }
  
  if (currentTime - lastConfigReload % 60000 < 1000) {
    bool wasBooked = roomIsBooked;
    roomIsBooked = checkActiveBooking();
    
    if (wasBooked != roomIsBooked) {
      if (roomIsBooked) {
        setRingRed();
      } else {
        setRingGreen();
      }
    }
  }
  
  uint8_t uid[] = { 0, 0, 0, 0, 0, 0, 0 };
  uint8_t uidLength;
  
  if (nfc.readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &uidLength, 50)) {
    String badgeUID = "";
    for (uint8_t i = 0; i < uidLength; i++) {
      if (uid[i] < 0x10) badgeUID += "0";
      badgeUID += String(uid[i], HEX);
    }
    badgeUID.toUpperCase();
    
    if (badgeUID != lastBadgeUID || (currentTime - lastBadgeTime) > 3000) {
      lastBadgeUID = badgeUID;
      lastBadgeTime = currentTime;
      handleNFCBadge(badgeUID);
    }
  }
  
  // ====== CAPTEURS (60s) ======
  if (currentTime - lastSensorSend >= 5000 || lastSensorSend == 0) {
    
    float co2 = 400;
    float temperature = 22.0;
    float humidity = 50.0;
    bool co2Available = false;
    
    uint16_t error;
    uint16_t dataReady;
    
    error = scd30.getDataReady(dataReady);
    if (!error && dataReady) {
      error = scd30.readMeasurementData(co2, temperature, humidity);
      if (!error) {
        co2Available = true;
      } else {
        Serial.println("⚠️  Erreur lecture CO2 - Utilisation valeurs par défaut");
      }
    } else {
      Serial.println("⚠️  CO2 non disponible - Utilisation valeurs par défaut");
    }
    
    int soundLevel = readSoundLevel();
    int lightLevel = readLightLevel();
    
    Serial.println("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    Serial.println("📊 CAPTEURS - " + roomName);
    Serial.println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    
    if (co2Available) {
      Serial.printf("   CO2: %.0f ppm | Temp: %.1f°C (mesuré)\n", co2, temperature);
    } else {
      Serial.printf("   CO2: %.0f ppm | Temp: %.1f°C (défaut)\n", co2, temperature);
    }
    
    Serial.printf("   Hum: %.0f%% | Son: %d/100 | Lum: %d/100\n", humidity, soundLevel, lightLevel);
    Serial.printf("   Occupation: %s\n", roomIsBooked ? "OCCUPÉE" : "DISPONIBLE");
    Serial.println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
    
    sendToSupabase(co2, temperature, humidity, soundLevel, lightLevel);
    lastSensorSend = currentTime;
  }
  
  delay(100);
}