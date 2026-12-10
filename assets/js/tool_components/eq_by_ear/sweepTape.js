// Interactive SVG Log-Frequency Tape (inspired by DMS's eqbyear SweepStrip).
// Renders dynamic major/minor ticks for the active [fromHz, toHz] range,
// W/E/R mark pins + shaded span, and a draggable vertical needle with click-to-play.

import { freqToSlider, sliderToFreq, formatTick } from "./dsp.js";

const NS = "http://www.w3.org/2000/svg";

const ALL_TICKS = [
    20, 30, 40, 50, 60, 70, 80, 90,
    100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900,
    1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7000, 8000, 9000,
    10000, 12000, 14000, 16000, 18000, 20000
];

const RANGE_MAJOR_TICKS = {
    full:   [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000],
    bass:   [20, 30, 40, 60, 80, 100, 150, 200, 250],
    mids:   [250, 400, 600, 1000, 1500, 2000, 3000, 4000],
    treble: [4000, 5000, 6000, 8000, 10000, 12000, 16000, 20000]
};

function svgEl(tag, attrs, text) {
    const node = document.createElementNS(NS, tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (text != null) node.textContent = text;
    return node;
}

export class SweepTape {
    constructor(svg, { onFreq, onEngage } = {}) {
        this.svg = svg;
        this.onFreq = typeof onFreq === "function" ? onFreq : () => {};
        this.onEngage = typeof onEngage === "function" ? onEngage : () => {};

        this.w = 0;
        this.h = 0;
        this.fromHz = 20;
        this.toHz = 20000;
        this.rangeId = "treble";
        this.pointerId = null;
        this._lastState = null;

        svg.setAttribute("shape-rendering", "crispEdges");
        this.gridLayer = svgEl("g", { class: "ebe-tape-grid" });
        this.marksLayer = svgEl("g", { class: "ebe-tape-marks" });
        this.needleLayer = svgEl("g", { class: "ebe-tape-needle" });
        svg.appendChild(this.gridLayer);
        svg.appendChild(this.marksLayer);
        svg.appendChild(this.needleLayer);

        this._onDown = this._onDown.bind(this);
        this._onMove = this._onMove.bind(this);
        this._onUp = this._onUp.bind(this);
        svg.addEventListener("pointerdown", this._onDown);
        svg.addEventListener("pointermove", this._onMove);
        svg.addEventListener("pointerup", this._onUp);
        svg.addEventListener("pointercancel", this._onUp);

        this.ro = new ResizeObserver(() => this._measure());
        this.ro.observe(svg);
        this._measure();
    }

    _measure() {
        const rect = this.svg.getBoundingClientRect();
        const w = Math.max(0, Math.round(rect.width));
        const h = Math.max(0, Math.round(rect.height));
        if (w < 10 || h < 10) return;
        if (w === this.w && h === this.h) return;
        this.w = w;
        this.h = h;
        this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
        this._drawGrid();
        if (this._lastState) this._drawDynamic(this._lastState);
    }

    _freqToX(hz) {
        const padX = 8;
        const innerW = Math.max(1, this.w - padX * 2);
        return padX + freqToSlider(hz, this.fromHz, this.toHz) * innerW;
    }

    _xToFreq(clientX) {
        const rect = this.svg.getBoundingClientRect();
        const padX = 8;
        const innerW = Math.max(1, rect.width - padX * 2);
        const t = Math.max(0, Math.min(1, (clientX - rect.left - padX) / innerW));
        return sliderToFreq(t, this.fromHz, this.toHz);
    }

    _pickMajorTicks() {
        const preset = RANGE_MAJOR_TICKS[this.rangeId];
        if (preset) {
            return preset.filter((f) => f >= this.fromHz && f <= this.toHz);
        }
        // Custom range: pick up to 8 well-spaced ticks inside [fromHz, toHz]
        const candidates = ALL_TICKS.filter((f) => f >= this.fromHz && f <= this.toHz);
        if (candidates.length <= 8) return candidates;
        const out = [this.fromHz];
        let lastX = this._freqToX(this.fromHz);
        const minGap = Math.max(38, this.w / 8);
        for (const f of candidates) {
            const x = this._freqToX(f);
            if (x - lastX >= minGap && (this.w - x) >= 28) {
                out.push(f);
                lastX = x;
            }
        }
        out.push(this.toHz);
        return out;
    }

    _drawGrid() {
        if (!this.w || !this.h) return;
        const g = this.gridLayer;
        g.innerHTML = "";
        const base = this.h - 18;
        const majors = this._pickMajorTicks();
        const majorSet = new Set(majors);

        // Baseline
        g.appendChild(svgEl("line", {
            x1: 0, y1: base, x2: this.w, y2: base,
            stroke: "var(--background-color-contrast-more)", "stroke-width": "1"
        }));

        // Minor ticks
        for (const f of ALL_TICKS) {
            if (f < this.fromHz || f > this.toHz || majorSet.has(f)) continue;
            const x = this._freqToX(f).toFixed(1);
            g.appendChild(svgEl("line", {
                x1: x, y1: base - 7, x2: x, y2: base,
                stroke: "var(--background-color-contrast-more)", "stroke-width": "1", opacity: "0.7"
            }));
        }

        // Major ticks + labels
        let lastLabelRight = -100;
        for (let i = 0; i < majors.length; i++) {
            const f = majors[i];
            const x = this._freqToX(f);
            g.appendChild(svgEl("line", {
                x1: x.toFixed(1), y1: base - 14, x2: x.toFixed(1), y2: base,
                stroke: "var(--font-color-inputs)", "stroke-width": "1", opacity: "0.75"
            }));

            let anchor = "middle";
            let dx = 0;
            if (i === 0 && x < 24) { anchor = "start"; dx = 2; }
            else if (i === majors.length - 1 && x > this.w - 24) { anchor = "end"; dx = -2; }

            const label = formatTick(f);
            const estW = label.length * 6 + 6;
            const leftEdge = anchor === "start" ? x : anchor === "end" ? x - estW : x - estW / 2;
            if (leftEdge < lastLabelRight + 4 && i !== majors.length - 1) continue;
            lastLabelRight = leftEdge + estW;

            g.appendChild(svgEl("text", {
                x: (x + dx).toFixed(1), y: this.h - 5,
                "text-anchor": anchor,
                "font-size": "10",
                "font-family": "inherit",
                fill: "var(--font-color-inputs)"
            }, label));
        }
    }

    _drawDynamic(state) {
        if (!this.w || !this.h) return;
        const base = this.h - 18;
        const mg = this.marksLayer;
        const ng = this.needleLayer;
        mg.innerHTML = "";
        ng.innerHTML = "";

        // Shaded span & mark pins (W / E / R)
        const sHz = state.draftBand ? state.draftBand.low : state.marks.start;
        const cHz = state.draftBand ? state.draftBand.freq : state.marks.center;
        const eHz = state.draftBand ? state.draftBand.high : state.marks.end;

        if (sHz != null && eHz != null) {
            const x1 = this._freqToX(Math.min(sHz, eHz));
            const x2 = this._freqToX(Math.max(sHz, eHz));
            const fill = state.draftBand
                ? (state.draftBand.gain > 0 ? "rgba(74, 222, 128, 0.22)" : "rgba(248, 113, 113, 0.22)")
                : "rgba(96, 165, 250, 0.20)";
            mg.appendChild(svgEl("rect", {
                x: x1.toFixed(1), y: 2, width: Math.max(2, x2 - x1).toFixed(1), height: Math.max(4, base - 2),
                fill
            }));
        }

        const drawPin = (hz, tag, color) => {
            if (hz == null || hz < this.fromHz || hz > this.toHz) return;
            const x = this._freqToX(hz);
            mg.appendChild(svgEl("line", {
                x1: x.toFixed(1), y1: 3, x2: x.toFixed(1), y2: base,
                stroke: color, "stroke-width": "1.5", "stroke-dasharray": "2,2"
            }));
            mg.appendChild(svgEl("circle", {
                cx: x.toFixed(1), cy: 8, r: "3.2", fill: color
            }));
            mg.appendChild(svgEl("text", {
                x: (x + 5).toFixed(1), y: 11,
                "font-size": "9", "font-weight": "700", "font-family": "inherit",
                fill: color
            }, tag));
        };

        drawPin(sHz, "W", "#60a5fa");
        drawPin(cHz, "E", state.draftBand && state.draftBand.gain > 0 ? "#4ade80" : "#f87171");
        drawPin(eHz, "R", "#60a5fa");

        // Live playhead needle
        const nx = this._freqToX(state.freq).toFixed(1);
        const needleColor = state.isPlaying ? "#f59e0b" : "var(--font-color-primary)";
        ng.appendChild(svgEl("line", {
            x1: nx, y1: 2, x2: nx, y2: base + 2,
            stroke: needleColor, "stroke-width": state.isPlaying ? "2" : "1.5"
        }));
        ng.appendChild(svgEl("polygon", {
            points: `${Number(nx) - 4},1 ${Number(nx) + 4},1 ${nx},7`,
            fill: needleColor
        }));
    }

    render(state) {
        this._lastState = state;
        const rangeChanged = (
            this.fromHz !== state.fromHz ||
            this.toHz !== state.toHz ||
            this.rangeId !== state.rangeId
        );
        this.fromHz = state.fromHz;
        this.toHz = state.toHz;
        this.rangeId = state.rangeId;
        if (this.w === 0) {
            this._measure();
        } else if (rangeChanged) {
            this._drawGrid();
        }
        this._drawDynamic(state);
    }

    _onDown(e) {
        if (e.button != null && e.button !== 0) return;
        e.preventDefault();
        this.pointerId = e.pointerId;
        try { this.svg.setPointerCapture(e.pointerId); } catch (_) {}
        const hz = this._xToFreq(e.clientX);
        this.onFreq(hz);
        this.onEngage();
    }

    _onMove(e) {
        if (this.pointerId === null || e.pointerId !== this.pointerId) return;
        this.onFreq(this._xToFreq(e.clientX));
    }

    _onUp(e) {
        if (this.pointerId === null || e.pointerId !== this.pointerId) return;
        this.pointerId = null;
        try { this.svg.releasePointerCapture(e.pointerId); } catch (_) {}
    }
}
