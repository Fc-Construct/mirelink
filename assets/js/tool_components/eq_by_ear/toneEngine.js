// Web Audio sine oscillator with safe headroom, click-free L/R routing,
// and continuous log-rate Auto-Sweep routed through window.mireAudioBridge.

import { SINE_HEADROOM_GAIN, DEFAULT_SWEEP_SPEED } from "./constants.js";
import { clampFreq } from "./dsp.js";

const TONE_SOURCE_TOKEN = { isEQByEarTone: true };

export class ToneEngine {
    constructor({ onFreqChange, onPlayStateChange } = {}) {
        this.onFreqChange = typeof onFreqChange === "function" ? onFreqChange : () => {};
        this.onPlayStateChange = typeof onPlayStateChange === "function" ? onPlayStateChange : () => {};

        this.isPlaying = false;
        this.freq = 1000;
        this.channel = "LR"; // "LR" | "L" | "R"
        this.fromHz = 20;
        this.toHz = 20000;

        this.autoSweep = {
            enabled: false,
            speed: DEFAULT_SWEEP_SPEED, // octaves / sec
            direction: 1,               // +1 up, -1 down
            loop: true
        };

        this._osc = null;
        this._masterGain = null;
        this._leftGain = null;
        this._rightGain = null;
        this._merger = null;
        this._rafId = null;
        this._lastTickMs = 0;
        this._stopTimer = null;
    }

    _getBridge() {
        return window.mireAudioBridge || null;
    }

    _applyChannelGains(ctx) {
        if (!this._leftGain || !this._rightGain || !ctx) return;
        const now = ctx.currentTime;
        const lTarget = (this.channel === "LR" || this.channel === "L") ? 1 : 0;
        const rTarget = (this.channel === "LR" || this.channel === "R") ? 1 : 0;
        this._leftGain.gain.cancelScheduledValues(now);
        this._rightGain.gain.cancelScheduledValues(now);
        this._leftGain.gain.setTargetAtTime(lTarget, now, 0.012);
        this._rightGain.gain.setTargetAtTime(rTarget, now, 0.012);
    }

    setChannel(channel) {
        if (channel !== "LR" && channel !== "L" && channel !== "R") return;
        this.channel = channel;
        const bridge = this._getBridge();
        const ctx = bridge ? bridge.getAudioContext() : null;
        this._applyChannelGains(ctx);
    }

    setRange(fromHz, toHz) {
        const lo = clampFreq(fromHz);
        const hi = Math.max(lo + 1, clampFreq(toHz));
        this.fromHz = lo;
        this.toHz = hi;
        if (this.freq < lo || this.freq > hi) {
            this.setFreq(clampFreq(this.freq, lo, hi));
        }
    }

    setFreq(hz, { smooth = true } = {}) {
        const next = clampFreq(hz, this.fromHz, this.toHz);
        this.freq = next;
        const bridge = this._getBridge();
        const ctx = bridge ? bridge.getAudioContext() : null;
        if (this._osc && ctx) {
            const now = ctx.currentTime;
            this._osc.frequency.cancelScheduledValues(now);
            if (smooth) {
                this._osc.frequency.setTargetAtTime(next, now, 0.016);
            } else {
                this._osc.frequency.setValueAtTime(next, now);
            }
        }
        return next;
    }

    setAutoSweep(partial) {
        this.autoSweep = { ...this.autoSweep, ...partial };
        if (this.isPlaying && this.autoSweep.enabled) {
            this._startSweepLoop();
        } else {
            this._stopSweepLoop();
        }
    }

    start() {
        const bridge = this._getBridge();
        if (!bridge) return false;
        const ctx = bridge.getAudioContext();
        if (!ctx) return false;

        if (this._stopTimer) {
            clearTimeout(this._stopTimer);
            this._stopTimer = null;
        }
        this._teardownNodes();

        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(this.freq, ctx.currentTime);

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);

        const leftGain = ctx.createGain();
        const rightGain = ctx.createGain();
        const merger = ctx.createChannelMerger(2);

        osc.connect(masterGain);
        masterGain.connect(leftGain);
        masterGain.connect(rightGain);
        leftGain.connect(merger, 0, 0);
        rightGain.connect(merger, 0, 1);

        this._osc = osc;
        this._masterGain = masterGain;
        this._leftGain = leftGain;
        this._rightGain = rightGain;
        this._merger = merger;

        this._applyChannelGains(ctx);

        bridge.claimExternalAudio(TONE_SOURCE_TOKEN, merger, () => {
            this.stop({ fromYield: true });
        });

        if (ctx.state === "suspended") {
            ctx.resume().catch(() => {});
        }

        osc.start();
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(SINE_HEADROOM_GAIN, now, 0.015);

        this.isPlaying = true;
        bridge.setExternalPlaying(TONE_SOURCE_TOKEN, true);

        if (this.autoSweep.enabled) {
            this._startSweepLoop();
        }
        this.onPlayStateChange(true);
        return true;
    }

    stop({ fromYield = false } = {}) {
        this._stopSweepLoop();
        const wasPlaying = this.isPlaying;
        this.isPlaying = false;

        const bridge = this._getBridge();
        const ctx = bridge ? bridge.getAudioContext() : null;

        if (this._masterGain && ctx && !fromYield) {
            const now = ctx.currentTime;
            this._masterGain.gain.cancelScheduledValues(now);
            this._masterGain.gain.setTargetAtTime(0.0001, now, 0.012);
            const oscToStop = this._osc;
            const mergerToDrop = this._merger;
            this._osc = null;
            this._masterGain = null;
            this._leftGain = null;
            this._rightGain = null;
            this._merger = null;
            this._stopTimer = setTimeout(() => {
                try { oscToStop && oscToStop.stop(); } catch (_) {}
                try { oscToStop && oscToStop.disconnect(); } catch (_) {}
                try { mergerToDrop && mergerToDrop.disconnect(); } catch (_) {}
                this._stopTimer = null;
            }, 60);
        } else {
            this._teardownNodes();
        }

        if (bridge && !fromYield) {
            bridge.setExternalPlaying(TONE_SOURCE_TOKEN, false);
            bridge.releaseExternalAudio(TONE_SOURCE_TOKEN);
        }

        if (wasPlaying) {
            this.onPlayStateChange(false);
        }
    }

    toggle() {
        if (this.isPlaying) {
            this.stop();
        } else {
            this.start();
        }
        return this.isPlaying;
    }

    _teardownNodes() {
        if (this._osc) {
            try { this._osc.stop(); } catch (_) {}
            try { this._osc.disconnect(); } catch (_) {}
            this._osc = null;
        }
        [this._masterGain, this._leftGain, this._rightGain, this._merger].forEach((n) => {
            if (n) {
                try { n.disconnect(); } catch (_) {}
            }
        });
        this._masterGain = null;
        this._leftGain = null;
        this._rightGain = null;
        this._merger = null;
    }

    _startSweepLoop() {
        if (this._rafId) return;
        this._lastTickMs = performance.now();
        const step = (nowMs) => {
            if (!this.isPlaying || !this.autoSweep.enabled) {
                this._rafId = null;
                return;
            }
            const dt = Math.min(0.1, Math.max(0, (nowMs - this._lastTickMs) / 1000));
            this._lastTickMs = nowMs;

            const octDelta = this.autoSweep.speed * dt * (this.autoSweep.direction >= 0 ? 1 : -1);
            let next = this.freq * Math.pow(2, octDelta);

            if (next >= this.toHz) {
                if (this.autoSweep.loop) {
                    next = this.fromHz;
                } else {
                    next = this.toHz;
                    this.autoSweep.direction = -1;
                }
            } else if (next <= this.fromHz) {
                if (this.autoSweep.loop) {
                    next = this.toHz;
                } else {
                    next = this.fromHz;
                    this.autoSweep.direction = 1;
                }
            }

            this.setFreq(next, { smooth: false });
            this.onFreqChange(Math.round(this.freq));
            this._rafId = requestAnimationFrame(step);
        };
        this._rafId = requestAnimationFrame(step);
    }

    _stopSweepLoop() {
        if (this._rafId) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
    }
}
