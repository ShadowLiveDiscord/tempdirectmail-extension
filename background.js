const API = "https://tempdirectmail.com";
const STORAGE_KEY = "tdm_current";
const HISTORY_KEY = "tdm_history";
const KNOWN_IDS_KEY = "tdm_known_ids";

async function apiGenerate(ttlMinutes) {
  const res = await fetch(`${API}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ttlMinutes }),
  });
  const json = await res.json();
  if (!res.ok || !json.address) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

async function apiMessages(address) {
  const res = await fetch(`${API}/api/messages/${encodeURIComponent(address)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function addToHistory(entry) {
  const saved = await chrome.storage.local.get(HISTORY_KEY);
  const history = saved[HISTORY_KEY] || [];
  const filtered = history.filter((h) => h.address !== entry.address);
  filtered.unshift(entry);
  await chrome.storage.local.set({ [HISTORY_KEY]: filtered.slice(0, 5) });
}

async function pollMessages() {
  const saved = await chrome.storage.local.get(STORAGE_KEY);
  const data = saved[STORAGE_KEY];
  if (!data || !data.address) return;
  if (data.expiresAt && data.expiresAt < Date.now()) return;

  try {
    const result = await apiMessages(data.address);
    const messages = result.messages || [];

    if (messages.length > 0) {
      chrome.action.setBadgeText({ text: String(messages.length) });
      chrome.action.setBadgeBackgroundColor({ color: "#6d28d9" });
    } else {
      chrome.action.setBadgeText({ text: "" });
    }

    const knownSaved = await chrome.storage.local.get(KNOWN_IDS_KEY);
    const knownIds = new Set(knownSaved[KNOWN_IDS_KEY] || []);
    const newMsgs = messages.filter((m) => !knownIds.has(String(m.id)));

    if (newMsgs.length > 0) {
      const allIds = messages.map((m) => String(m.id));
      await chrome.storage.local.set({ [KNOWN_IDS_KEY]: allIds });

      const count = newMsgs.length;
      const title = count === 1 ? "1 nouvel email" : `${count} nouveaux emails`;
      const message = newMsgs[0].subject || "(sans sujet)";

      chrome.notifications.create("tdm-new-mail", {
        type: "basic",
        iconUrl: "icons/icon48.png",
        title,
        message,
        contextMessage: data.address,
      });
    }
  } catch (_) {
    // Silently ignore fetch errors
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("poll", { periodInMinutes: 1 });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("poll", { periodInMinutes: 1 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "poll") pollMessages();
});

chrome.notifications.onClicked.addListener(() => {
  chrome.tabs.create({ url: `${API}/app` });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {

  if (msg.type === "GENERATE") {
    (async () => {
      try {
        const json = await apiGenerate(msg.ttlMinutes || 30);
        const entry = {
          address: json.address,
          expiresAt: json.expiresAt ?? 0,
          createdAt: Date.now(),
        };
        await chrome.storage.local.set({ [STORAGE_KEY]: entry });
        await addToHistory(entry);
        await chrome.storage.local.set({ [KNOWN_IDS_KEY]: [] });
        chrome.action.setBadgeText({ text: "" });
        sendResponse({ ok: true, address: json.address, expiresAt: json.expiresAt ?? 0 });
      } catch (err) {
        sendResponse({ ok: false, error: String(err.message || err) });
      }
    })();
    return true;
  }

  if (msg.type === "FETCH_MESSAGES") {
    (async () => {
      try {
        const data = await apiMessages(msg.address);
        sendResponse({ ok: true, messages: data.messages || [] });
      } catch (err) {
        sendResponse({ ok: false, messages: [] });
      }
    })();
    return true;
  }

  if (msg.type === "GET_ADDRESS") {
    (async () => {
      try {
        const saved = await chrome.storage.local.get(STORAGE_KEY);
        const data = saved[STORAGE_KEY];
        if (data && data.address && (!data.expiresAt || data.expiresAt > Date.now())) {
          sendResponse({ address: data.address });
        } else {
          const json = await apiGenerate(30);
          const entry = {
            address: json.address,
            expiresAt: json.expiresAt ?? 0,
            createdAt: Date.now(),
          };
          await chrome.storage.local.set({ [STORAGE_KEY]: entry });
          await addToHistory(entry);
          await chrome.storage.local.set({ [KNOWN_IDS_KEY]: [] });
          sendResponse({ address: json.address });
        }
      } catch (_) {
        sendResponse({ address: null });
      }
    })();
    return true;
  }

  if (msg.type === "CLEAR_BADGE") {
    chrome.action.setBadgeText({ text: "" });
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === "GET_HISTORY") {
    (async () => {
      const saved = await chrome.storage.local.get(HISTORY_KEY);
      sendResponse({ history: saved[HISTORY_KEY] || [] });
    })();
    return true;
  }

  if (msg.type === "SWITCH_ADDRESS") {
    (async () => {
      try {
        const entry = msg.entry;
        await chrome.storage.local.set({ [STORAGE_KEY]: entry });
        await chrome.storage.local.set({ [KNOWN_IDS_KEY]: [] });
        chrome.action.setBadgeText({ text: "" });
        sendResponse({ ok: true });
      } catch (_) {
        sendResponse({ ok: false });
      }
    })();
    return true;
  }

});
