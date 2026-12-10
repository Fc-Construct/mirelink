// Draws a live frequency cursor and [Start -> End] mark span on #fr-graph
// inside a transient `g.eq-by-ear-layer` (automatically stripped by export4k.js).

import { formatFreq } from "./dsp.js";

const PLOT_L = 36;
const PLOT_W = 750;
const PLOT_T = 8;
const PLOT_H = 400;

function freqToSvgX(hz) {
    // Prefer MIRElink's live D3 x scale when available (respects zoom!)
    if (typeof window.x === "function") {
        const px = window.x(hz);
        if (Number.isFinite(px)) return px;
    }
    const f = Math.max(20, Math.min(20000, Number(hz) || 1000));
    const t = (Math.log10(f) - Math.log10(20)) / (Math.log10(20000) - Math.log10(20));
    return PLOT_L + t * PLOT_W;
}

function getPlotBounds() {
    const l = (window.pad && Number.isFinite(window.pad.l)) ? window.pad.l : PLOT_L;
    const t = (window.pad && Number.isFinite(window.pad.t)) ? window.pad.t : PLOT_T;
    const w = Number.isFinite(window.W) ? window.W : PLOT_W;
    const h = Number.isFinite(window.H) ? window.H : PLOT_H;
    return { l, t, w, h };
}

function ensureLayer() {
    const svg = document.getElementById("fr-graph");
    if (!svg) return null;
    let layer = svg.querySelector("g.eq-by-ear-layer");
    if (!layer) {
        layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
        layer.setAttribute("class", "eq-by-ear-layer");
        layer.setAttribute("pointer-events", "none");
        svg.appendChild(layer);
    }
    return layer;
}

export function clearGraphOverlay() {
    const svg = document.getElementById("fr-graph");
    const layer = svg ? svg.querySelector("g.eq-by-ear-layer") : null;
    if (layer) layer.innerHTML = "";
}

export function renderGraphOverlay(state) {
    if (!state || !state.open) {
        clearGraphOverlay();
        return;
    }
    const layer = ensureLayer();
    if (!layer) return;

    const { l, t, w, h } = getPlotBounds();
    const minX = l;
    const maxX = l + w;
    const clampX = (px) => Math.max(minX, Math.min(maxX, px));

    const curX = clampX(freqToSvgX(state.freq));
    const parts = [];

    // Shaded [Start -> End] (or [Start -> Cursor] while marking) span
    const startHz = state.draftBand ? state.draftBand.low : state.marks.start;
    const endHz = state.draftBand ? state.draftBand.high : (state.marks.end ?? (state.marks.start !== null ? state.freq : null));
    if (startHz !== null && endHz !== null) {
        const x1 = clampX(freqToSvgX(Math.min(startHz, endHz)));
        const x2 = clampX(freqToSvgX(Math.max(startHz, endHz)));
        const spanW = Math.max(2, x2 - x1);
        const spanColor = state.draftBand
            ? (state.draftBand.gain > 0 ? "rgba(74, 222, 128, 0.14)" : "rgba(248, 113, 113, 0.14)")
            : "rgba(96, 165, 250, 0.14)";
        parts.push(`<rect x="${x1.toFixed(1)}" y="${t}" width="${spanW.toFixed(1)}" height="${h}" fill="${spanColor}" />`);
    }

    // Individual mark lines (Start, Center, End)
    const drawMark = (hz, label, color) => {
        if (hz === null || hz === undefined) return;
        const mx = clampX(freqToSvgX(hz));
        parts.push(`<line x1="${mx.toFixed(1)}" y1="${t}" x2="${mx.toFixed(1)}" y2="${t + h}" stroke="${color}" stroke-width="1.2" stroke-dasharray="3,3" opacity="0.85" />`);
        parts.push(`<text x="${(mx + 3).toFixed(1)}" y="${t + h - 8}" style="fill: ${color}; font-family: system-ui, sans-serif;" font-size="9.5" font-weight="600">${label}</text>`);
    };

    if (state.draftBand) {
        drawMark(state.draftBand.low, "S", "#60a5fa");
        drawMark(state.draftBand.freq, "C", state.draftBand.gain > 0 ? "#4ade80" : "#f87171");
        drawMark(state.draftBand.high, "E", "#60a5fa");
    } else {
        drawMark(state.marks.start, "1·S", "#60a5fa");
        drawMark(state.marks.center, "2·C", "#fbbf24");
        drawMark(state.marks.end, "3·E", "#60a5fa");
    }

    // Live frequency cursor line + compact badge
    const cursorColor = state.isPlaying ? "#f59e0b" : "#94a3b8";
    parts.push(`<line x1="${curX.toFixed(1)}" y1="${t}" x2="${curX.toFixed(1)}" y2="${t + h}" stroke="${cursorColor}" stroke-width="${state.isPlaying ? "1.8" : "1.2"}" opacity="${state.isPlaying ? "0.95" : "0.65"}" />`);

    const badgeText = formatFreq(state.freq);
    const badgeW = Math.max(46, badgeText.length * 6.4 + 12);
    const badgeX = Math.max(minX + 2, Math.min(maxX - badgeW - 2, curX - badgeW / 2));
    const badgeY = t + 4;
    const badgeBg = state.isPlaying ? "#f59e0b" : "#334155";
    const badgeFg = state.isPlaying ? "#0f172a" : "#f8fafc";
    parts.push(`<rect x="${badgeX.toFixed(1)}" y="${badgeY}" width="${badgeW.toFixed(1)}" height="17" rx="4" fill="${badgeBg}" opacity="0.94" />`);
    parts.push(`<text x="${(badgeX + badgeW / 2).toFixed(1)}" y="${badgeY + 11.8}" text-anchor="middle" style="fill: ${badgeFg}; font-family: system-ui, sans-serif;" font-size="9.5" font-weight="700">${badgeText}</text>`);

    layer.innerHTML = parts.join("");
}
