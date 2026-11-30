// ============================================================================
// MIRElink Standalone Quick Guide, Keyboard Shortcuts, Tooltips & Info Popovers
//
// Zero-touch architecture:
// - Completely independent from graphtool.js, eqPanel.js, phoneTable.js, and
//   musicPlayer.js. Removing this script tag cleanly disables the entire layer.
// - Edit any wording, step order, target selectors, tooltips, info popovers, or
//   shortcut labels directly in GUIDE_CONFIG below without touching the engine.
// ============================================================================

(function () {
  "use strict";

  // --------------------------------------------------------------------------
  // EDITABLE CONTENT CONFIG (safe to customize wording, order, or copy)
  // --------------------------------------------------------------------------
  const GUIDE_CONFIG = {
    storageKey: "mirelink_guide_seen_v1",
    welcomeDelayMs: 800,
    toolbarButtonLabel: "Guide",

    welcomePrompt: {
      title: "New to MIRE Squiglink?",
      body: "Take a quick 6-step overview of the comparison tools, seating controls, and Parametric EQ.",
      startLabel: "Quick Guide",
      shortcutsLabel: "Shortcuts"
    },

    // Sidebar (i) popovers managed here (Music Player's own (i) stays independent)
    infoPopovers: {
      "eq-info-popover": {
        toggleId: "eq-info-toggle",
        toggleAriaLabel: "How to use the Parametric Equalizer",
        items: [
          {
            label: "Nodes",
            text: "Double-click the graph to start EQ or add nodes; drag for frequency & gain (Shift for fine control), scroll wheel for Q, or double-click a node to reset/remove it."
          },
          {
            label: "Auto-Gain Bypass (B)",
            text: "Matches perceived loudness when toggling Bypass so boosts don't skew comparisons, with built-in clipping protection."
          },
          {
            label: "Scope & Export",
            text: "Switch L+R, Left, and Right for per-channel trims; apply the Pre-amp value when exporting to Equalizer APO or hardware."
          }
        ]
      },
      "upload-info-popover": {
        toggleId: "upload-info-toggle",
        toggleAriaLabel: "About uploaded data and local processing",
        items: [
          {
            label: "Local only",
            text: "Uploaded FR files, targets, and songs stay strictly in your browser—nothing is sent to a server."
          },
          {
            label: "Session only",
            text: "Uploads stay in memory for your current session and clear on refresh."
          }
        ]
      }
    },

    // Hover tooltips applied to existing controls
    tooltips: {
      "#inspector": "Inspect live frequency & dB under cursor (I)",
      "#calcBtn": "Drag a band to average dB differences (C)",
      "#spreadBtn": "Toggle min–max seating spread shading (S)",
      "#label": "Toggle graph curve labels (L)",
      "#download": "Save 4K 16:9 PNG graph",
      "#download-faux": "Save 4K 16:9 PNG graph",
      "#screenshot-btn": "Copy 4K PNG to clipboard (or Share on mobile)",
      "#copy-url": "Copy shareable link with models, tilt, spread & EQ",
      ".disable-filters": "Bypass / enable EQ with loudness matching (B)",
      "#play-button": "Play / pause EQ demo audio (Space)",
      ".toggle-eq-overlay": "Plot pure EQ transfer curve on graph",
      ".toggle-fft": "Show real-time FFT spectrum behind the graph",
      ".toggle-fft-peak": "Hold 1-second peak envelope above FFT",
      "#guideBtn": "Quick guide & keyboard shortcuts (?)"
    },

    // Quick Guide steps (scannable bold-lead items, zero blackout dimming)
    // Each step supports `items` ([{ label, text }]), plus optional `body` string.
    tourSteps: [
      {
        id: "browse",
        title: "Browse, Compare & Pin",
        tab: "models",
        selectors: ["div.select"],
        mobileSelectors: ["section.parts-secondary"],
        placement: "right",
        items: [
          { label: "Click a model", text: "preview it solo (L + R), or open its chevron for pad and glasses variants." },
          { label: "+ or Ctrl+Click", text: "stack models for side-by-side comparison." },
          { label: "Pin", text: "lock an active model in place while browsing others." }
        ]
      },
      {
        id: "channels",
        title: "Channels & Seatings",
        tab: "models",
        selectors: ["table.manageTable"],
        placement: "top",
        items: [
          { label: "Eye icons", text: "toggle Left, Right, or L + R independently." },
          { label: "Pill label / ▾ menu", text: "flip AVG vs. ALL, or pick a single seating (L1–R3)." },
          { label: "Color dot & Offset", text: "customize colors/lines or shift dB vertically." }
        ]
      },
      {
        id: "reference",
        title: "Reference Views & Tilt",
        tab: "models",
        selectors: ["div.targets", "div.customDF"],
        placement: "top",
        items: [
          { label: "Reference Views", text: "switch between 10 dB downwards tilt and flat Fc-Construct DF-HRTF." },
          { label: "Preference sliders", text: "adjust Tilt, Bass, Treble, or Ear Gain and save custom presets." }
        ]
      },
      {
        id: "tools",
        title: "Analysis & Sharing",
        tab: "models",
        selectors: ["div.tools"],
        placement: "bottom",
        items: [
          { label: "Analysis", text: "Inspect (cursor readout), Calculate (band average), Spread (seating variance), and Normalize (default 500 Hz)." },
          { label: "Sharing", text: "Save or Screenshot in 4K, or Copy URL to share your models, tilt, spread, and active EQ." }
        ]
      },
      {
        id: "peq",
        title: "Parametric EQ",
        tab: "extra",
        selectors: ["div.extra-eq"],
        scrollSidebarTo: "div.extra-eq",
        placement: "right",
        items: [
          { label: "Double-click graph", text: "engage EQ or add nodes; double-click an existing node to reset or remove it." },
          { label: "Drag & Scroll", text: "drag nodes for frequency & gain (Shift for fine control); scroll wheel over a node to change Q." },
          { label: "EQ Scope", text: "switch L+R, Left, and Right for per-channel trims." },
          { label: "Bypass (B) & Export", text: "volume-matched A/B toggle, saved presets, and APO / Wavelet export." }
        ]
      },
      {
        id: "audio",
        title: "Live Audio & Uploads",
        tab: "extra",
        selectors: [".extra-music-player", ".extra-upload", ".extra-demo"],
        scrollSidebarTo: "top",
        placement: "right",
        items: [
          { label: "Audition live", text: "play Pink Noise, Scarlet Fire, Tone Generator, or the desktop Music Player through your EQ." },
          { label: "Local uploads", text: "load your own songs, REW .txt curves, or custom targets (browser-only)." },
          { label: "Shortcuts & Guide", text: "press ? anytime for keyboard shortcuts, or click Guide in the top right to revisit." }
        ]
      }
    ],

    // Keyboard shortcuts (trigger existing real controls safely)
    shortcuts: [
      { key: "I", label: "Toggle Inspect crosshair", selector: "#inspector" },
      { key: "C", label: "Toggle Calculate band tool", selector: "#calcBtn" },
      { key: "S", label: "Toggle Spread shading", selector: "#spreadBtn" },
      { key: "L", label: "Toggle curve labels", selector: "#label" },
      { key: "B", label: "Bypass / enable EQ (A/B)", selector: ".disable-filters" },
      { key: "Space", label: "Play / pause audio", action: "togglePlay" },
      { key: "?", label: "Keyboard shortcuts", action: "openShortcuts" },
      { key: "Esc", label: "Close guide / exit active tool", action: "escape" }
    ]
  };

  // ==========================================================================
  // ENGINE (No need to edit below this line to change guide wording)
  // ==========================================================================

  const state = {
    tourOpen: false,
    tourIndex: 0,
    shortcutsOpen: false,
    menuOpen: false,
    welcomeEl: null,
    menuEl: null,
    highlightEl: null,
    cardEl: null,
    modalEl: null,
    guideBtn: null,
    prevTab: null,
    prevDrawerPanel: null,
    rafId: null
  };

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------
  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (_) {
      // Ignore storage errors
    }
  }

  function safeStorageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {
      // Ignore
    }
  }

  function isMobileViewport() {
    return window.innerWidth <= 1000;
  }

  function isVisibleRect(rect) {
    return rect && rect.width > 0 && rect.height > 0;
  }

  function intersectRects(a, b) {
    if (!a || !b) return null;
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    const right = Math.min(a.right, b.right);
    const bottom = Math.min(a.bottom, b.bottom);
    if (right <= left || bottom <= top) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function getClippedVisibleRect(el) {
    if (!el) return null;
    const raw = el.getBoundingClientRect();
    if (!isVisibleRect(raw)) return null;

    let rect = {
      left: raw.left,
      top: raw.top,
      right: raw.right,
      bottom: raw.bottom,
      width: raw.width,
      height: raw.height
    };

    let parent = el.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const cs = window.getComputedStyle(parent);
      const clipsY = /(auto|scroll|hidden|clip)/.test(cs.overflowY || cs.overflow || "");
      const clipsX = /(auto|scroll|hidden|clip)/.test(cs.overflowX || cs.overflow || "");
      if (clipsY || clipsX) {
        const pr = parent.getBoundingClientRect();
        if (isVisibleRect(pr)) {
          const bound = {
            left: clipsX ? pr.left : rect.left,
            right: clipsX ? pr.right : rect.right,
            top: clipsY ? pr.top : rect.top,
            bottom: clipsY ? pr.bottom : rect.bottom
          };
          rect = intersectRects(rect, bound);
          if (!rect) return null;
        }
      }
      parent = parent.parentElement;
    }

    const viewport = { left: 4, top: 4, right: window.innerWidth - 4, bottom: window.innerHeight - 4 };
    return intersectRects(rect, viewport);
  }

  function resolveStepUnionRect(step) {
    if (!step) return null;
    const isNarrow = window.innerWidth <= 900;
    const list = (isNarrow && step.mobileSelectors && step.mobileSelectors.length)
      ? step.mobileSelectors
      : (step.selectors || (step.selector ? [step.selector] : []));

    const rects = [];
    list.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        const r = getClippedVisibleRect(el);
        if (r && r.width > 4 && r.height > 4) {
          rects.push(r);
        }
      });
    });

    if (!rects.length) return null;

    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    rects.forEach((r) => {
      if (r.left < left) left = r.left;
      if (r.top < top) top = r.top;
      if (r.right > right) right = r.right;
      if (r.bottom > bottom) bottom = r.bottom;
    });

    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = (target.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (target.isContentEditable) return true;
    if (target.closest && target.closest('[contenteditable="true"]')) return true;
    return false;
  }

  function isInteractiveForSpace(target) {
    if (isTypingTarget(target)) return true;
    if (!target) return false;
    const tag = (target.tagName || "").toUpperCase();
    if (tag === "BUTTON" || tag === "A" || tag === "SUMMARY") return true;
    if (target.getAttribute && target.getAttribute("role") === "button") return true;
    return false;
  }

  function getCurrentSidebarTab() {
    const sel = document.querySelector("div.select");
    if (!sel) return "models";
    const extraPanel = document.querySelector("div.extra-panel");
    if (extraPanel && window.getComputedStyle(extraPanel).display !== "none") {
      return "extra";
    }
    return sel.getAttribute("data-selected") || "models";
  }

  function switchSidebarTab(tabName) {
    if (!tabName) return;
    if (tabName === "extra") {
      const btn = document.querySelector(".selector-tabs button.extra");
      const extraPanel = document.querySelector("div.extra-panel");
      if (btn && extraPanel && window.getComputedStyle(extraPanel).display === "none") {
        btn.click();
      }
    } else if (tabName === "models") {
      const btn = document.querySelector(".selector-tabs button.models");
      const extraPanel = document.querySelector("div.extra-panel");
      const sel = document.querySelector("div.select");
      if (
        btn &&
        ((extraPanel && window.getComputedStyle(extraPanel).display !== "none") ||
          (sel && sel.getAttribute("data-selected") !== "models"))
      ) {
        btn.click();
      }
    } else if (tabName === "brands") {
      const btn = document.querySelector(".selector-tabs button.brands");
      if (btn) btn.click();
    }
  }

  function ensureMobileDrawerForTarget(targetInSecondary) {
    const panels = document.querySelector("[data-focused-panel]");
    if (!panels || window.innerWidth > 1000) return;
    const current = panels.getAttribute("data-focused-panel");
    const desired = targetInSecondary ? "secondary" : "primary";
    if (current && current !== desired) {
      panels.setAttribute("data-focused-panel", desired);
    }
  }

  function updateGuideButtonSelected() {
    if (!state.guideBtn) return;
    const active = state.tourOpen || state.shortcutsOpen || state.menuOpen;
    state.guideBtn.classList.toggle("selected", active);
    state.guideBtn.setAttribute("aria-expanded", state.menuOpen ? "true" : "false");
  }

  // --------------------------------------------------------------------------
  // 1. Sync Tooltips & Sidebar (i) Info Popovers from GUIDE_CONFIG
  // --------------------------------------------------------------------------
  function applyTooltips() {
    const map = GUIDE_CONFIG.tooltips || {};
    Object.keys(map).forEach((selector) => {
      const text = map[selector];
      if (!text) return;
      document.querySelectorAll(selector).forEach((el) => {
        el.setAttribute("title", text);
      });
    });
  }

  function applyInfoPopovers() {
    const popovers = GUIDE_CONFIG.infoPopovers || {};
    Object.keys(popovers).forEach((popoverId) => {
      const cfg = popovers[popoverId];
      const popEl = document.getElementById(popoverId);
      if (!popEl || !cfg) return;

      if (cfg.toggleId && cfg.toggleAriaLabel) {
        const toggleEl = document.getElementById(cfg.toggleId);
        if (toggleEl) {
          toggleEl.setAttribute("aria-label", cfg.toggleAriaLabel);
          toggleEl.setAttribute("title", cfg.toggleAriaLabel);
        }
      }

      popEl.textContent = "";
      (cfg.items || []).forEach((item) => {
        const p = document.createElement("p");
        const heading = item.label || item.heading;
        if (heading) {
          const strong = document.createElement("strong");
          strong.textContent = heading + ": ";
          p.appendChild(strong);
        }
        p.appendChild(document.createTextNode(item.text || ""));
        popEl.appendChild(p);
      });
    });
  }

  // --------------------------------------------------------------------------
  // 2. Top-Right Toolbar "Guide" Button + Dropdown Menu
  // --------------------------------------------------------------------------
  function injectToolbarButton() {
    const toolsBar = document.querySelector("div.tools");
    if (!toolsBar || document.getElementById("guideBtn")) return;

    const slot = document.createElement("div");
    slot.className = "gt-tour-toolbar-slot";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "guideBtn";
    btn.textContent = GUIDE_CONFIG.toolbarButtonLabel || "Guide";
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("title", GUIDE_CONFIG.tooltips["#guideBtn"] || "Quick guide & keyboard shortcuts (?)");

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      dismissWelcomePrompt(false);
      if (state.menuOpen) {
        closeMenu();
      } else {
        openMenu();
      }
    });

    slot.appendChild(btn);
    toolsBar.appendChild(slot);
    state.guideBtn = btn;
  }

  function closeMenu() {
    if (state.menuEl) {
      state.menuEl.remove();
      state.menuEl = null;
    }
    state.menuOpen = false;
    updateGuideButtonSelected();
  }

  function openMenu() {
    closeMenu();
    if (isMobileViewport() || !state.guideBtn) return;

    const menu = document.createElement("div");
    menu.className = "gt-tour-menu";
    menu.setAttribute("role", "menu");

    const tourItem = document.createElement("button");
    tourItem.type = "button";
    tourItem.className = "gt-tour-menu-item";
    tourItem.setAttribute("role", "menuitem");
    tourItem.innerHTML =
      '<span>Quick Guide</span><span class="gt-tour-menu-item-meta">' +
      GUIDE_CONFIG.tourSteps.length +
      " steps</span>";
    tourItem.addEventListener("click", function (e) {
      e.stopPropagation();
      closeMenu();
      startTour(0);
    });

    const divider = document.createElement("div");
    divider.className = "gt-tour-menu-divider";

    const shortcutsItem = document.createElement("button");
    shortcutsItem.type = "button";
    shortcutsItem.className = "gt-tour-menu-item";
    shortcutsItem.setAttribute("role", "menuitem");
    shortcutsItem.innerHTML =
      '<span>Keyboard Shortcuts</span><kbd class="gt-tour-kbd">?</kbd>';
    shortcutsItem.addEventListener("click", function (e) {
      e.stopPropagation();
      closeMenu();
      openShortcuts();
    });

    menu.appendChild(tourItem);
    menu.appendChild(divider);
    menu.appendChild(shortcutsItem);
    document.body.appendChild(menu);

    const btnRect = state.guideBtn.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const pad = 10;
    let left = btnRect.right - menuRect.width;
    left = Math.max(pad, Math.min(window.innerWidth - menuRect.width - pad, left));
    let top = btnRect.bottom + 6;
    if (top + menuRect.height > window.innerHeight - pad) {
      top = Math.max(pad, btnRect.top - menuRect.height - 6);
    }
    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(top) + "px";

    state.menuEl = menu;
    state.menuOpen = true;
    updateGuideButtonSelected();
  }

  // --------------------------------------------------------------------------
  // 3. First-Time Visitor Prompt (anchored top-left of graph plot area)
  // --------------------------------------------------------------------------
  function positionWelcomePrompt() {
    if (!state.welcomeEl) return;
    const cardRect = state.welcomeEl.getBoundingClientRect();
    const pad = 12;
    const plotAnchor =
      document.querySelector("div.graph-svg-wrap") ||
      document.querySelector("div.graph-sizer");

    let left = pad;
    let top = 56;
    if (plotAnchor) {
      const r = plotAnchor.getBoundingClientRect();
      if (isVisibleRect(r)) {
        left = r.left + 16;
        top = r.top + 16;
      }
    }

    left = Math.max(pad, Math.min(window.innerWidth - cardRect.width - pad, left));
    top = Math.max(pad, Math.min(window.innerHeight - cardRect.height - pad, top));

    state.welcomeEl.style.left = Math.round(left) + "px";
    state.welcomeEl.style.top = Math.round(top) + "px";
  }

  function dismissWelcomePrompt(markSeen) {
    if (state.welcomeEl) {
      state.welcomeEl.remove();
      state.welcomeEl = null;
    }
    if (markSeen) {
      safeStorageSet(GUIDE_CONFIG.storageKey, "1");
    }
  }

  function showWelcomePromptIfFirstVisit() {
    if (isMobileViewport()) return;
    if (safeStorageGet(GUIDE_CONFIG.storageKey) === "1") return;
    if (state.welcomeEl || state.tourOpen || state.shortcutsOpen) return;

    const cfg = GUIDE_CONFIG.welcomePrompt;
    const card = document.createElement("aside");
    card.className = "gt-tour-welcome";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", cfg.title);

    const head = document.createElement("div");
    head.className = "gt-tour-welcome-head";

    const title = document.createElement("h3");
    title.className = "gt-tour-welcome-title";
    title.textContent = cfg.title;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gt-tour-close";
    closeBtn.setAttribute("aria-label", "Close welcome prompt");
    closeBtn.textContent = "Close";
    closeBtn.addEventListener("click", () => dismissWelcomePrompt(true));

    head.appendChild(title);
    head.appendChild(closeBtn);

    const body = document.createElement("p");
    body.className = "gt-tour-welcome-body";
    body.textContent = cfg.body;

    const actions = document.createElement("div");
    actions.className = "gt-tour-welcome-actions";

    const startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "gt-tour-btn gt-tour-btn-primary";
    startBtn.textContent = cfg.startLabel;
    startBtn.addEventListener("click", () => {
      dismissWelcomePrompt(true);
      startTour(0);
    });

    const shortcutsBtn = document.createElement("button");
    shortcutsBtn.type = "button";
    shortcutsBtn.className = "gt-tour-btn gt-tour-btn-ghost";
    shortcutsBtn.textContent = cfg.shortcutsLabel;
    shortcutsBtn.addEventListener("click", () => {
      dismissWelcomePrompt(true);
      openShortcuts();
    });

    actions.appendChild(startBtn);
    actions.appendChild(shortcutsBtn);

    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(actions);
    document.body.appendChild(card);
    state.welcomeEl = card;

    positionWelcomePrompt();
    window.requestAnimationFrame(positionWelcomePrompt);
  }

  // --------------------------------------------------------------------------
  // 4. Gentle Non-Blocking Hovering Notes
  // --------------------------------------------------------------------------
  function positionTourOverlay(step) {
    if (!state.tourOpen || !state.cardEl || !state.highlightEl) return;

    const unionRect = resolveStepUnionRect(step);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 12;
    const gap = 12;
    const cardRect = state.cardEl.getBoundingClientRect();

    if (!unionRect) {
      state.highlightEl.classList.add("is-hidden");
      const plotAnchor =
        document.querySelector("div.graph-svg-wrap") ||
        document.querySelector("div.graph-sizer");
      const pr = plotAnchor ? plotAnchor.getBoundingClientRect() : null;
      const fallbackLeft = pr && isVisibleRect(pr) ? pr.left + 16 : (vw - cardRect.width) / 2;
      const fallbackTop = pr && isVisibleRect(pr) ? pr.top + 16 : (vh - cardRect.height) / 2;
      state.cardEl.style.left = Math.max(pad, Math.min(vw - cardRect.width - pad, Math.round(fallbackLeft))) + "px";
      state.cardEl.style.top = Math.max(pad, Math.min(vh - cardRect.height - pad, Math.round(fallbackTop))) + "px";
      return;
    }

    const ringPad = 4;
    const rx = Math.max(4, unionRect.left - ringPad);
    const ry = Math.max(4, unionRect.top - ringPad);
    const rw = Math.min(vw - rx - 4, unionRect.width + ringPad * 2);
    const rh = Math.min(vh - ry - 4, unionRect.height + ringPad * 2);

    state.highlightEl.classList.remove("is-hidden");
    state.highlightEl.style.left = Math.round(rx) + "px";
    state.highlightEl.style.top = Math.round(ry) + "px";
    state.highlightEl.style.width = Math.max(16, Math.round(rw)) + "px";
    state.highlightEl.style.height = Math.max(16, Math.round(rh)) + "px";

    const plotAnchor =
      document.querySelector("div.graph-svg-wrap") ||
      document.querySelector("div.graph-sizer");
    const plotRect = plotAnchor ? plotAnchor.getBoundingClientRect() : null;
    const rightTop =
      plotRect && isVisibleRect(plotRect) && Math.abs(ry - plotRect.top) < 120
        ? Math.max(ry, plotRect.top + 12)
        : ry;

    const pref = step.placement || "auto";
    const placements = {
      right: { left: rx + rw + gap, top: rightTop },
      left: { left: rx - cardRect.width - gap, top: ry },
      bottom: { left: rx + (rw - cardRect.width) / 2, top: ry + rh + gap },
      top: { left: rx + (rw - cardRect.width) / 2, top: ry - cardRect.height - gap }
    };

    const order =
      pref === "right"
        ? ["right", "bottom", "top", "left"]
        : pref === "left"
        ? ["left", "bottom", "top", "right"]
        : pref === "top"
        ? ["top", "bottom", "right", "left"]
        : pref === "bottom"
        ? ["bottom", "top", "right", "left"]
        : ["bottom", "right", "top", "left"];

    let chosen = null;
    for (let i = 0; i < order.length; i++) {
      const pos = placements[order[i]];
      const fitsX = pos.left >= pad && pos.left + cardRect.width <= vw - pad;
      const fitsY = pos.top >= pad && pos.top + cardRect.height <= vh - pad;
      if (fitsX && fitsY) {
        chosen = pos;
        break;
      }
    }

    if (!chosen) {
      const fallback = placements[order[0]];
      chosen = {
        left: Math.max(pad, Math.min(vw - cardRect.width - pad, fallback.left)),
        top: Math.max(pad, Math.min(vh - cardRect.height - pad, fallback.top))
      };
    } else {
      chosen.left = Math.max(pad, Math.min(vw - cardRect.width - pad, chosen.left));
      chosen.top = Math.max(pad, Math.min(vh - cardRect.height - pad, chosen.top));
    }

    state.cardEl.style.left = Math.round(chosen.left) + "px";
    state.cardEl.style.top = Math.round(chosen.top) + "px";
  }

  function syncSidebarScrollForStep(step) {
    if (!step || !step.scrollSidebarTo) return;
    const extraPanel = document.querySelector("div.extra-panel");
    if (!extraPanel || window.getComputedStyle(extraPanel).display === "none") return;

    if (step.scrollSidebarTo === "top") {
      extraPanel.scrollTop = 0;
      return;
    }

    const el = extraPanel.querySelector(step.scrollSidebarTo);
    if (el) {
      extraPanel.scrollTop = Math.max(0, el.offsetTop - 10);
    }
  }

  function renderTourStep(index) {
    const steps = GUIDE_CONFIG.tourSteps;
    if (!steps.length) return;
    state.tourIndex = Math.max(0, Math.min(steps.length - 1, index));
    const step = steps[state.tourIndex];

    if (step.tab) {
      switchSidebarTab(step.tab);
    }

    const sels = step.selectors || [];
    const targetInSecondary =
      step.tab === "extra" ||
      sels.some((s) => s.indexOf("select") !== -1 || s.indexOf("extra-") !== -1);
    ensureMobileDrawerForTarget(targetInSecondary);

    syncSidebarScrollForStep(step);

    // Build clean, scannable hovering note card
    const card = state.cardEl;
    card.textContent = "";

    const topRow = document.createElement("div");
    topRow.className = "gt-tour-card-top";

    const meta = document.createElement("span");
    meta.className = "gt-tour-step-meta";
    meta.textContent = state.tourIndex + 1 + " / " + steps.length;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gt-tour-close";
    closeBtn.setAttribute("aria-label", "Close quick guide");
    closeBtn.textContent = "Close";
    closeBtn.addEventListener("click", closeTour);

    topRow.appendChild(meta);
    topRow.appendChild(closeBtn);

    const title = document.createElement("h3");
    title.className = "gt-tour-title";
    title.textContent = step.title;

    const bodyWrap = document.createElement("div");
    bodyWrap.className = "gt-tour-body";

    if (step.body) {
      const p = document.createElement("p");
      p.textContent = step.body;
      bodyWrap.appendChild(p);
    }

    if (step.items && step.items.length) {
      const ul = document.createElement("ul");
      ul.className = "gt-tour-list";
      step.items.forEach((item) => {
        const li = document.createElement("li");
        li.className = "gt-tour-list-item";
        if (typeof item === "string") {
          li.textContent = item;
        } else {
          if (item.label) {
            const strong = document.createElement("strong");
            strong.textContent = item.label;
            li.appendChild(strong);
            if (item.text) {
              li.appendChild(document.createTextNode(" — " + item.text));
            }
          } else if (item.text) {
            li.textContent = item.text;
          }
        }
        ul.appendChild(li);
      });
      bodyWrap.appendChild(ul);
    }

    const footer = document.createElement("div");
    footer.className = "gt-tour-footer";

    // Clickable step dots for direct 1-click jumping
    const dots = document.createElement("div");
    dots.className = "gt-tour-dots";
    dots.setAttribute("role", "tablist");
    dots.setAttribute("aria-label", "Guide steps");
    steps.forEach((s, i) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "gt-tour-dot" + (i === state.tourIndex ? " is-active" : "");
      dot.setAttribute("title", (i + 1) + ". " + s.title);
      dot.setAttribute("aria-label", "Go to step " + (i + 1) + ": " + s.title);
      dot.setAttribute("aria-current", i === state.tourIndex ? "step" : "false");
      dot.addEventListener("click", () => renderTourStep(i));
      dots.appendChild(dot);
    });

    const rightNav = document.createElement("div");
    rightNav.className = "gt-tour-nav-right";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "gt-tour-btn";
    backBtn.textContent = "Back";
    backBtn.disabled = state.tourIndex === 0;
    backBtn.addEventListener("click", () => renderTourStep(state.tourIndex - 1));

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "gt-tour-btn gt-tour-btn-primary";
    nextBtn.textContent = state.tourIndex === steps.length - 1 ? "Done" : "Next";
    nextBtn.addEventListener("click", () => {
      if (state.tourIndex === steps.length - 1) {
        closeTour();
      } else {
        renderTourStep(state.tourIndex + 1);
      }
    });

    rightNav.appendChild(backBtn);
    rightNav.appendChild(nextBtn);
    footer.appendChild(dots);
    footer.appendChild(rightNav);

    card.appendChild(topRow);
    card.appendChild(title);
    card.appendChild(bodyWrap);
    card.appendChild(footer);

    if (!step.scrollSidebarTo && sels.length) {
      const firstEl = document.querySelector(sels[0]);
      if (firstEl && typeof firstEl.scrollIntoView === "function") {
        const r = firstEl.getBoundingClientRect();
        if (r.bottom < 20 || r.top > window.innerHeight - 20) {
          try {
            firstEl.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
          } catch (_) {
            firstEl.scrollIntoView(false);
          }
        }
      }
    }

    positionTourOverlay(step);
    window.requestAnimationFrame(() => positionTourOverlay(step));
    window.setTimeout(() => {
      if (state.tourOpen && GUIDE_CONFIG.tourSteps[state.tourIndex] === step) {
        positionTourOverlay(step);
      }
    }, 180);
  }

  function startTour(startIndex) {
    if (isMobileViewport()) return;
    closeMenu();
    closeShortcuts();
    dismissWelcomePrompt(true);

    if (!state.tourOpen) {
      state.prevTab = getCurrentSidebarTab();
      const panels = document.querySelector("[data-focused-panel]");
      state.prevDrawerPanel = panels ? panels.getAttribute("data-focused-panel") : null;

      const highlight = document.createElement("div");
      highlight.className = "gt-tour-highlight";

      const card = document.createElement("aside");
      card.className = "gt-tour-card";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", "MIRE Squiglink Quick Guide");

      document.body.appendChild(highlight);
      document.body.appendChild(card);

      state.highlightEl = highlight;
      state.cardEl = card;
      state.tourOpen = true;
    }

    safeStorageSet(GUIDE_CONFIG.storageKey, "1");
    updateGuideButtonSelected();
    renderTourStep(typeof startIndex === "number" ? startIndex : 0);
  }

  function closeTour() {
    if (!state.tourOpen) return;
    if (state.highlightEl) state.highlightEl.remove();
    if (state.cardEl) state.cardEl.remove();
    state.highlightEl = null;
    state.cardEl = null;
    state.tourOpen = false;

    if (state.prevTab) {
      switchSidebarTab(state.prevTab);
      state.prevTab = null;
    }
    if (state.prevDrawerPanel) {
      const panels = document.querySelector("[data-focused-panel]");
      if (panels) panels.setAttribute("data-focused-panel", state.prevDrawerPanel);
      state.prevDrawerPanel = null;
    }

    updateGuideButtonSelected();
  }

  // --------------------------------------------------------------------------
  // 5. Keyboard Shortcuts Modal
  // --------------------------------------------------------------------------
  function openShortcuts() {
    if (isMobileViewport()) return;
    closeMenu();
    closeTour();
    dismissWelcomePrompt(true);
    if (state.shortcutsOpen) return;

    const backdrop = document.createElement("div");
    backdrop.className = "gt-tour-modal-backdrop";
    backdrop.addEventListener("click", closeShortcuts);

    const modal = document.createElement("div");
    modal.className = "gt-tour-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Keyboard Shortcuts");
    modal.addEventListener("click", (e) => e.stopPropagation());

    const head = document.createElement("div");
    head.className = "gt-tour-modal-head";

    const titleWrap = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "gt-tour-modal-title";
    h3.textContent = "Keyboard Shortcuts";
    const sub = document.createElement("p");
    sub.className = "gt-tour-modal-sub";
    sub.textContent = "Automatically paused while typing inside any input.";
    titleWrap.appendChild(h3);
    titleWrap.appendChild(sub);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gt-tour-close";
    closeBtn.setAttribute("aria-label", "Close shortcuts");
    closeBtn.textContent = "Close";
    closeBtn.addEventListener("click", closeShortcuts);

    head.appendChild(titleWrap);
    head.appendChild(closeBtn);

    const grid = document.createElement("div");
    grid.className = "gt-tour-shortcut-grid";

    (GUIDE_CONFIG.shortcuts || []).forEach((sc) => {
      const row = document.createElement("div");
      row.className = "gt-tour-shortcut-row";

      const label = document.createElement("span");
      label.className = "gt-tour-shortcut-label";
      label.textContent = sc.label;

      const kbd = document.createElement("kbd");
      kbd.className = "gt-tour-kbd";
      kbd.textContent = sc.key;

      row.appendChild(label);
      row.appendChild(kbd);
      grid.appendChild(row);
    });

    const extraNote = document.createElement("p");
    extraNote.className = "gt-tour-shortcut-section-note";
    extraNote.textContent =
      "Mouse tips: Ctrl+Click stacks models · Hold Shift while dragging an EQ node for fine control · Scroll wheel over an EQ node adjusts Q.";

    const footer = document.createElement("div");
    footer.className = "gt-tour-modal-footer";

    const tourBtn = document.createElement("button");
    tourBtn.type = "button";
    tourBtn.className = "gt-tour-btn";
    tourBtn.textContent = "Open Quick Guide";
    tourBtn.addEventListener("click", () => {
      closeShortcuts();
      startTour(0);
    });

    footer.appendChild(tourBtn);

    modal.appendChild(head);
    modal.appendChild(grid);
    modal.appendChild(extraNote);
    modal.appendChild(footer);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    state.modalEl = backdrop;
    state.shortcutsOpen = true;
    updateGuideButtonSelected();
  }

  function closeShortcuts() {
    if (!state.shortcutsOpen) return;
    if (state.modalEl) {
      state.modalEl.remove();
      state.modalEl = null;
    }
    state.shortcutsOpen = false;
    updateGuideButtonSelected();
  }

  // --------------------------------------------------------------------------
  // 6. Global Keyboard Shortcuts & Window Sync
  // --------------------------------------------------------------------------
  function toggleAudioPlayback() {
    const mpBtn = document.querySelector(".mp-play-btn");
    if (mpBtn && isVisibleRect(mpBtn.getBoundingClientRect())) {
      mpBtn.click();
      return;
    }
    const demoBtn = document.getElementById("play-button");
    if (demoBtn) {
      demoBtn.click();
    }
  }

  function handleEscapeAction() {
    if (state.menuOpen) {
      closeMenu();
      return true;
    }
    if (state.shortcutsOpen) {
      closeShortcuts();
      return true;
    }
    if (state.tourOpen) {
      closeTour();
      return true;
    }
    if (state.welcomeEl) {
      dismissWelcomePrompt(true);
      return true;
    }
    const activeInspector = document.querySelector("#inspector.selected");
    if (activeInspector) {
      activeInspector.click();
      return true;
    }
    const activeCalc = document.querySelector("#calcBtn.selected");
    if (activeCalc) {
      activeCalc.click();
      return true;
    }
    return false;
  }

  function onGlobalKeyDown(e) {
    if (e.defaultPrevented || isMobileViewport()) return;

    if (e.key === "Escape") {
      if (!isTypingTarget(e.target) && handleEscapeAction()) {
        e.preventDefault();
      }
      return;
    }

    if (state.tourOpen) {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (state.tourIndex < GUIDE_CONFIG.tourSteps.length - 1) {
          renderTourStep(state.tourIndex + 1);
        } else {
          closeTour();
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (state.tourIndex > 0) {
          renderTourStep(state.tourIndex - 1);
        }
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e.target)) return;

    if (e.key === "?") {
      e.preventDefault();
      if (state.shortcutsOpen) {
        closeShortcuts();
      } else {
        openShortcuts();
      }
      return;
    }

    if (state.shortcutsOpen) return;

    if (e.code === "Space" || e.key === " ") {
      if (isInteractiveForSpace(e.target)) return;
      e.preventDefault();
      toggleAudioPlayback();
      return;
    }

    const keyUpper = (e.key || "").toUpperCase();
    const match = (GUIDE_CONFIG.shortcuts || []).find(
      (sc) => sc.selector && sc.key.toUpperCase() === keyUpper
    );
    if (match) {
      const btn = document.querySelector(match.selector);
      if (btn) {
        e.preventDefault();
        btn.click();
      }
    }
  }

  function scheduleReposition() {
    if (!state.tourOpen && !state.welcomeEl) return;
    if (state.rafId) window.cancelAnimationFrame(state.rafId);
    state.rafId = window.requestAnimationFrame(() => {
      state.rafId = null;
      if (state.welcomeEl) {
        positionWelcomePrompt();
      }
      if (state.tourOpen) {
        positionTourOverlay(GUIDE_CONFIG.tourSteps[state.tourIndex]);
      }
    });
  }

  function bindGlobalListeners() {
    document.addEventListener("keydown", onGlobalKeyDown);
    document.addEventListener("click", function (e) {
      if (
        state.menuOpen &&
        state.menuEl &&
        !state.menuEl.contains(e.target) &&
        state.guideBtn &&
        !state.guideBtn.contains(e.target)
      ) {
        closeMenu();
      }
    });
    window.addEventListener("resize", function () {
      if (isMobileViewport()) {
        closeMenu();
        closeTour();
        closeShortcuts();
        dismissWelcomePrompt(false);
        return;
      }
      if (state.menuOpen) closeMenu();
      scheduleReposition();
    });
    window.addEventListener("scroll", scheduleReposition, true);
  }

  // --------------------------------------------------------------------------
  // Bootstrap
  // --------------------------------------------------------------------------
  function initGuideLayer() {
    injectToolbarButton();
    applyTooltips();
    applyInfoPopovers();
    bindGlobalListeners();

    window.setTimeout(showWelcomePromptIfFirstVisit, GUIDE_CONFIG.welcomeDelayMs);
  }

  window.MIRE_GUIDE = {
    config: GUIDE_CONFIG,
    startTour: startTour,
    openShortcuts: openShortcuts,
    close: function () {
      closeMenu();
      closeTour();
      closeShortcuts();
      dismissWelcomePrompt(false);
    },
    resetFirstVisit: function () {
      safeStorageRemove(GUIDE_CONFIG.storageKey);
      showWelcomePromptIfFirstVisit();
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGuideLayer);
  } else {
    initGuideLayer();
  }
})();
