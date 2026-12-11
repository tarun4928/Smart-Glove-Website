
/*
 * SMART GLOVE - WIRED BROWSER DASHBOARD
 * -------------------------------------
 * Reads the ESP32-S2 directly through the browser Web Serial API.
 *
 * No Python, Flask backend, Wi-Fi or manual demo is required.
 *
 * Hardware:
 * Board: ESP32-S2 Dev Module
 * Flex Sensor: GPIO 4
 * Baud Rate: 115200
 */

// ============================================================
// 1. PROJECT SETTINGS
// ============================================================

const SETTINGS = {
  baudRate: 115200,
  adcMaximum: 4095,

  // FLEX SENSOR DETECTION RANGES
  // Straight: 0 to 299
  // Bent: 300 to 2000
  // Outside detection range: 2001 to 4095

  lowMinimum: 0,
  lowMaximum: 299,

  highMinimum: 300,
  highMaximum: 2000,

  // Higher reading represents a bent finger
  highReadingMeansBent: true,

  // Number of consecutive readings required
  // before recognising a new gesture
  stableSamplesRequired: 3,

  // Maximum points displayed in the live graph
  maximumChartSamples: 48,

  // Voice output language
  speechLanguage: "en-IN",

  // Messages for the two finger positions
  messages: {
    bent: "Hello",
    straight: "I am doing fine."
  }
};


// ============================================================
// 2. LIVE APPLICATION STATE
// ============================================================

let selectedPort = null;
let authorisedPorts = [];
let portReader = null;

let portConnected = false;
let shouldStopReading = false;

let lineBuffer = "";
let chartSamples = [];

let lastRecognisedState = null;
let candidateState = null;
let candidateCount = 0;

let lastMessage = "";

let speechIsAvailable =
  "speechSynthesis" in window &&
  "SpeechSynthesisUtterance" in window;

let toastTimeout = null;


// ============================================================
// 3. SMALL DOM HELPERS
// ============================================================

const byId = (id) => document.getElementById(id);


function showToast(message) {
  const toast = byId("toast");

  toast.textContent = message;
  toast.classList.add("show");

  window.clearTimeout(toastTimeout);

  toastTimeout = window.setTimeout(
    () => toast.classList.remove("show"),
    3200
  );
}


// Update USB connection information on the dashboard

function setConnectionView(connected, detail = "") {
  portConnected = connected;

  byId("connectionDot").classList.toggle(
    "connected",
    connected
  );

  byId("connectionState").textContent =
    connected ? "Connected" : "Disconnected";

  byId("connectionDetail").textContent =
    connected
      ? (detail || "Receiving data...")
      : (detail || "Waiting for USB device");

  byId("connectBtn").classList.toggle(
    "hidden",
    connected
  );

  byId("disconnectBtn").classList.toggle(
    "hidden",
    !connected
  );

  byId("portSelect").disabled = connected;

  byId("connectionHint").textContent = connected
    ? "USB serial stream is active. Keep this page open while testing the glove."
    : "Close Arduino IDE Serial Monitor before connecting. Select your ESP32-S2 in the browser's USB picker.";

  byId("readingLiveDot").classList.toggle(
    "connected",
    connected
  );
}


// ============================================================
// 4. SENSOR READING AND GESTURE CLASSIFICATION
// ============================================================

// Supports plain readings such as:
// 1188
//
// Also supports labelled readings such as:
// Flex: 1188

function parseSensorLine(line) {
  const match = line.match(/-?\d+(?:\.\d+)?/);

  if (!match) return null;

  const value = Number(match[0]);

  if (
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > SETTINGS.adcMaximum
  ) {
    return null;
  }

  return value;
}


// Classify the incoming sensor reading

function classifyReading(value) {

  // STRAIGHT RANGE: 0-299

  if (
    value >= SETTINGS.lowMinimum &&
    value <= SETTINGS.lowMaximum
  ) {
    return SETTINGS.highReadingMeansBent
      ? "STRAIGHT"
      : "BENT";
  }


  // BENT RANGE: 300-2000

  if (
    value >= SETTINGS.highMinimum &&
    value <= SETTINGS.highMaximum
  ) {
    return SETTINGS.highReadingMeansBent
      ? "BENT"
      : "STRAIGHT";
  }


  // OUTSIDE DETECTION RANGE: 2001-4095
  // Ignore these readings and retain the previous gesture.

  return null;
}


// Process every valid sensor reading

function receiveReading(value) {

  // Display current ADC reading

  byId("readingValue").textContent = String(value);

  byId("readingCaption").textContent =
    "Receiving live sensor values";


  // Update reading meter

  byId("meterFill").style.width =
    `${(value / SETTINGS.adcMaximum) * 100}%`;


  // Update live graph

  chartSamples.push(value);

  chartSamples = chartSamples.slice(
    -SETTINGS.maximumChartSamples
  );

  byId("sampleCount").textContent =
    `${chartSamples.length} samples`;

  drawChart();


  // Recognise the finger position

  const detected = classifyReading(value);


  // Handle readings outside the detection ranges

  if (!detected) {

    candidateState = null;
    candidateCount = 0;

    if (lastRecognisedState) {

      byId("chartState").textContent =
        "Outside detection range · holding previous state";

      byId("messageStatus").textContent =
        "Reading is outside the detection ranges (2001–4095). Previous gesture is retained.";

    } else {

      byId("chartState").textContent =
        "Waiting for a clear sensor state";

      byId("messageStatus").textContent =
        "Waiting for a reading between 0–2000.";
    }

    return;
  }


  // Require three consecutive readings in the same
  // valid range before changing the recognised gesture.

  if (candidateState === detected) {

    candidateCount += 1;

  } else {

    candidateState = detected;
    candidateCount = 1;
  }


  // Recognise a new gesture after stable readings

  if (
    candidateCount >= SETTINGS.stableSamplesRequired &&
    detected !== lastRecognisedState
  ) {

    showRecognisedGesture(detected, true);

  } else if (detected === lastRecognisedState) {

    byId("chartState").textContent =
      `${detected.toLowerCase()} gesture detected`;
  }
}


// ============================================================
// 5. MESSAGE DISPLAY AND TEXT-TO-SPEECH
// ============================================================

// Get the message corresponding to the recognised state

function messageFor(state) {

  return state === "BENT"
    ? SETTINGS.messages.bent
    : SETTINGS.messages.straight;
}


// Display the recognised gesture and its message

function showRecognisedGesture(state, announce) {

  const message = messageFor(state);

  lastRecognisedState = state;
  lastMessage = message;


  // Update gesture information

  byId("gestureLabel").textContent =
    state === "BENT"
      ? "FINGER BENT"
      : "FINGER STRAIGHT";


  // Display corresponding message

  byId("messageText").textContent = message;

  byId("messageDescription").textContent =
    "Gesture recognised from the live flex sensor.";

  byId("messageDisplay").classList.add("recognised");


  // Enable message controls

  byId("speakBtn").disabled = false;
  byId("copyBtn").disabled = false;
  byId("speakerIconButton").disabled = false;


  // Update dashboard status

  byId("chartState").textContent =
    `${state.toLowerCase()} gesture detected`;

  byId("messageStatus").textContent =
    "New gesture recognised. Reading the message aloud.";


  // Automatically speak the recognised message

  if (announce) {
    speakMessage(message);
  }
}


// Text-to-speech functionality

function speakMessage(text) {

  if (!text) return;

  if (!speechIsAvailable) {

    showToast(
      "Speech output is not supported in this browser. Try Chrome or Edge."
    );

    return;
  }


  // Stop previous speech before speaking the new message

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);

  utterance.lang = SETTINGS.speechLanguage;
  utterance.rate = 0.95;
  utterance.pitch = 1.0;

  window.speechSynthesis.speak(utterance);

  byId("messageStatus").textContent =
    "Speaking the recognised message.";
}


// Copy recognised message

async function copyMessage() {

  if (!lastMessage) return;

  try {

    await navigator.clipboard.writeText(lastMessage);

    showToast("Message copied.");

  } catch (error) {

    showToast(
      "Clipboard access was blocked by the browser."
    );
  }
}


// ============================================================
// 6. LIVE SENSOR GRAPH
// ============================================================

function drawChart() {

  const line = byId("chartLine");
  const area = byId("chartArea");

  if (chartSamples.length < 2) {

    line.setAttribute("d", "");
    area.setAttribute("d", "");

    return;
  }


  const width = 720;
  const height = 180;


  // Convert sensor readings into graph coordinates

  const points = chartSamples.map((value, index) => {

    const x =
      (index / (chartSamples.length - 1)) * width;

    const y =
      height -
      (
        Math.max(
          0,
          Math.min(SETTINGS.adcMaximum, value)
        ) / SETTINGS.adcMaximum
      ) * height;

    return [x, y];
  });


  // Create graph path

  const path = points
    .map(([x, y], index) =>
      `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`
    )
    .join(" ");


  line.setAttribute("d", path);

  area.setAttribute(
    "d",
    `${path} L ${width} ${height} L 0 ${height} Z`
  );
}


// ============================================================
// 7. USB SERIAL CONNECTION
// ============================================================

// Connect ESP32-S2 through the browser's Web Serial API

async function connectUsb() {

  if (!("serial" in navigator)) {

    showToast(
      "Web Serial is not available. Open this page in desktop Chrome or Edge."
    );

    return;
  }

  if (portConnected) return;


  byId("connectBtn").disabled = true;

  byId("connectionDetail").textContent =
    "Waiting for port selection...";


  try {

    const selectedIndex = byId("portSelect").value;


    // Use an already authorised device if selected

    if (selectedIndex.startsWith("authorised:")) {

      selectedPort =
        authorisedPorts[
          Number(selectedIndex.split(":")[1])
        ];

    } else {

      // Ask browser to display USB device picker

      selectedPort = await navigator.serial.requestPort();
    }


    if (!selectedPort) {

      throw new Error(
        "No USB serial device was selected."
      );
    }


    // Open USB serial connection at 115200 baud

    await selectedPort.open({
      baudRate: SETTINGS.baudRate
    });


    // ESP32 may reset when serial port opens.
    // Allow it time to boot.

    await new Promise(resolve =>
      window.setTimeout(resolve, 1500)
    );


    setConnectionView(true, "Receiving data...");


    byId("portSelect").innerHTML =
      '<option value="selected">USB serial device selected</option>';

    byId("readingCaption").textContent =
      "Waiting for the first sensor reading";

    byId("messageStatus").textContent =
      "USB connected. Waiting for a clear finger position.";


    // Reset previous session data

    chartSamples = [];

    candidateState = null;
    candidateCount = 0;
    lastRecognisedState = null;

    lineBuffer = "";
    shouldStopReading = false;


    // Start reading incoming serial data

    readSerialStream();

    showToast("USB connected at 115200 baud.");

  } catch (error) {

    selectedPort = null;

    if (error.name === "NotFoundError") {

      byId("connectionDetail").textContent =
        "No device selected";

    } else {

      byId("connectionDetail").textContent =
        "Connection failed";

      showToast(
        error.message ||
        "Unable to open the selected USB device."
      );
    }

    setConnectionView(false, "Waiting for USB device");

  } finally {

    byId("connectBtn").disabled = false;
  }
}


// Continuously read data coming from ESP32

async function readSerialStream() {

  if (!selectedPort || !selectedPort.readable) return;

  portReader = selectedPort.readable.getReader();

  const decoder = new TextDecoder();


  try {

    while (!shouldStopReading) {

      const { value, done } = await portReader.read();

      if (done) break;

      if (!value) continue;


      // Convert incoming bytes into text

      lineBuffer += decoder.decode(
        value,
        { stream: true }
      );


      // Separate readings using newline characters

      const lines = lineBuffer.split(/\r?\n/);

      lineBuffer = lines.pop() || "";


      // Process each complete sensor reading

      for (const line of lines) {

        const reading = parseSensorLine(line.trim());

        if (reading !== null) {

          receiveReading(reading);
        }
      }
    }

  } catch (error) {

    if (!shouldStopReading) {

      showToast(`USB read error: ${error.message}`);
    }

  } finally {

    try {

      portReader.releaseLock();

    } catch (_) {

      // Reader may already be released
    }

    portReader = null;

    if (!shouldStopReading) {

      await finishDisconnect("USB device disconnected");
    }
  }
}


// Disconnect ESP32 from website

async function disconnectUsb() {

  shouldStopReading = true;

  if (portReader) {

    try {

      await portReader.cancel();

    } catch (_) {

      // Device may already be unplugged
    }
  }

  await finishDisconnect("USB disconnected");
}


// Finish USB disconnection

async function finishDisconnect(detail) {

  const oldPort = selectedPort;

  selectedPort = null;
  portConnected = false;


  if (oldPort) {

    try {

      if (oldPort.readable) {

        await oldPort.close();
      }

    } catch (_) {

      // Port may already be closed
    }
  }


  setConnectionView(false, detail);


  byId("portSelect").innerHTML =
    '<option value="">Choose COM port on connect</option>';

  byId("readingCaption").textContent =
    "Connect USB to receive readings";

  byId("chartState").textContent =
    "Waiting for live data";

  showToast(detail);
}


// ============================================================
// 8. EVENTS AND STARTUP
// ============================================================

// Refresh previously authorised USB devices

async function refreshAuthorisedPorts() {

  if (
    !("serial" in navigator) ||
    typeof navigator.serial.getPorts !== "function"
  ) {
    return;
  }


  try {

    authorisedPorts = await navigator.serial.getPorts();

    const select = byId("portSelect");

    select.innerHTML =
      '<option value="">Choose COM port on connect</option>';


    authorisedPorts.forEach((port, index) => {

      const option = document.createElement("option");

      option.value = `authorised:${index}`;

      option.textContent =
        `Previously allowed USB device ${index + 1}`;

      select.appendChild(option);
    });

  } catch (_) {

    // Connect button can still request permission.
  }
}


// Connect and disconnect buttons

byId("connectBtn").addEventListener(
  "click",
  connectUsb
);

byId("disconnectBtn").addEventListener(
  "click",
  disconnectUsb
);


// Speak Again buttons

byId("speakBtn").addEventListener(
  "click",
  () => speakMessage(lastMessage)
);

byId("speakerIconButton").addEventListener(
  "click",
  () => speakMessage(lastMessage)
);


// Copy message button

byId("copyBtn").addEventListener(
  "click",
  copyMessage
);


// Handle USB device disconnection

if ("serial" in navigator) {

  navigator.serial.addEventListener(
    "disconnect",
    (event) => {

      if (
        selectedPort &&
        event.target === selectedPort
      ) {

        shouldStopReading = true;

        finishDisconnect("USB device unplugged");
      }
    }
  );

} else {

  byId("connectionHint").textContent =
    "Web Serial is not supported in this browser. Use desktop Google Chrome or Microsoft Edge.";

  byId("connectBtn").disabled = true;

  byId("connectionDetail").textContent =
    "Browser not supported";
}


// ============================================================
// 9. INITIALISE WEBSITE
// ============================================================

// Load previously authorised USB devices

refreshAuthorisedPorts();


// Check browser voice support

if (!speechIsAvailable) {

  byId("messageStatus").textContent =
    "Voice output is not supported in this browser.";
}
