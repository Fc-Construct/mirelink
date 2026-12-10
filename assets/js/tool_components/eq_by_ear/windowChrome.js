// Floating window geometry persistence, drag-to-move, and focus layering for EQ by Ear.

import { WINDOW_STORAGE_KEY } from "./constants.js";

const MIN_WIDTH = 390;
const MIN_HEIGHT = 420;

export function defaultWindowState() {
    const vw = Math.max(window.innerWidth || 1280, 900);
    const vh = Math.max(window.innerHeight || 800, 640);
    const width = Math.min(440, vw - 48);
    const height = Math.min(560, vh - 72);
    const sidebar = document.querySelector("div.extra-panel, section.parts-left, div.controls");
    const sidebarRight = (sidebar && sidebar.getBoundingClientRect().width > 0)
        ? Math.round(sidebar.getBoundingClientRect().right)
        : 380;
    const defaultX = Math.max(20, Math.min(vw - width - 20, sidebarRight + 16));
    return {
        minimized: false,
        x: defaultX,
        y: 64,
        width,
        height
    };
}

export function loadWindowState() {
    const base = defaultWindowState();
    try {
        const raw = localStorage.getItem(WINDOW_STORAGE_KEY);
        if (!raw) return base;
        const p = JSON.parse(raw);
        if (!p || typeof p !== "object") return base;
        return {
            minimized: !!p.minimized,
            x: Number.isFinite(p.x) ? p.x : base.x,
            y: Number.isFinite(p.y) ? p.y : base.y,
            width: Number.isFinite(p.width) ? Math.max(MIN_WIDTH, p.width) : base.width,
            height: Number.isFinite(p.height) ? Math.max(MIN_HEIGHT, p.height) : base.height
        };
    } catch (_) {
        return base;
    }
}

export function saveWindowState(state) {
    try {
        localStorage.setItem(WINDOW_STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
}

export function bringToFront(rootEl) {
    if (!rootEl) return;
    let maxZ = 1220;
    ["mire-music-player", "mire-stem-mixer", "mire-eq-lab"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
            const z = parseInt(window.getComputedStyle(el).zIndex, 10);
            if (Number.isFinite(z)) maxZ = Math.max(maxZ, z);
        }
    });
    rootEl.style.zIndex = String(maxZ + 2);
}

export function applyWindowGeometry(rootEl, state) {
    if (!rootEl) return;
    const vw = Math.max(window.innerWidth || 1280, 600);
    const vh = Math.max(window.innerHeight || 800, 480);
    const w = state.minimized ? 290 : Math.min(Math.max(MIN_WIDTH, state.width), vw - 24);
    const h = state.minimized ? 44 : Math.min(Math.max(MIN_HEIGHT, state.height), vh - 24);
    state.x = Math.max(8, Math.min(vw - w - 8, state.x));
    state.y = Math.max(8, Math.min(vh - h - 8, state.y));
    rootEl.style.left = `${Math.round(state.x)}px`;
    rootEl.style.top = `${Math.round(state.y)}px`;
    rootEl.style.width = `${Math.round(w)}px`;
    rootEl.style.height = state.minimized ? "auto" : "auto";
    rootEl.style.maxHeight = state.minimized ? "none" : `${Math.round(vh - 28)}px`;
}

export function initDrag({ rootEl, dragHandle, state }) {
    if (!rootEl || !dragHandle) return;
    dragHandle.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        if (e.target.closest("button, input, select")) return;
        e.preventDefault();
        bringToFront(rootEl);
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = state.x;
        const origY = state.y;
        rootEl.classList.add("is-dragging");

        const onMove = (ev) => {
            state.x = origX + (ev.clientX - startX);
            state.y = origY + (ev.clientY - startY);
            applyWindowGeometry(rootEl, state);
        };
        const onUp = () => {
            rootEl.classList.remove("is-dragging");
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", onUp);
            saveWindowState(state);
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
    });

    rootEl.addEventListener("mousedown", () => bringToFront(rootEl));
}
