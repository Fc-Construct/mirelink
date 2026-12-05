/* ============================================================================
   MIRElink Standalone Graph Annotate Component
   Excalidraw-style Rough.js vector markup layer + floating draggable bar.
   Annotations persist in session memory across headphone switches and export
   automatically at 4K via export4k.js (while UI handles stay hidden).
   ============================================================================ */

(function () {
    "use strict";

    const SVG_NS = "http://www.w3.org/2000/svg";
    const MAX_HISTORY = 60;
    const DEFAULT_NOTE_POS = { x: 778, y: 396 }; // Bottom-right inside plot area (x: 36..786, y: 8..408)
    const FONT_STACK = "'Open Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    const HAND_FONT = "'Shantell Sans', 'Segoe Print', 'Chalkboard SE', cursive, sans-serif";

    const COLORS = [
        { id: "red", value: "#ef4444", label: "Red" },
        { id: "amber", value: "#f59e0b", label: "Amber" },
        { id: "cyan", value: "#06b6d4", label: "Cyan" },
        { id: "green", value: "#22c55e", label: "Green" },
        { id: "ink", value: "ink", label: "Ink (White / Black)" }
    ];

    const WEIGHTS = [
        { id: "thin", stroke: 1.6, fontSize: 12, dot: 4, label: "Thin" },
        { id: "med", stroke: 2.4, fontSize: 14, dot: 6, label: "Medium" },
        { id: "bold", stroke: 3.6, fontSize: 17, dot: 8, label: "Bold" }
    ];

    const TOOLS = [
        {
            id: "select",
            label: "Select / Move (V)",
            svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2.5l8.8 5.2-3.8 1.2-1.8 3.6-3.2-10z"/></svg>'
        },
        {
            id: "pen",
            label: "Freehand pen (P)",
            svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11.3 2.7l2 2-7.5 7.5-2.8.8.8-2.8 7.5-7.5z"/></svg>'
        },
        {
            id: "arrow",
            label: "Arrow (A)",
            svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13L12.5 3.5"/><path d="M6.8 3.5h5.7v5.7"/></svg>'
        },
        {
            id: "ellipse",
            label: "Oval / Circle (O, Shift for circle)",
            svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="8" cy="8" rx="5.5" ry="4"/></svg>'
        },
        {
            id: "rect",
            label: "Highlight box (B)",
            svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="2.5" y="3.5" width="11" height="9" rx="1.2" fill="currentColor" fill-opacity="0.16"/></svg>'
        },
        {
            id: "text",
            label: "Text label (T)",
            svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3.5h10M8 3.5v9.5M5.8 13h4.4"/></svg>'
        }
    ];

    const ICONS = {
        grip: '<svg viewBox="0 0 10 16" fill="currentColor"><circle cx="3" cy="4" r="1.1"/><circle cx="7" cy="4" r="1.1"/><circle cx="3" cy="8" r="1.1"/><circle cx="7" cy="8" r="1.1"/><circle cx="3" cy="12" r="1.1"/><circle cx="7" cy="12" r="1.1"/></svg>',
        undo: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5H10a3.5 3.5 0 1 1 0 7H7.5"/><path d="M6.5 4L4 6.5 6.5 9"/></svg>',
        redo: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 6.5H6a3.5 3.5 0 1 0 0 7h2.5"/><path d="M9.5 4L12 6.5 9.5 9"/></svg>',
        eyeOn: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z"/><circle cx="8" cy="8" r="1.8"/></svg>',
        eyeOff: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2l12 12"/><path d="M6.6 4.2A6.5 6.5 0 0 1 8 4c4.1 0 6.5 4 6.5 4a11 11 0 0 1-2.2 2.5"/><path d="M9.5 11.8A6.5 6.5 0 0 1 8 12c-4.1 0-6.5-4-6.5-4a11 11 0 0 1 2.4-2.6"/></svg>',
        clear: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.8 4.5h10.4"/><path d="M6 4.5V3.2c0-.4.3-.7.7-.7h2.6c.4 0 .7.3.7.7v1.3"/><path d="M4.2 4.5l.6 8.3c0 .4.4.7.8.7h4.8c.4 0 .8-.3.8-.7l.6-8.3"/></svg>',
        close: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>'
    };

    const state = {
        isOpen: false,
        tool: "pen",
        color: "#ef4444",
        weightId: "med",
        hidden: false,
        items: [],
        selectedId: null,
        annotatedModel: "",
        showAutoNote: false, // Off by default; user clicks "Annotated for X" to stamp on graph
        notePos: { x: DEFAULT_NOTE_POS.x, y: DEFAULT_NOTE_POS.y },
        undoStack: [],
        redoStack: [],
        barPos: null,
        userMovedBar: false,
        nextId: 1
    };

    let svgEl = null;
    let roughSvg = null;
    let artLayer = null;
    let uiLayer = null;
    let captureRect = null;
    let handlesGroup = null;
    let previewGroup = null;
    let triggerBtn = null;
    let barEl = null;
    let contextBarEl = null;
    let noteToggleBtn = null;
    let noteToggleCheckEl = null;
    let noteToggleLabelEl = null;
    let updateModelBtn = null;
    let eyeBtn = null;
    let undoBtn = null;
    let redoBtn = null;
    let clearBtn = null;
    let activeTextEditor = null;
    let dragAction = null;
    let mounted = false;

    function svgCreate(tag, attrs) {
        const el = document.createElementNS(SVG_NS, tag);
        if (attrs) {
            Object.keys(attrs).forEach(k => {
                if (attrs[k] !== undefined && attrs[k] !== null) {
                    el.setAttribute(k, String(attrs[k]));
                }
            });
        }
        return el;
    }

    function nextSeed() {
        if (typeof window.rough !== "undefined" && typeof window.rough.newSeed === "function") {
            return window.rough.newSeed();
        }
        return Math.floor(Math.random() * 2147483647) + 1;
    }

    function getRoughSvg() {
        if (!roughSvg && svgEl && typeof window.rough !== "undefined" && typeof window.rough.svg === "function") {
            roughSvg = window.rough.svg(svgEl);
        }
        return roughSvg;
    }

    function hexToRgba(hex, alpha) {
        if (!hex || hex[0] !== "#") return hex;
        const clean = hex.slice(1);
        const full = clean.length === 3
            ? clean.split("").map(c => c + c).join("")
            : clean;
        const num = parseInt(full, 16);
        if (Number.isNaN(num)) return hex;
        const r = (num >> 16) & 255;
        const g = (num >> 8) & 255;
        const b = num & 255;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function isDarkTheme() {
        return document.body.classList.contains("theme-dark") ||
            document.body.classList.contains("theme-contrast");
    }

    function resolveColor(c) {
        if (c === "ink") {
            return isDarkTheme() ? "#f4f4f5" : "#18181b";
        }
        return c || "#ef4444";
    }

    function getWeightPreset(id) {
        return WEIGHTS.find(w => w.id === id) || WEIGHTS[1];
    }

    function getCurrentModelName() {
        if (typeof window.getAutoGraphTitle === "function") {
            const auto = (window.getAutoGraphTitle() || "").trim();
            if (auto) return auto;
        }
        const titleEl = document.getElementById("graph-title-input");
        if (titleEl) {
            const txt = titleEl.textContent.replace(/\u00A0/g, " ").trim();
            if (txt) return txt;
        }
        return "";
    }

    function isTypingTarget(el) {
        if (!el) return false;
        const tag = el.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
        if (el.isContentEditable) return true;
        return false;
    }

    function getSvgViewBox() {
        if (svgEl && svgEl.viewBox && svgEl.viewBox.baseVal && svgEl.viewBox.baseVal.width) {
            return {
                x: svgEl.viewBox.baseVal.x,
                y: svgEl.viewBox.baseVal.y,
                w: svgEl.viewBox.baseVal.width,
                h: svgEl.viewBox.baseVal.height
            };
        }
        return { x: 0, y: 0, w: 800, h: 434 };
    }

    function clientToSvg(clientX, clientY) {
        if (!svgEl) return { x: 0, y: 0 };
        const ctm = svgEl.getScreenCTM();
        if (!ctm) return { x: 0, y: 0 };
        const pt = svgEl.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const res = pt.matrixTransform(ctm.inverse());
        const vb = getSvgViewBox();
        return {
            x: Math.max(vb.x, Math.min(vb.x + vb.w, res.x)),
            y: Math.max(vb.y, Math.min(vb.y + vb.h, res.y))
        };
    }

    function svgToClient(x, y) {
        if (!svgEl) return { x: 0, y: 0, scale: 1 };
        const ctm = svgEl.getScreenCTM();
        if (!ctm) return { x: 0, y: 0, scale: 1 };
        const pt = svgEl.createSVGPoint();
        pt.x = x;
        pt.y = y;
        const res = pt.matrixTransform(ctm);
        return { x: res.x, y: res.y, scale: ctm.a || 1 };
    }

    /* ========================================================================
       Undo / Redo History (strictly scoped to annotation edits & clear/delete)
       ======================================================================== */

    function cloneItemsSnapshot() {
        return JSON.stringify({
            items: state.items,
            annotatedModel: state.annotatedModel
        });
    }

    function pushHistory() {
        state.undoStack.push(cloneItemsSnapshot());
        if (state.undoStack.length > MAX_HISTORY) {
            state.undoStack.shift();
        }
        state.redoStack.length = 0;
        syncToolbarUI();
    }

    function applySnapshot(raw) {
        if (!raw) return;
        const snap = JSON.parse(raw);
        state.items = snap.items || [];
        state.annotatedModel = snap.annotatedModel || "";
        if (state.selectedId && state.selectedId !== "__auto_note__" && !state.items.some(i => i.id === state.selectedId)) {
            state.selectedId = null;
        }
        if (state.items.length === 0) {
            state.selectedId = null;
        }
        renderAll();
        syncToolbarUI();
    }

    function undo() {
        if (!state.undoStack.length) return;
        commitTextEditorIfOpen(true);
        state.redoStack.push(cloneItemsSnapshot());
        const prev = state.undoStack.pop();
        applySnapshot(prev);
    }

    function redo() {
        if (!state.redoStack.length) return;
        commitTextEditorIfOpen(true);
        state.undoStack.push(cloneItemsSnapshot());
        const next = state.redoStack.pop();
        applySnapshot(next);
    }

    function captureModelIfNeeded() {
        if (!state.annotatedModel) {
            const current = getCurrentModelName();
            if (current) {
                state.annotatedModel = current;
            }
        }
    }

    function ensureLayers() {
        if (!svgEl) return;
        if (!artLayer || !artLayer.parentNode) {
            artLayer = svgCreate("g", { class: "annotate-layer" });
            svgEl.appendChild(artLayer);
        }
        if (!uiLayer || !uiLayer.parentNode) {
            uiLayer = svgCreate("g", { class: "annotate-ui-layer" });
            const vb = getSvgViewBox();
            captureRect = svgCreate("rect", {
                class: "annotate-capture-rect",
                x: vb.x,
                y: vb.y,
                width: vb.w,
                height: vb.h,
                fill: "transparent",
                "pointer-events": "none"
            });
            previewGroup = svgCreate("g", { class: "annotate-preview-group", "pointer-events": "none" });
            handlesGroup = svgCreate("g", { class: "annotate-handles-group" });
            uiLayer.appendChild(captureRect);
            uiLayer.appendChild(previewGroup);
            uiLayer.appendChild(handlesGroup);
            svgEl.appendChild(uiLayer);

            captureRect.addEventListener("pointerdown", onCanvasPointerDown);
            captureRect.addEventListener("pointermove", onCanvasPointerHover);
        }
    }

    function ensureLayersOnTop() {
        if (!svgEl || !artLayer || !uiLayer) return;
        if (svgEl.lastChild !== uiLayer) {
            svgEl.appendChild(artLayer);
            svgEl.appendChild(uiLayer);
        }
    }

    /* ========================================================================
       Rough.js (Excalidraw-style) Vector Rendering (100% 4K export safe)
       ======================================================================== */

    function roundCapsOnRoughNode(node) {
        if (!node) return node;
        node.querySelectorAll("path").forEach(p => {
            p.setAttribute("stroke-linecap", "round");
            p.setAttribute("stroke-linejoin", "round");
        });
        return node;
    }

    function buildSmoothPathD(points) {
        if (!points || points.length === 0) return "";
        if (points.length === 1) {
            const p = points[0];
            return `M ${p[0].toFixed(1)} ${p[1].toFixed(1)} L ${(p[0] + 0.1).toFixed(1)} ${p[1].toFixed(1)}`;
        }
        if (points.length === 2) {
            return `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)} L ${points[1][0].toFixed(1)} ${points[1][1].toFixed(1)}`;
        }
        let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
        for (let i = 1; i < points.length - 1; i++) {
            const mx = (points[i][0] + points[i + 1][0]) / 2;
            const my = (points[i][1] + points[i + 1][1]) / 2;
            d += ` Q ${points[i][0].toFixed(1)} ${points[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
        }
        const last = points[points.length - 1];
        d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
        return d;
    }

    function renderItemNode(item) {
        const g = svgCreate("g", {
            class: "annotate-item",
            "data-id": item.id
        });
        const color = resolveColor(item.color);
        const sw = item.strokeWidth || 2.4;
        const seed = item.seed || 1;
        const rc = getRoughSvg();

        if (item.type === "arrow") {
            const dx = item.x2 - item.x1;
            const dy = item.y2 - item.y1;
            const len = Math.hypot(dx, dy);
            const angle = Math.atan2(dy, dx);
            const wingLen = Math.min(Math.max(12, sw * 5.2), Math.max(7, len * 0.55));
            const spread = 0.46; // ~26.5 deg Excalidraw open chevron
            const wx1 = item.x2 - Math.cos(angle - spread) * wingLen;
            const wy1 = item.y2 - Math.sin(angle - spread) * wingLen;
            const wx2 = item.x2 - Math.cos(angle + spread) * wingLen;
            const wy2 = item.y2 - Math.sin(angle + spread) * wingLen;

            if (rc) {
                const shaft = rc.line(item.x1, item.y1, item.x2, item.y2, {
                    stroke: color,
                    strokeWidth: sw,
                    roughness: 1.25,
                    bowing: 1.5,
                    seed: seed
                });
                const wingA = rc.line(item.x2, item.y2, wx1, wy1, {
                    stroke: color,
                    strokeWidth: sw,
                    roughness: 0.9,
                    bowing: 0.7,
                    seed: seed + 1
                });
                const wingB = rc.line(item.x2, item.y2, wx2, wy2, {
                    stroke: color,
                    strokeWidth: sw,
                    roughness: 0.9,
                    bowing: 0.7,
                    seed: seed + 2
                });
                g.appendChild(roundCapsOnRoughNode(shaft));
                g.appendChild(roundCapsOnRoughNode(wingA));
                g.appendChild(roundCapsOnRoughNode(wingB));
            } else {
                // Vector <path> fallback (never <line> so global svg line CSS cannot hijack stroke)
                const d = `M ${item.x1.toFixed(1)} ${item.y1.toFixed(1)} L ${item.x2.toFixed(1)} ${item.y2.toFixed(1)} ` +
                    `M ${wx1.toFixed(1)} ${wy1.toFixed(1)} L ${item.x2.toFixed(1)} ${item.y2.toFixed(1)} L ${wx2.toFixed(1)} ${wy2.toFixed(1)}`;
                g.appendChild(svgCreate("path", {
                    d: d,
                    fill: "none",
                    stroke: color,
                    "stroke-width": sw,
                    "stroke-linecap": "round",
                    "stroke-linejoin": "round"
                }));
            }
        } else if (item.type === "pen") {
            g.appendChild(svgCreate("path", {
                d: buildSmoothPathD(item.points),
                fill: "none",
                stroke: color,
                "stroke-width": sw,
                "stroke-linecap": "round",
                "stroke-linejoin": "round"
            }));
        } else if (item.type === "ellipse") {
            const w = Math.max(2, item.rx * 2);
            const h = Math.max(2, item.ry * 2);
            if (rc) {
                const oval = rc.ellipse(item.cx, item.cy, w, h, {
                    stroke: color,
                    strokeWidth: sw,
                    roughness: 1.4,
                    bowing: 1.25,
                    seed: seed
                });
                g.appendChild(roundCapsOnRoughNode(oval));
            } else {
                g.appendChild(svgCreate("ellipse", {
                    cx: item.cx.toFixed(1),
                    cy: item.cy.toFixed(1),
                    rx: Math.max(1, item.rx).toFixed(1),
                    ry: Math.max(1, item.ry).toFixed(1),
                    fill: "none",
                    stroke: color,
                    "stroke-width": sw
                }));
            }
        } else if (item.type === "rect") {
            const w = Math.max(2, item.w);
            const h = Math.max(2, item.h);
            g.appendChild(svgCreate("rect", {
                x: item.x.toFixed(1),
                y: item.y.toFixed(1),
                width: w.toFixed(1),
                height: h.toFixed(1),
                rx: "4",
                fill: color,
                "fill-opacity": "0.07",
                stroke: color,
                "stroke-width": sw
            }));
        } else if (item.type === "text") {
            const lines = String(item.text || "").split("\n");
            const fs = item.fontSize || 14;
            const lineH = fs * 1.25;
            const bgFill = isDarkTheme() ? "#111318" : "#ffffff";

            const bgRect = svgCreate("rect", {
                class: "annotate-text-bg",
                x: item.x,
                y: item.y,
                width: 10,
                height: 10,
                rx: "3",
                fill: bgFill,
                "fill-opacity": "0.78"
            });
            const textEl = svgCreate("text", {
                x: item.x.toFixed(1),
                y: (item.y + fs).toFixed(1),
                fill: color,
                "font-family": HAND_FONT,
                "font-size": fs,
                "font-weight": "500"
            });
            // Inline style beats global `svg text { fill: ...; font-family: ... }` in style-alt.css
            textEl.style.fill = color;
            textEl.style.fontFamily = HAND_FONT;
            lines.forEach((line, idx) => {
                const tspan = svgCreate("tspan", {
                    x: item.x.toFixed(1),
                    dy: idx === 0 ? "0" : lineH.toFixed(1)
                });
                tspan.textContent = line || " ";
                textEl.appendChild(tspan);
            });
            g.appendChild(bgRect);
            g.appendChild(textEl);
        }

        return g;
    }

    function fitTextBackdrops(container) {
        const textGroups = container.querySelectorAll("g.annotate-item, g.annotate-auto-note");
        textGroups.forEach(g => {
            const bg = g.querySelector("rect.annotate-text-bg, rect.annotate-note-bg");
            const txt = g.querySelector("text");
            if (!bg || !txt) return;
            try {
                const bb = txt.getBBox();
                if (bb && bb.width > 0 && bb.height > 0) {
                    const isNote = bg.classList.contains("annotate-note-bg");
                    const padX = isNote ? 6 : 5;
                    const padY = isNote ? 3 : 2.5;
                    bg.setAttribute("x", (bb.x - padX).toFixed(1));
                    bg.setAttribute("y", (bb.y - padY).toFixed(1));
                    bg.setAttribute("width", (bb.width + padX * 2).toFixed(1));
                    bg.setAttribute("height", (bb.height + padY * 2).toFixed(1));
                }
            } catch (_e) {
                // getBBox can fail if SVG is temporarily hidden
            }
        });
    }

    function renderAutoNote() {
        if (!state.items.length || !state.annotatedModel || !state.showAutoNote) return null;
        const dark = isDarkTheme();
        const g = svgCreate("g", {
            class: "annotate-auto-note",
            "data-id": "__auto_note__"
        });
        const bg = svgCreate("rect", {
            class: "annotate-note-bg",
            x: state.notePos.x - 100,
            y: state.notePos.y - 12,
            width: 100,
            height: 16,
            rx: "3",
            fill: dark ? "#111318" : "#ffffff",
            "fill-opacity": "0.82",
            stroke: dark ? "#ffffff" : "#18181b",
            "stroke-opacity": "0.14",
            "stroke-width": "0.75"
        });
        const noteColor = dark ? "#d4d4d8" : "#3f3f46";
        const txt = svgCreate("text", {
            x: state.notePos.x.toFixed(1),
            y: state.notePos.y.toFixed(1),
            "text-anchor": "end",
            fill: noteColor,
            "font-family": FONT_STACK,
            "font-size": "10",
            "font-weight": "600"
        });
        txt.style.fill = noteColor;
        txt.style.fontFamily = FONT_STACK;
        txt.textContent = "Annotated for: " + state.annotatedModel;
        g.appendChild(bg);
        g.appendChild(txt);
        return g;
    }

    function getItemBBox(item) {
        if (item.type === "arrow") {
            const minX = Math.min(item.x1, item.x2);
            const maxX = Math.max(item.x1, item.x2);
            const minY = Math.min(item.y1, item.y2);
            const maxY = Math.max(item.y1, item.y2);
            return { x: minX, y: minY, w: Math.max(8, maxX - minX), h: Math.max(8, maxY - minY) };
        }
        if (item.type === "pen") {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            item.points.forEach(p => {
                if (p[0] < minX) minX = p[0];
                if (p[1] < minY) minY = p[1];
                if (p[0] > maxX) maxX = p[0];
                if (p[1] > maxY) maxY = p[1];
            });
            return { x: minX, y: minY, w: Math.max(8, maxX - minX), h: Math.max(8, maxY - minY) };
        }
        if (item.type === "ellipse") {
            return { x: item.cx - item.rx, y: item.cy - item.ry, w: item.rx * 2, h: item.ry * 2 };
        }
        if (item.type === "rect") {
            return { x: item.x, y: item.y, w: item.w, h: item.h };
        }
        if (item.type === "text") {
            const node = artLayer && artLayer.querySelector(`g[data-id="${item.id}"]`);
            if (node) {
                try {
                    const bb = node.getBBox();
                    if (bb && bb.width > 0) return { x: bb.x, y: bb.y, w: bb.width, h: bb.height };
                } catch (_e) { /* fallback below */ }
            }
            const fs = item.fontSize || 14;
            return { x: item.x, y: item.y, w: Math.max(30, String(item.text || "").length * fs * 0.55), h: fs * 1.4 };
        }
        return { x: 0, y: 0, w: 0, h: 0 };
    }

    function renderSelectionHandles() {
        if (!handlesGroup) return;
        handlesGroup.innerHTML = "";
        if (!state.isOpen || state.hidden || !state.selectedId) return;

        const accent = isDarkTheme() ? "#60a5fa" : "#2563eb";
        const handleFill = isDarkTheme() ? "#111318" : "#ffffff";

        if (state.selectedId === "__auto_note__") {
            const noteNode = artLayer && artLayer.querySelector("g.annotate-auto-note");
            if (!noteNode) return;
            try {
                const bb = noteNode.getBBox();
                handlesGroup.appendChild(svgCreate("rect", {
                    class: "annotate-sel-box",
                    x: (bb.x - 3).toFixed(1),
                    y: (bb.y - 3).toFixed(1),
                    width: (bb.width + 6).toFixed(1),
                    height: (bb.height + 6).toFixed(1),
                    fill: "none",
                    stroke: accent,
                    "stroke-width": "1.1",
                    "stroke-dasharray": "4 3",
                    rx: "3",
                    "pointer-events": "none"
                }));
            } catch (_e) { /* ignore */ }
            return;
        }

        const item = state.items.find(i => i.id === state.selectedId);
        if (!item) return;

        if (item.type === "arrow") {
            const pts = [
                { role: "start", x: item.x1, y: item.y1 },
                { role: "end", x: item.x2, y: item.y2 }
            ];
            pts.forEach(pt => {
                const h = svgCreate("circle", {
                    class: "annotate-handle",
                    cx: pt.x.toFixed(1),
                    cy: pt.y.toFixed(1),
                    r: "5.5",
                    fill: handleFill,
                    stroke: accent,
                    "stroke-width": "1.8",
                    "data-handle": pt.role
                });
                h.addEventListener("pointerdown", e => startHandleDrag(e, item, pt.role));
                handlesGroup.appendChild(h);
            });
            return;
        }

        const bb = getItemBBox(item);
        const pad = 4;
        handlesGroup.appendChild(svgCreate("rect", {
            class: "annotate-sel-box",
            x: (bb.x - pad).toFixed(1),
            y: (bb.y - pad).toFixed(1),
            width: (bb.w + pad * 2).toFixed(1),
            height: (bb.h + pad * 2).toFixed(1),
            fill: "none",
            stroke: accent,
            "stroke-width": "1.1",
            "stroke-dasharray": "4 3",
            rx: "3",
            "pointer-events": "none"
        }));

        if (item.type === "rect" || item.type === "ellipse" || item.type === "text") {
            const corners = [
                { role: "nw", x: bb.x, y: bb.y },
                { role: "ne", x: bb.x + bb.w, y: bb.y },
                { role: "se", x: bb.x + bb.w, y: bb.y + bb.h },
                { role: "sw", x: bb.x, y: bb.y + bb.h }
            ];
            corners.forEach(c => {
                const h = svgCreate("rect", {
                    class: "annotate-handle annotate-handle-" + c.role,
                    x: (c.x - 4.5).toFixed(1),
                    y: (c.y - 4.5).toFixed(1),
                    width: "9",
                    height: "9",
                    rx: "1.5",
                    fill: handleFill,
                    stroke: accent,
                    "stroke-width": "1.6",
                    "data-handle": c.role
                });
                h.addEventListener("pointerdown", e => startHandleDrag(e, item, c.role));
                handlesGroup.appendChild(h);
            });
        }
    }

    function renderAll() {
        ensureLayers();
        if (!artLayer) return;

        artLayer.innerHTML = "";
        artLayer.setAttribute("display", state.hidden ? "none" : "inline");
        artLayer.setAttribute("pointer-events", "none");

        state.items.forEach(item => {
            artLayer.appendChild(renderItemNode(item));
        });

        const autoNote = renderAutoNote();
        if (autoNote) {
            artLayer.appendChild(autoNote);
        }

        if (!state.hidden) {
            fitTextBackdrops(artLayer);
        }

        renderSelectionHandles();
        syncTriggerButtonState();
    }

    /* ========================================================================
       Hit-Testing for Select Mode (generous hit tolerance on thin strokes)
       ======================================================================== */

    function distToSegment(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq === 0) return Math.hypot(px - x1, py - y1);
        let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    function hitTest(pt) {
        if (state.hidden) return null;

        // Check auto-note first (topmost)
        if (state.items.length && state.annotatedModel && state.showAutoNote && artLayer) {
            const noteNode = artLayer.querySelector("g.annotate-auto-note");
            if (noteNode) {
                try {
                    const bb = noteNode.getBBox();
                    if (pt.x >= bb.x - 4 && pt.x <= bb.x + bb.width + 4 &&
                        pt.y >= bb.y - 4 && pt.y <= bb.y + bb.height + 4) {
                        return { id: "__auto_note__", isNote: true };
                    }
                } catch (_e) { /* ignore */ }
            }
        }

        // Check items top-down (reverse order)
        for (let i = state.items.length - 1; i >= 0; i--) {
            const item = state.items[i];
            const tol = Math.max(10, (item.strokeWidth || 2.4) + 7);

            if (item.type === "arrow") {
                if (distToSegment(pt.x, pt.y, item.x1, item.y1, item.x2, item.y2) <= tol) {
                    return item;
                }
            } else if (item.type === "pen") {
                for (let j = 0; j < item.points.length - 1; j++) {
                    const p1 = item.points[j];
                    const p2 = item.points[j + 1];
                    if (distToSegment(pt.x, pt.y, p1[0], p1[1], p2[0], p2[1]) <= tol) {
                        return item;
                    }
                }
                if (item.points.length === 1 && Math.hypot(pt.x - item.points[0][0], pt.y - item.points[0][1]) <= tol) {
                    return item;
                }
            } else if (item.type === "ellipse") {
                const rx = Math.max(1, item.rx);
                const ry = Math.max(1, item.ry);
                const nx = (pt.x - item.cx) / rx;
                const ny = (pt.y - item.cy) / ry;
                const d = Math.hypot(nx, ny);
                const tolNorm = tol / Math.min(rx, ry);
                if (d <= 1 + Math.min(0.45, tolNorm)) {
                    return item;
                }
            } else if (item.type === "rect") {
                if (pt.x >= item.x - 6 && pt.x <= item.x + item.w + 6 &&
                    pt.y >= item.y - 6 && pt.y <= item.y + item.h + 6) {
                    return item;
                }
            } else if (item.type === "text") {
                const bb = getItemBBox(item);
                if (pt.x >= bb.x - 5 && pt.x <= bb.x + bb.w + 5 &&
                    pt.y >= bb.y - 5 && pt.y <= bb.y + bb.h + 5) {
                    return item;
                }
            }
        }
        return null;
    }

    /* ========================================================================
       Canvas Pointer Handlers (Draw, Move, Resize, Inline Text)
       ======================================================================== */

    let lastTapTime = 0;
    let lastTapId = null;

    function onCanvasPointerHover(e) {
        if (!captureRect) return;
        if (!state.isOpen || state.tool !== "select" || dragAction) {
            captureRect.style.cursor = "";
            return;
        }
        const pt = clientToSvg(e.clientX, e.clientY);
        captureRect.style.cursor = hitTest(pt) ? "move" : "default";
    }

    function onCanvasPointerDown(e) {
        if (!state.isOpen || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        if (activeTextEditor) {
            commitTextEditorIfOpen(true);
            return;
        }

        const pt = clientToSvg(e.clientX, e.clientY);

        if (state.tool === "text") {
            const hit = hitTest(pt);
            if (hit && hit.type === "text") {
                state.selectedId = hit.id;
                renderSelectionHandles();
                openTextEditor(hit);
                return;
            }
            openTextEditor(null, pt);
            return;
        }

        if (state.tool === "select") {
            const hit = hitTest(pt);
            if (!hit) {
                state.selectedId = null;
                lastTapTime = 0;
                lastTapId = null;
                renderSelectionHandles();
                syncToolbarUI();
                return;
            }

            state.selectedId = hit.id;
            renderSelectionHandles();
            syncToolbarUI();

            dragAction = {
                kind: hit.isNote ? "move-note" : "move-item",
                item: hit.isNote ? null : hit,
                startPt: pt,
                origNote: hit.isNote ? { x: state.notePos.x, y: state.notePos.y } : null,
                origItem: hit.isNote ? null : JSON.parse(JSON.stringify(hit)),
                startSnap: hit.isNote ? null : cloneItemsSnapshot(),
                moved: false
            };

            bindPointerMoveUp();
            return;
        }

        // Drawing tools: pen, arrow, ellipse, rect
        if (state.hidden) {
            state.hidden = false;
            renderAll();
            syncToolbarUI();
        }

        state.selectedId = null;
        renderSelectionHandles();

        const wp = getWeightPreset(state.weightId);
        const seed = nextSeed();
        let draft = null;
        if (state.tool === "arrow") {
            draft = {
                id: "ann-" + (state.nextId++),
                type: "arrow",
                x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y,
                color: state.color,
                strokeWidth: wp.stroke,
                seed: seed
            };
        } else if (state.tool === "pen") {
            draft = {
                id: "ann-" + (state.nextId++),
                type: "pen",
                points: [[pt.x, pt.y]],
                color: state.color,
                strokeWidth: wp.stroke,
                seed: seed
            };
        } else if (state.tool === "ellipse") {
            draft = {
                id: "ann-" + (state.nextId++),
                type: "ellipse",
                cx: pt.x, cy: pt.y, rx: 0, ry: 0,
                color: state.color,
                strokeWidth: wp.stroke,
                seed: seed
            };
        } else if (state.tool === "rect") {
            draft = {
                id: "ann-" + (state.nextId++),
                type: "rect",
                x: pt.x, y: pt.y, w: 0, h: 0,
                color: state.color,
                strokeWidth: wp.stroke,
                seed: seed
            };
        }

        if (!draft) return;

        dragAction = {
            kind: "draw",
            startPt: pt,
            draft: draft
        };

        renderPreview(draft);
        bindPointerMoveUp();
    }

    function startHandleDrag(e, item, role) {
        if (!state.isOpen || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        const pt = clientToSvg(e.clientX, e.clientY);
        dragAction = {
            kind: "handle",
            item: item,
            role: role,
            startPt: pt,
            origItem: JSON.parse(JSON.stringify(item)),
            origBBox: item.type === "text" ? getItemBBox(item) : null,
            startSnap: cloneItemsSnapshot(),
            moved: false
        };

        bindPointerMoveUp();
    }

    function bindPointerMoveUp() {
        window.addEventListener("pointermove", onCanvasPointerMove, true);
        window.addEventListener("pointerup", onCanvasPointerUp, true);
        window.addEventListener("pointercancel", onCanvasPointerUp, true);
    }

    function renderPreview(draft) {
        if (!previewGroup) return;
        previewGroup.innerHTML = "";
        if (!draft) return;
        previewGroup.appendChild(renderItemNode(draft));
    }

    function updateDraftToPoint(d, s, pt, shiftKey) {
        if (d.type === "arrow") {
            d.x2 = pt.x;
            d.y2 = pt.y;
        } else if (d.type === "pen") {
            const last = d.points[d.points.length - 1];
            if (Math.hypot(pt.x - last[0], pt.y - last[1]) >= 2.0) {
                d.points.push([pt.x, pt.y]);
            }
        } else if (d.type === "ellipse") {
            let dx = pt.x - s.x;
            let dy = pt.y - s.y;
            if (shiftKey) {
                const m = Math.max(Math.abs(dx), Math.abs(dy));
                dx = dx < 0 ? -m : m;
                dy = dy < 0 ? -m : m;
            }
            d.cx = s.x + dx / 2;
            d.cy = s.y + dy / 2;
            d.rx = Math.abs(dx) / 2;
            d.ry = Math.abs(dy) / 2;
        } else if (d.type === "rect") {
            let dx = pt.x - s.x;
            let dy = pt.y - s.y;
            if (shiftKey) {
                const m = Math.max(Math.abs(dx), Math.abs(dy));
                dx = dx < 0 ? -m : m;
                dy = dy < 0 ? -m : m;
            }
            d.x = dx < 0 ? s.x + dx : s.x;
            d.y = dy < 0 ? s.y + dy : s.y;
            d.w = Math.abs(dx);
            d.h = Math.abs(dy);
        }
    }

    function onCanvasPointerMove(e) {
        if (!dragAction) return;
        const pt = clientToSvg(e.clientX, e.clientY);

        if (dragAction.kind === "draw") {
            updateDraftToPoint(dragAction.draft, dragAction.startPt, pt, e.shiftKey);
            renderPreview(dragAction.draft);
            return;
        }

        const dx = pt.x - dragAction.startPt.x;
        const dy = pt.y - dragAction.startPt.y;
        if (Math.hypot(dx, dy) > 1.0) {
            dragAction.moved = true;
        }

        if (dragAction.kind === "move-note") {
            const vb = getSvgViewBox();
            state.notePos.x = Math.max(vb.x + 60, Math.min(vb.x + vb.w - 6, dragAction.origNote.x + dx));
            state.notePos.y = Math.max(vb.y + 16, Math.min(vb.y + vb.h - 6, dragAction.origNote.y + dy));
            renderAll();
            return;
        }

        if (dragAction.kind === "move-item") {
            const item = dragAction.item;
            const orig = dragAction.origItem;
            if (item.type === "arrow") {
                item.x1 = orig.x1 + dx;
                item.y1 = orig.y1 + dy;
                item.x2 = orig.x2 + dx;
                item.y2 = orig.y2 + dy;
            } else if (item.type === "pen") {
                item.points = orig.points.map(p => [p[0] + dx, p[1] + dy]);
            } else if (item.type === "ellipse") {
                item.cx = orig.cx + dx;
                item.cy = orig.cy + dy;
            } else if (item.type === "rect" || item.type === "text") {
                item.x = orig.x + dx;
                item.y = orig.y + dy;
            }
            renderAll();
            return;
        }

        if (dragAction.kind === "handle") {
            const item = dragAction.item;
            const orig = dragAction.origItem;
            const role = dragAction.role;

            if (item.type === "arrow") {
                if (role === "start") {
                    item.x1 = pt.x;
                    item.y1 = pt.y;
                } else {
                    item.x2 = pt.x;
                    item.y2 = pt.y;
                }
            } else if (item.type === "rect") {
                let left = orig.x;
                let right = orig.x + orig.w;
                let top = orig.y;
                let bottom = orig.y + orig.h;
                if (role.includes("w")) left = pt.x;
                if (role.includes("e")) right = pt.x;
                if (role.includes("n")) top = pt.y;
                if (role.includes("s")) bottom = pt.y;
                item.x = Math.min(left, right);
                item.y = Math.min(top, bottom);
                item.w = Math.max(4, Math.abs(right - left));
                item.h = Math.max(4, Math.abs(bottom - top));
            } else if (item.type === "ellipse") {
                let left = orig.cx - orig.rx;
                let right = orig.cx + orig.rx;
                let top = orig.cy - orig.ry;
                let bottom = orig.cy + orig.ry;
                if (role.includes("w")) left = pt.x;
                if (role.includes("e")) right = pt.x;
                if (role.includes("n")) top = pt.y;
                if (role.includes("s")) bottom = pt.y;
                item.cx = (left + right) / 2;
                item.cy = (top + bottom) / 2;
                item.rx = Math.max(3, Math.abs(right - left) / 2);
                item.ry = Math.max(3, Math.abs(bottom - top) / 2);
            } else if (item.type === "text" && dragAction.origBBox) {
                const ob = dragAction.origBBox;
                const origFs = orig.fontSize || 14;
                const ax = role.includes("e") ? ob.x : (ob.x + ob.w);
                const ay = role.includes("s") ? ob.y : (ob.y + ob.h);
                const origDist = Math.max(14, Math.hypot(ob.w, ob.h));
                const ndx = role.includes("e") ? Math.max(8, pt.x - ax) : Math.max(8, ax - pt.x);
                const ndy = role.includes("s") ? Math.max(8, pt.y - ay) : Math.max(8, ay - pt.y);
                const scale = Math.hypot(ndx, ndy) / origDist;
                const newFs = Math.max(9, Math.min(64, Number((origFs * scale).toFixed(1))));
                const ratio = newFs / origFs;
                item.fontSize = newFs;
                item.x = role.includes("w") ? orig.x + ob.w * (1 - ratio) : orig.x;
                item.y = role.includes("n") ? orig.y + ob.h * (1 - ratio) : orig.y;
            }
            renderAll();
        }
    }

    function onCanvasPointerUp(e) {
        window.removeEventListener("pointermove", onCanvasPointerMove, true);
        window.removeEventListener("pointerup", onCanvasPointerUp, true);
        window.removeEventListener("pointercancel", onCanvasPointerUp, true);

        if (!dragAction) return;
        const action = dragAction;
        dragAction = null;

        if (action.kind === "draw") {
            // Capture final release position so fast flick strokes never drop
            if (e && typeof e.clientX === "number") {
                const endPt = clientToSvg(e.clientX, e.clientY);
                if (action.draft.type === "pen") {
                    const last = action.draft.points[action.draft.points.length - 1];
                    if (Math.hypot(endPt.x - last[0], endPt.y - last[1]) >= 0.8) {
                        action.draft.points.push([endPt.x, endPt.y]);
                    }
                } else {
                    updateDraftToPoint(action.draft, action.startPt, endPt, e.shiftKey);
                }
            }

            renderPreview(null);
            const d = action.draft;
            let valid = false;
            if (d.type === "arrow") {
                valid = Math.hypot(d.x2 - d.x1, d.y2 - d.y1) >= 4;
            } else if (d.type === "pen") {
                valid = d.points.length >= 2;
            } else if (d.type === "ellipse") {
                valid = d.rx >= 2.5 || d.ry >= 2.5;
            } else if (d.type === "rect") {
                valid = d.w >= 3 || d.h >= 3;
            }

            if (valid) {
                pushHistory();
                captureModelIfNeeded();
                state.items.push(d);
                renderAll();
                syncToolbarUI();
            }
            return;
        }

        // Open text editor ONLY on two stationary taps (never interrupting a drag!)
        if (action.kind === "move-item" && !action.moved && action.item && action.item.type === "text") {
            const now = Date.now();
            if (lastTapId === action.item.id && now - lastTapTime < 380) {
                lastTapTime = 0;
                lastTapId = null;
                state.selectedId = action.item.id;
                renderSelectionHandles();
                openTextEditor(action.item);
                return;
            }
            lastTapTime = now;
            lastTapId = action.item.id;
            return;
        }

        lastTapTime = 0;
        lastTapId = null;

        // Only record undo history for actual annotation moves/resizes (never for moving the auto-note)
        if ((action.kind === "move-item" || action.kind === "handle") && action.moved && action.startSnap) {
            state.undoStack.push(action.startSnap);
            if (state.undoStack.length > MAX_HISTORY) state.undoStack.shift();
            state.redoStack.length = 0;
            syncToolbarUI();
        }
    }

    /* ========================================================================
       Inline Text Editor Overlay (commits to crisp vector SVG <text>)
       ======================================================================== */

    function openTextEditor(existingItem, clickPt) {
        commitTextEditorIfOpen(true);

        const wp = getWeightPreset(state.weightId);
        const svgX = existingItem ? existingItem.x : clickPt.x;
        const svgY = existingItem ? existingItem.y : Math.max(10, clickPt.y - wp.fontSize * 0.65);
        const fontSize = existingItem ? (existingItem.fontSize || 14) : wp.fontSize;
        const color = existingItem ? existingItem.color : state.color;

        const screen = svgToClient(svgX, svgY);
        const editor = document.createElement("textarea");
        editor.className = "annotate-text-editor";
        editor.rows = 1;
        editor.placeholder = "Type note...";
        editor.value = existingItem ? existingItem.text : "";

        const pxSize = Math.max(11, Math.round(fontSize * screen.scale));
        editor.style.fontSize = pxSize + "px";
        editor.style.color = resolveColor(color);
        editor.style.borderColor = resolveColor(color);

        const clampedLeft = Math.max(8, Math.min(window.innerWidth - 130, screen.x - 6));
        const clampedTop = Math.max(8, Math.min(window.innerHeight - 44, screen.y - 3));
        editor.style.left = clampedLeft + "px";
        editor.style.top = clampedTop + "px";

        document.body.appendChild(editor);

        function autoResize() {
            editor.style.height = "auto";
            editor.style.width = "auto";
            const lines = editor.value.split("\n");
            const longest = lines.reduce((m, l) => Math.max(m, l.length), 8);
            editor.style.width = Math.min(340, Math.max(96, Math.round(longest * pxSize * 0.64) + 22)) + "px";
            editor.style.height = Math.max(pxSize + 10, editor.scrollHeight) + "px";
        }

        if (existingItem) {
            state.selectedId = existingItem.id;
            renderSelectionHandles();
            if (artLayer) {
                const existingNode = artLayer.querySelector(`g[data-id="${existingItem.id}"]`);
                if (existingNode) existingNode.setAttribute("opacity", "0");
            }
        }

        activeTextEditor = {
            el: editor,
            existingItem: existingItem,
            svgX: svgX,
            svgY: svgY,
            fontSize: fontSize,
            color: color
        };

        editor.addEventListener("input", autoResize);
        editor.addEventListener("keydown", function (ev) {
            if (ev.key === "Escape") {
                ev.preventDefault();
                ev.stopPropagation();
                commitTextEditorIfOpen(false);
            } else if (ev.key === "Enter" && !ev.shiftKey) {
                ev.preventDefault();
                ev.stopPropagation();
                commitTextEditorIfOpen(true);
            }
        });
        editor.addEventListener("blur", function () {
            setTimeout(() => commitTextEditorIfOpen(true), 0);
        });

        autoResize();
        editor.focus();
        if (existingItem) {
            editor.select();
        }
    }

    function commitTextEditorIfOpen(shouldSave) {
        if (!activeTextEditor) return;
        const ctx = activeTextEditor;
        activeTextEditor = null;

        const rawText = ctx.el.value.replace(/\r/g, "").trimEnd();
        if (ctx.el.parentNode) {
            ctx.el.parentNode.removeChild(ctx.el);
        }

        if (!shouldSave) {
            renderAll();
            return;
        }

        if (ctx.existingItem) {
            if (!rawText.trim()) {
                pushHistory();
                state.items = state.items.filter(i => i.id !== ctx.existingItem.id);
                if (state.selectedId === ctx.existingItem.id) state.selectedId = null;
                if (!state.items.length) state.annotatedModel = "";
            } else if (rawText !== ctx.existingItem.text) {
                pushHistory();
                ctx.existingItem.text = rawText;
            }
        } else if (rawText.trim()) {
            pushHistory();
            captureModelIfNeeded();
            if (state.hidden) state.hidden = false;
            const newItem = {
                id: "ann-" + (state.nextId++),
                type: "text",
                x: ctx.svgX,
                y: ctx.svgY,
                text: rawText,
                color: ctx.color,
                fontSize: ctx.fontSize
            };
            state.items.push(newItem);
            state.selectedId = newItem.id;
            // Switch to Select mode automatically (Excalidraw style) so user can drag or resize right away
            state.tool = "select";
            syncSvgCursorAndCapture();
        }

        renderAll();
        syncToolbarUI();
    }

    /* ========================================================================
       Floating Draggable Pill Bar
       ======================================================================== */

    function buildFloatingBar() {
        if (barEl) return;

        barEl = document.createElement("div");
        barEl.className = "annotate-bar";
        barEl.setAttribute("role", "toolbar");
        barEl.setAttribute("aria-label", "Graph annotation tools");
        // Entire non-button bar surface is draggable for effortless first-click grab
        barEl.addEventListener("pointerdown", onBarDragStart);

        const row = document.createElement("div");
        row.className = "annotate-bar-row";

        // 1. Drag Grip visual indicator
        const grip = document.createElement("div");
        grip.className = "annotate-grip";
        grip.title = "Drag toolbar";
        grip.innerHTML = ICONS.grip;
        row.appendChild(grip);

        // 2. Tools group
        const toolsGroup = document.createElement("div");
        toolsGroup.className = "annotate-group";
        TOOLS.forEach(t => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "annotate-btn";
            b.dataset.tool = t.id;
            b.title = t.label;
            b.setAttribute("aria-label", t.label);
            b.innerHTML = t.svg;
            b.addEventListener("click", () => setTool(t.id));
            toolsGroup.appendChild(b);
        });
        row.appendChild(toolsGroup);

        row.appendChild(makeSep());

        // 3. Colors group
        const colorsGroup = document.createElement("div");
        colorsGroup.className = "annotate-colors";
        COLORS.forEach(c => {
            const sw = document.createElement("button");
            sw.type = "button";
            sw.className = "annotate-swatch";
            sw.dataset.color = c.value;
            sw.title = c.label;
            sw.setAttribute("aria-label", c.label);
            const dot = document.createElement("span");
            dot.className = "annotate-swatch-dot";
            dot.style.backgroundColor = resolveColor(c.value);
            sw.appendChild(dot);
            sw.addEventListener("click", () => setColor(c.value));
            colorsGroup.appendChild(sw);
        });
        row.appendChild(colorsGroup);

        row.appendChild(makeSep());

        // 4. Stroke Weights group
        const weightsGroup = document.createElement("div");
        weightsGroup.className = "annotate-weights";
        WEIGHTS.forEach(w => {
            const wb = document.createElement("button");
            wb.type = "button";
            wb.className = "annotate-btn annotate-weight-btn";
            wb.dataset.weight = w.id;
            wb.title = "Size: " + w.label;
            wb.setAttribute("aria-label", "Size " + w.label);
            const dot = document.createElement("span");
            dot.className = "annotate-weight-dot";
            dot.style.width = w.dot + "px";
            dot.style.height = w.dot + "px";
            wb.appendChild(dot);
            wb.addEventListener("click", () => setWeight(w.id));
            weightsGroup.appendChild(wb);
        });
        row.appendChild(weightsGroup);

        row.appendChild(makeSep());

        // 5. History, visibility, clear, close
        const actionsGroup = document.createElement("div");
        actionsGroup.className = "annotate-group";

        undoBtn = makeActionBtn(ICONS.undo, "Undo (Ctrl+Z)", undo);
        redoBtn = makeActionBtn(ICONS.redo, "Redo (Ctrl+Y)", redo);
        eyeBtn = makeActionBtn(ICONS.eyeOn, "Hide annotations", toggleHidden);
        clearBtn = makeActionBtn(ICONS.clear, "Clear all annotations", clearAll);
        clearBtn.classList.add("annotate-clear-btn");
        const closeBtn = makeActionBtn(ICONS.close, "Done (keeps annotations on graph)", () => setOpen(false));

        actionsGroup.appendChild(undoBtn);
        actionsGroup.appendChild(redoBtn);
        actionsGroup.appendChild(eyeBtn);
        actionsGroup.appendChild(clearBtn);
        actionsGroup.appendChild(closeBtn);
        row.appendChild(actionsGroup);

        barEl.appendChild(row);

        // 6. Merged clickable "Annotated for <Model>" toggle on the right (off by default)
        contextBarEl = document.createElement("div");
        contextBarEl.className = "annotate-context-bar";

        updateModelBtn = document.createElement("button");
        updateModelBtn.type = "button";
        updateModelBtn.className = "annotate-link-btn";
        updateModelBtn.textContent = "Update model";
        updateModelBtn.style.display = "none";
        updateModelBtn.addEventListener("click", updateAnnotatedModelToCurrent);

        noteToggleBtn = document.createElement("button");
        noteToggleBtn.type = "button";
        noteToggleBtn.className = "annotate-note-toggle";
        noteToggleBtn.addEventListener("click", toggleAutoNote);

        noteToggleCheckEl = document.createElement("span");
        noteToggleCheckEl.className = "annotate-note-toggle-check";
        noteToggleCheckEl.setAttribute("aria-hidden", "true");

        noteToggleLabelEl = document.createElement("span");
        noteToggleLabelEl.className = "annotate-note-toggle-label";

        noteToggleBtn.appendChild(noteToggleCheckEl);
        noteToggleBtn.appendChild(noteToggleLabelEl);

        contextBarEl.appendChild(updateModelBtn);
        contextBarEl.appendChild(noteToggleBtn);
        barEl.appendChild(contextBarEl);

        document.body.appendChild(barEl);
    }

    function makeSep() {
        const s = document.createElement("span");
        s.className = "annotate-sep";
        s.setAttribute("aria-hidden", "true");
        return s;
    }

    function makeActionBtn(svgHtml, title, onClick) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "annotate-btn";
        b.title = title;
        b.setAttribute("aria-label", title);
        b.innerHTML = svgHtml;
        b.addEventListener("click", onClick);
        return b;
    }

    function positionBarDefault() {
        if (!barEl) return;
        const graphBox = document.querySelector("div.graph-sizer") || svgEl;
        const graphRect = graphBox ? graphBox.getBoundingClientRect() : {
            left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight, width: window.innerWidth
        };
        const headerEl = document.getElementById("graph-header");
        const headerRect = headerEl ? headerEl.getBoundingClientRect() : null;
        const barRect = barEl.getBoundingClientRect();
        const bw = barRect.width || 460;

        // Place centered horizontally over the graph, directly below the title/subtitle header
        const left = Math.round(graphRect.left + (graphRect.width - bw) / 2);
        const top = (headerRect && headerRect.height > 4)
            ? Math.round(headerRect.bottom + 8)
            : Math.round(graphRect.top + 14);
        applyBarPosition(left, top, false);
    }

    function applyBarPosition(left, top, isUserMove) {
        if (!barEl) return;
        const bw = barEl.offsetWidth || 420;
        const bh = barEl.offsetHeight || 42;
        const margin = 10;
        const clampedLeft = Math.max(margin, Math.min(window.innerWidth - bw - margin, left));
        const clampedTop = Math.max(margin, Math.min(window.innerHeight - bh - margin, top));
        barEl.style.left = clampedLeft + "px";
        barEl.style.top = clampedTop + "px";
        state.barPos = { left: clampedLeft, top: clampedTop };
        if (isUserMove) {
            state.userMovedBar = true;
        }
    }

    function onBarDragStart(e) {
        if (e.button !== 0 || !barEl) return;
        if (e.target && e.target.closest && e.target.closest("button")) return;
        e.preventDefault();

        const rect = barEl.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        barEl.classList.add("is-dragging");

        if (typeof barEl.setPointerCapture === "function") {
            try { barEl.setPointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
        }

        function onMove(ev) {
            applyBarPosition(ev.clientX - offsetX, ev.clientY - offsetY, true);
        }

        function onUp(ev) {
            barEl.classList.remove("is-dragging");
            if (ev && typeof barEl.releasePointerCapture === "function") {
                try { barEl.releasePointerCapture(ev.pointerId); } catch (_err) { /* ignore */ }
            }
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
        }

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    /* ========================================================================
       State Actions & UI Synchronization
       ======================================================================== */

    function setTool(toolId) {
        commitTextEditorIfOpen(true);
        state.tool = toolId;
        if (toolId !== "select") {
            state.selectedId = null;
            renderSelectionHandles();
        }
        syncSvgCursorAndCapture();
        syncToolbarUI();
    }

    function setColor(colorVal) {
        state.color = colorVal;
        if (state.selectedId && state.selectedId !== "__auto_note__") {
            const item = state.items.find(i => i.id === state.selectedId);
            if (item && item.color !== colorVal) {
                pushHistory();
                item.color = colorVal;
                renderAll();
            }
        }
        if (activeTextEditor) {
            activeTextEditor.color = colorVal;
            activeTextEditor.el.style.color = resolveColor(colorVal);
            activeTextEditor.el.style.borderColor = resolveColor(colorVal);
        }
        syncToolbarUI();
    }

    function setWeight(weightId) {
        state.weightId = weightId;
        const wp = getWeightPreset(weightId);
        if (state.selectedId && state.selectedId !== "__auto_note__") {
            const item = state.items.find(i => i.id === state.selectedId);
            if (item) {
                const changed = item.type === "text"
                    ? item.fontSize !== wp.fontSize
                    : item.strokeWidth !== wp.stroke;
                if (changed) {
                    pushHistory();
                    if (item.type === "text") {
                        item.fontSize = wp.fontSize;
                    } else {
                        item.strokeWidth = wp.stroke;
                    }
                    renderAll();
                }
            }
        }
        syncToolbarUI();
    }

    function toggleHidden() {
        commitTextEditorIfOpen(true);
        state.hidden = !state.hidden;
        if (state.hidden) state.selectedId = null;
        renderAll();
        syncToolbarUI();
    }

    function toggleAutoNote() {
        if (!state.items.length || !state.annotatedModel) return;
        // Intentionally NOT pushed to undo/redo stack
        state.showAutoNote = !state.showAutoNote;
        if (!state.showAutoNote && state.selectedId === "__auto_note__") {
            state.selectedId = null;
        }
        renderAll();
        syncToolbarUI();
    }

    function updateAnnotatedModelToCurrent() {
        const current = getCurrentModelName();
        if (!current || current === state.annotatedModel) return;
        // Intentionally NOT pushed to undo/redo stack
        state.annotatedModel = current;
        renderAll();
        syncToolbarUI();
    }

    function clearAll() {
        commitTextEditorIfOpen(false);
        if (!state.items.length && !state.annotatedModel) return;
        pushHistory();
        state.items = [];
        state.selectedId = null;
        state.annotatedModel = "";
        state.showAutoNote = false;
        state.notePos = { x: DEFAULT_NOTE_POS.x, y: DEFAULT_NOTE_POS.y };
        state.hidden = false;
        renderAll();
        syncToolbarUI();
    }

    function deleteSelected() {
        if (!state.selectedId) return;
        if (state.selectedId === "__auto_note__") {
            // Hiding the corner note does not pollute undo history
            state.showAutoNote = false;
            state.selectedId = null;
            renderAll();
            syncToolbarUI();
            return;
        }
        const idx = state.items.findIndex(i => i.id === state.selectedId);
        if (idx === -1) return;
        pushHistory();
        state.items.splice(idx, 1);
        state.selectedId = null;
        if (!state.items.length) {
            state.annotatedModel = "";
        }
        renderAll();
        syncToolbarUI();
    }

    function deactivateConflictingGraphTools() {
        const inspBtn = document.getElementById("inspector");
        if (inspBtn && inspBtn.classList.contains("selected")) {
            inspBtn.click();
        }
        if (typeof window.deactivateCalc === "function") {
            const calcBtn = document.getElementById("calcBtn");
            if (calcBtn && calcBtn.classList.contains("selected")) {
                window.deactivateCalc();
            }
        }
    }

    function setOpen(open) {
        if (state.isOpen === open) return;
        commitTextEditorIfOpen(true);
        state.isOpen = open;

        if (open) {
            deactivateConflictingGraphTools();
            ensureLayers();
            ensureLayersOnTop();
            buildFloatingBar();
            barEl.classList.add("is-open");
            if (!state.userMovedBar || !state.barPos) {
                positionBarDefault();
            } else {
                applyBarPosition(state.barPos.left, state.barPos.top, false);
            }
            if (typeof window.trackFeatureUsed === "function") {
                window.trackFeatureUsed("annotate");
            }
        } else {
            state.selectedId = null;
            if (barEl) barEl.classList.remove("is-open");
        }

        syncSvgCursorAndCapture();
        renderSelectionHandles();
        syncToolbarUI();
        syncTriggerButtonState();
    }

    function syncSvgCursorAndCapture() {
        if (!svgEl || !captureRect) return;
        svgEl.classList.toggle("annotate-active", state.isOpen);
        svgEl.classList.remove("annotate-tool-draw", "annotate-tool-text", "annotate-tool-select");

        if (state.isOpen) {
            captureRect.setAttribute("pointer-events", "all");
            if (state.tool === "select") {
                svgEl.classList.add("annotate-tool-select");
            } else if (state.tool === "text") {
                svgEl.classList.add("annotate-tool-text");
            } else {
                svgEl.classList.add("annotate-tool-draw");
            }
        } else {
            captureRect.setAttribute("pointer-events", "none");
        }

        const graphSizer = document.querySelector("div.graph-sizer");
        if (graphSizer) {
            const inspectOn = typeof interactInspect !== "undefined" && !!interactInspect;
            const calcOn = typeof interactCalc !== "undefined" && !!interactCalc;
            graphSizer.setAttribute("data-tool-active", (inspectOn || calcOn || state.isOpen) ? "true" : "false");
            if (typeof window.syncEQHandlesInteractivity === "function") {
                window.syncEQHandlesInteractivity();
            }
        }
    }

    function syncTriggerButtonState() {
        if (!triggerBtn) return;
        triggerBtn.classList.toggle("selected", state.isOpen);
        const count = state.items.length;
        triggerBtn.classList.toggle("has-annotations", count > 0);
        if (count > 0 && !state.isOpen) {
            triggerBtn.title = `Annotate graph (${count} ${count === 1 ? "item" : "items"} on graph)`;
        } else {
            triggerBtn.title = "Draw arrows, highlights, and notes on the graph";
        }
    }

    function syncContextBar() {
        if (!contextBarEl || !noteToggleBtn || !noteToggleLabelEl) return;
        const hasItems = state.items.length > 0;
        const model = state.annotatedModel;

        if (!hasItems || !model) {
            contextBarEl.classList.remove("is-visible");
            return;
        }

        const current = getCurrentModelName();
        const isMismatch = !!current && current !== model;

        contextBarEl.classList.add("is-visible");

        noteToggleBtn.classList.toggle("is-on", state.showAutoNote);
        noteToggleBtn.setAttribute("aria-pressed", state.showAutoNote ? "true" : "false");
        noteToggleCheckEl.textContent = state.showAutoNote ? "✓" : "";
        noteToggleLabelEl.textContent = "Annotated for " + model;
        noteToggleBtn.title = state.showAutoNote
            ? "Shown on graph — click to hide"
            : "Click to show this model label on the graph";

        if (updateModelBtn) {
            updateModelBtn.style.display = isMismatch ? "inline-block" : "none";
            if (isMismatch) {
                updateModelBtn.title = "Update model label to " + current;
            }
        }
    }

    function syncToolbarUI() {
        if (!barEl) return;

        barEl.querySelectorAll(".annotate-btn[data-tool]").forEach(btn => {
            btn.classList.toggle("is-active", btn.dataset.tool === state.tool);
        });

        const activeColor = (() => {
            if (state.selectedId && state.selectedId !== "__auto_note__") {
                const sel = state.items.find(i => i.id === state.selectedId);
                if (sel) return sel.color;
            }
            return state.color;
        })();

        barEl.querySelectorAll(".annotate-swatch").forEach(sw => {
            sw.classList.toggle("is-active", sw.dataset.color === activeColor);
            const dot = sw.querySelector(".annotate-swatch-dot");
            if (dot) dot.style.backgroundColor = resolveColor(sw.dataset.color);
        });

        barEl.querySelectorAll(".annotate-weight-btn").forEach(wb => {
            wb.classList.toggle("is-muted-active", wb.dataset.weight === state.weightId);
        });

        if (undoBtn) undoBtn.disabled = state.undoStack.length === 0;
        if (redoBtn) redoBtn.disabled = state.redoStack.length === 0;
        if (clearBtn) clearBtn.disabled = state.items.length === 0;

        if (eyeBtn) {
            eyeBtn.innerHTML = state.hidden ? ICONS.eyeOff : ICONS.eyeOn;
            eyeBtn.classList.toggle("is-muted-active", state.hidden);
            eyeBtn.title = state.hidden ? "Show annotations" : "Hide annotations";
            eyeBtn.disabled = state.items.length === 0;
        }

        syncContextBar();
        syncTriggerButtonState();
    }

    /* ========================================================================
       Keyboard Shortcuts & External Tool Coordination
       ======================================================================== */

    function onKeyDown(e) {
        if (!state.isOpen) return;
        if (activeTextEditor) return;
        if (isTypingTarget(e.target)) return;

        const key = e.key;
        const lower = key.toLowerCase();

        if ((e.ctrlKey || e.metaKey) && lower === "z") {
            e.preventDefault();
            e.stopPropagation();
            if (e.shiftKey) {
                redo();
            } else {
                undo();
            }
            return;
        }

        if ((e.ctrlKey || e.metaKey) && lower === "y") {
            e.preventDefault();
            e.stopPropagation();
            redo();
            return;
        }

        if (e.ctrlKey || e.metaKey || e.altKey) return;

        if (key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            if (state.selectedId) {
                state.selectedId = null;
                renderSelectionHandles();
                syncToolbarUI();
            } else {
                setOpen(false);
            }
            return;
        }

        if ((key === "Delete" || key === "Backspace") && state.selectedId) {
            e.preventDefault();
            e.stopPropagation();
            deleteSelected();
            return;
        }

        const toolShortcuts = {
            v: "select", "1": "select",
            p: "pen", "2": "pen",
            a: "arrow", "3": "arrow",
            o: "ellipse", "4": "ellipse",
            b: "rect", "5": "rect",
            t: "text", "6": "text"
        };
        if (toolShortcuts[lower]) {
            e.preventDefault();
            e.stopPropagation();
            setTool(toolShortcuts[lower]);
        }
    }

    function wireExternalListeners() {
        document.addEventListener("click", function (e) {
            if (!state.isOpen) return;
            const btn = e.target && e.target.closest ? e.target.closest("#inspector, #calcBtn") : null;
            if (btn) {
                setOpen(false);
            }
        }, true);

        window.addEventListener("resize", function () {
            if (!state.isOpen) return;
            if (window.innerWidth <= 1000) {
                setOpen(false);
                return;
            }
            if (!state.userMovedBar) {
                positionBarDefault();
            } else if (state.barPos) {
                applyBarPosition(state.barPos.left, state.barPos.top, false);
            }
        });

        const bodyObs = new MutationObserver(function () {
            renderAll();
            syncToolbarUI();
        });
        bodyObs.observe(document.body, { attributes: true, attributeFilter: ["class"] });

        const titleEl = document.getElementById("graph-title-input");
        if (titleEl) {
            const titleObs = new MutationObserver(function () {
                syncContextBar();
            });
            titleObs.observe(titleEl, { childList: true, characterData: true, subtree: true });
        }

        if (typeof window.syncGraphHeader === "function" && !window.syncGraphHeader.__annotateWrapped) {
            const origSync = window.syncGraphHeader;
            const wrapped = function () {
                const res = origSync.apply(this, arguments);
                syncContextBar();
                return res;
            };
            wrapped.__annotateWrapped = true;
            window.syncGraphHeader = wrapped;
        }

        document.addEventListener("keydown", onKeyDown, true);
    }

    /* ========================================================================
       Mount & Initialization
       ======================================================================== */

    function mount() {
        if (mounted) return true;
        const miscTools = document.querySelector("div.tools div.miscTools");
        svgEl = document.getElementById("fr-graph");
        if (!miscTools || !svgEl) return false;

        if (!document.getElementById("annotateBtn")) {
            triggerBtn = document.createElement("button");
            triggerBtn.id = "annotateBtn";
            triggerBtn.type = "button";
            triggerBtn.title = "Draw arrows, highlights, and notes on the graph";
            triggerBtn.innerHTML = "<span>✎</span> annotate";
            triggerBtn.addEventListener("click", () => setOpen(!state.isOpen));

            const similarBtn = document.getElementById("similarBtn");
            const spreadBtn = document.getElementById("spreadBtn");
            const downloadBtn = document.getElementById("download");

            if (similarBtn && similarBtn.parentNode === miscTools) {
                similarBtn.insertAdjacentElement("afterend", triggerBtn);
            } else if (spreadBtn && spreadBtn.parentNode === miscTools) {
                spreadBtn.insertAdjacentElement("afterend", triggerBtn);
            } else if (downloadBtn && downloadBtn.parentNode === miscTools) {
                downloadBtn.insertAdjacentElement("beforebegin", triggerBtn);
            } else {
                miscTools.appendChild(triggerBtn);
            }
        } else {
            triggerBtn = document.getElementById("annotateBtn");
        }

        ensureLayers();
        wireExternalListeners();

        window.closeAnnotate = () => setOpen(false);
        window.isAnnotateOpen = () => state.isOpen;
        window.hasVisibleAnnotations = () => state.items.length > 0 && !state.hidden;

        mounted = true;
        return true;
    }

    function initWithRetry(attempts) {
        if (mount()) return;
        if (attempts > 0) {
            setTimeout(() => initWithRetry(attempts - 1), 150);
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => initWithRetry(20));
    } else {
        initWithRetry(20);
    }
})();
