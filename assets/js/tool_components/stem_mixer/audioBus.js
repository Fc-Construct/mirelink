// Synced multi-track Web Audio playback engine + window.mireAudioBridge integration.
// Handles both Setup loop previews and sample-locked 4/6-stem FOH playback.

import { STEM_PRESETS, FADER_UNITY, faderToGain } from "./constants.js";

export function createStemAudioBus({ onBridgeState, onPreviewTick, onPreviewStop, onConsoleTick, onConsoleStop }) {
    let fallbackCtx = null;
    let masterGain = null;

    // Setup preview state
    let previewSrc = null;
    let previewPlaying = false;
    let previewStartCtx = 0;
    let previewRaf = null;

    // FOH multi-stem state
    let stems = [];
    let clipDuration = 0;
    let loopEnabled = true;
    let playing = false;
    let startCtxTime = 0;
    let offsetSec = 0;
    let consoleRaf = null;

    const bridgeToken = {
        __mireStemMixer: true,
        currentTime: 0,
        pause: () => {
            stopPreview(false);
            stopConsole(false);
        }
    };

    function getAudioContext() {
        if (window.mireAudioBridge && typeof window.mireAudioBridge.getAudioContext === "function") {
            const ctx = window.mireAudioBridge.getAudioContext();
            if (ctx) return ctx;
        }
        if (!fallbackCtx) {
            fallbackCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        return fallbackCtx;
    }

    function ensureMaster() {
        const ctx = getAudioContext();
        if (!masterGain || masterGain.context !== ctx) {
            masterGain = ctx.createGain();
            masterGain.gain.value = 1;
        }
        return { ctx, masterGain };
    }

    function claimBridge() {
        const { ctx, masterGain: mg } = ensureMaster();
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const bridge = window.mireAudioBridge;
        if (bridge && typeof bridge.claimExternalAudio === "function") {
            bridge.claimExternalAudio(bridgeToken, mg, () => {
                stopPreview(false);
                stopConsole(false);
                onBridgeState?.(false);
            });
        } else {
            try { mg.disconnect(); } catch (_) {}
            mg.connect(ctx.destination);
        }
    }

    function setBridgePlaying(isLive) {
        window.mireAudioBridge?.setExternalPlaying?.(bridgeToken, isLive);
        onBridgeState?.(isLive);
    }

    function releaseBridge() {
        window.mireAudioBridge?.releaseExternalAudio?.(bridgeToken);
        onBridgeState?.(false);
    }

    // ---------- Setup Clip Preview ----------
    function startPreview(audioBuffer, startSec, endSec) {
        if (!audioBuffer) return;
        stopConsole(false);
        stopPreview(false);

        const { ctx, masterGain: mg } = ensureMaster();
        claimBridge();

        const loopDur = Math.max(0.5, endSec - startSec);
        const src = ctx.createBufferSource();
        src.buffer = audioBuffer;
        src.loop = true;
        src.loopStart = startSec;
        src.loopEnd = endSec;
        src.connect(mg);

        previewSrc = src;
        previewStartCtx = ctx.currentTime;
        previewPlaying = true;
        src.start(0, startSec);
        setBridgePlaying(true);

        const tick = () => {
            if (!previewPlaying) return;
            const cur = startSec + ((ctx.currentTime - previewStartCtx) % loopDur);
            onPreviewTick?.(cur);
            previewRaf = requestAnimationFrame(tick);
        };
        previewRaf = requestAnimationFrame(tick);
    }

    function stopPreview(notifyBridge = true) {
        if (previewRaf) {
            cancelAnimationFrame(previewRaf);
            previewRaf = null;
        }
        if (previewSrc) {
            try { previewSrc.stop(); } catch (_) {}
            try { previewSrc.disconnect(); } catch (_) {}
            previewSrc = null;
        }
        const was = previewPlaying;
        previewPlaying = false;
        onPreviewStop?.();
        if (was && notifyBridge && !playing) setBridgePlaying(false);
    }

    // ---------- FOH Multi-Stem Console Engine ----------
    function teardownNodes() {
        stems.forEach((st) => {
            if (st.sourceNode) {
                try { st.sourceNode.onended = null; st.sourceNode.stop(); } catch (_) {}
                try { st.sourceNode.disconnect(); } catch (_) {}
                st.sourceNode = null;
            }
            if (st.gainNode) {
                try { st.gainNode.disconnect(); } catch (_) {}
                st.gainNode = null;
            }
            if (st.analyserNode) {
                try { st.analyserNode.disconnect(); } catch (_) {}
                st.analyserNode = null;
            }
        });
    }

    function loadStems(stemMap, stemCount, duration) {
        stopConsole(false);
        teardownNodes();

        const { ctx, masterGain: mg } = ensureMaster();
        const presets = STEM_PRESETS[stemCount] || STEM_PRESETS[4];
        clipDuration = Math.max(0.1, duration);
        offsetSec = 0;

        stems = presets.map((p) => {
            const gainNode = ctx.createGain();
            const analyserNode = ctx.createAnalyser();
            analyserNode.fftSize = 256;
            analyserNode.smoothingTimeConstant = 0.72;
            gainNode.connect(analyserNode);
            analyserNode.connect(mg);

            return {
                ...p,
                buffer: stemMap[p.id],
                fader: FADER_UNITY,
                solo: false,
                mute: false,
                gainNode,
                analyserNode,
                meterData: new Uint8Array(analyserNode.fftSize),
                sourceNode: null
            };
        });

        applyGains(false);
        return stems;
    }

    function applyGains(smooth = true) {
        if (!stems.length) return;
        const anySolo = stems.some((s) => s.solo);
        const now = getAudioContext().currentTime;

        stems.forEach((st) => {
            const audible = anySolo ? (st.solo && !st.mute) : !st.mute;
            const target = audible ? faderToGain(st.fader) : 0;
            st.audible = audible;
            if (st.gainNode) {
                const param = st.gainNode.gain;
                param.cancelScheduledValues(now);
                if (smooth) {
                    // 4ms linear ramp: completely click-free while feeling instantaneous
                    param.setValueAtTime(param.value, now);
                    param.linearRampToValueAtTime(target, now + 0.004);
                } else {
                    param.setValueAtTime(target, now);
                }
            }
        });
    }

    async function playConsole(fromOffset = offsetSec, { warmStart = false } = {}) {
        if (!stems.length) return;
        stopPreview(false);

        stems.forEach((st) => {
            if (st.sourceNode) {
                try { st.sourceNode.onended = null; st.sourceNode.stop(); } catch (_) {}
                try { st.sourceNode.disconnect(); } catch (_) {}
                st.sourceNode = null;
            }
        });
        if (consoleRaf) {
            cancelAnimationFrame(consoleRaf);
            consoleRaf = null;
        }

        const { ctx, masterGain: mg } = ensureMaster();
        if (ctx.state === "suspended") {
            try { await ctx.resume(); } catch (_) {}
        }
        claimBridge();

        // Use a 150ms buffer on cold start right after GPU handoff (prevents hitching on Tab Capture / FLAC clips);
        // regular Play/Resume/Seek starts in 8ms for instant response.
        const startPos = Math.max(0, Math.min(clipDuration - 0.02, fromOffset || 0));
        const leadSec = warmStart ? 0.15 : 0.008;
        const syncTime = ctx.currentTime + leadSec;

        mg.gain.cancelScheduledValues(ctx.currentTime);
        mg.gain.setValueAtTime(0.0001, syncTime);
        mg.gain.linearRampToValueAtTime(1, syncTime + 0.006);

        stems.forEach((st, idx) => {
            if (!st.buffer || !st.gainNode) return;
            const src = ctx.createBufferSource();
            src.buffer = st.buffer;
            src.loop = loopEnabled;
            src.loopStart = 0;
            src.loopEnd = clipDuration;
            src.connect(st.gainNode);
            src.start(syncTime, startPos);

            if (idx === 0) {
                src.onended = () => {
                    if (playing && !loopEnabled && st.sourceNode === src) {
                        offsetSec = 0;
                        stopConsole(true, true);
                    }
                };
            }
            st.sourceNode = src;
        });

        offsetSec = startPos;
        startCtxTime = syncTime;
        playing = true;
        applyGains(false);
        setBridgePlaying(true);

        const tick = () => {
            if (!playing) return;
            const raw = Math.max(0, ctx.currentTime - startCtxTime);
            const cur = loopEnabled && clipDuration > 0
                ? (offsetSec + raw) % clipDuration
                : Math.min(clipDuration, offsetSec + raw);
            onConsoleTick?.(cur, clipDuration, stems);
            consoleRaf = requestAnimationFrame(tick);
        };
        consoleRaf = requestAnimationFrame(tick);
    }

    function stopConsole(notifyBridge = true, resetToZero = false) {
        if (consoleRaf) {
            cancelAnimationFrame(consoleRaf);
            consoleRaf = null;
        }
        if (playing && !resetToZero) {
            const elapsed = Math.max(0, getAudioContext().currentTime - startCtxTime);
            const pos = offsetSec + elapsed;
            offsetSec = loopEnabled && clipDuration > 0 ? pos % clipDuration : Math.min(clipDuration, pos);
        } else if (resetToZero) {
            offsetSec = 0;
        }

        stems.forEach((st) => {
            if (st.sourceNode) {
                try { st.sourceNode.onended = null; st.sourceNode.stop(); } catch (_) {}
                try { st.sourceNode.disconnect(); } catch (_) {}
                st.sourceNode = null;
            }
        });

        const was = playing;
        playing = false;
        onConsoleStop?.(offsetSec);
        if (was && notifyBridge && !previewPlaying) setBridgePlaying(false);
    }

    function seekConsole(sec) {
        offsetSec = Math.max(0, Math.min(clipDuration, sec));
        if (playing) playConsole(offsetSec);
    }

    function setLoop(next) {
        loopEnabled = !!next;
        stems.forEach((st) => {
            if (st.sourceNode) st.sourceNode.loop = loopEnabled;
        });
    }

    function resetMix() {
        stems.forEach((st) => {
            st.fader = FADER_UNITY;
            st.solo = false;
            st.mute = false;
        });
        applyGains(true);
    }

    function clearSolosAndMutes() {
        stems.forEach((st) => {
            st.solo = false;
            st.mute = false;
        });
        applyGains(true);
    }

    return {
        getAudioContext,
        releaseBridge,
        startPreview,
        stopPreview,
        isPreviewPlaying: () => previewPlaying,
        loadStems,
        getStems: () => stems,
        getClipDuration: () => clipDuration,
        isConsolePlaying: () => playing,
        playConsole,
        stopConsole,
        seekConsole,
        setLoop,
        applyGains,
        resetMix,
        clearSolosAndMutes
    };
}
