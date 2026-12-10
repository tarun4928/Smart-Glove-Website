# Smart Glove — Wired USB Website

This is the **one-flex-sensor, two-message** review version of the Smart Glove website.
It follows the approved dark dashboard design and reads the ESP32-S2 directly through
USB using the browser's Web Serial API.

## Important: no Python or Wi-Fi required

This version does **not** use Flask, Python, pyserial, a cloud server, or Wi-Fi.
The browser reads the USB serial stream directly.

## Open the website

1. Extract the ZIP folder.
2. Double-click `index.html` (or use `OPEN_WEBSITE.bat`).
3. Open it in desktop **Google Chrome or Microsoft Edge**.
4. Connect the ESP32-S2 to the laptop with the USB cable.
5. Close Arduino IDE's Serial Monitor and Serial Plotter. Only one program can own the COM port at a time.
6. Click **Connect USB** on the website.
7. In the browser's device picker, select the ESP32-S2 / USB serial device (Windows may identify it as COM3).
8. The dashboard will start displaying the live readings. When a stable gesture is detected, the message appears and is automatically spoken.

If opening `index.html` directly does not permit serial access in your browser, open this folder in VS Code and use the **Live Server** extension. Browse to the local `http://127.0.0.1` address it provides, then connect again.

## Current sensor settings

The settings are in `scripts/app.js`, near the top:

| Setting | Value |
|---|---:|
| Flex sensor pin | GPIO 4 |
| Serial baud rate | 115200 |
| ADC resolution | 12-bit (0–4095) |
| Low zone | 300–550 |
| Safety gap | 551–1049 |
| High zone | 1050–1400 |
| Stable readings before changing gesture | 3 consecutive readings |

The measured lower cluster supplied for the prototype was about 382–416, and the upper cluster was about 1172–1230. The selected ranges leave margin around both clusters. Readings in the safety gap or outside both valid zones do not change the last recognised state.

**Initial mapping assumption:** high readings mean BENT and low readings mean STRAIGHT. The direction was not confirmed from the screenshots. If your physical test shows the opposite, change `highReadingMeansBent: true` to `false` in `scripts/app.js`.

## Current messages

- BENT → `Hello`
- STRAIGHT → `I am doing fine.`

Edit these two strings in `SETTINGS.messages` in `scripts/app.js` to change the spoken messages.

## Voice output

- A newly recognised stable gesture is spoken automatically.
- **Speak Again** and the speaker icon replay the current message.
- Speech uses the browser's built-in text-to-speech. No external service or internet-based voice API is used.

## Files

- `index.html` — website layout and dashboard sections.
- `assets/style.css` — responsive dark dashboard design.
- `scripts/app.js` — USB serial reading, threshold classification, graph, display, and speech.
- `arduino/flex_sensor_test.ino` — commented ESP32-S2 Arduino sketch.
- `CODE_WALKTHROUGH.md` — explanation of the code in project-review-friendly language.
- `OPEN_WEBSITE.bat` — opens the local HTML page in the default browser.

## Browser notes

The Web Serial API is supported in desktop Chromium browsers such as Chrome and Edge. The browser asks permission to access the selected USB serial device. It does not expose Windows' COM port name to webpage JavaScript, so the browser's own device picker is where you select the COM port/device.
