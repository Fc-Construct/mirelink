// Mobile "Exhibition Mini" bottom sheet view (<= 1000px) for Peak Finder.

import { RANGE_PRESETS } from "./constants.js";
import { formatFreq, formatGain } from "./dsp.js";
import { SweepTape } from "./sweepTape.js";

export function createMobileView(controller) {
    const root = document.createElement("section");
    root.id = "mire-eq-by-ear-mini";
    root.className = "ebe-mini-sheet hidden";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Peak Finder Mini");

    root.innerHTML = `
      <div class="ebe-mini-top">
        <div class="ebe-mini-brand">
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12c2.2-6 4.8-6 7 0s4.8 6 7 0 4.2-6 6 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span>Peak Finder</span>
        </div>
        <div class="ebe-seg-group ebe-mini-ch">
          <button type="button" class="ebe-seg-btn selected" data-ch="LR">L+R</button>
          <button type="button" class="ebe-seg-btn" data-ch="L">L</button>
          <button type="button" class="ebe-seg-btn" data-ch="R">R</button>
        </div>
        <button type="button" class="ebe-mini-bypass">Bypass</button>
        <button type="button" class="ebe-icon-btn ebe-mini-close" aria-label="Close">✕</button>
      </div>

      <div class="ebe-mini-ranges">
        ${RANGE_PRESETS.map((r) => `<button type="button" class="ebe-preset-btn" data-range="${r.id}">${r.label}</button>`).join("")}
      </div>

      <div class="ebe-mini-transport">
        <button type="button" class="ebe-mini-play">▶ Play</button>
        <button type="button" class="ebe-mini-auto">Auto</button>
        <strong class="ebe-mini-freq">8,000 Hz</strong>
        <div class="ebe-mini-nudge">
          <button type="button" class="ebe-nudge-btn" data-dir="-1" aria-label="Step frequency down">−</button>
          <button type="button" class="ebe-nudge-btn" data-dir="1" aria-label="Step frequency up">+</button>
        </div>
      </div>

      <!-- Touch-friendly SVG Frequency Tape -->
      <div class="ebe-tape-wrap ebe-mini-tape-wrap">
        <svg class="ebe-tape-svg ebe-mini-tape-svg" role="img" aria-label="Frequency sweep tape"></svg>
      </div>

      <!-- Progressive Thumb Action (Start -> Center -> End) -->
      <div class="ebe-mini-mark-row">
        <button type="button" class="ebe-primary-mark-btn ebe-mini-mark-btn">1. Mark Start</button>
        <button type="button" class="ebe-reset-marks-btn ebe-mini-reset-btn">Reset</button>
      </div>

      <!-- Compact Gain Tune Row (defaults to -6.0 dB, Gain slider -15 to +15 dB) -->
      <div class="ebe-mini-draft hidden">
        <div class="ebe-mini-draft-top">
          <span class="ebe-mini-draft-meta">8,000 Hz · Q 4.0</span>
          <strong class="ebe-mini-gain-val">−6.0 dB</strong>
          <button type="button" class="ebe-keep-btn ebe-mini-keep">Keep</button>
          <button type="button" class="ebe-discard-btn ebe-mini-discard">✕</button>
        </div>
        <input type="range" class="ebe-slim-slider ebe-mini-gain-slider" min="-15" max="15" step="0.1" value="-6" />
      </div>
    `;

    document.body.appendChild(root);

    const playBtn = root.querySelector(".ebe-mini-play");
    const autoBtn = root.querySelector(".ebe-mini-auto");
    const bypassBtn = root.querySelector(".ebe-mini-bypass");
    const freqEl = root.querySelector(".ebe-mini-freq");
    const tapeSvg = root.querySelector(".ebe-mini-tape-svg");
    const markRow = root.querySelector(".ebe-mini-mark-row");
    const markBtn = root.querySelector(".ebe-mini-mark-btn");
    const resetBtn = root.querySelector(".ebe-mini-reset-btn");
    const draftEl = root.querySelector(".ebe-mini-draft");
    const draftMetaEl = root.querySelector(".ebe-mini-draft-meta");
    const gainValEl = root.querySelector(".ebe-mini-gain-val");
    const gainSliderEl = root.querySelector(".ebe-mini-gain-slider");

    const sweepTape = new SweepTape(tapeSvg, {
        onFreq: (hz) => controller.setFreq(hz),
        onEngage: () => controller.ensurePlaying()
    });

    root.querySelector(".ebe-mini-close").addEventListener("click", () => controller.setOpen(false));
    playBtn.addEventListener("click", () => controller.togglePlay());
    bypassBtn.addEventListener("click", () => controller.toggleBypass());

    autoBtn.addEventListener("click", () => {
        const next = !controller.state.autoSweep.enabled;
        controller.setAutoSweep({ enabled: next });
        if (next && !controller.state.isPlaying) {
            controller.togglePlay();
        }
    });

    root.querySelectorAll(".ebe-mini-ch .ebe-seg-btn").forEach((b) => {
        b.addEventListener("click", () => controller.setChannel(b.dataset.ch));
    });

    root.querySelectorAll(".ebe-mini-ranges .ebe-preset-btn").forEach((b) => {
        b.addEventListener("click", () => controller.setRangePreset(b.dataset.range));
    });

    root.querySelectorAll(".ebe-mini-nudge .ebe-nudge-btn").forEach((b) => {
        b.addEventListener("click", () => controller.nudgeByStep(parseInt(b.dataset.dir, 10)));
    });

    markBtn.addEventListener("click", () => controller.markCurrentFrequency());
    resetBtn.addEventListener("click", () => controller.discardDraftOrMarks());

    gainSliderEl.addEventListener("input", () => {
        controller.updateDraft({ gain: parseFloat(gainSliderEl.value) }, false);
    });

    root.querySelector(".ebe-mini-keep").addEventListener("click", () => controller.keepDraftBand());
    root.querySelector(".ebe-mini-discard").addEventListener("click", () => controller.discardDraftOrMarks());

    function render(state, isMobile) {
        const visible = state.open && isMobile;
        root.classList.toggle("hidden", !visible);
        if (!visible) return;

        playBtn.classList.toggle("playing", state.isPlaying);
        playBtn.textContent = state.isPlaying ? "❚❚ Stop" : "▶ Play";
        autoBtn.classList.toggle("selected", state.autoSweep.enabled);
        bypassBtn.classList.toggle("selected", state.bypassed);
        bypassBtn.setAttribute("aria-pressed", state.bypassed ? "true" : "false");

        root.querySelectorAll(".ebe-mini-ch .ebe-seg-btn").forEach((b) => {
            b.classList.toggle("selected", b.dataset.ch === state.channel);
        });
        root.querySelectorAll(".ebe-mini-ranges .ebe-preset-btn").forEach((b) => {
            b.classList.toggle("selected", b.dataset.range === state.rangeId);
        });

        freqEl.textContent = formatFreq(state.freq);
        sweepTape.render(state);

        const step = controller.getNextMarkStep();
        if (state.draftBand) {
            markRow.classList.add("hidden");
            draftEl.classList.remove("hidden");
            const d = state.draftBand;
            draftMetaEl.textContent = `${formatFreq(d.freq)} · Q ${d.q.toFixed(2)}`;
            gainValEl.textContent = formatGain(d.gain);
            gainSliderEl.value = d.gain;
        } else {
            markRow.classList.remove("hidden");
            draftEl.classList.add("hidden");
            const labels = {
                start: "1. Mark Start",
                center: `2. Mark Center (S: ${formatFreq(state.marks.start)})`,
                end: `3. Mark End (C: ${formatFreq(state.marks.center)})`
            };
            markBtn.textContent = labels[step] || "1. Mark Start";
            resetBtn.disabled = (state.marks.start === null && state.marks.center === null && state.marks.end === null);
        }
    }

    return { root, render };
}
