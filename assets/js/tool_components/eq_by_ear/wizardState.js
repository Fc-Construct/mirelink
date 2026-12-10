// Shared reactive state for Peak Finder (used by Desktop Window & Mobile Mini Sheet).

import {
    RANGE_PRESETS,
    FREQ_STEP_SIZES,
    INITIAL_BAND_GAIN,
    MIN_Q,
    MANUAL_MAX_Q,
    DEFAULT_SWEEP_SPEED,
    MIN_SWEEP_SPEED,
    MAX_SWEEP_SPEED
} from "./constants.js";
import { clampFreq, computeFilterFromMarks, nudgeFreqByHz } from "./dsp.js";
import { ToneEngine } from "./toneEngine.js";

export class EQByEarController {
    constructor() {
        this.listeners = new Set();

        const defaultRange = RANGE_PRESETS[0]; // Treble (4–20 kHz)

        this.state = {
            open: false,
            activeTab: "wizard", // "wizard" | "tone"
            channel: "LR",       // "LR" | "L" | "R"
            rangeId: defaultRange.id,
            fromHz: defaultRange.from,
            toHz: defaultRange.to,
            freq: defaultRange.defaultFreq,
            stepHz: defaultRange.defaultStep || 50,
            isPlaying: false,
            bypassed: false,
            autoSweep: {
                enabled: false,
                speed: DEFAULT_SWEEP_SPEED,
                direction: 1,
                loop: true
            },
            marks: {
                start: null,
                center: null,
                end: null
            },
            draftBand: null // { freq, q, gain, scope, bandIndex, low, high }
        };

        this.tone = new ToneEngine({
            onFreqChange: (hz) => {
                this.state.freq = hz;
                this.emit("freq");
            },
            onPlayStateChange: (playing) => {
                this.state.isPlaying = playing;
                this.emit("play");
            }
        });
        this.tone.setRange(this.state.fromHz, this.state.toHz);
        this.tone.setFreq(this.state.freq);

        const syncBridge = () => {
            if (!window.mireEQBridge) return;
            this.state.bypassed = !!window.mireEQBridge.getBypass?.();
            window.mireEQBridge.subscribe((ev) => {
                if (!ev) return;
                if (ev.type === "bypass") {
                    this.state.bypassed = !!ev.bypassed;
                    this.emit("bypass");
                }
            });
        };
        if (window.mireEQBridge) {
            syncBridge();
        } else {
            window.addEventListener("DOMContentLoaded", syncBridge, { once: true });
        }
    }

    subscribe(fn) {
        if (typeof fn !== "function") return () => {};
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    emit(reason = "state") {
        this.listeners.forEach((fn) => {
            try { fn(this.state, reason); } catch (_) {}
        });
    }

    setOpen(open) {
        const next = !!open;
        if (this.state.open === next) return;
        this.state.open = next;
        if (!next) {
            this.tone.stop();
        } else if (window.mireEQBridge) {
            this.state.bypassed = !!window.mireEQBridge.getBypass?.();
        }
        this.emit("open");
    }

    setTab(tab) {
        if (tab !== "wizard" && tab !== "tone") return;
        this.state.activeTab = tab;
        this.emit("tab");
    }

    setChannel(channel) {
        if (channel !== "LR" && channel !== "L" && channel !== "R") return;
        this.state.channel = channel;
        this.tone.setChannel(channel);
        if (window.mireEQBridge?.setScope) {
            window.mireEQBridge.setScope(channel);
        }
        this.emit("channel");
    }

    setRangePreset(presetId) {
        const preset = RANGE_PRESETS.find((r) => r.id === presetId);
        if (!preset) return;
        this.state.rangeId = preset.id;
        this.state.fromHz = preset.from;
        this.state.toHz = preset.to;
        if (preset.defaultStep) {
            this.state.stepHz = preset.defaultStep;
        }
        this.tone.setRange(preset.from, preset.to);
        const nextFreq = clampFreq(
            (this.state.freq >= preset.from && this.state.freq <= preset.to) ? this.state.freq : preset.defaultFreq,
            preset.from,
            preset.to
        );
        this.state.freq = Math.round(nextFreq);
        this.tone.setFreq(this.state.freq);
        this.emit("range");
    }

    setCustomRange(fromHz, toHz) {
        const lo = Math.round(clampFreq(fromHz));
        const hi = Math.round(Math.max(lo + 10, clampFreq(toHz)));
        this.state.rangeId = "custom";
        this.state.fromHz = lo;
        this.state.toHz = hi;
        this.tone.setRange(lo, hi);
        this.state.freq = Math.round(clampFreq(this.state.freq, lo, hi));
        this.tone.setFreq(this.state.freq);
        this.emit("range");
    }

    setFreq(hz) {
        const clamped = Math.round(clampFreq(hz, this.state.fromHz, this.state.toHz));
        this.state.freq = clamped;
        this.tone.setFreq(clamped);
        this.emit("freq");
    }

    /**
     * Zooms arrow-key precision:
     *   direction = +1 (zoom in / finer step, e.g. 50 -> 25 -> 10 Hz)
     *   direction = -1 (zoom out / coarser step, e.g. 50 -> 100 -> 250 Hz)
     */
    changeStepZoom(zoomDir) {
        const idx = FREQ_STEP_SIZES.indexOf(this.state.stepHz);
        const cur = idx >= 0 ? idx : 2;
        const nextIdx = Math.max(0, Math.min(FREQ_STEP_SIZES.length - 1, cur - zoomDir));
        if (nextIdx === cur) return;
        this.state.stepHz = FREQ_STEP_SIZES[nextIdx];
        this.emit("step");
    }

    nudgeByStep(dir, multiplier = 1) {
        const delta = this.state.stepHz * (dir >= 0 ? 1 : -1) * multiplier;
        const next = nudgeFreqByHz(this.state.freq, delta, this.state.fromHz, this.state.toHz);
        this.setFreq(next);
    }

    ensurePlaying() {
        if (!this.state.isPlaying) {
            this.tone.start();
        }
    }

    togglePlay() {
        this.tone.toggle();
    }

    stopAudio() {
        this.tone.stop();
    }

    setAutoSweep(partial) {
        const next = { ...this.state.autoSweep, ...partial };
        if (partial && partial.speed !== undefined) {
            next.speed = Math.max(MIN_SWEEP_SPEED, Math.min(MAX_SWEEP_SPEED, Number(partial.speed) || DEFAULT_SWEEP_SPEED));
        }
        this.state.autoSweep = next;
        this.tone.setAutoSweep(next);
        this.emit("autosweep");
    }

    toggleBypass() {
        if (!window.mireEQBridge?.setBypass) return;
        const next = !this.state.bypassed;
        window.mireEQBridge.setBypass(next);
        this.state.bypassed = next;
        this.emit("bypass");
    }

    // --- 3-Point Direct-Slot & Progressive Marking ---

    getNextMarkStep() {
        if (this.state.draftBand) return "tune";
        if (this.state.marks.start === null) return "start";
        if (this.state.marks.center === null) return "center";
        if (this.state.marks.end === null) return "end";
        return "tune";
    }

    markSlot(slot) {
        if (slot !== "start" && slot !== "center" && slot !== "end") return;
        this.state.marks[slot] = this.state.freq;

        const { start, center, end } = this.state.marks;
        if (start !== null && center !== null && end !== null) {
            if (this.state.autoSweep.enabled) {
                this.setAutoSweep({ enabled: false });
            }
            this._upsertDraftFromMarks();
        } else {
            this.emit("marks");
        }
    }

    markCurrentFrequency() {
        const step = this.getNextMarkStep();
        if (step === "start" || step === "center" || step === "end") {
            this.markSlot(step);
        }
        return step;
    }

    _upsertDraftFromMarks() {
        const { start, center, end } = this.state.marks;
        if (start === null || center === null || end === null) return;

        const calc = computeFilterFromMarks(start, center, end);
        const existing = this.state.draftBand;
        const gain = existing ? existing.gain : INITIAL_BAND_GAIN;
        const scope = existing ? existing.scope : this.state.channel;
        let bandIndex = existing ? existing.bandIndex : null;

        if (window.mireEQBridge?.upsertBand) {
            const res = window.mireEQBridge.upsertBand({
                scope,
                bandIndex,
                freq: calc.freq,
                q: calc.q,
                gain,
                type: "PK",
                commit: false
            });
            if (res) {
                bandIndex = res.bandIndex;
            }
        }

        this.state.draftBand = {
            freq: calc.freq,
            q: calc.q,
            gain,
            scope,
            bandIndex,
            low: calc.low,
            high: calc.high
        };
        if (!existing) {
            this.setFreq(calc.freq);
        }
        this.emit("draft");
    }

    updateDraft({ gain, q, freq } = {}, commit = false) {
        if (!this.state.draftBand) return;
        if (gain !== undefined) {
            this.state.draftBand.gain = Math.max(-18, Math.min(18, Math.round(Number(gain) * 10) / 10));
        }
        if (q !== undefined) {
            this.state.draftBand.q = Math.max(MIN_Q, Math.min(MANUAL_MAX_Q, Math.round(Number(q) * 20) / 20));
        }
        if (freq !== undefined) {
            this.state.draftBand.freq = Math.round(clampFreq(freq));
        }
        this._syncDraftToEQ(commit);
        this.emit("draft");
    }

    _syncDraftToEQ(commit = false) {
        const d = this.state.draftBand;
        if (!d || !window.mireEQBridge?.upsertBand) return;
        const res = window.mireEQBridge.upsertBand({
            scope: d.scope,
            bandIndex: d.bandIndex,
            freq: d.freq,
            q: d.q,
            gain: d.gain,
            type: "PK",
            commit,
            reason: "peak-finder"
        });
        if (res && d.bandIndex === null) {
            d.bandIndex = res.bandIndex;
        }
    }

    keepDraftBand() {
        const d = this.state.draftBand;
        if (!d) return;
        this._syncDraftToEQ(true);
        this.state.draftBand = null;
        this.state.marks = { start: null, center: null, end: null };
        this.emit("commit");
    }

    discardDraftOrMarks() {
        const d = this.state.draftBand;
        if (d && d.bandIndex !== null && window.mireEQBridge?.removeBand) {
            window.mireEQBridge.removeBand({ scope: d.scope, bandIndex: d.bandIndex, commit: false });
        }
        this.state.draftBand = null;
        this.state.marks = { start: null, center: null, end: null };
        this.emit("marks");
    }
}
