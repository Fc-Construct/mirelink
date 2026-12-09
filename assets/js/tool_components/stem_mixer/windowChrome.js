// Floating window geometry persistence, drag-to-move, 8-way resize, and focus layering.

import { STORAGE_KEY } from "./constants.js";

export function defaultWindowState() {
    const vw = Math.max(window.innerWidth || 1280, 900);
    const vh = Math.max(window.innerHeight || 800, 640);
    const width = Math.min(720, vw - 48);
    const height = Math.min(600, vh - 64);
    const sidebar = document.querySelector("div.extra-panel, section.parts-left, div.controls");
    const sidebarRight = (sidebar && sidebar.getBoundingClientRect().width > 0)
        ? Math.round(sidebar.getBoundingClientRect().right)
        : 380;
    const defaultX = Math.max(20, Math.min(vw - width - 20, sidebarRight + 16));
    return {
        mode: "closed",
        x: defaultX,
        y: 48,
        width,
        height,
        miniWidth: 360,
        stemCount: 4,
        clipMode: "loop30",
        loop: true,
        computeDevice: "gpu"
    };
}

export function loadWindowState() {
    const base = defaultWindowState();
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return base;
        const p = JSON.parse(raw);
        if (!p || typeof p !== "object") return base;
        return {
            ...base,
            mode: p.mode === "expanded" || p.mode === "minimized" ? p.mode : "closed",
            x: Number.isFinite(p.x) ? p.x : base.x,
            y: Number.isFinite(p.y) ? p.y : base.y,
            width: Number.isFinite(p.width) ? Math.max(540, p.width) : base.width,
            height: Number.isFinite(p.height) ? Math.max(430, p.height) : base.height,
            miniWidth: Number.isFinite(p.miniWidth) ? Math.max(280, p.miniWidth) : base.miniWidth,
            stemCount: p.stemCount === 6 ? 6 : 4,
            clipMode: p.clipMode === "full" ? "full" : "loop30",
            loop: typeof p.loop === "boolean" ? p.loop : true,
            computeDevice: (p.computeDevice === "igpu" || p.computeDevice === "cpu") ? p.computeDevice : "gpu"
        };
    } catch (_) {
        return base;
    }
}

export function saveWindowState(state) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
}

export function bringMixerToFront(rootEl) {
    if (!rootEl) return;
    let maxZ = 1210;
    ["mire-music-player", "mire-eq-lab", "mire-tab-capture"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
            const z = parseInt(window.getComputedStyle(el).zIndex, 10);
            if (Number.isFinite(z)) maxZ = Math.max(maxZ, z);
        }
    });
    rootEl.style.zIndex = String(maxZ + 1);
}

export function applyWindowGeometry(rootEl, state, onResizeFrame) {
    if (!rootEl) return;
    const vw = Math.max(window.innerWidth || 1280, 600);
    const vh = Math.max(window.innerHeight || 800, 480);
    const isMin = state.mode === "minimized";
    const w = isMin ? Math.min(state.miniWidth, vw - 24) : Math.min(Math.max(540, state.width), vw - 24);
    const h = isMin ? 42 : Math.min(Math.max(430, state.height), vh - 24);
    state.x = Math.max(8, Math.min(vw - w - 8, state.x));
    state.y = Math.max(8, Math.min(vh - h - 8, state.y));
    if (!isMin) {
        state.width = w;
        state.height = h;
    }

    rootEl.style.left = `${Math.round(state.x)}px`;
    rootEl.style.top = `${Math.round(state.y)}px`;
    if (isMin) {
        rootEl.style.width = `${Math.round(state.miniWidth)}px`;
        rootEl.style.height = "auto";
    } else {
        rootEl.style.width = `${Math.round(state.width)}px`;
        rootEl.style.height = `${Math.round(state.height)}px`;
    }
    if (typeof onResizeFrame === "function") onResizeFrame();
}

export function initDragAndResize({ rootEl, dragHandles, state, onGeometryChange }) {
    const startDrag = (e) => {
        if (e.button !== 0) return;
        if (e.target.closest("button, input, select, .sm-popover")) return;
        e.preventDefault();
        bringMixerToFront(rootEl);
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = state.x;
        const origY = state.y;
        rootEl.classList.add("is-dragging");

        const onMove = (ev) => {
            state.x = origX + (ev.clientX - startX);
            state.y = origY + (ev.clientY - startY);
            applyWindowGeometry(rootEl, state, onGeometryChange);
        };
        const onUp = () => {
            rootEl.classList.remove("is-dragging");
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", onUp);
            saveWindowState(state);
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
    };

    dragHandles.forEach((el) => el && el.addEventListener("mousedown", startDrag));
    rootEl.addEventListener("mousedown", () => bringMixerToFront(rootEl));

    rootEl.querySelectorAll(".sm-resize-handle").forEach((handle) => {
        handle.addEventListener("mousedown", (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            bringMixerToFront(rootEl);
            const dir = handle.dataset.dir || "";
            const startX = e.clientX;
            const startY = e.clientY;
            const origX = state.x;
            const origY = state.y;
            const origW = state.mode === "minimized" ? state.miniWidth : state.width;
            const origH = state.height;
            const minW = state.mode === "minimized" ? 280 : 540;
            const minH = 430;
            rootEl.classList.add("is-resizing");

            const onMove = (ev) => {
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                let nx = origX;
                let ny = origY;
                let nw = origW;
                let nh = origH;

                if (dir.includes("e")) nw = Math.max(minW, origW + dx);
                if (dir.includes("w")) {
                    nw = Math.max(minW, origW - dx);
                    nx = origX + (origW - nw);
                }
                if (state.mode !== "minimized") {
                    if (dir.includes("s")) nh = Math.max(minH, origH + dy);
                    if (dir.includes("n")) {
                        nh = Math.max(minH, origH - dy);
                        ny = origY + (origH - nh);
                    }
                }

                state.x = nx;
                state.y = ny;
                if (state.mode === "minimized") state.miniWidth = nw;
                else {
                    state.width = nw;
                    state.height = nh;
                }
                applyWindowGeometry(rootEl, state, onGeometryChange);
            };
            const onUp = () => {
                rootEl.classList.remove("is-resizing");
                document.removeEventListener("mousemove", onMove);
                document.removeEventListener("mouseup", onUp);
                saveWindowState(state);
            };
            document.addEventListener("mousemove", onMove);
            document.addEventListener("mouseup", onUp);
        });
    });
}
