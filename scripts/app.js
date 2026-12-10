/*
 * Smart Glove - wired browser dashboard
 * -------------------------------------
 * Reads the ESP32-S2 directly through the browser Web Serial API.
 * There is no Python server, Flask backend, Wi-Fi connection or manual demo.
 */

// 1) PROJECT SETTINGS -------------------------------------------------------
// These values are based on the readings supplied for the first flex sensor.
// The direction of the bent/straight mapping is provisional and can be
// reversed by changing HIGH_READING_MEANS_BENT below.
const SETTINGS = {
  baudRate: 115200,
  adcMaximum: 4095,
  lowMinimum: 300,
  lowMaximum: 550,
  highMinimum: 1050,
  highMaximum: 1400,
  highReadingMeansBent: true,
  stableSamplesRequired: 3,
  maximumChartSamples: 48,
  speechLanguage: "en-IN",
  messages: {
    bent: "Hello",
    straight: "I am doing fine."
  }
};

// 2) LIVE APPLICATION STATE -------------------------------------------------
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
let speechIsAvailable = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
let toastTimeout = null;

// 3) SMALL DOM HELPERS ------------------------------------------------------
const byId = (id) => document.getElementById(id);

function showToast(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("show"), 3200);
}

function setConnectionView(connected, detail = "") {
  portConnected = connected;
  byId("connectionDot").classList.toggle("connected", connected);
  byId("connectionState").textContent = connected ? "Connected" : "Disconnected";
  byId("connectionDetail").textContent = connected ? (detail || "Receiving data...") : (detail || "Waiting for USB device");
  byId("connectBtn").classList.toggle("hidden", connected);
  byId("disconnectBtn").classList.toggle("hidden", !connected);
  byId("portSelect").disabled = connected;
  byId("connectionHint").textContent = connected
    ? "USB serial stream is active. Keep this page open while testing the glove."
    : "Close Arduino IDE Serial Monitor before connecting. Select your ESP32-S2 in the browser's USB picker.";
  byId("readingLiveDot").classList.toggle("connected", connected);
}

// 4) READING PARSING AND CLASSIFICATION ------------------------------------
// Supports either a plain line such as "1228" or the supplied sketch's
// labelled output, such as "Flex: 1228".
function parseSensorLine(line) {
  const match = line.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0 || value > SETTINGS.adcMaximum) return null;
  return value;
}

function classifyReading(value) {
  if (value >= SETTINGS.lowMinimum && value <= SETTINGS.lowMaximum) {
    return SETTINGS.highReadingMeansBent ? "STRAIGHT" : "BENT";
  }
  if (value >= SETTINGS.highMinimum && value <= SETTINGS.highMaximum) {
    return SETTINGS.highReadingMeansBent ? "BENT" : "STRAIGHT";
  }
  // The middle range (551–1049), plus out-of-zone readings, is deliberately
  // ignored so a noisy value cannot flip the recognised gesture.
  return null;
}

function receiveReading(value) {
  byId("readingValue").textContent = String(value);
  byId("readingCaption").textContent = "Receiving live sensor values";
  byId("meterFill").style.width = `${(value / SETTINGS.adcMaximum) * 100}%`;
  chartSamples.push(value);
  chartSamples = chartSamples.slice(-SETTINGS.maximumChartSamples);
  byId("sampleCount").textContent = `${chartSamples.length} samples`;
  drawChart();

  const detected = classifyReading(value);
  if (!detected) {
    candidateState = null;
    candidateCount = 0;
    if (lastRecognisedState) {
      byId("chartState").textContent = "Safety gap · holding previous state";
      byId("messageStatus").textContent = "Reading is inside the safety gap or outside the set ranges. Previous gesture is held.";
    } else {
      byId("chartState").textContent = "Waiting for a clear sensor state";
    }
    return;
  }

  // Require three consecutive readings in the same valid range before
  // changing state. This reduces accidental switching from a single noisy ADC value.
  if (candidateState === detected) {
    candidateCount += 1;
  } else {
    candidateState = detected;
    candidateCount = 1;
  }

  if (candidateCount >= SETTINGS.stableSamplesRequired && detected !== lastRecognisedState) {
    showRecognisedGesture(detected, true);
  } else if (detected === lastRecognisedState) {
    byId("chartState").textContent = `${detected.toLowerCase()} gesture detected`;
  }
}

// 5) MESSAGE DISPLAY AND TEXT-TO-SPEECH ------------------------------------
function messageFor(state) {
  return state === "BENT" ? SETTINGS.messages.bent : SETTINGS.messages.straight;
}

function showRecognisedGesture(state, announce) {
  const message = messageFor(state);
  lastRecognisedState = state;
  lastMessage = message;

  byId("gestureLabel").textContent = state === "BENT" ? "FINGER BENT" : "FINGER STRAIGHT";
  byId("messageText").textContent = message;
  byId("messageDescription").textContent = "Gesture recognised from the live flex sensor.";
  byId("messageDisplay").classList.add("recognised");
  byId("speakBtn").disabled = false;
  byId("copyBtn").disabled = false;
  byId("speakerIconButton").disabled = false;
  byId("chartState").textContent = `${state.toLowerCase()} gesture detected`;
  byId("messageStatus").textContent = "New gesture recognised. Reading the message aloud.";

  if (announce) speakMessage(message);
}

function speakMessage(text) {
  if (!text) return;
  if (!speechIsAvailable) {
    showToast("Speech output is not supported in this browser. Try Chrome or Edge.");
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = SETTINGS.speechLanguage;
  utterance.rate = 0.95;
  utterance.pitch = 1.0;
  window.speechSynthesis.speak(utterance);
  byId("messageStatus").textContent = "Speaking the recognised message.";
}

async function copyMessage() {
  if (!lastMessage) return;
  try {
    await navigator.clipboard.writeText(lastMessage);
    showToast("Message copied.");
  } catch (error) {
    showToast("Clipboard access was blocked by the browser.");
  }
}

// 6) LIVE GRAPH -------------------------------------------------------------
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
  const points = chartSamples.map((value, index) => {
    const x = (index / (chartSamples.length - 1)) * width;
    const y = height - (Math.max(0, Math.min(SETTINGS.adcMaximum, value)) / SETTINGS.adcMaximum) * height;
    return [x, y];
  });
  const path = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  line.setAttribute("d", path);
  area.setAttribute("d", `${path} L ${width} ${height} L 0 ${height} Z`);
}

// 7) WEB SERIAL CONNECTION --------------------------------------------------
// The browser shows its own secure USB/COM-port chooser after the Connect
// button is clicked. Web Serial does not expose the Windows COM name to page
// JavaScript, so the webpage reports the device as a USB serial device.
async function connectUsb() {
  if (!("serial" in navigator)) {
    showToast("Web Serial is not available. Open this page in desktop Chrome or Edge.");
    return;
  }
  if (portConnected) return;

  byId("connectBtn").disabled = true;
  byId("connectionDetail").textContent = "Waiting for port selection...";

  try {
    const selectedIndex = byId("portSelect").value;
    if (selectedIndex.startsWith("authorised:")) {
      selectedPort = authorisedPorts[Number(selectedIndex.split(":")[1])];
    } else {
      selectedPort = await navigator.serial.requestPort();
    }
    if (!selectedPort) throw new Error("No USB serial device was selected.");
    await selectedPort.open({ baudRate: SETTINGS.baudRate });
    // Many ESP32 boards reset when the serial port opens; allow them to boot.
    await new Promise((resolve) => window.setTimeout(resolve, 1500));
    setConnectionView(true, "Receiving data...");
    byId("portSelect").innerHTML = '<option value="selected">USB serial device selected</option>';
    byId("readingCaption").textContent = "Waiting for the first sensor reading";
    byId("messageStatus").textContent = "USB connected. Waiting for a clear finger position.";
    chartSamples = [];
    candidateState = null;
    candidateCount = 0;
    lastRecognisedState = null;
    lineBuffer = "";
    shouldStopReading = false;
    readSerialStream();
    showToast("USB connected at 115200 baud.");
  } catch (error) {
    selectedPort = null;
    if (error.name === "NotFoundError") {
      byId("connectionDetail").textContent = "No device selected";
    } else {
      byId("connectionDetail").textContent = "Connection failed";
      showToast(error.message || "Unable to open the selected USB device.");
    }
    setConnectionView(false, "Waiting for USB device");
  } finally {
    byId("connectBtn").disabled = false;
  }
}

async function readSerialStream() {
  if (!selectedPort || !selectedPort.readable) return;
  portReader = selectedPort.readable.getReader();
  const decoder = new TextDecoder();

  try {
    while (!shouldStopReading) {
      const { value, done } = await portReader.read();
      if (done) break;
      if (!value) continue;
      lineBuffer += decoder.decode(value, { stream: true });
      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = lines.pop() || "";
      for (const line of lines) {
        const reading = parseSensorLine(line.trim());
        if (reading !== null) receiveReading(reading);
      }
    }
  } catch (error) {
    if (!shouldStopReading) showToast(`USB read error: ${error.message}`);
  } finally {
    try { portReader.releaseLock(); } catch (_) { /* reader may already be released */ }
    portReader = null;
    if (!shouldStopReading) await finishDisconnect("USB device disconnected");
  }
}

async function disconnectUsb() {
  shouldStopReading = true;
  if (portReader) {
    try { await portReader.cancel(); } catch (_) { /* device may already be unplugged */ }
  }
  await finishDisconnect("USB disconnected");
}

async function finishDisconnect(detail) {
  const oldPort = selectedPort;
  selectedPort = null;
  portConnected = false;
  if (oldPort) {
    try { if (oldPort.readable) await oldPort.close(); } catch (_) { /* already closed */ }
  }
  setConnectionView(false, detail);
  byId("portSelect").innerHTML = '<option value="">Choose COM port on connect</option>';
  byId("readingCaption").textContent = "Connect USB to receive readings";
  byId("chartState").textContent = "Waiting for live data";
  showToast(detail);
}

// 8) EVENTS AND STARTUP -----------------------------------------------------
async function refreshAuthorisedPorts() {
  if (!("serial" in navigator) || typeof navigator.serial.getPorts !== "function") return;
  try {
    authorisedPorts = await navigator.serial.getPorts();
    const select = byId("portSelect");
    select.innerHTML = '<option value="">Choose COM port on connect</option>';
    authorisedPorts.forEach((port, index) => {
      const option = document.createElement("option");
      option.value = `authorised:${index}`;
      option.textContent = `Previously allowed USB device ${index + 1}`;
      select.appendChild(option);
    });
  } catch (_) {
    // The Connect USB button can still request permission on demand.
  }
}

byId("connectBtn").addEventListener("click", connectUsb);
byId("disconnectBtn").addEventListener("click", disconnectUsb);
byId("speakBtn").addEventListener("click", () => speakMessage(lastMessage));
byId("speakerIconButton").addEventListener("click", () => speakMessage(lastMessage));
byId("copyBtn").addEventListener("click", copyMessage);

if ("serial" in navigator) {
  navigator.serial.addEventListener("disconnect", (event) => {
    if (selectedPort && event.target === selectedPort) {
      shouldStopReading = true;
      finishDisconnect("USB device unplugged");
    }
  });
} else {
  byId("connectionHint").textContent = "Web Serial is not supported in this browser. Use desktop Google Chrome or Microsoft Edge.";
  byId("connectBtn").disabled = true;
  byId("connectionDetail").textContent = "Browser not supported";
}

// Initialise the voice status and chart without inventing any sensor values.
refreshAuthorisedPorts();
if (!speechIsAvailable) {
  byId("messageStatus").textContent = "Voice output is not supported in this browser.";
}
