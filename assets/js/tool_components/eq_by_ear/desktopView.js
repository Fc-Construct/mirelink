// Desktop floating window view (> 1000px) for Peak Finder.

import { RANGE_PRESETS, FREQ_STEP_SIZES, MIN_Q, MANUAL_MAX_Q, MIN_SWEEP_SPEED, MAX_SWEEP_SPEED } from "./constants.js";
import { formatFreq, formatGain } from "./dsp.js";
import { SweepTape } from "./sweepTape.js";
import { loadWindowState, saveWindowState, applyWindowGeometry, bringToFront, initDrag } from "./windowChrome.js";

const STEP_HINTS = {
    start: "Drag the frequency tape (or use Auto-Sweep). Press <kbd>W</kbd> or click <strong>Start</strong> where a peak/dip begins.",
    center: "Sweep to the loudest peak or deepest dip, then press <kbd>E</kbd> or click <strong>Center</strong>.",
    end: "Sweep until loudness settles back to normal, then press <kbd>R</kbd> or click <strong>End</strong>.",
    tune: "Started at <strong>−6.0 dB</strong> so the change is obvious. Sweep back over this span and adjust <strong>Gain</strong> until smooth."
};

const ICON_PLAY = `<svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5L4 2.5z"/></svg>`;
const ICON_STOP = `<svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3" y="2.5" width="3.8" height="11" rx="1"/><rect x="9.2" y="2.5" width="3.8" height="11" rx="1"/></svg>`;

export function createDesktopView(controller) {
    const winState = loadWindowState();
    const root = document.createElement("section");
    root.id = "mire-eq-by-ear";
    root.className = "ebe-window hidden";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Peak Finder");

    root.innerHTML = `
      <header class="ebe-header">
        <div class="ebe-title-group">
          <svg class="ebe-logo" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12c2.2-6 4.8-6 7 0s4.8 6 7 0 4.2-6 6 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span class="ebe-title">Peak Finder</span>
          <div class="ebe-tabs" role="tablist">
            <button type="button" class="ebe-tab selected" data-tab="wizard" role="tab">Guided Wizard</button>
            <button type="button" class="ebe-tab" data-tab="tone" role="tab">Free Tone</button>
          </div>
        </div>
        <div class="ebe-header-actions">
          <button type="button" class="ebe-icon-btn ebe-help-btn" title="About Peak Finder &amp; shortcuts" aria-label="About Peak Finder" aria-expanded="false">ⓘ</button>
          <button type="button" class="ebe-icon-btn ebe-min-btn" title="Minimize" aria-label="Minimize">—</button>
          <button type="button" class="ebe-icon-btn ebe-close-btn" title="Close" aria-label="Close">✕</button>
        </div>
      </header>

      <!-- Floating Info Popover -->
      <div class="ebe-help-popover hidden" role="tooltip">
        <p><strong>3-Point Peak Hunting:</strong> Drag the frequency tape (click to play) and listen for sudden narrowband jumps or drops—ignore broad tonal slopes. Press <kbd>W</kbd> (Start), <kbd>E</kbd> (Center), and <kbd>R</kbd> (End) in any order; re-press any key to overwrite that mark.</p>
        <p><strong>Shortcuts:</strong> <kbd>Space</kbd> Play/Stop · <kbd>←</kbd>/<kbd>→</kbd> Step by selected Hz · <kbd>W</kbd>/<kbd>E</kbd>/<kbd>R</kbd> Mark Start/Center/End.</p>
        <p><strong>Per-Ear Matching:</strong> Picking <strong>L</strong> or <strong>R</strong> pans the sweep to that ear and writes directly into MIRElink’s Left or Right additive EQ bank.</p>
        <p class="ebe-credit">3-point method &amp; Q math inspired by <strong>DMS</strong> (<a href="https://eqbyear.com" target="_blank" rel="noopener">eqbyear.com</a>).</p>
      </div>

      <div class="ebe-body">
        <!-- Transport & Ear Channel Row -->
        <div class="ebe-transport-row">
          <button type="button" class="ebe-play-btn">
            <span class="ebe-play-icon">${ICON_PLAY}</span>
            <span class="ebe-play-label">Play Tone</span>
          </button>
          <div class="ebe-seg-group ebe-channel-group" role="group" aria-label="Ear Channel">
            <button type="button" class="ebe-seg-btn selected" data-ch="LR">L+R</button>
            <button type="button" class="ebe-seg-btn" data-ch="L">L</button>
            <button type="button" class="ebe-seg-btn" data-ch="R">R</button>
          </div>
          <button type="button" class="ebe-bypass-btn" title="Toggle EQ Bypass (B)">Bypass</button>
        </div>

        <!-- Region Presets: Treble, Mids, Bass, Full -->
        <div class="ebe-range-presets">
          ${RANGE_PRESETS.map((r) => `<button type="button" class="ebe-preset-btn" data-range="${r.id}">${r.label}</button>`).join("")}
        </div>

        <div class="ebe-custom-range hidden">
          <label>From <input type="number" class="ebe-from-input" min="20" max="20000" step="1" /> Hz</label>
          <label>To <input type="number" class="ebe-to-input" min="20" max="20000" step="1" /> Hz</label>
        </div>

        <!-- Interactive SVG Frequency Tape Card -->
        <div class="ebe-freq-card">
          <div class="ebe-freq-top">
            <div class="ebe-freq-readout">
              <span class="ebe-freq-value">8,000 Hz</span>
              <span class="ebe-freq-range-sub">4–20 kHz</span>
            </div>
            <div class="ebe-step-controls" title="Arrow key (← / →) frequency step size">
              <button type="button" class="ebe-zoom-btn ebe-step-dec" title="Smaller ←/→ step" aria-label="Decrease step size">−</button>
              <span class="ebe-step-readout">100 Hz</span>
              <button type="button" class="ebe-zoom-btn ebe-step-inc" title="Larger ←/→ step" aria-label="Increase step size">+</button>
            </div>
          </div>

          <div class="ebe-tape-wrap" title="Click or drag slowly to sweep">
            <svg class="ebe-tape-svg" role="img" aria-label="Logarithmic frequency sweep tape"></svg>
          </div>

          <div class="ebe-autosweep-row">
            <button type="button" class="ebe-autosweep-btn">Auto-Sweep</button>
            <button type="button" class="ebe-dir-btn" title="Sweep direction">↑ Up</button>
            <label class="ebe-speed-wrap">
              <span>Speed</span>
              <input type="range" class="ebe-slim-slider ebe-speed-slider" min="${MIN_SWEEP_SPEED}" max="${MAX_SWEEP_SPEED}" step="0.01" />
              <span class="ebe-speed-val">0.25 oct/s</span>
            </label>
          </div>
        </div>

        <!-- Guided Wizard Panel -->
        <div class="ebe-wizard-panel">
          <div class="ebe-hint-row">
            <p class="ebe-hint"></p>
            <button type="button" class="ebe-reset-marks-btn" title="Clear current marks">Reset</button>
          </div>

          <!-- Clickable [W] Start / [E] Center / [R] End Mark Buttons -->
          <div class="ebe-marks-strip">
            <button type="button" class="ebe-mark-btn" data-mark="start" title="Mark Start frequency (W)">
              <span class="ebe-mark-top"><span class="ebe-mark-lbl">Start</span><kbd>W</kbd></span>
              <strong class="ebe-mark-val">—</strong>
            </button>
            <button type="button" class="ebe-mark-btn" data-mark="center" title="Mark Peak/Dip Center frequency (E)">
              <span class="ebe-mark-top"><span class="ebe-mark-lbl">Center</span><kbd>E</kbd></span>
              <strong class="ebe-mark-val">—</strong>
            </button>
            <button type="button" class="ebe-mark-btn" data-mark="end" title="Mark End frequency (R)">
              <span class="ebe-mark-top"><span class="ebe-mark-lbl">End</span><kbd>R</kbd></span>
              <strong class="ebe-mark-val">—</strong>
            </button>
          </div>

          <!-- Draft Band Tuning Card (defaults to -6.0 dB, Gain slider goes -15 to +15 dB) -->
          <div class="ebe-draft-card hidden">
            <div class="ebe-draft-header">
              <strong class="ebe-draft-title">Tune Band</strong>
              <span class="ebe-draft-meta">LR · 11,435 Hz · Q 6.00</span>
            </div>
            <label class="ebe-slider-row">
              <span>Gain</span>
              <input type="range" class="ebe-slim-slider ebe-draft-gain" min="-15" max="15" step="0.1" value="-6" />
              <strong class="ebe-draft-gain-val">−6.0 dB</strong>
            </label>
            <label class="ebe-slider-row">
              <span>Width (Q)</span>
              <input type="range" class="ebe-slim-slider ebe-draft-q" min="${MIN_Q}" max="${MANUAL_MAX_Q}" step="0.05" value="2.9" />
              <strong class="ebe-draft-q-val">2.90</strong>
            </label>
            <div class="ebe-draft-actions">
              <button type="button" class="ebe-keep-btn">Keep Band</button>
              <button type="button" class="ebe-discard-btn">Discard</button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(root);
    applyWindowGeometry(root, winState);
    initDrag({ rootEl: root, dragHandle: root.querySelector(".ebe-header"), state: winState });

    // Element refs
    const helpBtn = root.querySelector(".ebe-help-btn");
    const helpPopover = root.querySelector(".ebe-help-popover");
    const bodyEl = root.querySelector(".ebe-body");
    const minBtn = root.querySelector(".ebe-min-btn");
    const playBtn = root.querySelector(".ebe-play-btn");
    const playIcon = root.querySelector(".ebe-play-icon");
    const playLabel = root.querySelector(".ebe-play-label");
    const bypassBtn = root.querySelector(".ebe-bypass-btn");
    const customRangeEl = root.querySelector(".ebe-custom-range");
    const fromInput = root.querySelector(".ebe-from-input");
    const toInput = root.querySelector(".ebe-to-input");
    const freqValueEl = root.querySelector(".ebe-freq-value");
    const freqRangeSub = root.querySelector(".ebe-freq-range-sub");
    const stepDecBtn = root.querySelector(".ebe-step-dec");
    const stepIncBtn = root.querySelector(".ebe-step-inc");
    const stepReadout = root.querySelector(".ebe-step-readout");
    const tapeSvg = root.querySelector(".ebe-tape-svg");
    const autoSweepBtn = root.querySelector(".ebe-autosweep-btn");
    const dirBtn = root.querySelector(".ebe-dir-btn");
    const speedSlider = root.querySelector(".ebe-speed-slider");
    const speedVal = root.querySelector(".ebe-speed-val");
    const wizardPanel = root.querySelector(".ebe-wizard-panel");
    const hintEl = root.querySelector(".ebe-hint");
    const resetMarksBtn = root.querySelector(".ebe-reset-marks-btn");
    const draftCard = root.querySelector(".ebe-draft-card");
    const draftMeta = root.querySelector(".ebe-draft-meta");
    const draftGainSlider = root.querySelector(".ebe-draft-gain");
    const draftGainVal = root.querySelector(".ebe-draft-gain-val");
    const draftQSlider = root.querySelector(".ebe-draft-q");
    const draftQVal = root.querySelector(".ebe-draft-q-val");

    const sweepTape = new SweepTape(tapeSvg, {
        onFreq: (hz) => controller.setFreq(hz),
        onEngage: () => controller.ensurePlaying()
    });

    const closeHelp = () => {
        helpPopover.classList.add("hidden");
        helpBtn.classList.remove("is-active");
        helpBtn.setAttribute("aria-expanded", "false");
    };
    helpBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const opening = helpPopover.classList.contains("hidden");
        helpPopover.classList.toggle("hidden", !opening);
        helpBtn.classList.toggle("is-active", opening);
        helpBtn.setAttribute("aria-expanded", String(opening));
    });
    document.addEventListener("mousedown", (e) => {
        if (!helpPopover.classList.contains("hidden") && !helpPopover.contains(e.target) && !helpBtn.contains(e.target)) {
            closeHelp();
        }
    });

    root.querySelector(".ebe-close-btn").addEventListener("click", () => {
        closeHelp();
        controller.setOpen(false);
    });
    minBtn.addEventListener("click", () => {
        winState.minimized = !winState.minimized;
        bodyEl.classList.toggle("hidden", winState.minimized);
        closeHelp();
        minBtn.textContent = winState.minimized ? "▢" : "—";
        applyWindowGeometry(root, winState);
        saveWindowState(winState);
    });

    root.querySelectorAll(".ebe-tab").forEach((btn) => {
        btn.addEventListener("click", () => controller.setTab(btn.dataset.tab));
    });

    playBtn.addEventListener("click", () => controller.togglePlay());
    bypassBtn.addEventListener("click", () => controller.toggleBypass());

    root.querySelectorAll(".ebe-channel-group .ebe-seg-btn").forEach((btn) => {
        btn.addEventListener("click", () => controller.setChannel(btn.dataset.ch));
    });

    root.querySelectorAll(".ebe-preset-btn").forEach((btn) => {
        btn.addEventListener("click", () => controller.setRangePreset(btn.dataset.range));
    });

    const applyCustomRange = () => controller.setCustomRange(fromInput.value, toInput.value);
    fromInput.addEventListener("change", applyCustomRange);
    toInput.addEventListener("change", applyCustomRange);

    stepDecBtn.addEventListener("click", () => controller.changeStepZoom(1));
    stepIncBtn.addEventListener("click", () => controller.changeStepZoom(-1));

    autoSweepBtn.addEventListener("click", () => {
        const next = !controller.state.autoSweep.enabled;
        controller.setAutoSweep({ enabled: next });
        if (next && !controller.state.isPlaying) {
            controller.togglePlay();
        }
    });

    dirBtn.addEventListener("click", () => {
        const nextDir = controller.state.autoSweep.direction >= 0 ? -1 : 1;
        controller.setAutoSweep({ direction: nextDir });
    });

    speedSlider.addEventListener("input", () => {
        controller.setAutoSweep({ speed: parseFloat(speedSlider.value) });
    });

    root.querySelectorAll(".ebe-mark-btn").forEach((btn) => {
        btn.addEventListener("click", () => controller.markSlot(btn.dataset.mark));
    });
    resetMarksBtn.addEventListener("click", () => controller.discardDraftOrMarks());

    draftGainSlider.addEventListener("input", () => {
        controller.updateDraft({ gain: parseFloat(draftGainSlider.value) }, false);
    });
    draftQSlider.addEventListener("input", () => {
        controller.updateDraft({ q: parseFloat(draftQSlider.value) }, false);
    });

    root.querySelector(".ebe-keep-btn").addEventListener("click", () => controller.keepDraftBand());
    root.querySelector(".ebe-discard-btn").addEventListener("click", () => controller.discardDraftOrMarks());

    function isMinimized() {
        return !!winState.minimized;
    }

    function render(state, isDesktop) {
        const visible = state.open && isDesktop;
        const wasHidden = root.classList.contains("hidden");
        root.classList.toggle("hidden", !visible);
        if (!visible) {
            closeHelp();
            return;
        }
        if (wasHidden) {
            bodyEl.classList.toggle("hidden", winState.minimized);
            minBtn.textContent = winState.minimized ? "▢" : "—";
            applyWindowGeometry(root, winState);
            bringToFront(root);
        }

        // Tabs
        root.querySelectorAll(".ebe-tab").forEach((b) => {
            b.classList.toggle("selected", b.dataset.tab === state.activeTab);
        });
        const isWizard = state.activeTab === "wizard";
        wizardPanel.classList.toggle("hidden", !isWizard);
        customRangeEl.classList.toggle("hidden", isWizard);

        // Transport
        playBtn.classList.toggle("playing", state.isPlaying);
        playIcon.innerHTML = state.isPlaying ? ICON_STOP : ICON_PLAY;
        playLabel.textContent = state.isPlaying ? "Stop Tone" : "Play Tone";
        bypassBtn.classList.toggle("selected", state.bypassed);
        bypassBtn.setAttribute("aria-pressed", state.bypassed ? "true" : "false");

        root.querySelectorAll(".ebe-channel-group .ebe-seg-btn").forEach((b) => {
            b.classList.toggle("selected", b.dataset.ch === state.channel);
        });

        // Range
        root.querySelectorAll(".ebe-preset-btn").forEach((b) => {
            b.classList.toggle("selected", b.dataset.range === state.rangeId);
        });
        if (document.activeElement !== fromInput) fromInput.value = state.fromHz;
        if (document.activeElement !== toInput) toInput.value = state.toHz;

        // Frequency & Step Size
        freqValueEl.textContent = formatFreq(state.freq);
        freqRangeSub.textContent = `${formatFreq(state.fromHz)} – ${formatFreq(state.toHz)}`;
        stepReadout.textContent = `${state.stepHz} Hz`;
        stepDecBtn.disabled = (state.stepHz <= FREQ_STEP_SIZES[0]);
        stepIncBtn.disabled = (state.stepHz >= FREQ_STEP_SIZES[FREQ_STEP_SIZES.length - 1]);
        sweepTape.render(state);

        // Auto-Sweep
        autoSweepBtn.classList.toggle("selected", state.autoSweep.enabled);
        dirBtn.textContent = state.autoSweep.direction >= 0 ? "↑ Up" : "↓ Down";
        speedSlider.value = state.autoSweep.speed;
        speedVal.textContent = `${state.autoSweep.speed.toFixed(2)} oct/s`;

        // Wizard steps
        const step = controller.getNextMarkStep();
        hintEl.innerHTML = STEP_HINTS[step] || STEP_HINTS.start;
        const hasAnyMark = state.marks.start !== null || state.marks.center !== null || state.marks.end !== null || !!state.draftBand;
        resetMarksBtn.disabled = !hasAnyMark;

        ["start", "center", "end"].forEach((k) => {
            const btn = root.querySelector(`.ebe-mark-btn[data-mark="${k}"]`);
            const val = state.marks[k];
            btn.classList.toggle("filled", val !== null && val !== undefined);
            btn.classList.toggle("active", !state.draftBand && step === k);
            btn.querySelector(".ebe-mark-val").textContent = (val !== null && val !== undefined) ? formatFreq(val) : "—";
        });

        if (state.draftBand) {
            draftCard.classList.remove("hidden");
            const d = state.draftBand;
            draftMeta.textContent = `${d.scope} · ${formatFreq(d.freq)} · Q ${d.q.toFixed(2)}`;
            draftGainSlider.value = d.gain;
            draftGainVal.textContent = formatGain(d.gain);
            draftQSlider.value = d.q;
            draftQVal.textContent = d.q.toFixed(2);
        } else {
            draftCard.classList.add("hidden");
        }
    }

    return { root, render, isMinimized };
}
