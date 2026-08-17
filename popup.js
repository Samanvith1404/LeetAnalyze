const userLineEl = document.getElementById("userLine");
const runBtn = document.getElementById("run");
const settingsLink = document.getElementById("settingsLink");
const stepsEl = document.getElementById("steps");
const errorBoxEl = document.getElementById("errorBox");

let detectedUsername = null;

// Ordered pipeline steps shown as a live checklist, like a tool-call trace —
// no raw page/item counters, just clear phase names.
const STEPS = [
  { key: "profile", label: "Reading your profile" },
  { key: "crawl", label: "Crawling submission history" },
  { key: "struggle", label: "Filtering struggle patterns" },
  { key: "tags", label: "Mapping difficulty & tags" },
  { key: "trend", label: "Analyzing time-based patterns" },
  { key: "llm", label: "Generating coaching insights" },
];

function renderSteps(activeKey, doneKeys, errorKey) {
  stepsEl.innerHTML = STEPS.map((s) => {
    let cls = "step";
    let icon = "○";
    if (doneKeys.includes(s.key)) { cls += " done"; icon = "✓"; }
    if (s.key === activeKey) { cls += " active"; icon = "◐"; }
    if (s.key === errorKey) { cls += " error"; icon = "✕"; }
    return `<div class="${cls}"><span class="icon">${icon}</span><span>${s.label}</span></div>`;
  }).join("");
}

function showError(html) {
  errorBoxEl.innerHTML = html;
  errorBoxEl.style.display = "block";
}

function clearError() {
  errorBoxEl.style.display = "none";
  errorBoxEl.innerHTML = "";
}

function openSettings() {
  chrome.runtime.openOptionsPage();
}

settingsLink.addEventListener("click", (e) => {
  e.preventDefault();
  openSettings();
});

function sendToContentScript(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(response);
    });
  });
}

function sendToBackground(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(response);
    });
  });
}

async function ensureContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  } catch (e) {
    // fine if already injected
  }
}

async function detectUsername() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab || !tab.url || !tab.url.includes("leetcode.com")) {
    userLineEl.textContent = "Open a leetcode.com tab (logged in), then reopen this popup.";
    return;
  }

  await ensureContentScript(tab.id);

  try {
    const res = await sendToContentScript(tab.id, { action: "GET_CURRENT_USER" });
    if (res && res.ok) {
      detectedUsername = res.username;
      userLineEl.textContent = `Signed in as ${detectedUsername}`;
      runBtn.disabled = false;
    } else {
      userLineEl.textContent = "Couldn't detect a logged-in account — make sure you're signed in to LeetCode.";
    }
  } catch (err) {
    userLineEl.textContent = "Couldn't reach the LeetCode tab — try reopening the popup.";
  }
}

detectUsername();

runBtn.addEventListener("click", async () => {
  if (!detectedUsername) return;
  clearError();

  // Pre-flight check: don't run a ~30-90 second pipeline just to fail on
  // the very last step because no key was ever set.
  const settings = await new Promise((resolve) => {
    chrome.storage.local.get(["lc_api_key"], resolve);
  });

  if (!settings.lc_api_key) {
    showError(`No NVIDIA API key set yet. <a href="#" id="goSettings1">Open Settings to add one →</a>`);
    document.getElementById("goSettings1").addEventListener("click", (e) => {
      e.preventDefault();
      openSettings();
    });
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.includes("leetcode.com")) {
    showError("Open a leetcode.com tab first, then click Run again.");
    return;
  }

  runBtn.disabled = true;
  const doneKeys = [];
  renderSteps(STEPS[0].key, doneKeys, null);

  await ensureContentScript(tab.id);

  // Content script reports phase transitions by key (e.g. "crawl", "tags").
  // Each new phase key means the previous one finished.
  const progressListener = (message) => {
    if (message.action !== "PROGRESS") return;
    const idx = STEPS.findIndex((s) => s.key === message.text);
    if (idx === -1) return;
    for (let i = 0; i < idx; i++) {
      if (!doneKeys.includes(STEPS[i].key)) doneKeys.push(STEPS[i].key);
    }
    renderSteps(message.text, doneKeys, null);
  };
  chrome.runtime.onMessage.addListener(progressListener);

  try {
    const pipelineResponse = await sendToContentScript(tab.id, {
      action: "RUN_FULL_PIPELINE",
      username: detectedUsername,
    });

    if (!pipelineResponse || !pipelineResponse.ok) {
      renderSteps(null, doneKeys, doneKeys[doneKeys.length - 1] || STEPS[0].key);
      showError("Pipeline failed: " + (pipelineResponse ? pipelineResponse.error : "no response"));
      return;
    }

    // mark everything through "trend" done, now entering the LLM step
    for (const s of STEPS) {
      if (s.key !== "llm" && !doneKeys.includes(s.key)) doneKeys.push(s.key);
    }
    renderSteps("llm", doneKeys, null);

    const { prompt, struggleList, totalSubmissions, monthlyActivity } = pipelineResponse.result;

    const llmResponse = await sendToBackground({ action: "CALL_LLM", prompt });

    if (!llmResponse || !llmResponse.ok) {
      renderSteps(null, doneKeys, "llm");
      if (llmResponse && llmResponse.needsSettings) {
        showError(`${llmResponse.error} <a href="#" id="goSettings2">Open Settings →</a>`);
        document.getElementById("goSettings2").addEventListener("click", (e) => {
          e.preventDefault();
          openSettings();
        });
      } else {
        showError("Analysis failed: " + (llmResponse ? llmResponse.error : "no response"));
      }
      return;
    }

    doneKeys.push("llm");
    renderSteps(null, doneKeys, null);

    await chrome.storage.local.set({
      lc_report: {
        username: detectedUsername,
        struggleList,
        totalSubmissions,
        monthlyActivity,
        llmText: llmResponse.text,
        generatedAt: Date.now(),
      },
    });

    chrome.tabs.create({ url: chrome.runtime.getURL("report.html") });
  } catch (err) {
    showError("Error: " + err.message);
  } finally {
    chrome.runtime.onMessage.removeListener(progressListener);
    runBtn.disabled = false;
  }
});
