// Standalone Floating FOH Stem Mixer — Main Orchestrator & Public Bridge API.
// Coordinates windowChrome, waveformPicker, separator, audioBus, and consoleView.

import {
    DEFAULT_CLIP_LEN,
    SVG,
    isDesktop,
    notify,
    formatTimeShort,
    escapeHtml,
    suggestBestClipWindow,
    sliceAudioBuffer
} from "./constants.js";
import { loadWindowState, saveWindowState, applyWindowGeometry, bringMixerToFront, initDragAndResize } from "./windowChrome.js";
import { createStemAudioBus } from "./audioBus.js";
import { createWaveformPicker } from "./waveformPicker.js";
import { createConsoleView } from "./consoleView.js";
import { runStemSeparation, getCachedModelsSummary, clearCachedModels, AI_MODELS } from "./separator.js";
import { exportStemsAsZip } from "./stemExporter.js";
import { buildStemMixerMarkup, queryStemMixerDom } from "./template.js";

(function initMireStemMixerModule() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (typeof extraEnabled !== "undefined" && !extraEnabled) return;
    if (typeof extraEQEnabled !== "undefined" && !extraEQEnabled) return;

    const state = loadWindowState();
    let mounted = false;
    let rootEl = null;
    let dom = {};
    let currentView = "setup";
    let unsubVolume = null;

    let sourceTrack = null;
    let clipStart = 0;
    let clipEnd = DEFAULT_CLIP_LEN;
    let isDecoding = false;
    let isSeparating = false;
    let separationAbort = null;
    let isSeekingConsole = false;

    const QUICK_CYCLE_MS = 1100;
    const SPACE_DOUBLE_TAP_MS = 180;
    const MAX_SESSION_CACHE = 5;
    const stemResultCache = new Map();
    let activeCacheKey = null;
    let activeConsoleTitle = "Track";
    let isExporting = false;
    let lastChannelKeyTime = {};
    let spaceTapTimer = null;
    let audioBus = null;
    let waveformPicker = null;
    let consoleView = null;

    // ---------- UI Sync ----------
    function updateBridgeStatusUI(live) {
        if (!mounted) return;
        dom.bridgeStatus.classList.toggle("is-live", !!live);
        dom.bridgeStatusText.textContent = live
            ? "Live → MIRElink PEQ & FFT"
            : "Ready → MIRElink PEQ & FFT";
    }

    function updatePreviewButtonUI() {
        if (!mounted) return;
        const playing = audioBus?.isPreviewPlaying();
        dom.previewBtn.innerHTML = playing
            ? `${SVG.pause}<span>Stop Preview</span>`
            : `${SVG.play}<span>Preview Loop</span>`;
        dom.previewBtn.disabled = !sourceTrack || isDecoding || isSeparating;
    }

    function updateClipRangeUI() {
        if (!mounted) return;
        dom.clipPillLoop.classList.toggle("is-active", state.clipMode === "loop30");
        dom.clipPillFull.classList.toggle("is-active", state.clipMode === "full");
        if (!sourceTrack) {
            dom.waveRangeInfo.innerHTML = "Load a track to pick your 30-second practice loop";
            return;
        }
        if (state.clipMode === "full") {
            dom.waveRangeInfo.innerHTML = `<strong>Full Track</strong> · ${formatTimeShort(sourceTrack.duration)} total`;
        } else {
            const len = Math.max(0, Math.round(clipEnd - clipStart));
            dom.waveRangeInfo.innerHTML = `Selected loop: <strong>${formatTimeShort(clipStart)} – ${formatTimeShort(clipEnd)}</strong> (${len}s)`;
        }
    }

    function updateStemModeCardsUI() {
        if (!mounted) return;
        dom.modeCard4.classList.toggle("is-selected", state.stemCount === 4);
        dom.modeCard6.classList.toggle("is-selected", state.stemCount === 6);
        refreshCacheHint();
    }

    function canUseWebGPUInBrowser() {
        const isFirefox = typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent || "");
        return !isFirefox && typeof navigator !== "undefined" && !!navigator.gpu;
    }

    function getEffectiveComputeDevice() {
        if (!canUseWebGPUInBrowser()) return "cpu";
        return (state.computeDevice === "igpu" || state.computeDevice === "cpu") ? state.computeDevice : "gpu";
    }

    function updateDeviceMenuUI() {
        if (!mounted || !dom.deviceMenu) return;
        const gpuAvailable = canUseWebGPUInBrowser();
        const active = getEffectiveComputeDevice();
        const labels = { gpu: "GPU", igpu: "iGPU", cpu: "CPU" };

        if (dom.separateBtn) {
            dom.separateBtn.title = `Split Stems using ${labels[active]}`;
        }
        if (dom.deviceToggleBtn) {
            dom.deviceToggleBtn.title = `Processing device: ${labels[active]} (click to change)`;
        }

        dom.deviceMenu.querySelectorAll(".sm-device-opt").forEach((btn) => {
            const dev = btn.dataset.device;
            const disabled = !gpuAvailable && (dev === "gpu" || dev === "igpu");
            btn.disabled = disabled;
            btn.classList.toggle("is-selected", dev === active);
            const sub = btn.querySelector(".sm-device-opt-sub");
            if (sub && disabled) {
                sub.textContent = "Unavailable on this browser";
            }
        });
    }

    async function refreshCacheHint() {
        if (!mounted) return;
        const meta = AI_MODELS[state.stemCount] || AI_MODELS[4];
        const summary = await getCachedModelsSummary();
        const cached = state.stemCount === 6 ? summary.cached6 : summary.cached4;

        if (dom.cacheHint) {
            dom.cacheHint.textContent = cached
                ? "Model ready (cached locally)"
                : `First run downloads ~${meta.sizeMB} MB`;
        }
        if (dom.popoverCacheText && dom.clearCacheBtn) {
            dom.popoverCacheText.textContent = summary.count > 0
                ? `Cached: ~${summary.approxMB} MB (${summary.count} model${summary.count > 1 ? "s" : ""})`
                : "No models cached";
            dom.clearCacheBtn.disabled = summary.count === 0;
        }
    }

    function updateConsoleTransportUI() {
        if (!mounted) return;
        const playing = audioBus?.isConsolePlaying();
        dom.consolePlayBtn.innerHTML = playing ? SVG.pause : SVG.play;
        dom.consolePlayBtn.title = playing ? "Pause Console" : "Play Console";
        dom.consoleLoopBtn.classList.toggle("is-active", state.loop);
        dom.consoleLoopBtn.title = state.loop ? "Looping ON" : "Looping OFF";
    }

    function updateMiniBarUI() {
        if (!mounted) return;
        const stems = audioBus?.getStems() || [];
        dom.miniTitle.textContent = sourceTrack ? sourceTrack.title : "FOH Stem Mixer";
        const soloed = stems.filter((s) => s.solo).map((s) => s.name);
        if (currentView === "console" && stems.length) {
            dom.miniTag.textContent = soloed.length ? `Solo: ${soloed.join(", ")}` : `${state.stemCount}-Stem`;
        } else {
            dom.miniTag.textContent = "Setup";
        }
        dom.miniPlayBtn.innerHTML = audioBus?.isConsolePlaying() ? SVG.pause : SVG.play;
        dom.miniPlayBtn.disabled = currentView !== "console" || !stems.length;
    }

    function syncVolumeUI(volState) {
        if (!mounted) return;
        const st = volState || window.mireAudioBridge?.getVolume?.() || { volume: 70, muted: false };
        const pct = Math.round(st.volume || 0);
        dom.masterVolSlider.value = String(st.volume || 0);
        dom.masterVolPct.textContent = st.muted ? "Mute" : `${pct}%`;
        dom.masterVolBtn.innerHTML = st.muted || pct === 0 ? SVG.muted : SVG.volume;
    }

    function refreshEqDemoGrabButton() {
        if (!mounted) return;
        const hasUploaded = !!window.mireAudioBridge?.getDemoTrackSource?.("custom-eq-track");
        dom.grabEqBtn.classList.toggle("hidden", !hasUploaded);
    }

    function findCachedSplitForCurrentTrack() {
        if (!sourceTrack) return null;
        const trackPrefix = `${sourceTrack.title}|${Math.round(sourceTrack.duration * 10)}|`;
        // Prefer exact match for current loop & stem count, otherwise most recent split of this song
        const startSec = state.clipMode === "full" ? 0 : clipStart;
        const endSec = state.clipMode === "full" ? sourceTrack.duration : clipEnd;
        const exactKey = `${trackPrefix}${Math.round(startSec * 10)}|${Math.round(endSec * 10)}|${state.stemCount}`;
        if (stemResultCache.has(exactKey)) return stemResultCache.get(exactKey);
        const entries = Array.from(stemResultCache.values()).reverse();
        return entries.find((e) => e.key.startsWith(trackPrefix)) || null;
    }

    function renderSessionCacheUI() {
        if (!mounted) return;
        const entries = Array.from(stemResultCache.values()).reverse(); // newest first

        // 1. Setup view recent splits bar
        if (dom.recentBar && dom.recentChips) {
            dom.recentBar.classList.toggle("hidden", entries.length === 0);
            dom.recentChips.innerHTML = "";
            entries.forEach((entry) => {
                const chip = document.createElement("button");
                chip.type = "button";
                chip.className = "sm-recent-chip";
                chip.title = `Open cached ${entry.stemCount}-stem split of ${entry.title}`;
                chip.innerHTML = `<span>${escapeHtml(entry.title)}</span><span class="sm-chip-tag">${entry.stemCount}s</span>`;
                chip.addEventListener("click", () => openCachedSplit(entry, true));
                dom.recentChips.appendChild(chip);
            });
        }

        // 2. Setup view "Open Cached" shortcut when current track already has a cached split
        if (dom.openCachedBtn) {
            const match = findCachedSplitForCurrentTrack();
            dom.openCachedBtn.classList.toggle("hidden", !match);
            if (match) {
                dom.openCachedBtn.textContent = `Open Cached (${match.stemCount}s)`;
            }
        }

        // 3. Console header quick song-switcher dropdown (when 2+ splits exist in session)
        if (dom.sessionSelect) {
            dom.sessionSelect.classList.toggle("hidden", entries.length < 2);
            dom.sessionSelect.innerHTML = "";
            entries.forEach((entry) => {
                const opt = document.createElement("option");
                opt.value = entry.key;
                const durTag = entry.clipMode === "full" ? "Full" : `${Math.round(entry.clipDur)}s`;
                opt.textContent = `${entry.title} (${entry.stemCount}s · ${durTag})`;
                if (entry.key === activeCacheKey) opt.selected = true;
                dom.sessionSelect.appendChild(opt);
            });
        }
    }

    async function openCachedSplit(entry, autoPlay = true) {
        if (!entry || !entry.stemMap) return;
        audioBus.stopPreview(false);
        audioBus.stopConsole(false);

        activeCacheKey = entry.key;
        activeConsoleTitle = entry.title || "Track";
        const isRamOnly = !!entry.ramOnly;
        if (dom.downloadBtn) {
            dom.downloadBtn.disabled = isRamOnly;
            dom.downloadBtn.textContent = isRamOnly ? "RAM-only" : "Download ▾";
            dom.downloadBtn.title = isRamOnly
                ? "Previews and tab captures stay in memory only — upload your own track to export stems"
                : "Download separated stems as WAV or FLAC (.zip)";
        }
        if (dom.downloadMenu) dom.downloadMenu.classList.add("hidden");
        state.stemCount = entry.stemCount === 6 ? 6 : 4;
        saveWindowState(state);
        updateStemModeCardsUI();

        const stems = audioBus.loadStems(entry.stemMap, entry.stemCount, entry.clipDur);
        audioBus.setLoop(state.loop);
        consoleView.render(stems);

        dom.consoleTrackName.textContent = entry.artist
            ? `${entry.title} — ${entry.artist}`
            : entry.title;
        const rangeTxt = entry.clipMode === "full"
            ? `Full Track (${formatTimeShort(entry.clipDur)})`
            : `${formatTimeShort(entry.startSec)} – ${formatTimeShort(entry.endSec)} (${Math.round(entry.clipDur)}s)`;
        dom.consoleTrackSub.textContent = `${rangeTxt} · ${entry.stemCount} Stems`;
        if (dom.shortcutKeyRange) {
            dom.shortcutKeyRange.textContent = `1–${stems.length}`;
        }
        lastChannelKeyTime = {};
        dom.consoleTotalTime.textContent = formatTimeShort(entry.clipDur);
        dom.consoleElapsedTime.textContent = "00:00";
        dom.consoleSeek.value = "0";

        renderSessionCacheUI();
        switchView("console");

        if (autoPlay) {
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            await audioBus.playConsole(0, { warmStart: true });
            updateConsoleTransportUI();
            updateMiniBarUI();
        }
    }

    function switchView(view) {
        currentView = view === "console" ? "console" : "setup";
        if (!mounted) return;
        dom.setupView.classList.toggle("hidden", currentView !== "setup");
        dom.consoleView.classList.toggle("hidden", currentView !== "console");
        if (currentView === "setup") requestAnimationFrame(() => waveformPicker?.redraw());
        updateMiniBarUI();
    }

    function restartPreviewIfActive() {
        if (audioBus?.isPreviewPlaying() && sourceTrack) {
            const s = state.clipMode === "full" ? 0 : clipStart;
            const e = state.clipMode === "full" ? sourceTrack.duration : clipEnd;
            audioBus.startPreview(sourceTrack.audioBuffer, s, e);
        }
    }

    // ---------- Track Loading & Stem Processing ----------
    async function loadAudioSource({ file, url, title, artist, sourceLabel, ramOnly = false }) {
        ensureMounted();
        audioBus.stopPreview(false);
        audioBus.stopConsole(false);
        switchView("setup");

        isDecoding = true;
        dom.sourceBadge.textContent = sourceLabel || "Local File";
        dom.sourceTitle.textContent = `Decoding ${title || "audio"}...`;
        dom.separateBtn.disabled = true;
        dom.suggestBtn.disabled = true;
        updatePreviewButtonUI();

        try {
            let arrayBuf;
            let blobUrl = null;
            let resolvedTitle = title || "Untitled Track";

            if (file) {
                arrayBuf = await file.arrayBuffer();
                blobUrl = URL.createObjectURL(file);
                if (!title && file.name) resolvedTitle = file.name.replace(/\.[^/.]+$/, "");
            } else if (url) {
                const resp = await fetch(url);
                if (!resp.ok) throw new Error("Failed to fetch audio");
                const blob = await resp.blob();
                arrayBuf = await blob.arrayBuffer();
                blobUrl = URL.createObjectURL(blob);
            } else {
                throw new Error("No audio source provided");
            }

            const audioBuffer = await audioBus.getAudioContext().decodeAudioData(arrayBuf.slice(0));
            if (sourceTrack?.blobUrl) URL.revokeObjectURL(sourceTrack.blobUrl);

            sourceTrack = {
                title: resolvedTitle,
                artist: artist || "",
                sourceLabel: sourceLabel || "Local File",
                ramOnly: !!ramOnly,
                blobUrl,
                audioBuffer,
                duration: audioBuffer.duration
            };

            const suggested = suggestBestClipWindow(audioBuffer, DEFAULT_CLIP_LEN);
            clipStart = suggested.start;
            clipEnd = suggested.end;

            isDecoding = false;
            dom.sourceBadge.textContent = sourceTrack.sourceLabel;
            dom.sourceTitle.textContent = sourceTrack.artist
                ? `${sourceTrack.title} — ${sourceTrack.artist}`
                : sourceTrack.title;
            dom.separateBtn.disabled = false;
            dom.suggestBtn.disabled = false;
            updatePreviewButtonUI();
            updateClipRangeUI();
            updateMiniBarUI();
            renderSessionCacheUI();

            await waveformPicker.load(sourceTrack, clipStart, clipEnd, state.clipMode);
        } catch (err) {
            isDecoding = false;
            dom.sourceBadge.textContent = "Error";
            dom.sourceTitle.textContent = "Could not decode audio file";
            notify("Could not decode that audio file. Try MP3, WAV, FLAC, or M4A.");
            console.error("[StemMixer] Decode failed:", err);
        }
    }

    async function handleSeparateClick() {
        if (!sourceTrack?.audioBuffer || isSeparating) return;
        audioBus.stopPreview(false);
        audioBus.stopConsole(false);

        isSeparating = true;
        separationAbort = new AbortController();
        dom.progressBox.classList.remove("hidden");
        dom.separateBtn.disabled = true;
        dom.previewBtn.disabled = true;
        dom.suggestBtn.disabled = true;

        const setProgress = (label, pct) => {
            const safePct = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
            dom.progressLabel.textContent = label || "Processing...";
            dom.progressPct.textContent = `${Math.round(safePct)}%`;
            dom.progressFill.style.width = `${safePct}%`;
        };

        try {
            const ctx = audioBus.getAudioContext();
            const startSec = state.clipMode === "full" ? 0 : clipStart;
            const endSec = state.clipMode === "full" ? sourceTrack.duration : clipEnd;
            const cacheKey = `${sourceTrack.title}|${Math.round(sourceTrack.duration * 10)}|${Math.round(startSec * 10)}|${Math.round(endSec * 10)}|${state.stemCount}`;

            let entry;
            if (stemResultCache.has(cacheKey)) {
                entry = stemResultCache.get(cacheKey);
                // Refresh LRU order so recently used splits stay cached
                stemResultCache.delete(cacheKey);
                stemResultCache.set(cacheKey, entry);
            } else {
                const clipBuffer = sliceAudioBuffer(ctx, sourceTrack.audioBuffer, startSec, endSec);
                const result = await runStemSeparation(
                    ctx,
                    clipBuffer,
                    state.stemCount,
                    separationAbort.signal,
                    setProgress,
                    getEffectiveComputeDevice()
                );
                entry = {
                    key: cacheKey,
                    title: sourceTrack.title,
                    artist: sourceTrack.artist || "",
                    ramOnly: !!sourceTrack.ramOnly,
                    startSec,
                    endSec,
                    clipMode: state.clipMode,
                    stemCount: state.stemCount,
                    clipDur: clipBuffer.duration,
                    stemMap: result.stemMap
                };
                // Keep up to 5 recent splits in session memory for instant song swapping
                if (stemResultCache.size >= MAX_SESSION_CACHE) {
                    const oldestKey = stemResultCache.keys().next().value;
                    stemResultCache.delete(oldestKey);
                }
                stemResultCache.set(cacheKey, entry);
            }

            refreshCacheHint();
            await openCachedSplit(entry, true);

            window.trackFeatureUsed?.("stem_mixer_ai_separated", `${state.stemCount}stem`);
        } catch (err) {
            if (err && err.message !== "aborted") {
                console.error("[StemMixer] AI separation failed:", err);
                notify(`AI separation failed: ${err.message || "Try 30s loop or 4-stem mode."}`);
            }
        } finally {
            isSeparating = false;
            separationAbort = null;
            dom.progressBox.classList.add("hidden");
            dom.separateBtn.disabled = false;
            dom.suggestBtn.disabled = false;
            updatePreviewButtonUI();
        }
    }

    // ---------- Mode, Mount & Wiring ----------
    function setMode(nextMode) {
        if (nextMode !== "closed" && !isDesktop()) {
            notify("FOH Stem Mixer works on desktop only.");
            return;
        }
        if (nextMode !== "closed") ensureMounted();
        state.mode = nextMode;
        saveWindowState(state);

        document.getElementById("send-demo-to-stems")?.classList.toggle("selected", nextMode !== "closed");
        if (!mounted) return;

        if (nextMode === "closed") {
            audioBus.stopPreview(false);
            audioBus.stopConsole(false);
            audioBus.releaseBridge();
            rootEl.classList.add("hidden");
        } else {
            rootEl.setAttribute("data-mode", nextMode);
            rootEl.classList.remove("hidden");
            applyWindowGeometry(rootEl, state, () => waveformPicker?.redraw());
            bringMixerToFront(rootEl);
            syncVolumeUI();
        }
    }

    function ensureMounted() {
        if (mounted) return;
        mounted = true;

        rootEl = document.createElement("aside");
        rootEl.id = "mire-stem-mixer";
        rootEl.className = "hidden";
        rootEl.setAttribute("data-mode", "expanded");
        rootEl.setAttribute("aria-label", "FOH Stem Mixer");
        rootEl.innerHTML = buildStemMixerMarkup();
        document.body.appendChild(rootEl);
        dom = queryStemMixerDom(rootEl);

        audioBus = createStemAudioBus({
            onBridgeState: updateBridgeStatusUI,
            onPreviewTick: (sec) => waveformPicker?.setPlayhead(sec),
            onPreviewStop: () => {
                updatePreviewButtonUI();
                waveformPicker?.setPlayhead(-1);
            },
            onConsoleTick: (cur, dur) => {
                if (!isSeekingConsole && dur > 0) {
                    dom.consoleSeek.value = String((cur / dur) * 100);
                    dom.consoleElapsedTime.textContent = formatTimeShort(cur);
                }
                consoleView?.updateMeters();
            },
            onConsoleStop: (offset) => {
                consoleView?.clearMeters();
                updateConsoleTransportUI();
                updateMiniBarUI();
                const dur = audioBus.getClipDuration();
                if (dur > 0) {
                    dom.consoleSeek.value = String((offset / dur) * 100);
                    dom.consoleElapsedTime.textContent = formatTimeShort(offset);
                }
            }
        });

        waveformPicker = createWaveformPicker({
            rootEl,
            wsHost: dom.wsHost,
            canvas: dom.fallbackCanvas,
            emptyEl: dom.waveEmpty,
            onRegionChange: (s, e) => {
                clipStart = s;
                clipEnd = e;
                updateClipRangeUI();
            },
            onRegionCommit: (s, e) => {
                clipStart = s;
                clipEnd = e;
                updateClipRangeUI();
                restartPreviewIfActive();
            }
        });

        consoleView = createConsoleView({
            rackEl: dom.rack,
            audioBus,
            onMixChange: updateMiniBarUI
        });

        wireEvents();
        initDragAndResize({
            rootEl,
            dragHandles: [dom.header, dom.miniBar],
            state,
            onGeometryChange: () => waveformPicker?.redraw()
        });

        if (window.mireAudioBridge?.subscribeVolume && !unsubVolume) {
            unsubVolume = window.mireAudioBridge.subscribeVolume(syncVolumeUI);
        }

        updateStemModeCardsUI();
        updateDeviceMenuUI();
        updateClipRangeUI();
        updateConsoleTransportUI();
        syncVolumeUI();
        refreshEqDemoGrabButton();
    }

    function wireEvents() {
        dom.minimizeBtn.addEventListener("click", () => setMode("minimized"));
        dom.expandBtn.addEventListener("click", () => setMode("expanded"));
        dom.closeBtn.addEventListener("click", () => setMode("closed"));
        dom.miniCloseBtn.addEventListener("click", () => setMode("closed"));

        dom.infoBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const hidden = dom.infoPopover.classList.toggle("hidden");
            dom.infoBtn.setAttribute("aria-expanded", String(!hidden));
            if (!hidden) refreshCacheHint();
        });
        dom.clearCacheBtn.addEventListener("click", async (e) => {
            e.stopPropagation();
            dom.clearCacheBtn.disabled = true;
            await clearCachedModels();
            await refreshCacheHint();
            notify("Cleared cached AI stem models.");
        });
        document.addEventListener("click", (e) => {
            if (!dom.infoPopover.classList.contains("hidden") && !e.target.closest(".sm-info-popover, .sm-info-btn")) {
                dom.infoPopover.classList.add("hidden");
                dom.infoBtn.setAttribute("aria-expanded", "false");
            }
            if (dom.downloadMenu && !dom.downloadMenu.classList.contains("hidden") && !e.target.closest(".sm-download-wrap")) {
                dom.downloadMenu.classList.add("hidden");
                dom.downloadBtn.setAttribute("aria-expanded", "false");
            }
            if (dom.deviceMenu && !dom.deviceMenu.classList.contains("hidden") && !e.target.closest(".sm-split-btn-wrap")) {
                dom.deviceMenu.classList.add("hidden");
                dom.deviceToggleBtn.setAttribute("aria-expanded", "false");
            }
        });

        // File upload, demo, EQ Demo grab, and panel drag-and-drop
        const openPicker = () => dom.fileInput.click();
        dom.loadFileBtn.addEventListener("click", openPicker);
        dom.waveEmpty.addEventListener("click", openPicker);
        dom.fileInput.addEventListener("change", (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) loadAudioSource({ file, sourceLabel: "Local File" });
        });
        dom.grabEqBtn.addEventListener("click", () => {
            const info = window.mireAudioBridge?.getDemoTrackSource?.("custom-eq-track");
            if (info) loadAudioSource(info);
            else notify("Upload a song in the EQ Demo first.");
        });

        let dragDepth = 0;
        rootEl.addEventListener("dragenter", (e) => {
            if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
            e.preventDefault();
            dragDepth++;
            dom.dropOverlay.classList.remove("hidden");
        });
        rootEl.addEventListener("dragover", (e) => {
            if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
        });
        rootEl.addEventListener("dragleave", () => {
            dragDepth = Math.max(0, dragDepth - 1);
            if (dragDepth === 0) dom.dropOverlay.classList.add("hidden");
        });
        rootEl.addEventListener("drop", (e) => {
            dragDepth = 0;
            dom.dropOverlay.classList.add("hidden");
            const file = e.dataTransfer?.files?.[0];
            if (!file) return;
            e.preventDefault();
            loadAudioSource({ file, sourceLabel: "Dropped File" });
        });

        // Clip mode & chorus suggestion
        const setClipMode = (mode) => {
            if (state.clipMode === mode) return;
            state.clipMode = mode;
            saveWindowState(state);
            updateClipRangeUI();
            waveformPicker.syncRegion(clipStart, clipEnd, state.clipMode);
            restartPreviewIfActive();
        };
        dom.clipPillLoop.addEventListener("click", () => setClipMode("loop30"));
        dom.clipPillFull.addEventListener("click", () => setClipMode("full"));

        dom.suggestBtn.addEventListener("click", () => {
            if (!sourceTrack?.audioBuffer) return;
            state.clipMode = "loop30";
            saveWindowState(state);
            const suggested = suggestBestClipWindow(sourceTrack.audioBuffer, DEFAULT_CLIP_LEN);
            clipStart = suggested.start;
            clipEnd = suggested.end;
            updateClipRangeUI();
            waveformPicker.syncRegion(clipStart, clipEnd, state.clipMode);
            restartPreviewIfActive();
        });

        const togglePreviewLoop = () => {
            if (!sourceTrack || isDecoding || isSeparating) return;
            if (audioBus.isPreviewPlaying()) {
                audioBus.stopPreview(true);
            } else {
                const s = state.clipMode === "full" ? 0 : clipStart;
                const e = state.clipMode === "full" ? sourceTrack.duration : clipEnd;
                audioBus.startPreview(sourceTrack.audioBuffer, s, e);
                updatePreviewButtonUI();
            }
        };

        dom.previewBtn.addEventListener("click", () => {
            dom.previewBtn.blur();
            togglePreviewLoop();
        });

        // 4-Stem vs 6-Stem cards
        dom.modeCard4.addEventListener("click", () => { state.stemCount = 4; saveWindowState(state); updateStemModeCardsUI(); renderSessionCacheUI(); });
        dom.modeCard6.addEventListener("click", () => { state.stemCount = 6; saveWindowState(state); updateStemModeCardsUI(); renderSessionCacheUI(); });

        dom.openCachedBtn?.addEventListener("click", () => {
            dom.openCachedBtn.blur();
            const match = findCachedSplitForCurrentTrack();
            if (match) openCachedSplit(match, true);
        });

        dom.sessionSelect?.addEventListener("change", () => {
            const key = dom.sessionSelect.value;
            dom.sessionSelect.blur();
            const entry = stemResultCache.get(key);
            if (entry) openCachedSplit(entry, true);
        });

        // Download stems dropdown (WAV / FLAC inside one .zip)
        dom.downloadBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            if (isExporting) return;
            const activeEntry = activeCacheKey ? stemResultCache.get(activeCacheKey) : null;
            if (activeEntry?.ramOnly) {
                notify("Previews and tab captures stay in memory only — upload your own track to export stems.");
                return;
            }
            const hidden = dom.downloadMenu.classList.toggle("hidden");
            dom.downloadBtn.setAttribute("aria-expanded", String(!hidden));
        });

        dom.downloadMenu?.addEventListener("click", async (e) => {
            const opt = e.target.closest(".sm-download-opt");
            if (!opt || isExporting) return;
            const format = opt.dataset.format === "flac" ? "flac" : "wav";
            dom.downloadMenu.classList.add("hidden");
            dom.downloadBtn.setAttribute("aria-expanded", "false");
            dom.downloadBtn.blur();

            const stems = audioBus.getStems();
            if (!stems.length) return;

            isExporting = true;
            dom.downloadBtn.disabled = true;
            try {
                await exportStemsAsZip({
                    stems,
                    trackTitle: activeConsoleTitle,
                    format,
                    onProgress: (msg) => { dom.downloadBtn.textContent = msg; }
                });
                notify(`Downloaded ${stems.length} ${format.toUpperCase()} stems as ZIP.`);
            } catch (err) {
                console.error("[StemMixer] Export failed:", err);
                notify(err?.message || "Stem export failed. Try WAV format.");
            } finally {
                isExporting = false;
                dom.downloadBtn.disabled = false;
                dom.downloadBtn.textContent = "Download ▾";
            }
        });

        dom.separateBtn.addEventListener("click", () => {
            dom.separateBtn.blur();
            dom.deviceMenu?.classList.add("hidden");
            dom.deviceToggleBtn?.setAttribute("aria-expanded", "false");
            handleSeparateClick();
        });
        dom.deviceToggleBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            if (isSeparating) return;
            updateDeviceMenuUI();
            const hidden = dom.deviceMenu.classList.toggle("hidden");
            dom.deviceToggleBtn.setAttribute("aria-expanded", String(!hidden));
        });
        dom.deviceMenu?.addEventListener("click", (e) => {
            const opt = e.target.closest(".sm-device-opt");
            if (!opt || opt.disabled) return;
            const dev = opt.dataset.device;
            if (dev === "gpu" || dev === "igpu" || dev === "cpu") {
                state.computeDevice = dev;
                saveWindowState(state);
                updateDeviceMenuUI();
            }
            dom.deviceMenu.classList.add("hidden");
            dom.deviceToggleBtn.setAttribute("aria-expanded", "false");
            dom.deviceToggleBtn.blur();
        });
        dom.cancelSepBtn.addEventListener("click", () => separationAbort?.abort());

        // Console transport & reset
        const toggleConsolePlay = async () => {
            if (audioBus.isConsolePlaying()) {
                audioBus.stopConsole(true);
            } else {
                await audioBus.playConsole();
                updateConsoleTransportUI();
                updateMiniBarUI();
            }
        };
        dom.consolePlayBtn.addEventListener("click", () => {
            dom.consolePlayBtn.blur();
            toggleConsolePlay();
        });
        dom.miniPlayBtn.addEventListener("click", () => {
            dom.miniPlayBtn.blur();
            toggleConsolePlay();
        });
        dom.consoleLoopBtn.addEventListener("click", () => {
            dom.consoleLoopBtn.blur();
            state.loop = !state.loop;
            saveWindowState(state);
            audioBus.setLoop(state.loop);
            updateConsoleTransportUI();
        });

        dom.consoleSeek.addEventListener("mousedown", () => { isSeekingConsole = true; });
        dom.consoleSeek.addEventListener("input", () => {
            const sec = ((parseFloat(dom.consoleSeek.value) || 0) / 100) * audioBus.getClipDuration();
            dom.consoleElapsedTime.textContent = formatTimeShort(sec);
        });
        dom.consoleSeek.addEventListener("change", () => {
            isSeekingConsole = false;
            const sec = ((parseFloat(dom.consoleSeek.value) || 0) / 100) * audioBus.getClipDuration();
            audioBus.seekConsole(sec);
        });

        dom.resetMixBtn.addEventListener("click", () => {
            dom.resetMixBtn.blur();
            audioBus.resetMix();
            consoleView.syncStripStates();
            updateMiniBarUI();
        });
        dom.backSetupBtn.addEventListener("click", () => {
            dom.backSetupBtn.blur();
            audioBus.stopConsole(true);
            refreshEqDemoGrabButton();
            switchView("setup");
        });

        // Master volume bridge
        dom.masterVolBtn.addEventListener("click", () => window.mireAudioBridge?.toggleMute());
        dom.masterVolSlider.addEventListener("input", () => window.mireAudioBridge?.setVolume(dom.masterVolSlider.value));

        const isMixerShortcutContext = (e) => {
            if (!mounted || state.mode !== "expanded") return false;
            if (e.ctrlKey || e.metaKey || e.altKey) return false;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
            const inputType = tag === "input" ? String(e.target.type || "text").toLowerCase() : "";
            if (tag === "textarea" || tag === "select" || e.target?.isContentEditable) return false;
            if (tag === "input" && inputType !== "range" && inputType !== "checkbox" && inputType !== "button") return false;
            if (currentView === "setup") return !!sourceTrack && !isDecoding && !isSeparating;
            if (currentView === "console") return (audioBus?.getStems()?.length || 0) > 0;
            return false;
        };

        // Block Space keyup in capture phase so focused buttons never double-trigger on key release
        document.addEventListener("keyup", (e) => {
            if ((e.key === " " || e.code === "Space") && isMixerShortcutContext(e)) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);

        // Keyboard shortcuts when FOH Stem Mixer is open (capture phase):
        // - Setup view: Space toggles Preview Loop
        // - Console view: 1-6 quick-press cycles Solo -> Mute -> Normal · Space Play/Pause · Space x2 Clear all
        document.addEventListener("keydown", (e) => {
            if (!isMixerShortcutContext(e)) return;

            if (currentView === "setup") {
                if (e.key === " " || e.code === "Space") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.repeat) return;
                    togglePreviewLoop();
                }
                return;
            }

            const stems = audioBus.getStems();

            if (e.key === " " || e.code === "Space") {
                e.preventDefault();
                e.stopPropagation();
                if (e.repeat) return;

                const hasActiveSoloOrMute = stems.some((s) => s.solo || s.mute);
                if (!hasActiveSoloOrMute && !spaceTapTimer) {
                    // Nothing to clear -> instant 0ms Play/Pause!
                    toggleConsolePlay();
                    return;
                }

                if (spaceTapTimer) {
                    // Quick double-tap Space: clear all Solos & Mutes seamlessly without interrupting playback
                    clearTimeout(spaceTapTimer);
                    spaceTapTimer = null;
                    lastChannelKeyTime = {};
                    audioBus.clearSolosAndMutes();
                    consoleView.syncStripStates();
                    updateMiniBarUI();
                } else {
                    spaceTapTimer = setTimeout(() => {
                        spaceTapTimer = null;
                        toggleConsolePlay();
                    }, SPACE_DOUBLE_TAP_MS);
                }
                return;
            }

            const num = parseInt(e.key, 10);
            if (num >= 1 && num <= stems.length) {
                e.preventDefault();
                e.stopPropagation();
                if (e.repeat) return;

                const idx = num - 1;
                const st = stems[idx];
                const now = performance.now();
                const isQuickTap = (now - (lastChannelKeyTime[idx] || 0)) <= QUICK_CYCLE_MS;

                if (!st.solo && !st.mute) {
                    st.solo = true;
                    st.mute = false;
                    lastChannelKeyTime[idx] = now;
                } else if (st.solo) {
                    if (isQuickTap) {
                        st.solo = false;
                        st.mute = true;
                        lastChannelKeyTime[idx] = now;
                    } else {
                        st.solo = false;
                        st.mute = false;
                        lastChannelKeyTime[idx] = 0;
                    }
                } else if (st.mute) {
                    st.solo = false;
                    st.mute = false;
                    lastChannelKeyTime[idx] = 0;
                }

                audioBus.applyGains(true);
                consoleView.syncStripStates();
                updateMiniBarUI();
            }
        }, true);
    }

    // ---------- Public API & Viewport Guard ----------
    window.openStemMixer = (mode = "expanded") => {
        if (!isDesktop()) return notify("FOH Stem Mixer works on desktop only.");
        setMode(mode === "minimized" ? "minimized" : "expanded");
        refreshEqDemoGrabButton();
    };
    window.closeStemMixer = () => { if (mounted) setMode("closed"); };
    window.toggleStemMixer = () => {
        if (!isDesktop()) return notify("FOH Stem Mixer works on desktop only.");
        if (!mounted || state.mode === "closed") {
            setMode("expanded");
            refreshEqDemoGrabButton();
        } else {
            setMode("closed");
        }
    };
    window.openStemMixerWithTrack = (trackInfo) => {
        if (!isDesktop()) return notify("FOH Stem Mixer works on desktop only.");
        setMode("expanded");
        refreshEqDemoGrabButton();
        if (trackInfo && (trackInfo.file || trackInfo.url)) loadAudioSource(trackInfo);
    };

    window.addEventListener("resize", () => {
        if (!mounted || state.mode === "closed") return;
        if (!isDesktop()) {
            audioBus.stopPreview(false);
            audioBus.stopConsole(false);
            audioBus.releaseBridge();
            rootEl.classList.add("hidden");
            document.getElementById("send-demo-to-stems")?.classList.remove("selected");
            return;
        }
        rootEl.classList.remove("hidden");
        applyWindowGeometry(rootEl, state, () => waveformPicker?.redraw());
    });

    const boot = () => {
        if (isDesktop() && (state.mode === "expanded" || state.mode === "minimized")) {
            setMode(state.mode);
        }
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
})();
