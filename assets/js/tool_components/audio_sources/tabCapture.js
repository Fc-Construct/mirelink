// Dedicated Floating Tab Capture Window + Lossless Auto-Record (16-bit WAV -> Background 16-bit FLAC in RAM)
// Supports any Chromium browser tab (YouTube, Spotify Web, Tidal, Instagram, Twitch, etc.)
// with surfaceSwitching ("Share this tab instead"), Auto-Arm ON by default, and wide waveform trimming.

import {
    concatInt16Chunks,
    trimSilencePcm,
    slicePcmBySeconds,
    buildWaveformPeaks,
    encodeInt16WavBlob
} from "./wavEncoder.js";

const STORAGE_KEY = "mirelink_tab_capture_window_v1";
const MAX_RAM_BYTES = 300 * 1024 * 1024; // 300 MB session RAM budget
const MAX_RAM_MB = 300;
const MAX_SINGLE_CLIP_SEC = 1500; // 25-minute safety cap
const AUTO_THRESHOLD_DB = -55;
const AUTO_SILENCE_STOP_MS = 3000;
const MIN_CLIP_SEC = 1.2;

const SVG = {
    play: `<svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4l15 8-15 8V4z"/></svg>`,
    pause: `<svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4h4v16H6V4zm8 0h4v16h-4V4z"/></svg>`,
    close: `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.3 5.71 12 12l6.3 6.29-1.41 1.42L10.59 13.4 4.29 19.7 2.88 18.29 9.17 12 2.88 5.71 4.29 4.29l6.3 6.3 6.29-6.3z"/></svg>`,
    minimize: `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 11h14v2H5z"/></svg>`,
    expand: `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h16v16H4V4zm2 2v12h12V6H6z"/></svg>`,
    pin: `<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z"/></svg>`,
    trim: `<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .89 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3h-3z"/></svg>`
};

function formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
}

function formatMB(bytes) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadWinGeom() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { left: null, top: null };
}

function saveWinGeom(geom) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(geom)); } catch (_) {}
}

export function isTabCaptureSupported() {
    const isDesktop = !(window.matchMedia && window.matchMedia("(max-width: 1000px)").matches);
    const hasGdm = !!(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function");
    const ua = navigator.userAgent || "";
    const isChromium = /Chrome|Chromium|Edg|OPR|Brave|Arc/i.test(ua) && !/Firefox/i.test(ua);
    return isDesktop && hasGdm && isChromium;
}

export function createTabCapture({ onStateChange, onSendToStems, onNotice }) {
    // Live capture state
    let liveStream = null;
    let liveSourceNode = null;
    let workletNode = null;
    let workletLoadedCtx = null;
    const liveAudioMarker = { __mireLiveTab: true };

    let isLive = false;
    let isRecording = false;
    let isAutoArmed = true; // Auto-Record enabled by default!
    let autoWaitingForSound = false;
    let silenceSinceMs = 0;
    let recStartMs = 0;
    let recTimer = null;
    let recSampleRate = 48000;
    let recChunksL = [];
    let recChunksR = [];
    let recSampleCount = 0;
    let finalizeTimer = null;

    // Window state: "closed" | "expanded" | "minimized"
    let winMode = "closed";
    let geom = loadWinGeom();

    // Session-only captured clips in RAM
    let clips = [];
    let clipCounter = 0;
    let activeClipId = null;
    let clipAudioEl = null;
    let clipSourceNode = null;
    let isClipPlaying = false;
    let expandedTrimClipId = null;

    // Background FLAC worker
    let flacWorker = null;
    const flacCallbacks = new Map();

    // ---------- Floating Window DOM ----------
    const winEl = document.createElement("aside");
    winEl.id = "mire-tab-capture";
    winEl.className = "mtc-window hidden";
    winEl.setAttribute("data-mode", "expanded");
    winEl.setAttribute("aria-label", "Tab Audio Capture");
    winEl.innerHTML = `
        <div class="mtc-frame">
            <!-- Expanded Header -->
            <div class="mtc-header mtc-expanded-only">
                <div class="mtc-title-group">
                    <span class="mtc-live-dot"></span>
                    <span class="mtc-title-text">Tab Capture</span>
                    <button type="button" class="mtc-info-btn" aria-expanded="false" title="Tips for best audio quality &amp; tab switching">ⓘ</button>
                </div>
                <div class="mtc-header-actions">
                    <button type="button" class="mtc-icon-btn mtc-min-btn" title="Minimize to compact bar">${SVG.minimize}</button>
                    <button type="button" class="mtc-icon-btn mtc-close-btn" title="Hide window (keeps live capture &amp; RAM clips)">${SVG.close}</button>
                </div>
                <div class="mtc-tip-popover hidden" role="tooltip">
                    <p><strong>Browser Tab only:</strong> Select a <strong>Chrome/Edge Tab</strong> (not Window) with <strong>"Also share tab audio"</strong> checked.</p>
                    <p><strong>Best quality:</strong> Keep YouTube/Spotify's volume at <strong>100%</strong> and adjust listening volume in MIRElink.</p>
                    <p><strong>Hop tabs in 1 click:</strong> Open any other tab (Instagram, Tidal, etc.) and click Chrome's <strong>"Share this tab instead"</strong> banner.</p>
                    <p><strong>Lossless RAM buffer:</strong> Auto-Record captures 1:1 16-bit PCM (instant WAV → background FLAC) in session RAM only.</p>
                </div>
            </div>

            <!-- Minimized Mini Bar -->
            <div class="mtc-mini-bar mtc-minimized-only">
                <span class="mtc-live-dot mtc-mini-dot"></span>
                <span class="mtc-mini-label">Tab Capture</span>
                <div class="mtc-meter-track mtc-mini-meter">
                    <div class="mtc-meter-fill mtc-mini-meter-fill"></div>
                </div>
                <button type="button" class="mtc-btn mtc-mini-rec-btn" title="Record / Stop">● Rec</button>
                <button type="button" class="mtc-icon-btn mtc-expand-btn" title="Expand Tab Capture window">${SVG.expand}</button>
                <button type="button" class="mtc-icon-btn mtc-mini-close-btn" title="Hide window">${SVG.close}</button>
            </div>

            <!-- Expanded Body -->
            <div class="mtc-body mtc-expanded-only">
                <div class="mtc-live-panel">
                    <div class="mtc-live-top">
                        <span class="mtc-status-pill">Idle</span>
                        <div class="mtc-meter-track" title="Live input level">
                            <div class="mtc-meter-fill mtc-main-meter-fill"></div>
                        </div>
                        <button type="button" class="mtc-btn mtc-capture-toggle-btn">Capture Tab</button>
                    </div>
                    <div class="mtc-live-actions">
                        <label class="mtc-auto-toggle" title="Automatically starts capturing when audio plays and stops after 3s of silence">
                            <input type="checkbox" class="mtc-auto-chk" checked />
                            <span class="mtc-chk-box" aria-hidden="true"></span>
                            <span>Auto-Record on sound</span>
                        </label>
                        <div class="mtc-rec-group">
                            <span class="mtc-rec-timer hidden">0:00</span>
                            <button type="button" class="mtc-btn mtc-rec-btn" disabled>● Rec</button>
                        </div>
                    </div>
                </div>

                <!-- Captured Clips RAM List (unified waveform player + trim editor) -->
                <div class="mtc-clips-section">
                    <div class="mtc-clips-head">
                        <span class="mtc-clips-title">Captured Clips (RAM-only)</span>
                        <span class="mtc-clips-ram">0 clips · 0.0 / ${MAX_RAM_MB} MB</span>
                        <button type="button" class="mtc-link-btn mtc-clips-clear hidden">Clear</button>
                    </div>
                    <div class="mtc-clips-list">
                        <div class="mtc-empty-clips">Share tab audio to record locally for lossless playback and testing.</div>
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(winEl);

    const headerEl = winEl.querySelector(".mtc-header");
    const miniBarEl = winEl.querySelector(".mtc-mini-bar");
    const liveDots = winEl.querySelectorAll(".mtc-live-dot");
    const infoBtn = winEl.querySelector(".mtc-info-btn");
    const tipPopover = winEl.querySelector(".mtc-tip-popover");
    const minBtn = winEl.querySelector(".mtc-min-btn");
    const closeBtn = winEl.querySelector(".mtc-close-btn");
    const expandBtn = winEl.querySelector(".mtc-expand-btn");
    const miniCloseBtn = winEl.querySelector(".mtc-mini-close-btn");
    const miniLabel = winEl.querySelector(".mtc-mini-label");
    const miniRecBtn = winEl.querySelector(".mtc-mini-rec-btn");

    const statusPill = winEl.querySelector(".mtc-status-pill");
    const mainMeterFill = winEl.querySelector(".mtc-main-meter-fill");
    const miniMeterFill = winEl.querySelector(".mtc-mini-meter-fill");
    const captureToggleBtn = winEl.querySelector(".mtc-capture-toggle-btn");
    const autoChk = winEl.querySelector(".mtc-auto-chk");
    const recBtn = winEl.querySelector(".mtc-rec-btn");
    const recTimerEl = winEl.querySelector(".mtc-rec-timer");

    const clipsRamEl = winEl.querySelector(".mtc-clips-ram");
    const clipsClearBtn = winEl.querySelector(".mtc-clips-clear");
    const clipsListEl = winEl.querySelector(".mtc-clips-list");

    // Live draw callback for the currently expanded active clip waveform playhead
    let activeWaveRedraw = null;
    let activeTimeLabelEl = null;
    let playheadRaf = 0;

    function notify(msg) {
        if (typeof onNotice === "function") onNotice(msg);
    }

    function emitChange() {
        if (typeof onStateChange === "function") onStateChange();
    }

    // ---------- Window Positioning & Dragging ----------
    function bringCaptureToFront() {
        let maxZ = 1210;
        ["mire-music-player", "mire-stem-mixer", "mire-eq-lab"].forEach((id) => {
            const el = document.getElementById(id);
            if (el) {
                const z = parseInt(window.getComputedStyle(el).zIndex, 10);
                if (Number.isFinite(z)) maxZ = Math.max(maxZ, z);
            }
        });
        winEl.style.zIndex = String(maxZ + 1);
    }

    function getSidebarRightEdge() {
        const sidebar = document.querySelector("div.extra-panel, section.parts-left, div.controls");
        if (sidebar) {
            const rect = sidebar.getBoundingClientRect();
            if (rect.width > 0 && rect.right > 0 && rect.right < window.innerWidth - 200) {
                return Math.round(rect.right);
            }
        }
        return 380;
    }

    function applyWindowPosition() {
        const w = winMode === "minimized" ? 300 : 430;
        const maxLeft = Math.max(12, window.innerWidth - w - 12);
        const maxTop = Math.max(12, window.innerHeight - 160);
        const defaultLeft = Math.min(maxLeft, getSidebarRightEdge() + 16);
        const left = typeof geom.left === "number" ? Math.max(12, Math.min(maxLeft, geom.left)) : defaultLeft;
        const top = typeof geom.top === "number" ? Math.max(12, Math.min(maxTop, geom.top)) : 64;
        winEl.style.left = `${Math.round(left)}px`;
        winEl.style.top = `${Math.round(top)}px`;
    }

    function setWindowMode(nextMode) {
        winMode = nextMode;
        if (winMode === "closed") {
            winEl.classList.add("hidden");
            tipPopover.classList.add("hidden");
            infoBtn.setAttribute("aria-expanded", "false");
        } else {
            winEl.setAttribute("data-mode", winMode);
            winEl.classList.remove("hidden");
            applyWindowPosition();
            bringCaptureToFront();
        }
        emitChange();
    }

    function wireDrag(handleEl) {
        let dragState = null;
        handleEl.addEventListener("pointerdown", (e) => {
            if (e.button !== 0 || e.target.closest("button, input, label")) return;
            const rect = winEl.getBoundingClientRect();
            dragState = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
            handleEl.setPointerCapture(e.pointerId);
        });
        handleEl.addEventListener("pointermove", (e) => {
            if (!dragState) return;
            const rect = winEl.getBoundingClientRect();
            const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
            const maxTop = Math.max(8, window.innerHeight - 50);
            geom.left = Math.max(8, Math.min(maxLeft, e.clientX - dragState.dx));
            geom.top = Math.max(8, Math.min(maxTop, e.clientY - dragState.dy));
            winEl.style.left = `${Math.round(geom.left)}px`;
            winEl.style.top = `${Math.round(geom.top)}px`;
        });
        handleEl.addEventListener("pointerup", () => {
            if (!dragState) return;
            dragState = null;
            saveWinGeom(geom);
        });
    }
    wireDrag(headerEl);
    wireDrag(miniBarEl);
    winEl.addEventListener("pointerdown", bringCaptureToFront);

    // ---------- Background FLAC Worker ----------
    function ensureFlacWorker() {
        if (flacWorker) return flacWorker;
        try {
            const workerUrl = new URL("./flacWorker.js", import.meta.url);
            flacWorker = new Worker(workerUrl);
            flacWorker.onmessage = (e) => {
                const { id, ok, flacBuffer } = e.data || {};
                const cb = flacCallbacks.get(id);
                if (cb) {
                    flacCallbacks.delete(id);
                    cb(ok ? new Blob([flacBuffer], { type: "audio/flac" }) : null);
                }
            };
            flacWorker.onerror = () => {
                flacCallbacks.forEach((cb) => cb(null));
                flacCallbacks.clear();
            };
        } catch (_) {
            flacWorker = null;
        }
        return flacWorker;
    }

    function compressClipToFlacInBackground(clip, leftInt16, rightInt16) {
        const worker = ensureFlacWorker();
        if (!worker) {
            clip.encodingFlac = false;
            renderClipsList();
            return;
        }
        clip.encodingFlac = true;
        const jobVersion = clip.version || 1;
        const jobId = `${clip.id}_v${jobVersion}_${Date.now()}`;
        const leftCopy = leftInt16.slice();
        const rightCopy = rightInt16.slice();

        flacCallbacks.set(jobId, (flacBlob) => {
            const target = clips.find((c) => c.id === clip.id);
            // Ignore stale FLAC job if clip was deleted or trimmed while encoding
            if (!target || (target.version || 1) !== jobVersion) return;
            target.encodingFlac = false;
            if (flacBlob && flacBlob.size > 0 && flacBlob.size < target.blob.size) {
                if (activeClipId === target.id && isClipPlaying) {
                    target.pendingSwapBlob = flacBlob;
                } else {
                    applyFlacSwap(target, flacBlob);
                }
            }
            enforceRamBudget();
            renderClipsList();
        });

        worker.postMessage(
            {
                id: jobId,
                leftBuffer: leftCopy.buffer,
                rightBuffer: rightCopy.buffer,
                sampleRate: clip.sampleRate
            },
            [leftCopy.buffer, rightCopy.buffer]
        );
    }

    function applyFlacSwap(clip, flacBlob) {
        if (!clip || !flacBlob) return;
        clip.blob = flacBlob;
        clip.format = "FLAC";
        clip.pendingSwapBlob = null;
        if (clip.objectUrl) {
            URL.revokeObjectURL(clip.objectUrl);
            clip.objectUrl = null;
        }
        clip.rawLeft = null;
        clip.rawRight = null;
    }

    function flushPendingFlacSwap(clip) {
        if (clip && clip.pendingSwapBlob && (!isClipPlaying || activeClipId !== clip.id)) {
            applyFlacSwap(clip, clip.pendingSwapBlob);
            renderClipsList();
        }
    }

    function totalRamBytes() {
        return clips.reduce((acc, c) => acc + (c.blob ? c.blob.size : 0), 0);
    }

    function enforceRamBudget() {
        while (clips.length > 1 && totalRamBytes() > MAX_RAM_BYTES) {
            // Evict oldest unpinned, non-playing clip from the bottom of the list
            let evictIdx = -1;
            for (let i = clips.length - 1; i >= 0; i--) {
                const c = clips[i];
                if (c.id !== activeClipId && !c.pinned) {
                    evictIdx = i;
                    break;
                }
            }
            if (evictIdx === -1) break; // All remaining clips are pinned or actively playing
            const [removed] = clips.splice(evictIdx, 1);
            if (removed.objectUrl) URL.revokeObjectURL(removed.objectUrl);
            if (expandedTrimClipId === removed.id) expandedTrimClipId = null;
        }
    }

    // ---------- Live Tab Capture ----------
    async function startLiveCapture() {
        if (!isTabCaptureSupported()) {
            notify("Sorry! Only works on Chromium-based browsers! Please try that instead.");
            return;
        }
        if (isLive) {
            setWindowMode("expanded");
            return;
        }

        const bridge = window.mireAudioBridge;
        const ctx = bridge?.getAudioContext?.();
        if (!bridge || !ctx) {
            notify("Audio engine is not ready yet.");
            return;
        }

        let stream = null;
        try {
            stream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                    channelCount: 2,
                    sampleRate: 48000,
                    suppressLocalAudioPlayback: true
                },
                preferCurrentTab: false,
                surfaceSwitching: "include",
                monitorTypeSurfaces: "exclude"
            });
        } catch (err) {
            if (err && (err.name === "NotAllowedError" || err.name === "AbortError")) {
                return;
            }
            try {
                stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
            } catch (_) {
                notify("Could not start tab audio capture.");
                return;
            }
        }

        // Explicitly reject Window or Entire Screen capture (browser tab only to avoid missing audio / feedback loops)
        const videoTrack = stream.getVideoTracks()[0];
        const surface = videoTrack && typeof videoTrack.getSettings === "function"
            ? videoTrack.getSettings().displaySurface
            : null;
        if (surface && surface !== "browser") {
            stream.getTracks().forEach((t) => t.stop());
            notify('Window and Screen capture are not supported. Please select a "Browser Tab" with "Also share tab audio" checked.');
            return;
        }

        const audioTracks = stream.getAudioTracks();
        if (!audioTracks.length) {
            stream.getTracks().forEach((t) => t.stop());
            notify('No audio detected — pick a Browser Tab and make sure "Also share tab audio" is checked.');
            return;
        }

        stream.getVideoTracks().forEach((t) => { t.enabled = false; });

        liveStream = stream;
        isLive = true;
        recSampleRate = ctx.sampleRate || 48000;

        if (ctx.state === "suspended") {
            try { await ctx.resume(); } catch (_) {}
        }

        liveSourceNode = ctx.createMediaStreamSource(stream);
        bridge.claimExternalAudio(liveAudioMarker, liveSourceNode, handleLiveYield);
        bridge.setExternalPlaying(liveAudioMarker, true);

        try {
            if (workletLoadedCtx !== ctx) {
                const workletUrl = new URL("./captureWorklet.js", import.meta.url).href;
                await ctx.audioWorklet.addModule(workletUrl);
                workletLoadedCtx = ctx;
            }
            workletNode = new AudioWorkletNode(ctx, "mire-capture-processor", {
                numberOfInputs: 1,
                numberOfOutputs: 0,
                channelCount: 2
            });
            workletNode.port.onmessage = handleWorkletMessage;
            liveSourceNode.connect(workletNode);
        } catch (err) {
            console.warn("[TabCapture] AudioWorklet init failed, live EQ still active:", err);
            workletNode = null;
        }

        audioTracks[0].addEventListener("ended", () => {
            stopLiveCapture(false);
        });

        // Auto-Record is enabled by default — arm immediately once live!
        if (isAutoArmed && workletNode) {
            autoWaitingForSound = true;
            silenceSinceMs = 0;
        }

        updateLiveControlsUI();
        setWindowMode("expanded");
        window.trackFeatureUsed?.("tab_audio_capture_started", "chromium");
    }

    function handleLiveYield() {
        stopLiveCapture(true);
    }

    function stopLiveCapture(silent = false) {
        if (!isLive && !liveStream) return;
        if (isRecording) {
            finishRecording(true);
        }
        autoWaitingForSound = false;
        silenceSinceMs = 0;

        if (workletNode) {
            try { workletNode.disconnect(); } catch (_) {}
            workletNode.port.onmessage = null;
            workletNode = null;
        }
        if (liveSourceNode) {
            try { liveSourceNode.disconnect(); } catch (_) {}
            liveSourceNode = null;
        }
        if (liveStream) {
            liveStream.getTracks().forEach((t) => {
                try { t.stop(); } catch (_) {}
            });
            liveStream = null;
        }

        isLive = false;
        mainMeterFill.style.width = "0%";
        miniMeterFill.style.width = "0%";
        updateLiveControlsUI();

        if (!silent) {
            window.mireAudioBridge?.releaseExternalAudio(liveAudioMarker);
        }
        emitChange();
    }

    // ---------- Recording & Auto-Arm Silence Detection ----------
    function startRecordingInternal() {
        if (!isLive || !workletNode || isRecording) return;
        if (finalizeTimer) {
            clearTimeout(finalizeTimer);
            finalizeTimer = null;
            finalizeRecordedPcm();
        }
        recChunksL = [];
        recChunksR = [];
        recSampleCount = 0;
        isRecording = true;
        autoWaitingForSound = false;
        silenceSinceMs = 0;
        recStartMs = performance.now();
        workletNode.port.postMessage({ type: "start" });

        clearInterval(recTimer);
        recTimerEl.textContent = "0:00";
        recTimer = setInterval(() => {
            if (!isRecording) return;
            const elapsedSec = recSampleCount / recSampleRate;
            recTimerEl.textContent = formatTime(elapsedSec);
            if (elapsedSec >= MAX_SINGLE_CLIP_SEC) {
                notify("Hit the 25-minute clip limit — saved what we captured so far.");
                finishRecording(false);
            }
        }, 250);
        updateLiveControlsUI();
    }

    function finishRecording(fromStopLive = false) {
        if (!isRecording) return;
        isRecording = false;
        clearInterval(recTimer);
        recTimer = null;
        if (finalizeTimer) {
            clearTimeout(finalizeTimer);
            finalizeTimer = null;
        }

        if (workletNode) {
            workletNode.port.postMessage({ type: "stop" });
        }

        if (fromStopLive) {
            // Finalize immediately before workletNode is torn down (prevents race with stopLiveCapture)
            finalizeRecordedPcm();
            updateLiveControlsUI();
            return;
        }

        finalizeTimer = setTimeout(() => {
            finalizeTimer = null;
            finalizeRecordedPcm();
            if (isAutoArmed && isLive) {
                autoWaitingForSound = true;
            }
            updateLiveControlsUI();
        }, 80);
    }

    function finalizeRecordedPcm() {
        if (!recChunksL.length || recSampleCount < recSampleRate * MIN_CLIP_SEC) {
            recChunksL = [];
            recChunksR = [];
            recSampleCount = 0;
            return;
        }

        const rawL = concatInt16Chunks(recChunksL);
        const rawR = concatInt16Chunks(recChunksR);
        recChunksL = [];
        recChunksR = [];
        recSampleCount = 0;

        const { left, right } = trimSilencePcm(rawL, rawR, recSampleRate, AUTO_THRESHOLD_DB, 60);
        const duration = left.length / recSampleRate;
        if (duration < MIN_CLIP_SEC) {
            return;
        }

        const wavBlob = encodeInt16WavBlob(left, right, recSampleRate);
        const peaks = buildWaveformPeaks(left, right, 220);
        clipCounter++;

        const clip = {
            id: `clip_${Date.now()}_${clipCounter}`,
            version: 1,
            name: `Captured Clip ${clipCounter}`,
            pinned: false,
            duration,
            sampleRate: recSampleRate,
            blob: wavBlob,
            format: "WAV",
            encodingFlac: true,
            peaks,
            objectUrl: null,
            pendingSwapBlob: null,
            rawLeft: left,
            rawRight: right
        };

        clips.unshift(clip);
        enforceRamBudget();
        renderClipsList();
        emitChange();

        compressClipToFlacInBackground(clip, left, right);
        notify(`Saved "${clip.name}" (${formatTime(duration)}).`);
    }

    function handleWorkletMessage(e) {
        const msg = e.data || {};
        if (msg.type === "chunk" && (isRecording || recChunksL.length > 0)) {
            recChunksL.push(msg.left);
            recChunksR.push(msg.right);
            recSampleCount += msg.left.length;
        } else if (msg.type === "meter") {
            const db = typeof msg.db === "number" ? msg.db : -120;
            const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
            const widthStr = `${pct.toFixed(1)}%`;
            mainMeterFill.style.width = widthStr;
            miniMeterFill.style.width = widthStr;
            mainMeterFill.classList.toggle("hot", db > -3);
            miniMeterFill.classList.toggle("hot", db > -3);

            if (isAutoArmed && isLive) {
                const now = performance.now();
                if (autoWaitingForSound && !isRecording) {
                    if (db >= AUTO_THRESHOLD_DB) {
                        startRecordingInternal();
                    }
                } else if (isRecording) {
                    if (db < AUTO_THRESHOLD_DB) {
                        if (!silenceSinceMs) silenceSinceMs = now;
                        if (now - silenceSinceMs >= AUTO_SILENCE_STOP_MS && (now - recStartMs) > 2000) {
                            silenceSinceMs = 0;
                            finishRecording(false);
                        }
                    } else {
                        silenceSinceMs = 0;
                    }
                }
            }
        }
    }

    function updateLiveControlsUI() {
        liveDots.forEach((d) => d.classList.toggle("is-live", isLive));
        if (isLive && isRecording) {
            statusPill.textContent = "Recording";
        } else if (isLive && autoWaitingForSound) {
            statusPill.textContent = "Tab Live · Armed";
        } else if (isLive) {
            statusPill.textContent = "Tab Live";
        } else {
            statusPill.textContent = "Idle";
        }
        statusPill.classList.toggle("is-live", isLive && !isRecording);
        statusPill.classList.toggle("is-rec", isLive && isRecording);
        miniLabel.textContent = isLive ? (isRecording ? "Recording" : "Tab Live") : "Tab Capture";

        captureToggleBtn.textContent = isLive ? "Stop Capture" : "Capture Tab";
        captureToggleBtn.classList.toggle("is-danger", isLive);

        const recLabel = isRecording ? "■ Stop Rec" : "● Rec";
        recBtn.textContent = recLabel;
        recBtn.classList.toggle("recording", isRecording);
        recBtn.disabled = !isLive || !workletNode;
        recTimerEl.classList.toggle("hidden", !isRecording);

        miniRecBtn.textContent = isRecording ? "■ Stop" : "● Rec";
        miniRecBtn.classList.toggle("recording", isRecording);
        miniRecBtn.disabled = !isLive || !workletNode;
    }

    // ---------- Captured Clip Playback (Unified inside Clip Row) ----------
    function startPlayheadLoop() {
        if (playheadRaf) return;
        const tick = () => {
            if (!isClipPlaying || !clipAudioEl) {
                playheadRaf = 0;
                return;
            }
            if (typeof activeWaveRedraw === "function") activeWaveRedraw();
            if (activeTimeLabelEl && isFinite(clipAudioEl.duration) && clipAudioEl.duration > 0) {
                activeTimeLabelEl.textContent = `${formatTime(clipAudioEl.currentTime)} / ${formatTime(clipAudioEl.duration)}`;
            }
            playheadRaf = requestAnimationFrame(tick);
        };
        playheadRaf = requestAnimationFrame(tick);
    }

    function stopPlayheadLoop() {
        if (playheadRaf) {
            cancelAnimationFrame(playheadRaf);
            playheadRaf = 0;
        }
        if (typeof activeWaveRedraw === "function") activeWaveRedraw();
    }

    function ensureClipAudioEl() {
        if (clipAudioEl) return clipAudioEl;
        clipAudioEl = document.createElement("audio");
        clipAudioEl.loop = true;
        clipAudioEl.preload = "auto";

        clipAudioEl.addEventListener("play", () => {
            isClipPlaying = true;
            renderClipsList();
            startPlayheadLoop();
            window.mireAudioBridge?.setExternalPlaying(clipAudioEl, true);
            emitChange();
        });
        clipAudioEl.addEventListener("pause", () => {
            isClipPlaying = false;
            stopPlayheadLoop();
            const clip = clips.find((c) => c.id === activeClipId);
            flushPendingFlacSwap(clip);
            renderClipsList();
            window.mireAudioBridge?.setExternalPlaying(clipAudioEl, false);
            emitChange();
        });
        return clipAudioEl;
    }

    function ensureClipBridgeNode() {
        const el = ensureClipAudioEl();
        if (!clipSourceNode && window.mireAudioBridge?.createMediaSource) {
            clipSourceNode = window.mireAudioBridge.createMediaSource(el);
        }
        return { el, node: clipSourceNode };
    }

    function handleClipYield() {
        if (clipAudioEl && !clipAudioEl.paused) {
            clipAudioEl.pause();
        }
        isClipPlaying = false;
        stopPlayheadLoop();
        const clip = clips.find((c) => c.id === activeClipId);
        flushPendingFlacSwap(clip);
        renderClipsList();
        emitChange();
    }

    async function playClip(clipId) {
        const clip = clips.find((c) => c.id === clipId);
        if (!clip) return;

        if (isLive) {
            stopLiveCapture(true);
        }

        const { el, node } = ensureClipBridgeNode();
        if (!node || !window.mireAudioBridge) return;

        const prevClip = clips.find((c) => c.id === activeClipId);
        if (prevClip && prevClip.id !== clip.id) {
            if (prevClip.objectUrl) {
                URL.revokeObjectURL(prevClip.objectUrl);
                prevClip.objectUrl = null;
            }
            flushPendingFlacSwap(prevClip);
        }

        activeClipId = clip.id;
        flushPendingFlacSwap(clip);

        if (!clip.objectUrl) {
            clip.objectUrl = URL.createObjectURL(clip.blob);
        }

        window.mireAudioBridge.claimExternalAudio(el, node, handleClipYield);
        const ctx = window.mireAudioBridge.getAudioContext?.();
        if (ctx && ctx.state === "suspended") {
            try { await ctx.resume(); } catch (_) {}
        }

        if (el.src !== clip.objectUrl) {
            el.src = clip.objectUrl;
            el.load();
        }

        renderClipsList();

        try {
            await el.play();
        } catch (_) {}
    }

    function toggleClipPlay() {
        const clip = clips.find((c) => c.id === activeClipId);
        if (!clip || !clipAudioEl) return;
        if (clipAudioEl.paused) {
            const { el, node } = ensureClipBridgeNode();
            // If a background WAV->FLAC swap revoked the previous ObjectURL while paused, rebind seamlessly
            if (!clip.objectUrl || el.src !== clip.objectUrl) {
                const resumeAt = isFinite(el.currentTime) ? el.currentTime : 0;
                if (!clip.objectUrl) clip.objectUrl = URL.createObjectURL(clip.blob);
                el.src = clip.objectUrl;
                el.load();
                if (resumeAt > 0 && resumeAt < clip.duration - 0.1) {
                    el.currentTime = resumeAt;
                }
            }
            window.mireAudioBridge?.claimExternalAudio(el, node, handleClipYield);
            const ctx = window.mireAudioBridge?.getAudioContext?.();
            if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
            el.play().catch(() => {});
        } else {
            clipAudioEl.pause();
        }
    }

    function seekClip(sec) {
        if (!clipAudioEl || !isFinite(clipAudioEl.duration) || clipAudioEl.duration <= 0) return;
        const clamped = Math.max(0, Math.min(clipAudioEl.duration - 0.05, Number(sec) || 0));
        clipAudioEl.currentTime = clamped;
        if (typeof activeWaveRedraw === "function") activeWaveRedraw();
        if (activeTimeLabelEl) {
            activeTimeLabelEl.textContent = `${formatTime(clamped)} / ${formatTime(clipAudioEl.duration)}`;
        }
    }

    function stopClipPlayback() {
        if (clipAudioEl) {
            clipAudioEl.pause();
            window.mireAudioBridge?.releaseExternalAudio(clipAudioEl);
        }
        stopPlayheadLoop();
        const prev = clips.find((c) => c.id === activeClipId);
        if (prev && prev.objectUrl) {
            URL.revokeObjectURL(prev.objectUrl);
            prev.objectUrl = null;
        }
        activeClipId = null;
        isClipPlaying = false;
        renderClipsList();
        emitChange();
    }

    // ---------- Waveform Trimming ----------
    async function applyTrimToClip(clip, startSec, endSec) {
        if (endSec - startSec < MIN_CLIP_SEC) {
            notify("Selection needs to be at least 1.2 seconds.");
            return;
        }

        let left = clip.rawLeft;
        let right = clip.rawRight;
        let sr = clip.sampleRate;

        if (!left || !right) {
            try {
                const ctx = window.mireAudioBridge?.getAudioContext?.();
                const ab = await clip.blob.arrayBuffer();
                const decoded = await ctx.decodeAudioData(ab.slice(0));
                sr = decoded.sampleRate;
                const ch0 = decoded.getChannelData(0);
                const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0;
                left = new Int16Array(ch0.length);
                right = new Int16Array(ch1.length);
                for (let i = 0; i < ch0.length; i++) {
                    const a = ch0[i] < -1 ? -1 : (ch0[i] > 1 ? 1 : ch0[i]);
                    const b = ch1[i] < -1 ? -1 : (ch1[i] > 1 ? 1 : ch1[i]);
                    left[i] = a < 0 ? Math.round(a * 32768) : Math.round(a * 32767);
                    right[i] = b < 0 ? Math.round(b * 32768) : Math.round(b * 32767);
                }
            } catch (_) {
                notify("Could not decode clip for trimming.");
                return;
            }
        }

        const wasPlaying = activeClipId === clip.id && isClipPlaying;
        if (activeClipId === clip.id && clipAudioEl) clipAudioEl.pause();
        if (clip.objectUrl) {
            URL.revokeObjectURL(clip.objectUrl);
            clip.objectUrl = null;
        }

        const sliced = slicePcmBySeconds(left, right, sr, startSec, endSec);
        clip.version = (clip.version || 1) + 1;
        clip.duration = sliced.left.length / sr;
        clip.sampleRate = sr;
        clip.blob = encodeInt16WavBlob(sliced.left, sliced.right, sr);
        clip.format = "WAV";
        clip.peaks = buildWaveformPeaks(sliced.left, sliced.right, 220);
        clip.rawLeft = sliced.left;
        clip.rawRight = sliced.right;
        clip.pendingSwapBlob = null;

        expandedTrimClipId = null;
        renderClipsList();
        compressClipToFlacInBackground(clip, sliced.left, sliced.right);

        if (wasPlaying) playClip(clip.id);
        notify(`Trimmed "${clip.name}" to ${formatTime(clip.duration)}.`);
    }

    function mountUnifiedWaveform(container, clip, isTrimMode) {
        let trimStart = 0;
        let trimEnd = clip.duration;
        let dragging = null;

        const box = document.createElement("div");
        box.className = "mtc-trim-box";
        const curSec = (activeClipId === clip.id && clipAudioEl && isFinite(clipAudioEl.currentTime))
            ? clipAudioEl.currentTime
            : 0;
        box.innerHTML = `
            <div class="mtc-trim-wave-wrap">
                <canvas class="mtc-trim-canvas ${isTrimMode ? "is-trim" : "is-scrub"}" width="380" height="50"></canvas>
            </div>
            <div class="mtc-trim-footer">
                <span class="mtc-trim-range-label">${isTrimMode ? `0:00 – ${formatTime(clip.duration)} (${formatTime(clip.duration)})` : `${formatTime(curSec)} / ${formatTime(clip.duration)}`}</span>
                <div class="mtc-trim-actions">
                    ${isTrimMode ? `<button type="button" class="mtc-btn mtc-trim-apply">Apply Trim</button><button type="button" class="mtc-btn mtc-trim-cancel">Cancel</button>` : `<button type="button" class="mtc-btn mtc-stop-clip-btn">Stop</button>`}
                </div>
            </div>
        `;
        container.appendChild(box);

        const canvas = box.querySelector(".mtc-trim-canvas");
        const rangeLabel = box.querySelector(".mtc-trim-range-label");

        function drawWave() {
            const w = canvas.width;
            const h = canvas.height;
            const c = canvas.getContext("2d");
            c.clearRect(0, 0, w, h);

            const startX = isTrimMode ? (trimStart / clip.duration) * w : 0;
            const endX = isTrimMode ? (trimEnd / clip.duration) * w : w;

            if (isTrimMode) {
                c.fillStyle = "rgba(0, 0, 0, 0.45)";
                c.fillRect(0, 0, startX, h);
                c.fillRect(endX, 0, w - endX, h);
            }

            const peaks = clip.peaks || [];
            const barW = w / Math.max(1, peaks.length);
            const mid = h / 2;
            const playSec = (activeClipId === clip.id && clipAudioEl && isFinite(clipAudioEl.currentTime))
                ? clipAudioEl.currentTime
                : -1;
            const playX = playSec >= 0 ? (playSec / Math.max(0.01, clip.duration)) * w : -1;

            for (let i = 0; i < peaks.length; i++) {
                const x = i * barW;
                const inSel = x >= startX && x <= endX;
                if (!inSel) {
                    c.fillStyle = "rgba(160, 175, 195, 0.28)";
                } else if (playX >= 0 && x <= playX) {
                    c.fillStyle = "#6db6ff";
                } else {
                    c.fillStyle = "rgba(77, 163, 255, 0.55)";
                }
                const barH = Math.max(2, peaks[i] * (h - 10));
                c.fillRect(x, mid - barH / 2, Math.max(1, barW - 0.5), barH);
            }

            // Live playhead cursor
            if (playX >= 0) {
                c.fillStyle = "#ffffff";
                c.fillRect(Math.max(0, Math.min(w - 2, playX - 1)), 0, 2, h);
            }

            // Amber trim handles only in trim mode
            if (isTrimMode) {
                c.fillStyle = "#ffbe3d";
                c.fillRect(Math.max(0, startX - 2), 0, 4, h);
                c.fillRect(Math.min(w - 4, endX - 2), 0, 4, h);
                rangeLabel.textContent = `${formatTime(trimStart)} – ${formatTime(trimEnd)} (${formatTime(trimEnd - trimStart)})`;
            }
        }

        function xToSec(clientX) {
            const rect = canvas.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            return frac * clip.duration;
        }

        if (isTrimMode) {
            canvas.addEventListener("pointerdown", (e) => {
                const sec = xToSec(e.clientX);
                dragging = Math.abs(sec - trimStart) <= Math.abs(sec - trimEnd) ? "start" : "end";
                canvas.setPointerCapture(e.pointerId);
                if (dragging === "start") trimStart = Math.max(0, Math.min(trimEnd - MIN_CLIP_SEC, sec));
                else trimEnd = Math.min(clip.duration, Math.max(trimStart + MIN_CLIP_SEC, sec));
                drawWave();
            });
            canvas.addEventListener("pointermove", (e) => {
                if (!dragging) return;
                const sec = xToSec(e.clientX);
                if (dragging === "start") trimStart = Math.max(0, Math.min(trimEnd - MIN_CLIP_SEC, sec));
                else trimEnd = Math.min(clip.duration, Math.max(trimStart + MIN_CLIP_SEC, sec));
                drawWave();
            });
            canvas.addEventListener("pointerup", () => { dragging = null; });

            box.querySelector(".mtc-trim-apply").addEventListener("click", () => applyTrimToClip(clip, trimStart, trimEnd));
            box.querySelector(".mtc-trim-cancel").addEventListener("click", () => {
                expandedTrimClipId = null;
                renderClipsList();
            });
        } else {
            // Scrub directly on the waveform!
            canvas.addEventListener("pointerdown", (e) => {
                dragging = "scrub";
                canvas.setPointerCapture(e.pointerId);
                seekClip(xToSec(e.clientX));
            });
            canvas.addEventListener("pointermove", (e) => {
                if (dragging !== "scrub") return;
                seekClip(xToSec(e.clientX));
            });
            canvas.addEventListener("pointerup", () => { dragging = null; });
            box.querySelector(".mtc-stop-clip-btn").addEventListener("click", stopClipPlayback);
        }

        if (activeClipId === clip.id) {
            activeWaveRedraw = drawWave;
            activeTimeLabelEl = isTrimMode ? null : rangeLabel;
        }

        drawWave();
    }

    function renderClipsList() {
        activeWaveRedraw = null;
        activeTimeLabelEl = null;
        clipsRamEl.textContent = `${clips.length} ${clips.length === 1 ? "clip" : "clips"} · ${formatMB(totalRamBytes())} / ${MAX_RAM_MB} MB`;
        clipsClearBtn.classList.toggle("hidden", !clips.length);
        clipsListEl.innerHTML = "";

        if (!clips.length) {
            clipsListEl.innerHTML = `<div class="mtc-empty-clips">Share tab audio to record locally for lossless playback and testing.</div>`;
            return;
        }

        clips.forEach((clip) => {
            const isActive = activeClipId === clip.id;
            const isTrim = expandedTrimClipId === clip.id;
            const item = document.createElement("div");
            item.className = `mtc-clip-item ${isActive || isTrim ? "active" : ""}`;

            const row = document.createElement("div");
            row.className = "mtc-clip-row";

            const pBtn = document.createElement("button");
            pBtn.type = "button";
            pBtn.className = "mtc-clip-play";
            pBtn.innerHTML = isActive && isClipPlaying ? SVG.pause : SVG.play;
            pBtn.title = "Play / Pause clip";
            pBtn.addEventListener("click", () => {
                if (isActive) toggleClipPlay();
                else playClip(clip.id);
            });

            const nameEl = document.createElement("span");
            nameEl.className = "mtc-clip-name";
            nameEl.textContent = clip.name;
            nameEl.title = "Double-click to rename clip";
            nameEl.addEventListener("dblclick", (e) => {
                e.stopPropagation();
                const input = document.createElement("input");
                input.type = "text";
                input.className = "mtc-clip-rename";
                input.value = clip.name;
                nameEl.replaceWith(input);
                input.focus();
                input.select();
                let committed = false;
                const commit = () => {
                    if (committed) return;
                    committed = true;
                    const next = input.value.trim();
                    if (next) clip.name = next;
                    renderClipsList();
                };
                input.addEventListener("blur", commit);
                input.addEventListener("keydown", (ev) => {
                    if (ev.key === "Enter") { ev.preventDefault(); commit(); }
                    else if (ev.key === "Escape") { committed = true; renderClipsList(); }
                });
            });

            const metaEl = document.createElement("span");
            metaEl.className = "mtc-clip-meta";
            metaEl.textContent = `${formatTime(clip.duration)} · ${clip.encodingFlac ? "WAV→FLAC" : clip.format}`;

            const pinBtn = document.createElement("button");
            pinBtn.type = "button";
            pinBtn.className = `mtc-icon-btn mtc-pin-btn ${clip.pinned ? "is-pinned" : ""}`;
            pinBtn.innerHTML = SVG.pin;
            pinBtn.title = clip.pinned ? "Pinned (protected from 300 MB auto-eviction)" : "Pin clip to keep it safe from auto-eviction";
            pinBtn.addEventListener("click", () => {
                clip.pinned = !clip.pinned;
                renderClipsList();
            });

            const trimBtn = document.createElement("button");
            trimBtn.type = "button";
            trimBtn.className = `mtc-icon-btn ${isTrim ? "active" : ""}`;
            trimBtn.innerHTML = SVG.trim;
            trimBtn.title = "Trim clip start/end";
            trimBtn.addEventListener("click", () => {
                expandedTrimClipId = isTrim ? null : clip.id;
                renderClipsList();
            });

            const stemsBtn = document.createElement("button");
            stemsBtn.type = "button";
            stemsBtn.className = "mtc-btn mtc-clip-stems";
            stemsBtn.textContent = "Stems";
            stemsBtn.title = "Send clip to FOH Stem Mixer (RAM-only)";
            stemsBtn.addEventListener("click", () => sendClipToStems(clip));

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "mtc-icon-btn";
            delBtn.innerHTML = SVG.close;
            delBtn.title = "Delete clip from RAM";
            delBtn.addEventListener("click", () => deleteClip(clip.id));

            row.append(pBtn, nameEl, metaEl, pinBtn, trimBtn, stemsBtn, delBtn);
            item.appendChild(row);

            if (isTrim || isActive) {
                mountUnifiedWaveform(item, clip, isTrim);
            }

            clipsListEl.appendChild(item);
        });
    }

    function sendClipToStems(clip) {
        if (!clip || typeof onSendToStems !== "function") return;
        // Pause active clip / stop live capture before handing off so the shared AudioContext has zero contention
        if (isLive) stopLiveCapture(true);
        if (clipAudioEl && !clipAudioEl.paused) clipAudioEl.pause();
        const ext = clip.format === "FLAC" ? "flac" : "wav";
        const file = new File([clip.blob], `${clip.name}.${ext}`, { type: clip.blob.type });
        onSendToStems({
            file,
            title: clip.name,
            artist: "Captured Clip",
            sourceLabel: "Tab Capture (RAM-only)",
            ramOnly: true
        });
    }

    function deleteClip(clipId) {
        const idx = clips.findIndex((c) => c.id === clipId);
        if (idx === -1) return;
        if (activeClipId === clipId) stopClipPlayback();
        const [removed] = clips.splice(idx, 1);
        if (removed.objectUrl) URL.revokeObjectURL(removed.objectUrl);
        if (expandedTrimClipId === clipId) expandedTrimClipId = null;
        renderClipsList();
        emitChange();
    }

    function clearAllClips() {
        stopClipPlayback();
        clips.forEach((c) => {
            if (c.objectUrl) URL.revokeObjectURL(c.objectUrl);
        });
        clips = [];
        expandedTrimClipId = null;
        renderClipsList();
        emitChange();
    }

    // ---------- Event Listeners ----------
    infoBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const hidden = tipPopover.classList.toggle("hidden");
        infoBtn.setAttribute("aria-expanded", String(!hidden));
    });
    document.addEventListener("mousedown", (e) => {
        if (tipPopover.classList.contains("hidden")) return;
        if (tipPopover.contains(e.target) || infoBtn.contains(e.target)) return;
        tipPopover.classList.add("hidden");
        infoBtn.setAttribute("aria-expanded", "false");
    });

    minBtn.addEventListener("click", () => setWindowMode("minimized"));
    expandBtn.addEventListener("click", () => setWindowMode("expanded"));
    closeBtn.addEventListener("click", () => setWindowMode("closed"));
    miniCloseBtn.addEventListener("click", () => setWindowMode("closed"));

    captureToggleBtn.addEventListener("click", () => {
        if (isLive) stopLiveCapture(false);
        else startLiveCapture();
    });

    const handleRecToggle = () => {
        if (isRecording) finishRecording(false);
        else startRecordingInternal();
    };
    recBtn.addEventListener("click", handleRecToggle);
    miniRecBtn.addEventListener("click", handleRecToggle);

    autoChk.addEventListener("change", () => {
        isAutoArmed = autoChk.checked;
        if (isAutoArmed && isLive && !isRecording) {
            autoWaitingForSound = true;
            silenceSinceMs = 0;
        } else if (!isAutoArmed) {
            autoWaitingForSound = false;
        }
        updateLiveControlsUI();
    });

    clipsClearBtn.addEventListener("click", clearAllClips);

    updateLiveControlsUI();
    renderClipsList();

    return {
        // Smart 1-click entry:
        // - If idle & no clips: immediately starts browser tab picker (1 click!)
        // - If already live or has clips: toggles/opens the floating Tab Capture window
        handleTriggerClick: () => {
            if (!isTabCaptureSupported()) {
                notify("Sorry! Only works on Chromium-based browsers! Please try that instead.");
                return;
            }
            if (!isLive && clips.length === 0) {
                startLiveCapture();
            } else if (winMode === "closed") {
                setWindowMode("expanded");
            } else if (winMode === "minimized") {
                setWindowMode("expanded");
            } else {
                setWindowMode("closed");
            }
        },
        openWindow: () => setWindowMode("expanded"),
        isLive: () => isLive,
        getClipCount: () => clips.length,
        isWindowOpen: () => winMode !== "closed",
        isClipActive: () => !!activeClipId,
        getAudioState: () => {
            if (isLive) {
                return {
                    isPlaying: true,
                    source: "tab-live",
                    trackLabel: isRecording ? "Tab Audio Live (Recording…)" : "Tab Audio Live",
                    currentTime: 0,
                    duration: 0,
                    seekable: false
                };
            }
            const clip = clips.find((c) => c.id === activeClipId);
            if (clip) {
                const dur = (clipAudioEl && isFinite(clipAudioEl.duration) && clipAudioEl.duration > 0)
                    ? clipAudioEl.duration
                    : clip.duration;
                const cur = (clipAudioEl && isFinite(clipAudioEl.currentTime) && clipAudioEl.currentTime >= 0)
                    ? clipAudioEl.currentTime
                    : 0;
                return {
                    isPlaying: isClipPlaying,
                    source: "captured-clip",
                    trackLabel: clip.name,
                    currentTime: cur,
                    duration: dur,
                    seekable: dur > 0
                };
            }
            return null;
        },
        togglePlay: () => {
            if (activeClipId) toggleClipPlay();
        },
        seek: (sec) => {
            if (activeClipId) seekClip(sec);
        },
        stopLive: () => stopLiveCapture(false),
        getActiveStemSource: () => {
            const clip = clips.find((c) => c.id === activeClipId);
            if (!clip) return null;
            const ext = clip.format === "FLAC" ? "flac" : "wav";
            const file = new File([clip.blob], `${clip.name}.${ext}`, { type: clip.blob.type });
            return {
                file,
                title: clip.name,
                artist: "Captured Clip",
                sourceLabel: "Tab Capture (RAM-only)",
                ramOnly: true
            };
        }
    };
}
