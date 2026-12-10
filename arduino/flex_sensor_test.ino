// -----------------------------------------------------------------------------
// SMART GLOVE - SINGLE FLEX SENSOR TEST
// Board: ESP32-S2 Dev Module
// Flex sensor signal: GPIO 4 (ADC)
// Serial communication: 115200 baud
// -----------------------------------------------------------------------------

const int FLEX_PIN = 4;  // Flex sensor divider output connected to GPIO 4

void setup() {
  Serial.begin(115200);          // Must match the website's serial baud rate
  analogReadResolution(12);     // ESP32 ADC reading range: 0 to 4095
  analogSetAttenuation(ADC_11db); // Configure the ADC input range
  delay(1000);                  // Allow the board to initialise

  Serial.println("Flex sensor test started");
}

void loop() {
  int flexValue = analogRead(FLEX_PIN); // Read the current flex sensor value

  Serial.print("Flex: ");
  Serial.println(flexValue);            // Website reads this line over USB

  delay(200);                           // Send approximately 5 readings/second
}
