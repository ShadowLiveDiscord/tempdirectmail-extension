// Detect email input fields and inject a "Remplir" button

let injectedBtn = null;

function findBestEmailInput() {
  const selectors = [
    'input[type="email"]',
    'input[name*="email" i]',
    'input[id*="email" i]',
    'input[placeholder*="email" i]',
    'input[autocomplete="email"]',
    'input[autocomplete="username"]',
  ];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el && isVisible(el)) return el;
  }
  return null;
}

function isVisible(el) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

function injectButton(input) {
  if (injectedBtn) return;

  // Shadow host pour isoler les styles de la page
  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "closed" });

  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "📧 Temp mail";

  const style = document.createElement("style");
  style.textContent = `
    button {
      all: unset;
      display: inline-flex !important;
      align-items: center !important;
      gap: 4px !important;
      background: #6d28d9 !important;
      color: #fff !important;
      border-radius: 5px !important;
      padding: 3px 8px !important;
      font-size: 11px !important;
      font-weight: 600 !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
      white-space: nowrap !important;
      cursor: pointer !important;
      box-shadow: 0 1px 6px rgba(0,0,0,0.3) !important;
      transition: background 0.12s !important;
      line-height: 1.4 !important;
      box-sizing: border-box !important;
    }
    button:hover { background: #7c3aed !important; }
    button.ok { background: #059669 !important; }
  `;
  shadow.appendChild(style);
  shadow.appendChild(btn);

  host.style.cssText = `
    position: fixed !important;
    z-index: 2147483647 !important;
    pointer-events: none !important;
    top: 0 !important;
    left: 0 !important;
    width: 0 !important;
    height: 0 !important;
    overflow: visible !important;
    padding: 0 !important;
    margin: 0 !important;
    border: none !important;
    background: none !important;
  `;
  btn.style.cssText = "pointer-events: auto !important;";

  function position() {
    const r = input.getBoundingClientRect();
    // Positionné en haut à droite du champ, à l'intérieur
    const x = r.right - 4;
    const y = r.top + r.height / 2;
    btn.style.cssText = `
      pointer-events: auto !important;
      position: absolute !important;
      right: 0 !important;
      transform: translate(-${Math.round(window.innerWidth - x)}px, calc(-50%)) !important;
      top: ${Math.round(y)}px !important;
    `;
    host.style.top = "0px";
    host.style.left = "0px";
  }

  // Positionnement via un wrapper fixe
  host.style.position = "fixed";
  host.style.top = "0";
  host.style.left = "0";
  host.style.width = "0";
  host.style.height = "0";

  const btnWrapper = document.createElement("div");
  btnWrapper.style.cssText = `
    position: fixed !important;
    z-index: 2147483647 !important;
    pointer-events: none !important;
  `;

  function reposition() {
    const r = input.getBoundingClientRect();
    if (r.width === 0) return;
    // Puce compacte en bas à droite du champ, à l'extérieur
    const top = r.bottom + window.scrollY + 2;
    const right = window.innerWidth - r.right;
    Object.assign(btnWrapper.style, {
      position: "absolute",
      top: `${top}px`,
      right: "auto",
      left: `${r.right - 4}px`,
      transform: "translateX(-100%)",
      pointerEvents: "auto",
    });
  }

  document.body.appendChild(btnWrapper);
  btnWrapper.appendChild(btn);
  injectedBtn = btnWrapper;
  reposition();

  window.addEventListener("scroll", reposition, { passive: true });
  window.addEventListener("resize", reposition, { passive: true });

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    chrome.runtime.sendMessage({ type: "GET_ADDRESS" }, (res) => {
      if (res && res.address) {
        fillInput(input, res.address);
        btn.textContent = "✓ Rempli";
        btn.classList.add("ok");
        setTimeout(() => {
          btn.textContent = "📧 Temp mail";
          btn.classList.remove("ok");
          removeInjected();
        }, 1500);
      }
    });
  });

  input.addEventListener("blur", () => {
    setTimeout(() => {
      if (!btn.matches(":hover")) removeInjected();
    }, 200);
  });
}

function removeInjected() {
  if (injectedBtn) {
    injectedBtn.remove();
    injectedBtn = null;
  }
}

function fillInput(input, value) {
  input.focus();
  input.value = value;
  // Trigger React/Vue/Angular change detection
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  if (nativeInputValueSetter) nativeInputValueSetter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

// Listen for message from popup's "Remplir" button
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "FILL_EMAIL") {
    const input = findBestEmailInput();
    if (input) {
      fillInput(input, msg.address);
      sendResponse({ filled: true });
    } else {
      sendResponse({ filled: false });
    }
    return true;
  }
});

// Watch for email fields appearing in DOM
function observeAndInject() {
  const check = () => {
    const input = findBestEmailInput();
    if (input) {
      input.addEventListener("focus", () => injectButton(input), { once: true });
    }
  };
  check();
  const observer = new MutationObserver(check);
  observer.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", observeAndInject);
} else {
  observeAndInject();
}
