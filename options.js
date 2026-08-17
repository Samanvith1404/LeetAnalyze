const apiKeyInput = document.getElementById("apiKey");
const modelSelect = document.getElementById("modelSelect");
const saveBtn = document.getElementById("saveBtn");
const savedMsg = document.getElementById("savedMsg");
const getKeyLink = document.getElementById("getKeyLink");
const catalogLink = document.getElementById("catalogLink");

// NVIDIA's API key / build platform page. If this ever moves, this is the
// one place to update it.
const NVIDIA_KEYS_URL = "https://build.nvidia.com/settings/api-keys";
const NVIDIA_CATALOG_URL = "https://build.nvidia.com/explore/discover";

getKeyLink.href = NVIDIA_KEYS_URL;
catalogLink.href = NVIDIA_CATALOG_URL;

chrome.storage.local.get(["lc_api_key", "lc_model"], (data) => {
  if (data.lc_api_key) apiKeyInput.value = data.lc_api_key;
  if (data.lc_model) modelSelect.value = data.lc_model;
});

saveBtn.addEventListener("click", () => {
  const apiKey = apiKeyInput.value.trim();
  const model = modelSelect.value;

  chrome.storage.local.set({ lc_api_key: apiKey, lc_model: model }, () => {
    savedMsg.classList.add("show");
    setTimeout(() => savedMsg.classList.remove("show"), 1800);
  });
});
