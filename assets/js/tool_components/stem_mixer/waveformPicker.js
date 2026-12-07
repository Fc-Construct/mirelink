// Interactive Waveform + 30-Second Loop Selector
// Primary: lazy-loaded wavesurfer.js v7 + Regions plugin from CDN.
// Fallback: crisp native Canvas waveform with draggable/resizable selection handles.

import { DEFAULT_CLIP_LEN, MIN_CLIP_LEN, MAX_CLIP_LEN } from "./constants.js";

let wsLibsPromise = null;

function loadWaveSurferLibs() {
    if (!wsLibsPromise) {
        wsLibsPromise = Promise.all([
            import("https://cdn.jsdelivr.net/npm/wavesurfer.js@7/+esm"),
            import("https://cdn.jsdelivr.net/npm/wavesurfer.js@7/dist/plugins/regions.esm.js")
        ])
            .then(([wsMod, regMod]) => ({
                WaveSurfer: wsMod.default || wsMod,
                RegionsPlugin: regMod.default || regMod
            }))
            .catch(() => null);
    }
    return wsLibsPromise;
}

function computePeaks(audioBuffer, numBars = 240) {
    const ch0 = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.floor(ch0.length / numBars));
    const peaks = new Float32Array(numBars);
    let maxPeak = 0.01;
    for (let i = 0; i < numBars; i++) {
        const start = i * step;
        const end = Math.min(ch0.length, start + step);
        let peak = 0;
        const stride = Math.max(1, Math.floor((end - start) / 128));
        for (let j = start; j < end; j += stride) {
            const v = Math.abs(ch0[j]);
            if (v > peak) peak = v;
        }
        peaks[i] = peak;
        if (peak > maxPeak) maxPeak = peak;
    }
    for (let i = 0; i < numBars; i++) peaks[i] /= maxPeak;
    return peaks;
}

export function createWaveformPicker({ rootEl, wsHost, canvas, emptyEl, onRegionChange, onRegionCommit }) {
    let waveSurfer = null;
    let wsRegions = null;
    let usingFallback = false;
    let peaks = null;
    let track = null;
    let clipMode = "loop30";
    let startSec = 0;
    let endSec = DEFAULT_CLIP_LEN;
    let dragState = null;

    function destroyWS() {
        if (waveSurfer) {
            try { waveSurfer.destroy(); } catch (_) {}
            waveSurfer = null;
        }
        wsRegions = null;
    }

    function drawFallback(playheadSec = -1) {
        if (!canvas || !track || !peaks) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(200, Math.round(rect.width || 620));
        const h = Math.max(60, Math.round(rect.height || 90));
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
        }
        const ctx = canvas.getContext("2d");
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);

        const cs = window.getComputedStyle(rootEl);
        const accent = (cs.getPropertyValue("--accent-color") || "#3b82f6").trim();
        const muted = (cs.getPropertyValue("--font-color-inputs") || "#888888").trim();

        const dur = Math.max(0.01, track.duration);
        const selStartX = clipMode === "full" ? 0 : (startSec / dur) * w;
        const selEndX = clipMode === "full" ? w : (endSec / dur) * w;

        ctx.fillStyle = "rgba(96, 165, 250, 0.16)";
        ctx.fillRect(selStartX, 0, Math.max(2, selEndX - selStartX), h);

        const barW = w / peaks.length;
        const midY = h / 2;
        for (let i = 0; i < peaks.length; i++) {
            const x = i * barW;
            const barH = Math.max(3, peaks[i] * (h * 0.78));
            const inSel = x + barW >= selStartX && x <= selEndX;
            ctx.fillStyle = inSel ? accent : muted;
            ctx.globalAlpha = inSel ? 0.92 : 0.35;
            ctx.fillRect(x + 0.5, midY - barH / 2, Math.max(1.2, barW - 1.1), barH);
        }
        ctx.globalAlpha = 1;

        if (clipMode === "loop30") {
            ctx.fillStyle = accent;
            ctx.fillRect(selStartX, 0, 2.5, h);
            ctx.fillRect(Math.max(0, selEndX - 2.5), 0, 2.5, h);
        }

        if (playheadSec >= 0 && playheadSec <= dur) {
            const px = (playheadSec / dur) * w;
            ctx.fillStyle = (cs.getPropertyValue("--font-color-primary") || "#ffffff").trim();
            ctx.fillRect(px - 1, 0, 2, h);
        }
        ctx.restore();
    }

    function syncRegion(nextStart = startSec, nextEnd = endSec, nextMode = clipMode) {
        startSec = nextStart;
        endSec = nextEnd;
        clipMode = nextMode;
        if (!track) return;

        if (usingFallback) {
            drawFallback();
            return;
        }
        if (!wsRegions) return;
        wsRegions.clearRegions();
        if (clipMode === "loop30") {
            wsRegions.addRegion({
                start: startSec,
                end: endSec,
                color: "rgba(96, 165, 250, 0.22)",
                drag: true,
                resize: true,
                minLength: MIN_CLIP_LEN,
                maxLength: MAX_CLIP_LEN
            });
        } else {
            wsRegions.addRegion({
                start: 0,
                end: track.duration,
                color: "rgba(96, 165, 250, 0.14)",
                drag: false,
                resize: false
            });
        }
    }

    async function load(nextTrack, initStart, initEnd, initMode) {
        track = nextTrack;
        startSec = initStart;
        endSec = initEnd;
        clipMode = initMode;
        if (!track || !track.audioBuffer) return;

        destroyWS();
        peaks = computePeaks(track.audioBuffer);
        emptyEl.classList.add("hidden");

        const libs = await loadWaveSurferLibs();
        if (libs && libs.WaveSurfer && libs.RegionsPlugin && track.blobUrl) {
            usingFallback = false;
            canvas.classList.add("hidden");
            wsHost.classList.remove("hidden");
            wsHost.innerHTML = "";

            try {
                const cs = window.getComputedStyle(rootEl);
                const accent = (cs.getPropertyValue("--accent-color") || "#3b82f6").trim();
                const muted = (cs.getPropertyValue("--font-color-inputs") || "#6b7280").trim();
                const cursor = (cs.getPropertyValue("--font-color-primary") || "#ffffff").trim();

                wsRegions = libs.RegionsPlugin.create();
                waveSurfer = libs.WaveSurfer.create({
                    container: wsHost,
                    height: 102,
                    waveColor: muted,
                    progressColor: accent,
                    cursorColor: cursor,
                    cursorWidth: 2,
                    barWidth: 2,
                    barGap: 1,
                    barRadius: 2,
                    interact: true,
                    normalize: true,
                    plugins: [wsRegions]
                });

                waveSurfer.on("ready", () => syncRegion(startSec, endSec, clipMode));

                waveSurfer.on("interaction", (newTime) => {
                    if (clipMode !== "loop30" || !track) return;
                    const len = Math.max(MIN_CLIP_LEN, Math.min(MAX_CLIP_LEN, endSec - startSec || DEFAULT_CLIP_LEN));
                    const dur = track.duration;
                    startSec = Math.max(0, Math.min(dur - len, newTime - len / 2));
                    endSec = Math.min(dur, startSec + len);
                    syncRegion(startSec, endSec, clipMode);
                    onRegionCommit?.(startSec, endSec);
                });

                wsRegions.on("region-update", (region) => {
                    if (!track) return;
                    startSec = Math.max(0, region.start);
                    endSec = Math.min(track.duration, region.end);
                    onRegionChange?.(startSec, endSec);
                });

                wsRegions.on("region-updated", (region) => {
                    if (!track) return;
                    const dur = track.duration;
                    let s = Math.max(0, region.start);
                    let e = Math.min(dur, region.end);
                    if (e - s < MIN_CLIP_LEN) e = Math.min(dur, s + MIN_CLIP_LEN);
                    if (e - s > MAX_CLIP_LEN) e = Math.min(dur, s + MAX_CLIP_LEN);
                    startSec = s;
                    endSec = e;
                    onRegionCommit?.(startSec, endSec);
                });

                await waveSurfer.load(track.blobUrl);
                return;
            } catch (_) {
                destroyWS();
            }
        }

        usingFallback = true;
        wsHost.classList.add("hidden");
        canvas.classList.remove("hidden");
        drawFallback();
    }

    function setPlayhead(sec) {
        if (!track) return;
        if (usingFallback) {
            drawFallback(sec);
        } else if (waveSurfer && sec >= 0 && track.duration > 0) {
            try { waveSurfer.setTime(sec); } catch (_) {}
        }
    }

    // Wire canvas drag/resize interactions for fallback mode
    const getSecAtX = (clientX) => {
        const rect = canvas.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        return frac * (track ? track.duration : 1);
    };

    canvas.addEventListener("mousedown", (e) => {
        if (!track || clipMode !== "loop30") return;
        const rect = canvas.getBoundingClientRect();
        const dur = Math.max(0.01, track.duration);
        const sx = (startSec / dur) * rect.width;
        const ex = (endSec / dur) * rect.width;
        const localX = e.clientX - rect.left;

        let kind = "jump";
        if (Math.abs(localX - sx) <= 8) kind = "resize-start";
        else if (Math.abs(localX - ex) <= 8) kind = "resize-end";
        else if (localX > sx && localX < ex) kind = "move";

        const clickSec = getSecAtX(e.clientX);
        if (kind === "jump") {
            const len = Math.max(MIN_CLIP_LEN, Math.min(MAX_CLIP_LEN, endSec - startSec || DEFAULT_CLIP_LEN));
            startSec = Math.max(0, Math.min(dur - len, clickSec - len / 2));
            endSec = Math.min(dur, startSec + len);
            onRegionChange?.(startSec, endSec);
            drawFallback();
            kind = "move";
        }

        dragState = { kind, anchorSec: clickSec, origStart: startSec, origEnd: endSec };

        const onMove = (ev) => {
            if (!dragState || !track) return;
            const dSec = getSecAtX(ev.clientX) - dragState.anchorSec;
            const total = track.duration;
            if (dragState.kind === "move") {
                const len = dragState.origEnd - dragState.origStart;
                startSec = Math.max(0, Math.min(total - len, dragState.origStart + dSec));
                endSec = startSec + len;
            } else if (dragState.kind === "resize-start") {
                startSec = Math.max(0, Math.min(dragState.origEnd - MIN_CLIP_LEN, dragState.origStart + dSec));
                if (endSec - startSec > MAX_CLIP_LEN) startSec = endSec - MAX_CLIP_LEN;
            } else if (dragState.kind === "resize-end") {
                endSec = Math.min(total, Math.max(dragState.origStart + MIN_CLIP_LEN, dragState.origEnd + dSec));
                if (endSec - startSec > MAX_CLIP_LEN) endSec = startSec + MAX_CLIP_LEN;
            }
            onRegionChange?.(startSec, endSec);
            drawFallback();
        };

        const onUp = () => {
            dragState = null;
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", onUp);
            onRegionCommit?.(startSec, endSec);
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
    });

    return {
        load,
        syncRegion,
        setPlayhead,
        redraw: () => { if (usingFallback && track) drawFallback(); },
        destroy: destroyWS
    };
}
