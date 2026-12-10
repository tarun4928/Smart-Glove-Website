# Code Walkthrough — Smart Glove (Wired USB, 1 Sensor)

This guide explains the files and the important code blocks for the 30% project review.

## 1. Overall working

1. The flex sensor changes its resistance as the finger bends.
2. The ESP32-S2 reads the sensor voltage on GPIO 4 using `analogRead()`.
3. The Arduino sketch sends the ADC value through USB Serial at 115200 baud.
4. The browser website opens the serial device using the Web Serial API.
5. JavaScript extracts the number from each serial line and checks its range.
6. After three consecutive readings identify the same state, the website recognises the gesture.
7. The matching message is displayed and browser text-to-speech reads it aloud.

There are no manual gesture controls. The only source of gesture data is the connected sensor.

## 2. Arduino file: `arduino/flex_sensor_test.ino`

### Pin declaration

```cpp
const int FLEX_PIN = 4;
```

The flex sensor voltage-divider output is connected to GPIO 4, which is read as an analog input.

### Serial and ADC setup

```cpp
Serial.begin(115200);
analogReadResolution(12);
analogSetAttenuation(ADC_11db);
```

- `Serial.begin(115200)` starts USB serial communication at 115200 baud.
- `analogReadResolution(12)` configures a 12-bit result (0–4095).
- `analogSetAttenuation(ADC_11db)` configures the ADC input attenuation.

### Reading and sending the sensor value

```cpp
int flexValue = analogRead(FLEX_PIN);
Serial.print("Flex: ");
Serial.println(flexValue);
delay(200);
```

The board reads GPIO 4, prints a line such as `Flex: 1228`, and repeats after 200 ms.

## 3. Website file: `scripts/app.js`

### A. Settings block

At the top of `app.js`, `SETTINGS` stores values that may need adjustment:

- `baudRate`: must match `Serial.begin()` in the Arduino sketch.
- `adcMaximum`: full ADC range.
- `lowMinimum` and `lowMaximum`: the lower sensor cluster.
- `highMinimum` and `highMaximum`: the upper sensor cluster.
- `highReadingMeansBent`: selects which range is interpreted as BENT.
- `messages`: the two messages spoken by the website.

Current thresholds:

| Zone | Values | Meaning with the initial mapping |
|---|---:|---|
| Low | 300–550 | Straight |
| Safety gap | 551–1049 | Ignore / hold previous state |
| High | 1050–1400 | Bent |

The readings in the provided screenshots were approximately 382–416 in the lower cluster and 1172–1230 in the upper cluster. These wider ranges provide margin around the observed values; they should be rechecked with more physical trials before final evaluation.

### B. `parseSensorLine()`

The Arduino prints text and a number, for example `Flex: 1228`. This function extracts the numeric part and rejects values outside the ESP32's 0–4095 ADC range. It also works if the sketch prints only the number.

### C. `classifyReading()`

This function checks which range contains the reading:

- 300–550 → STRAIGHT (initial mapping)
- 1050–1400 → BENT (initial mapping)
- Any other value → no new classification

The middle zone is deliberately ignored to avoid changing the message when a reading is uncertain.

### D. Stable-reading filter

`stableSamplesRequired` is set to 3. The same state must be detected in three consecutive valid readings before the displayed gesture changes. This reduces flickering from occasional noisy readings.

### E. `connectUsb()` and `readSerialStream()`

`connectUsb()` asks the browser to let the user select the USB serial device and opens it at 115200 baud. `readSerialStream()` keeps reading incoming bytes, joins them into complete lines, and passes each line to `parseSensorLine()`.

The browser's built-in device picker is used for selecting the COM device. Webpage JavaScript does not receive the Windows COM name itself.

### F. `receiveReading()`

This function updates the large live ADC value, meter, and graph. It then calls `classifyReading()`. If the value is in the safety gap, it retains the previous gesture rather than changing the message.

### G. `showRecognisedGesture()` and `speakMessage()`

When the stable gesture changes, `showRecognisedGesture()`:

- writes BENT or STRAIGHT on the message card;
- chooses the corresponding text;
- enables Speak Again and Copy Text;
- triggers `speakMessage()` to read the message.

`speakMessage()` uses the browser's built-in `speechSynthesis` and does not need an external text-to-speech service.

### H. `drawChart()`

The latest 48 readings are plotted in the SVG chart. The chart updates when new serial readings arrive.

## 4. Website file: `index.html`

This file defines the dashboard sections:

- Header and wired USB badge.
- Serial Connection panel.
- Live Sensor Reading panel.
- Recognized Message panel.
- Sensor Reading (Live) graph.
- Detection Info panel.

The HTML contains no manual gesture input buttons.

## 5. Website file: `assets/style.css`

This file controls the dark navy background, purple gradient borders, cyan and violet highlights, dashboard spacing, graph appearance, buttons, and responsive layout for smaller screens.

## 6. Project-review explanation

You can explain the software flow like this:

> The ESP32-S2 continuously reads the flex sensor and transmits the analog value to the laptop through USB serial communication. The website reads this serial data directly through the browser's Web Serial API. JavaScript compares the incoming value with two calibrated ranges. To avoid false triggering, values in the middle safety gap are ignored and a gesture must be stable for three readings. Once recognised, the corresponding message is displayed and converted into speech using the browser's text-to-speech feature.

## 7. Important testing note

The high-reading-is-bent mapping is currently an assumption because the supplied screenshots did not identify which readings were taken with the finger bent. Confirm it with a physical bend/straight test and reverse `highReadingMeansBent` if necessary. Also collect more readings across repeated trials before claiming final sensor accuracy.
