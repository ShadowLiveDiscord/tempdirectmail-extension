const API = "https://tempdirectmail.com";

let currentAddress = null;
let currentExpiresAt = 0;
let currentCreatedAt = 0;
let pollTimer = null;
let tickTimer = null;

// DOM refs
const addressText  = document.getElementById("addressText");
const copyBtn      = document.getElementById("copyBtn");
const generateBtn  = document.getElementById("generateBtn");
const fillBtn      = document.getElementById("fillBtn");
const openSiteBtn  = document.getElementById("openSiteBtn");
const ttlSelect    = document.getElementById("ttlSelect");
const expiresText  = document.getElementById("expiresText");
const ttlBar       = document.getElementById("ttlBar");
const messagesEl   = document.getElementById("messages");
const refreshBtn   = document.getElementById("refreshBtn");
const liveDot      = document.getElementById("liveDot");
const unreadBadge  = document.getElementById("unreadBadge");
const headerBadge  = document.getElementById("headerBadge");
const historyToggle = document.getElementById("historyToggle");
const historyList   = document.getElementById("historyList");

// ---- Utilities ----

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function relativeTime(dateVal) {
  if (!dateVal) return "";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

const AVATAR_COLORS = [
  "#6d5bff", "#ec4899", "#22d3a5", "#f59e0b",
  "#3b82f6", "#8b5cf6", "#10b981",
];

function avatarColor(from) {
  let h = 0;
  for (let i = 0; i < from.length; i++) h = (h * 31 + from.charCodeAt(i)) & 0xfffff;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function avatarLetter(from) {
  const name = from.replace(/<[^>]+>/g, "").replace(/"/g, "").trim();
  return (name[0] || "?").toUpperCase();
}

// ---- Address management ----

function setAddress(address, expiresAt, createdAt) {
  currentAddress   = address;
  currentExpiresAt = expiresAt  || 0;
  currentCreatedAt = createdAt  || Date.now();
  addressText.textContent = address;
  addressText.className   = "addr-text";
  addressText.title       = "Cliquer pour copier";
  copyBtn.disabled = false;
  fillBtn.disabled = false;
  liveDot.className = "live-dot";
  startTick();
  startPoll();
}

async function copyAddress(addr) {
  if (!addr) return;
  try {
    await navigator.clipboard.writeText(addr);
    copyBtn.textContent = "Copié !";
    copyBtn.classList.add("copied");
    setTimeout(() => {
      copyBtn.textContent = "Copier";
      copyBtn.classList.remove("copied");
    }, 1500);
  } catch (_) {}
}

// ---- TTL tick & progress bar ----

function startTick() {
  clearInterval(tickTimer);
  updateExpiry();
  tickTimer = setInterval(updateExpiry, 10000);
}

function updateExpiry() {
  if (!currentExpiresAt) {
    expiresText.textContent = "";
    ttlBar.style.width = "100%";
    return;
  }
  const remaining = Math.max(0, currentExpiresAt - Date.now());
  if (remaining === 0) {
    expiresText.textContent = "Expirée";
    liveDot.className = "live-dot off";
    ttlBar.style.width = "0%";
    return;
  }
  const m = Math.floor(remaining / 60000);
  const h = Math.floor(m / 60);
  expiresText.textContent = h > 0
    ? `${h}h${String(m % 60).padStart(2, "0")} restantes`
    : `${m} min restantes`;

  const total = currentExpiresAt - currentCreatedAt;
  if (total > 0) {
    const ratio = Math.min(1, remaining / total);
    ttlBar.style.width = `${Math.round(ratio * 100)}%`;
  }
}

// ---- Message polling ----

function startPoll() {
  clearInterval(pollTimer);
  fetchMessages();
  pollTimer = setInterval(fetchMessages, 8000);
}

function fetchMessages() {
  if (!currentAddress) return;
  chrome.runtime.sendMessage({ type: "FETCH_MESSAGES", address: currentAddress }, (res) => {
    if (chrome.runtime.lastError || !res) return;
    renderMessages(res.messages || []);
  });
}

function renderMessages(msgs) {
  if (!msgs.length) {
    messagesEl.innerHTML = '<div class="empty">En attente d\'un email...</div>';
    unreadBadge.classList.remove("visible");
    headerBadge.classList.remove("visible");
    return;
  }

  const count = msgs.length;
  unreadBadge.textContent = count;
  unreadBadge.classList.add("visible");
  headerBadge.textContent = count;
  headerBadge.classList.add("visible");

  messagesEl.innerHTML = msgs.slice(0, 10).map((m) => {
    const from   = m.from || "?";
    const letter = esc(avatarLetter(from));
    const color  = avatarColor(from);
    const time   = esc(relativeTime(m.receivedAt));
    return `<div class="msg-item" data-id="${esc(String(m.id || ""))}">` +
      `<div class="msg-avatar" style="background:${color}">${letter}</div>` +
      `<div class="msg-body">` +
        `<div class="msg-top">` +
          `<span class="msg-from">${esc(from)}</span>` +
          `<span class="msg-time">${time}</span>` +
        `</div>` +
        `<div class="msg-subject">${esc(m.subject || "(sans sujet)")}</div>` +
      `</div>` +
    `</div>`;
  }).join("");

  messagesEl.querySelectorAll(".msg-item").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.dataset.id;
      chrome.tabs.create({ url: `${API}/app?msg=${encodeURIComponent(id)}` });
    });
  });
}

// ---- Generate ----

async function generate() {
  clearInterval(pollTimer);
  clearInterval(tickTimer);
  addressText.textContent = "Génération en cours...";
  addressText.className   = "addr-text loading";
  copyBtn.disabled  = true;
  fillBtn.disabled  = true;
  generateBtn.disabled = true;
  liveDot.className = "live-dot off";
  expiresText.textContent = "";
  ttlBar.style.width = "100%";
  messagesEl.innerHTML = '<div class="empty">En attente d\'un email...</div>';
  unreadBadge.classList.remove("visible");
  headerBadge.classList.remove("visible");

  const ttl = parseInt(ttlSelect.value, 10);
  chrome.runtime.sendMessage({ type: "GENERATE", ttlMinutes: ttl }, (res) => {
    generateBtn.disabled = false;
    if (chrome.runtime.lastError || !res) {
      addressText.textContent = "Erreur extension";
      return;
    }
    if (!res.ok) {
      addressText.textContent = res.error || "Erreur API";
      return;
    }
    setAddress(res.address, res.expiresAt, Date.now());
    loadHistory();
  });
}

// ---- History ----

historyToggle.addEventListener("click", () => {
  historyToggle.classList.toggle("open");
  historyList.classList.toggle("open");
  if (historyList.classList.contains("open")) loadHistory();
});

function loadHistory() {
  chrome.runtime.sendMessage({ type: "GET_HISTORY" }, (res) => {
    if (chrome.runtime.lastError || !res) return;
    renderHistory(res.history || []);
  });
}

function renderHistory(history) {
  if (!history.length) {
    historyList.innerHTML =
      '<div style="padding:6px 12px 8px;font-size:11px;color:var(--dim)">Aucune adresse récente</div>';
    return;
  }
  historyList.innerHTML = history.map((entry, i) => {
    const isActive = entry.address === currentAddress;
    return `<div class="history-item${isActive ? " active" : ""}" data-idx="${i}">` +
      `<span class="history-addr" title="${esc(entry.address)}">${esc(entry.address)}</span>` +
      `<button class="history-copy" data-addr="${esc(entry.address)}" title="Copier">&#128203;</button>` +
    `</div>`;
  }).join("");

  historyList.querySelectorAll(".history-item").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest(".history-copy")) return;
      const idx   = parseInt(el.dataset.idx, 10);
      const entry = history[idx];
      chrome.runtime.sendMessage({ type: "SWITCH_ADDRESS", entry }, (res) => {
        if (res && res.ok) {
          setAddress(entry.address, entry.expiresAt, entry.createdAt || 0);
          renderHistory(history);
        }
      });
    });
  });

  historyList.querySelectorAll(".history-copy").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(btn.dataset.addr).then(() => {
        btn.textContent = "✓";
        setTimeout(() => { btn.innerHTML = "&#128203;"; }, 1200);
      });
    });
  });
}

// ---- Event listeners ----

copyBtn.addEventListener("click", () => copyAddress(currentAddress));

addressText.addEventListener("click", () => {
  if (!currentAddress || addressText.classList.contains("loading")) return;
  copyAddress(currentAddress);
});

generateBtn.addEventListener("click", generate);
refreshBtn.addEventListener("click", fetchMessages);

fillBtn.addEventListener("click", () => {
  if (!currentAddress) return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]) return;
    chrome.tabs.sendMessage(tabs[0].id, { type: "FILL_EMAIL", address: currentAddress }, (res) => {
      if (chrome.runtime.lastError || !res?.filled) {
        chrome.tabs.create({ url: `${API}/login` });
      }
    });
  });
});

openSiteBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: `${API}/app` });
});

// ---- Init ----

async function init() {
  chrome.runtime.sendMessage({ type: "CLEAR_BADGE" });

  const saved = await chrome.storage.local.get("tdm_current");
  const data  = saved["tdm_current"];

  if (data && data.address && (!data.expiresAt || data.expiresAt > Date.now())) {
    setAddress(data.address, data.expiresAt, data.createdAt || 0);
  } else {
    await generate();
  }

  loadHistory();
}

init();
