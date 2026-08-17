// background.js
// Runs as the extension's service worker. Calls NVIDIA directly using the
// user's own API key, read from chrome.storage.local (set via the
// Settings page, options.html) — never hardcoded here.

const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const DEFAULT_MODEL = "meta/llama-3.1-70b-instruct";

function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["lc_api_key", "lc_model"], (data) => resolve(data));
  });
}

async function callNvidiaLLM(prompt) {
  const { lc_api_key, lc_model } = await getSettings();

  if (!lc_api_key) {
    const err = new Error("No NVIDIA API key set. Open the extension's Settings page to add one.");
    err.needsSettings = true;
    throw err;
  }

  const res = await fetch(NVIDIA_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${lc_api_key}`,
    },
    body: JSON.stringify({
      model: lc_model || DEFAULT_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.6,
      top_p: 0.9,
      max_tokens: 600,
      stream: false,
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    if (res.status === 401) {
      const err = new Error("Your NVIDIA API key was rejected. Double-check it in Settings, or generate a new one if it may have expired.");
      err.needsSettings = true;
      throw err;
    }
    if (res.status === 402 || res.status === 429) {
      const err = new Error("NVIDIA is rejecting requests — this usually means your free-tier credits or rate limit are used up. Check your usage at build.nvidia.com, or try a different key in Settings.");
      err.needsSettings = true;
      throw err;
    }
    throw new Error(`NVIDIA API error (${res.status}): ${JSON.stringify(data)}`);
  }

  return data.choices?.[0]?.message?.content || "(empty response)";
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action !== "CALL_LLM") return false;

  callNvidiaLLM(message.prompt)
    .then((text) => sendResponse({ ok: true, text }))
    .catch((err) => sendResponse({ ok: false, error: String(err.message || err), needsSettings: !!err.needsSettings }));

  return true; // async response
});
