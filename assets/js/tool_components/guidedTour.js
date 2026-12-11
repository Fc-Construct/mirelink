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
      title: "New here?",
      body: "Take a quick walkthrough of how to use the key features of MIRElink!",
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
            text: "Double-click the graph to drop a node and start EQing. Drag for frequency and gain (hold Shift for fine control), scroll to change Q, or double-click a node to reset or remove it."
          },
          {
            label: "Auto-Gain Bypass (B)",
            text: "A/B test with automatic volume matching (approximate) so boosts don't skew comparisons, with clipping protection built in."
          },
          {
            label: "Scope & Export",
            text: "Use L+R, Left, or Right for per-channel trims. Use the Pre-amp value when exporting to Equalizer APO or hardware."
          }
        ]
      },
      "upload-info-popover": {
        toggleId: "upload-info-toggle",
        toggleAriaLabel: "About uploaded data and local processing",
        items: [
          {
            label: "Local only",
            text: "Files are loaded directly from your browser, not actually uploaded to a server."
          },
          {
            label: "Session only",
            text: "Uploaded curves, targets, and songs clear when you refresh the page."
          }
        ]
      }
    },

    // Hover tooltips applied to existing controls
    tooltips: {
      "#inspector": "Cursor frequency & dB readout (I)",
      "#calcBtn": "Average dB difference over a frequency range (C)",
      "#spreadBtn": "Show min–max seating spread (S)",
      "#label": "Toggle labels (L)",
      "#download": "Save 4K PNG (E)",
      "#download-faux": "Save 4K PNG (E)",
      "#screenshot-btn": "Copy 4K PNG to clipboard",
      "#copy-url": "Copy link with current models, tilt, and EQ",
      ".disable-filters": "Bypass EQ with loudness matching (B)",
      "#play-button": "Play / pause (Space)",
      "#send-demo-to-stems": "Split track into individual instruments (desktop)",
      "#mas-eq-search-btn": "Search 30s iTunes previews (no local files needed)",
      "#mas-eq-capture-btn": "Route audio from another browser tab into the EQ (Chromium)",
      ".toggle-eq-overlay": "Show EQ curve on graph",
      ".toggle-fft": "Live FFT spectrum behind graph",
      ".toggle-fft-peak": "1s FFT peak hold"
    },

    // Quick Guide steps (scannable bold-lead items, zero blackout dimming)
    // Each step supports `items` ([{ label, text, joiner? }]), plus optional `body` string.
    tourSteps: [
      {
        id: "browse",
        title: "Browse, Compare & Pin",
        tab: "models",
        selectors: ["div.select"],
        mobileSelectors: ["section.parts-secondary"],
        scrollPrimaryTop: true,
        pad: -4,
        placement: "right",
        items: [
          { label: "Select a model", joiner: " ", text: "to view it (L + R), or expand the arrow for other measured variants." },
          { label: "+ or Ctrl+Click", text: "Stack models for side-by-side comparison." },
          { label: "Pin", text: "Lock an active model in place while browsing others." }
        ]
      },
      {
        id: "channels",
        title: "Channels & Seatings",
        tab: "models",
        selectors: ["table.manageTable"],
        pad: { x: -4, y: 3 },
        placement: "top",
        items: [
          { label: "Eye icons", text: "Toggle Left, Right, or L + R independently." },
          { label: "Seat selection (▾)", text: "Choose between AVG, ALL, or a single seating for each channel." },
          { label: "Color dot & Offset", text: "Customize colors/lines or shift dB vertically in 0.1 dB steps." }
        ]
      },
      {
        id: "reference",
        title: "Reference Views & Tilt",
        tab: "models",
        selectors: ["div.targets", "div.customDF"],
        pad: -4,
        placement: "top-start",
        items: [
          { label: "Reference Views", text: "Switch between 10 dB downwards tilt and flat Fc-Construct DF-HRTF." },
          { label: "Preference sliders", text: "Click + to adjust Tilt, Bass, Treble, or Ear Gain and save custom views." }
        ]
      },
      {
        id: "tools",
        title: "Analysis & Sharing",
        tab: "models",
        selectors: [
          "div.tools > div.copy-url",
          "div.tools > div.yscaler",
          "div.tools > div.zoom",
          "div.tools > div.normalize",
          "div.tools > div.miscTools"
        ],
        scrollPrimaryTop: true,
        pad: -4,
        placement: "bottom",
        items: [
          { label: "Analysis", text: "Inspect (cursor readout), Calculate (band average), Spread (seating variance), and Normalize (default 500 Hz)." },
          { label: "Similar", text: "Find the 5 closest headphones to any single plotted curve or target." },
          { label: "Sharing & Resize", text: "Save or Screenshot in 4K, Copy URL to share your setup, or drag the bar below the graph to resize its view (double-click to reset)." }
        ]
      },
      {
        id: "peq",
        title: "Parametric EQ",
        tab: "extra",
        selectors: ["div.extra-eq"],
        scrollSidebarTo: "div.extra-eq",
        pad: 10,
        clampTo: "div.extra-panel",
        placement: "right",
        items: [
          { label: "8-band EQ", text: "Starts with 8 default bands you can type values into directly (or add/remove with + / -)." },
          { label: "Graph nodes", text: "Double-click the graph to drop a node and start EQing. Drag to move (hold Shift for fine control), scroll for Q, or double-click a node to reset or remove it." },
          { label: "EQ Scope", text: "Switch between L+R, Left, and Right for per-channel trims." },
          { label: "Peak Finder", text: "Sweep a sine tone by ear to pinpoint narrowband peaks or dips and drop bands directly into your EQ." },
          { label: "Bypass (B)", text: "A/B test with automatic volume matching (approximate)." }
        ]
      },
      {
        id: "audio",
        title: "Test Your EQ",
        tab: "extra",
        selectors: [".extra-music-player", ".extra-upload", ".extra-demo"],
        scrollSidebarTo: "top",
        pad: 10,
        clampTo: "div.extra-panel",
        placement: "right",
        items: [
          { label: "Song Search & Tab Capture", text: "No local files? Pull up 30-second song previews from iTunes or route audio straight from another browser tab (like YouTube or Spotify) into the EQ." },
          { label: "Music Player", text: "Load your local music library to test your EQ across all your tracks." },
          { label: "EQ Lab", text: "Open the advanced EQ panel for a branching edit history tree and double-blind ABX / preference testing." },
          { label: "Uploads", text: "Test with a select track or compare against unique FRs or targets." },
          { label: "Stems", text: "Split a song locally into 4 or 6 instruments (vocals, drums, bass, etc.) to practice EQing individual parts." }
        ]
      },
      {
        id: "themes",
        title: "Themes",
        tab: "models",
        selectors: ["button#theme"],
        pad: 4,
        placement: "bottom-end",
        items: [
          { label: "7 built-in themes", text: "Click the theme icon beside Guide to cycle through Dark, Light, Dracula, Monokai, Tokyo Night, TR-808, and Rosé Pine." }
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
      { key: "E", label: "Save 4K PNG", selector: "#download" },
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
    welcomeEl: null,
    highlightEl: null,
    cardEl: null,
    modalEl: null,
    guideBtn: null,
    prevTab: null,
    prevDrawerPanel: null,
    tourOpenedPrefAdj: false,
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

    const primary = document.querySelector("section.parts-primary");
    const graphBox = primary ? primary.querySelector("div.graphBox") : null;
    if (primary && graphBox && primary.contains(el) && !graphBox.contains(el)) {
      const gcs = window.getComputedStyle(graphBox);
      if (gcs.position === "sticky" || gcs.position === "fixed") {
        const gr = graphBox.getBoundingClientRect();
        if (isVisibleRect(gr)) {
          rect = intersectRects(rect, {
            left: rect.left,
            right: rect.right,
            top: gr.bottom,
            bottom: rect.bottom
          });
          if (!rect) return null;
        }
      }
    }

    const viewport = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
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
    const active = state.tourOpen || state.shortcutsOpen;
    state.guideBtn.classList.toggle("selected", active);
    state.guideBtn.setAttribute("aria-pressed", active ? "true" : "false");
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
  // 2. Top-Right Toolbar "Guide" Button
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
    btn.setAttribute("aria-pressed", "false");

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      dismissWelcomePrompt(false);
      if (state.tourOpen) {
        closeTour();
      } else {
        startTour(0);
      }
    });

    slot.appendChild(btn);
    toolsBar.appendChild(slot);
    state.guideBtn = btn;
  }

  // --------------------------------------------------------------------------
  // 3. First-Time Visitor Prompt (anchored just right of the left sidebar)
  // --------------------------------------------------------------------------
  function positionWelcomePrompt() {
    if (!state.welcomeEl) return;
    const cardRect = state.welcomeEl.getBoundingClientRect();
    const pad = 12;
    const sidebar = document.querySelector("div.extra-panel, section.parts-left, div.controls");
    const plotAnchor =
      document.querySelector("div.graph-svg-wrap") ||
      document.querySelector("div.graph-sizer");

    let left = pad;
    if (sidebar) {
      const sr = sidebar.getBoundingClientRect();
      if (isVisibleRect(sr)) {
        left = sr.right + 16;
      }
    } else if (plotAnchor) {
      const r = plotAnchor.getBoundingClientRect();
      if (isVisibleRect(r)) {
        left = r.left + 16;
      }
    }

    let top = 56;
    if (plotAnchor) {
      const r = plotAnchor.getBoundingClientRect();
      if (isVisibleRect(r)) {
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

    const padX = typeof step.pad === "number" ? step.pad : (step.pad && typeof step.pad.x === "number" ? step.pad.x : -4);
    const padY = typeof step.pad === "number" ? step.pad : (step.pad && typeof step.pad.y === "number" ? step.pad.y : -4);

    let minLeft = 4;
    let minTop = 4;
    let maxRight = vw - 4;
    let maxBottom = vh - 4;

    if (step.clampTo) {
      const clampEl = document.querySelector(step.clampTo);
      if (clampEl) {
        const cr = clampEl.getBoundingClientRect();
        if (isVisibleRect(cr)) {
          minLeft = Math.max(minLeft, cr.left + 4);
          minTop = Math.max(minTop, cr.top + 4);
          maxRight = Math.min(maxRight, cr.right - 4);
          maxBottom = Math.min(maxBottom, cr.bottom - 4);
        }
      }
    }

    const rx = Math.max(minLeft, unionRect.left - padX);
    const ry = Math.max(minTop, unionRect.top - padY);
    const rRight = Math.min(maxRight, unionRect.right + padX);
    const rBottom = Math.min(maxBottom, unionRect.bottom + padY);
    const rw = Math.max(16, rRight - rx);
    const rh = Math.max(16, rBottom - ry);

    state.highlightEl.classList.remove("is-hidden");
    state.highlightEl.style.left = Math.round(rx) + "px";
    state.highlightEl.style.top = Math.round(ry) + "px";
    state.highlightEl.style.width = Math.round(rw) + "px";
    state.highlightEl.style.height = Math.round(rh) + "px";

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
      "bottom-start": { left: rx + 6, top: ry + rh + gap },
      top: { left: rx + (rw - cardRect.width) / 2, top: ry - cardRect.height - gap },
      "top-start": { left: rx, top: ry - cardRect.height - gap }
    };

    const order =
      pref === "right"
        ? ["right", "bottom", "top", "left"]
        : pref === "left"
        ? ["left", "bottom", "top", "right"]
        : pref === "top-start"
        ? ["top-start", "top", "bottom-start", "right"]
        : pref === "top"
        ? ["top", "bottom", "right", "left"]
        : pref === "bottom-start"
        ? ["bottom-start", "bottom", "top-start", "right"]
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
      extraPanel.scrollTop = Math.max(0, el.offsetTop - 16);
    }
  }

  function syncPrimaryScrollForStep(step) {
    const primary = document.querySelector("section.parts-primary");
    if (!primary) return;

    if (step.scrollPrimaryTop) {
      if (primary.scrollTop > 0) primary.scrollTop = 0;
      return;
    }

    if (step.scrollSidebarTo) return;
    const sels = step.selectors || [];
    if (!sels.length) return;

    let minTop = Infinity;
    let maxBottom = -Infinity;
    let insidePrimary = false;
    let insideGraphBox = false;
    const graphBox = primary.querySelector("div.graphBox");
    sels.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        if (!primary.contains(el)) return;
        const r = el.getBoundingClientRect();
        if (r.width > 4 && r.height > 4) {
          insidePrimary = true;
          if (graphBox && graphBox.contains(el)) insideGraphBox = true;
          if (r.top < minTop) minTop = r.top;
          if (r.bottom > maxBottom) maxBottom = r.bottom;
        }
      });
    });

    if (!insidePrimary) return;

    const pr = primary.getBoundingClientRect();
    let visibleTop = pr.top;
    if (graphBox && !insideGraphBox) {
      const gcs = window.getComputedStyle(graphBox);
      if (gcs.position === "sticky" || gcs.position === "fixed") {
        const gr = graphBox.getBoundingClientRect();
        if (isVisibleRect(gr)) {
          visibleTop = Math.max(visibleTop, gr.bottom);
        }
      }
    }

    const bottomMargin = 20;
    if (minTop < visibleTop - 1) {
      primary.scrollTop = Math.max(0, primary.scrollTop - (visibleTop - minTop));
    } else if (maxBottom > pr.bottom - bottomMargin) {
      primary.scrollTop += maxBottom - (pr.bottom - bottomMargin);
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

    const prefToggleBtn = document.querySelector("div.targets button.pref-adj-toggle");
    if (step.id === "reference") {
      if (prefToggleBtn && prefToggleBtn.getAttribute("aria-expanded") !== "true") {
        prefToggleBtn.click();
        state.tourOpenedPrefAdj = true;
      }
    } else if (state.tourOpenedPrefAdj) {
      if (prefToggleBtn && prefToggleBtn.getAttribute("aria-expanded") === "true") {
        prefToggleBtn.click();
      }
      state.tourOpenedPrefAdj = false;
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
              const sep = typeof item.joiner === "string" ? item.joiner : ": ";
              li.appendChild(document.createTextNode(sep + item.text));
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

    const shortcutsBtn = document.createElement("button");
    shortcutsBtn.type = "button";
    shortcutsBtn.className = "gt-tour-shortcuts-btn";
    shortcutsBtn.setAttribute("title", "Keyboard shortcuts (?)");
    shortcutsBtn.setAttribute("aria-label", "Keyboard shortcuts");
    shortcutsBtn.innerHTML =
      '<span>Shortcuts</span><kbd class="gt-tour-shortcuts-key">?</kbd>';
    shortcutsBtn.addEventListener("click", () => openShortcuts());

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

    rightNav.appendChild(shortcutsBtn);
    rightNav.appendChild(backBtn);
    rightNav.appendChild(nextBtn);
    footer.appendChild(dots);
    footer.appendChild(rightNav);

    card.appendChild(topRow);
    card.appendChild(title);
    card.appendChild(bodyWrap);
    card.appendChild(footer);

    syncPrimaryScrollForStep(step);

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
    if (state.tourOpenedPrefAdj) {
      const prefToggleBtn = document.querySelector("div.targets button.pref-adj-toggle");
      if (prefToggleBtn && prefToggleBtn.getAttribute("aria-expanded") === "true") {
        prefToggleBtn.click();
      }
      state.tourOpenedPrefAdj = false;
    }

    updateGuideButtonSelected();
  }

  // --------------------------------------------------------------------------
  // 5. Keyboard Shortcuts Modal
  // --------------------------------------------------------------------------
  function openShortcuts() {
    if (isMobileViewport()) return;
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
    titleWrap.appendChild(h3);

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

    const mouseSection = document.createElement("div");
    mouseSection.className = "gt-tour-mouse-section";

    const mouseHeading = document.createElement("h4");
    mouseHeading.className = "gt-tour-mouse-heading";
    mouseHeading.textContent = "Mouse tips";
    mouseSection.appendChild(mouseHeading);

    const mouseList = document.createElement("ul");
    mouseList.className = "gt-tour-mouse-list";

    const mouseTips = [
      { keys: ["Ctrl", "Click"], text: "Add a model to the graph" },
      { keys: ["Shift", "Drag"], text: "Fine-tune an EQ node" },
      { keys: ["Scroll"], text: "Adjust Q over an EQ node" }
    ];

    mouseTips.forEach((tip) => {
      const li = document.createElement("li");
      li.className = "gt-tour-mouse-item";

      const keyGroup = document.createElement("span");
      keyGroup.className = "gt-tour-mouse-keys";
      tip.keys.forEach((k, idx) => {
        if (idx > 0) {
          const plus = document.createElement("span");
          plus.className = "gt-tour-mouse-plus";
          plus.textContent = "+";
          keyGroup.appendChild(plus);
        }
        const kbd = document.createElement("kbd");
        kbd.className = "gt-tour-kbd";
        kbd.textContent = k;
        keyGroup.appendChild(kbd);
      });

      const desc = document.createElement("span");
      desc.className = "gt-tour-mouse-desc";
      desc.textContent = tip.text;

      li.appendChild(keyGroup);
      li.appendChild(desc);
      mouseList.appendChild(li);
    });

    mouseSection.appendChild(mouseList);

    modal.appendChild(head);
    modal.appendChild(grid);
    modal.appendChild(mouseSection);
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
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        openShortcuts();
        return;
      }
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
    window.addEventListener("resize", function () {
      if (isMobileViewport()) {
        closeTour();
        closeShortcuts();
        dismissWelcomePrompt(false);
        return;
      }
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
