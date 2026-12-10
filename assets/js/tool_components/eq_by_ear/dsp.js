// Pure frequency, log-slider, and 3-point peak/dip -> parametric EQ math.
// 3-point Q calculation adapted from DMS's eqbyear (https://eqbyear.com, Apache-2.0).

import { MIN_FREQ, MAX_FREQ, MIN_Q, AUTO_MAX_Q } from "./constants.js";

export function clampFreq(hz, minHz = MIN_FREQ, maxHz = MAX_FREQ) {
    const lo = Math.max(MIN_FREQ, Math.min(MAX_FREQ, Number(minHz) || MIN_FREQ));
    const hi = Math.max(lo, Math.min(MAX_FREQ, Number(maxHz) || MAX_FREQ));
    const val = Number(hz);
    if (!Number.isFinite(val)) return lo;
    return Math.max(lo, Math.min(hi, val));
}

export function sliderToFreq(pos, minHz = MIN_FREQ, maxHz = MAX_FREQ) {
    const lo = Math.max(MIN_FREQ, Math.min(MAX_FREQ, Number(minHz) || MIN_FREQ));
    const hi = Math.max(lo + 1, Math.min(MAX_FREQ, Number(maxHz) || MAX_FREQ));
    const t = Math.max(0, Math.min(1, Number(pos) || 0));
    const raw = Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * t);
    return Math.round(raw);
}

export function freqToSlider(hz, minHz = MIN_FREQ, maxHz = MAX_FREQ) {
    const lo = Math.max(MIN_FREQ, Math.min(MAX_FREQ, Number(minHz) || MIN_FREQ));
    const hi = Math.max(lo + 1, Math.min(MAX_FREQ, Number(maxHz) || MAX_FREQ));
    const clamped = clampFreq(hz, lo, hi);
    return (Math.log(clamped) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
}

export function nudgeFreqByHz(hz, deltaHz, minHz = MIN_FREQ, maxHz = MAX_FREQ) {
    return Math.round(clampFreq((Number(hz) || 1000) + (Number(deltaHz) || 0), minHz, maxHz));
}

/**
 * Converts three user-marked frequencies (Start, Center, End)
 * into a parametric peaking filter { freq, q, low, high }.
 *
 * Uses DMS's formula Q = fc / |end - start| rounded to 0.05 steps,
 * auto-capped at AUTO_MAX_Q (6.0) so initial notches stay clearly audible
 * (users can still raise Q up to 10.0 manually with the Width slider).
 */
export function computeFilterFromMarks(startHz, centerHz, endHz) {
    const a = clampFreq(startHz);
    const b = clampFreq(centerHz);
    const c = clampFreq(endHz);

    const low = Math.min(a, c);
    const high = Math.max(a, c);
    const freq = Math.round(Math.max(low, Math.min(high, b)));

    let q = 2.0;
    const span = Math.abs(high - low);
    if (span > 0) {
        q = freq / span;
    }
    q = Math.min(AUTO_MAX_Q, Math.max(MIN_Q, q));
    q = Math.round(q * 20) / 20;

    return {
        freq,
        q,
        low: Math.round(low),
        high: Math.round(high)
    };
}

/** Exact Hz with thousands comma separator, e.g. "11,435 Hz" */
export function formatFreq(hz) {
    const f = Math.round(Number(hz) || 0);
    return `${f.toLocaleString("en-US")} Hz`;
}

/** Compact tick labels for the SVG frequency tape, e.g. "4k", "20k", "250" */
export function formatTick(hz) {
    const f = Math.round(Number(hz) || 0);
    if (f >= 1000) {
        const v = f / 1000;
        return `${Number.isInteger(v) ? v : Number(v.toFixed(1))}k`;
    }
    return String(f);
}

export function formatGain(db) {
    const g = Math.round((Number(db) || 0) * 10) / 10;
    return `${g > 0 ? "+" : ""}${g.toFixed(1)} dB`;
}
