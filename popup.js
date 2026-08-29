const DEFAULT_STATE = Object.freeze({
  enabled: true,
  disabledSites: []
});

const globalEnabled = document.getElementById("global-enabled");
const globalStatus = document.getElementById("global-status");
const siteEnabled = document.getElementById("site-enabled");
const siteName = document.getElementById("site-name");
const message = document.getElementById("message");

let currentSite = null;
let state = { ...DEFAULT_STATE };

function getSiteOrigin(url) {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.origin : null;
  } catch {
    return null;
  }
}

function render() {
  globalEnabled.checked = state.enabled;
  globalStatus.textContent = state.enabled ? "켜짐" : "꺼짐";

  siteEnabled.disabled = !currentSite;
  siteEnabled.checked = Boolean(currentSite && !state.disabledSites.includes(currentSite));
  siteName.textContent = currentSite || "이 페이지에서는 사용할 수 없습니다";
}

function saveState() {
  return chrome.storage.local.set(state);
}

globalEnabled.addEventListener("change", async () => {
  state.enabled = globalEnabled.checked;
  await saveState();
  render();
  message.textContent = state.enabled ? "한국 우선 기능을 켰습니다." : "한국 우선 기능을 껐습니다.";
});

siteEnabled.addEventListener("change", async () => {
  if (!currentSite) return;

  const disabledSites = new Set(state.disabledSites);
  if (siteEnabled.checked) disabledSites.delete(currentSite);
  else disabledSites.add(currentSite);
  state.disabledSites = [...disabledSites].sort();

  await saveState();
  render();
  message.textContent = siteEnabled.checked
    ? "이 사이트에서 기능을 켰습니다."
    : "이 사이트에서 기능을 껐습니다.";
});

Promise.all([
  chrome.storage.local.get(DEFAULT_STATE),
  chrome.tabs.query({ active: true, currentWindow: true })
]).then(([storedState, tabs]) => {
  state = {
    enabled: storedState.enabled !== false,
    disabledSites: Array.isArray(storedState.disabledSites) ? storedState.disabledSites : []
  };
  currentSite = getSiteOrigin(tabs[0]?.url);
  render();
});
