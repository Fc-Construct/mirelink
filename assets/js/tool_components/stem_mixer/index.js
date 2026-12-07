// Standalone Floating FOH Stem Mixer — Main Orchestrator & Public Bridge API.
// Coordinates windowChrome, waveformPicker, separator, audioBus, and consoleView.

import {
    DEFAULT_CLIP_LEN,
    SVG,
    isDesktop,
    notify,
    formatTimeShort,
    suggestBestClipWindow,
    sliceAudioBuffer
} from "./constants.js";
import { loadWindowState, saveWindowState, applyWindowGeometry, bringMixerToFront, initDragAndResize } from "./windowChrome.js";
import { createStemAudioBus } from "./audioBus.js";
import { createWaveformPicker } from "./waveformPicker.js";
import { createConsoleView } from "./consoleView.js";
import { runStemSeparation, isModelCached, getCachedModelsSummary, clearCachedModels, AI_MODELS } from "./separator.js";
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
    const stemResultCache = new Map();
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
    async function loadAudioSource({ file, url, title, artist, sourceLabel }) {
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

            let stemMap;
            let clipDur;
            if (stemResultCache.has(cacheKey)) {
                const cached = stemResultCache.get(cacheKey);
                stemMap = cached.stemMap;
                clipDur = cached.clipDur;
            } else {
                const clipBuffer = sliceAudioBuffer(ctx, sourceTrack.audioBuffer, startSec, endSec);
                const result = await runStemSeparation(
                    ctx,
                    clipBuffer,
                    state.stemCount,
                    separationAbort.signal,
                    setProgress
                );
                stemMap = result.stemMap;
                clipDur = clipBuffer.duration;
                // Keep up to 3 recent splits in session memory for instant re-entry
                if (stemResultCache.size >= 3) {
                    const oldestKey = stemResultCache.keys().next().value;
                    stemResultCache.delete(oldestKey);
                }
                stemResultCache.set(cacheKey, { stemMap, clipDur });
            }

            const stems = audioBus.loadStems(stemMap, state.stemCount, clipDur);
            audioBus.setLoop(state.loop);
            consoleView.render(stems);

            dom.consoleTrackName.textContent = sourceTrack.artist
                ? `${sourceTrack.title} — ${sourceTrack.artist}`
                : sourceTrack.title;
            const rangeTxt = state.clipMode === "full"
                ? `Full Track (${formatTimeShort(clipDur)})`
                : `${formatTimeShort(startSec)} – ${formatTimeShort(endSec)} (${Math.round(clipDur)}s)`;
            dom.consoleTrackSub.textContent = `${rangeTxt} · ${state.stemCount} Stems`;
            if (dom.shortcutKeyRange) {
                dom.shortcutKeyRange.textContent = `1–${stems.length}`;
            }
            lastChannelKeyTime = {};
            dom.consoleTotalTime.textContent = formatTimeShort(clipDur);
            dom.consoleElapsedTime.textContent = "00:00";
            dom.consoleSeek.value = "0";

            refreshCacheHint();
            switchView("console");

            // Let the browser finish painting the console rack before starting audio
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            await audioBus.playConsole(0, { warmStart: true });
            updateConsoleTransportUI();
            updateMiniBarUI();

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
        dom.modeCard4.addEventListener("click", () => { state.stemCount = 4; saveWindowState(state); updateStemModeCardsUI(); });
        dom.modeCard6.addEventListener("click", () => { state.stemCount = 6; saveWindowState(state); updateStemModeCardsUI(); });

        dom.separateBtn.addEventListener("click", () => {
            dom.separateBtn.blur();
            handleSeparateClick();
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
