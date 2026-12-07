// Shared constants, stem definitions, SVG icons, and pure audio/UI helper functions.

export const STORAGE_KEY = "mirelink_stem_mixer_state_v1";
export const MOBILE_QUERY = "(max-width: 1000px)";
export const SCARLET_FIRE_URL = "assets/audio/Scarlet_Fire-Otis_McDonald.mp3";
export const DEFAULT_CLIP_LEN = 30;
export const MIN_CLIP_LEN = 5;
export const MAX_CLIP_LEN = 60;
export const LED_COUNT = 12;
export const FADER_UNITY = 75;
export const FADER_MAX = 100;

export const STEM_PRESETS = {
    4: [
        { id: "vocals", ch: "CH 1", name: "Vocals", sub: "Lead & Backing", color: "#f472b6" },
        { id: "drums",  ch: "CH 2", name: "Drums",  sub: "Kit & Perc",     color: "#f59e0b" },
        { id: "bass",   ch: "CH 3", name: "Bass",   sub: "Sub & Low End",  color: "#60a5fa" },
        { id: "other",  ch: "CH 4", name: "Other",  sub: "Guitars / Keys", color: "#34d399" }
    ],
    6: [
        { id: "vocals", ch: "CH 1", name: "Vocals", sub: "Lead & Backing", color: "#f472b6" },
        { id: "drums",  ch: "CH 2", name: "Drums",  sub: "Kit & Perc",     color: "#f59e0b" },
        { id: "bass",   ch: "CH 3", name: "Bass",   sub: "Sub & Low End",  color: "#60a5fa" },
        { id: "guitar", ch: "CH 4", name: "Guitar", sub: "Elec / Acoustic",color: "#fb923c" },
        { id: "piano",  ch: "CH 5", name: "Piano",  sub: "Keys / Rhodes",  color: "#a78bfa" },
        { id: "other",  ch: "CH 6", name: "Other",  sub: "Synths / Pads",  color: "#34d399" }
    ]
};

export const SVG = {
    sliders: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/></svg>',
    play: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4l14 8-14 8V4z"/></svg>',
    pause: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4h4v16H6V4zm8 0h4v16h-4V4z"/></svg>',
    loop: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>',
    volume: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 7l8-5v20l-8-5v-10zm-6 10h4v-10h-4v10zm18.5-5c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/></svg>',
    muted: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>',
    minimize: '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 18h14v2H5z"/></svg>',
    expand: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h16v16H4V4zm2 4v10h12V8H6z"/></svg>',
    close: '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.3 5.71L12 12l6.3 6.29-1.41 1.42L10.59 13.4 4.29 19.71 2.88 18.3 9.17 12 2.88 5.71 4.29 4.3l6.3 6.29 6.29-6.3z"/></svg>',
    sparkles: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z"/></svg>'
};

export function isDesktop() {
    return !(window.matchMedia && window.matchMedia(MOBILE_QUERY).matches);
}

export function notify(msg) {
    if (typeof window.showGraphNotice === "function") {
        window.showGraphNotice(msg);
    }
}

export function formatTimeShort(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function faderToGain(val) {
    const clamped = Math.max(0, Math.min(FADER_MAX, Number(val) || 0));
    if (clamped <= 0) return 0;
    if (clamped <= FADER_UNITY) {
        // Smooth perceptual taper from -inf (0) up to 0.0 dB unity (75)
        const norm = clamped / FADER_UNITY;
        return Math.pow(norm, 2.0);
    }
    // Linear dB boost from 0.0 dB (75) up to +6.0 dB (100)
    const boostDb = ((clamped - FADER_UNITY) / (FADER_MAX - FADER_UNITY)) * 6.0;
    return Math.pow(10, boostDb / 20);
}

export function faderToDbLabel(pct) {
    const g = faderToGain(pct);
    if (g <= 0.0001) return "-∞ dB";
    const db = 20 * Math.log10(g);
    const sign = db > 0.05 ? "+" : "";
    return `${sign}${db.toFixed(1)} dB`;
}

export function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

// Fast RMS loudness scan (<10ms) to auto-place the 30-second box on the chorus/fullest section
export function suggestBestClipWindow(audioBuffer, targetLen = DEFAULT_CLIP_LEN) {
    const dur = audioBuffer.duration || 0;
    if (dur <= targetLen + 0.5) return { start: 0, end: dur };

    const sr = audioBuffer.sampleRate;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
    const totalSec = Math.floor(dur);
    const bucketRms = new Float32Array(totalSec);

    for (let s = 0; s < totalSec; s++) {
        const startIdx = s * sr;
        const endIdx = Math.min(ch0.length, startIdx + sr);
        let sumSq = 0;
        let count = 0;
        for (let i = startIdx; i < endIdx; i += 16) {
            const l = ch0[i];
            const r = ch1 ? ch1[i] : l;
            const mono = 0.5 * (l + r);
            sumSq += mono * mono;
            count++;
        }
        bucketRms[s] = count > 0 ? Math.sqrt(sumSq / count) : 0;
    }

    const win = Math.min(Math.round(targetLen), totalSec);
    const minStart = dur > 50 ? Math.floor(totalSec * 0.08) : 0;
    const maxStart = Math.max(minStart, totalSec - win - (dur > 50 ? Math.floor(totalSec * 0.05) : 0));

    let bestStart = minStart;
    let bestScore = -1;
    let running = 0;
    for (let s = 0; s < win; s++) running += bucketRms[s];

    for (let s = 0; s <= totalSec - win; s++) {
        if (s > 0) running += bucketRms[s + win - 1] - bucketRms[s - 1];
        if (s >= minStart && s <= maxStart && running > bestScore) {
            bestScore = running;
            bestStart = s;
        }
    }
    return { start: bestStart, end: Math.min(dur, bestStart + targetLen) };
}

export function sliceAudioBuffer(ctx, srcBuffer, startSec, endSec) {
    const sr = srcBuffer.sampleRate;
    const startFrame = Math.max(0, Math.floor(startSec * sr));
    const endFrame = Math.min(srcBuffer.length, Math.floor(endSec * sr));
    const frameCount = Math.max(1, endFrame - startFrame);
    const channels = Math.min(2, srcBuffer.numberOfChannels);
    const out = ctx.createBuffer(channels, frameCount, sr);
    for (let ch = 0; ch < channels; ch++) {
        out.getChannelData(ch).set(srcBuffer.getChannelData(ch).subarray(startFrame, endFrame));
    }
    return out;
}
