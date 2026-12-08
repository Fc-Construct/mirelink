// Background Web Worker for On-Device AI Stem Separation (4-Stem & 6-Stem)
// Keeps MIRElink's UI responsive during inference and supports instant Cancel termination.

import { fetchOrLoadCachedModel } from "./modelCache.js";

const ORT_VERSION = "1.21.0";
const ORT_CDN_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const ORT_MODULE_URL = `${ORT_CDN_BASE}ort.webgpu.min.mjs`;
const DEMUCS_WEB_URL = "https://cdn.jsdelivr.net/npm/demucs-web@1.0.2/+esm";

// HTDemucs 6-stem ONNX contract (44.1 kHz stereo, ~7.8s fixed window)
const SIX_STEM_SEGMENT = 343980;
const SIX_STEM_OVERLAP = 0.25;
const SIX_STEM_NAMES = ["drums", "bass", "other", "vocals", "guitar", "piano"];

let ortModule = null;
let demucs4Processor = null;
let demucs4Backend = null;
let session6s = null;
let session6sBackend = null;

function postProgress(id, label, pct) {
    const safePct = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
    self.postMessage({ type: "progress", id, label, pct: safePct });
}

function applyEdgeMicroFade(arr, fadeSamples = 220) {
    if (!arr || arr.length < fadeSamples * 2) return;
    for (let i = 0; i < fadeSamples; i++) {
        const g = i / fadeSamples;
        arr[i] *= g;
        arr[arr.length - 1 - i] *= g;
    }
}

async function loadOrt() {
    if (ortModule) return ortModule;
    const mod = await import(ORT_MODULE_URL);
    const ort = mod.default && mod.default.InferenceSession ? mod.default : mod;
    ort.env.wasm.wasmPaths = ORT_CDN_BASE;
    // Only enable multi-threaded WASM when Cross-Origin Isolation headers are present
    ort.env.wasm.numThreads = self.crossOriginIsolated
        ? Math.min(4, (self.navigator && self.navigator.hardwareConcurrency) || 4)
        : 1;
    ortModule = ort;
    return ort;
}

function isFirefoxBrowser() {
    return typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent || "");
}

async function hasUsableWebGPU(powerPreference = "high-performance") {
    // Firefox's wgpu WebGPU backend has known ONNX Runtime shader precision bugs
    // that can corrupt Float32 audio tensors into loud buzzsaw noise; use WASM there.
    if (isFirefoxBrowser()) return false;
    if (typeof navigator === "undefined" || !navigator.gpu) return false;
    try {
        const adapter = await navigator.gpu.requestAdapter({ powerPreference });
        return !!adapter;
    } catch (_) {
        return false;
    }
}

function validateAndSanitizeStems(stems) {
    let totalSamples = 0;
    let badSamples = 0;

    Object.values(stems).forEach(({ left, right }) => {
        [left, right].forEach((arr) => {
            if (!arr) return;
            totalSamples += arr.length;
            for (let i = 0; i < arr.length; i++) {
                const v = arr[i];
                if (!Number.isFinite(v)) {
                    badSamples++;
                    arr[i] = 0;
                } else if (v > 4.0 || v < -4.0) {
                    badSamples++;
                    arr[i] = v > 0 ? 1.0 : -1.0;
                } else if (v > 1.5) {
                    arr[i] = 1.5;
                } else if (v < -1.5) {
                    arr[i] = -1.5;
                }
            }
        });
    });

    const badRatio = totalSamples > 0 ? badSamples / totalSamples : 0;
    return { corrupted: badRatio > 0.005 };
}

// ---------- 4-Stem Engine (demucs-web + timcsy/demucs-web-onnx) ----------
async function ensure4StemProcessor(id, forceWasm = false, powerPreference = "high-performance") {
    if (demucs4Processor && (!forceWasm || demucs4Backend === "wasm")) {
        return { processor: demucs4Processor, backend: demucs4Backend };
    }
    demucs4Processor = null;
    demucs4Backend = null;
    // Free 6-stem session first to conserve GPU VRAM
    if (session6s) {
        try { await session6s.release?.(); } catch (_) {}
        session6s = null;
        session6sBackend = null;
    }

    const ort = await loadOrt();
    if (ort.env && ort.env.webgpu) {
        ort.env.webgpu.powerPreference = powerPreference;
    }
    const { buffer } = await fetchOrLoadCachedModel(4, (label, pct) => postProgress(id, label, pct));

    postProgress(id, "Loading demucs-web runtime...", 44);
    const demucsMod = await import(DEMUCS_WEB_URL);
    const DemucsProcessor = demucsMod.DemucsProcessor || demucsMod.default?.DemucsProcessor;
    if (!DemucsProcessor) throw new Error("Could not load DemucsProcessor from demucs-web");

    const webgpuOk = !forceWasm && await hasUsableWebGPU(powerPreference);
    const attempts = webgpuOk ? ["webgpu", "wasm"] : ["wasm"];
    let lastErr = null;

    for (const ep of attempts) {
        try {
            postProgress(id, `Initializing 4-Stem AI (${ep.toUpperCase()})...`, 48);
            const proc = new DemucsProcessor({
                ort,
                sessionOptions: {
                    executionProviders: [ep],
                    graphOptimizationLevel: "all",
                    enableMemPattern: false
                },
                onProgress: (info) => {
                    let raw = 0;
                    let segText = "";
                    if (typeof info === "number" && Number.isFinite(info)) {
                        raw = info > 1 ? info / 100 : info;
                    } else if (info && typeof info === "object") {
                        const p = Number(info.progress);
                        if (Number.isFinite(p)) raw = p > 1 ? p / 100 : p;
                        else if (Number.isFinite(info.currentSegment) && Number.isFinite(info.totalSegments) && info.totalSegments > 0) {
                            raw = info.currentSegment / info.totalSegments;
                        }
                        if (Number.isFinite(info.currentSegment) && Number.isFinite(info.totalSegments) && info.totalSegments > 0) {
                            const segNum = Math.min(info.totalSegments, Math.max(1, Math.round(info.currentSegment)));
                            segText = ` (part ${segNum}/${info.totalSegments})`;
                        }
                    }
                    const clamped = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0));
                    const mapped = 50 + clamped * 48;
                    postProgress(id, `Separating 4 stems${segText}...`, mapped);
                }
            });
            await proc.loadModel(buffer.slice(0));
            demucs4Processor = proc;
            demucs4Backend = ep;
            return { processor: proc, backend: ep };
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error("Failed to initialize 4-stem ONNX session");
}

async function run4Stem(id, left, right, forceWasm = false, powerPreference = "high-performance") {
    const { processor, backend } = await ensure4StemProcessor(id, forceWasm, powerPreference);
    postProgress(id, `Running HTDemucs 4-Stem (${backend.toUpperCase()})...`, 52);
    const res = await processor.separate(left, right);
    return {
        backend,
        stems: {
            drums:  { left: res.drums.left,  right: res.drums.right },
            bass:   { left: res.bass.left,   right: res.bass.right },
            other:  { left: res.other.left,  right: res.other.right },
            vocals: { left: res.vocals.left, right: res.vocals.right }
        }
    };
}

// ---------- 6-Stem Engine (kramp/htdemucs-6s-webgpu-onnx + overlap-add chunker) ----------
async function ensure6StemSession(id, forceWasm = false, powerPreference = "high-performance") {
    if (session6s && (!forceWasm || session6sBackend === "wasm")) {
        return { session: session6s, backend: session6sBackend };
    }
    if (session6s) {
        try { await session6s.release?.(); } catch (_) {}
        session6s = null;
        session6sBackend = null;
    }
    // Free 4-stem processor first to conserve GPU VRAM
    demucs4Processor = null;
    demucs4Backend = null;

    const ort = await loadOrt();
    if (ort.env && ort.env.webgpu) {
        ort.env.webgpu.powerPreference = powerPreference;
    }
    const { buffer } = await fetchOrLoadCachedModel(6, (label, pct) => postProgress(id, label, pct));
    const modelBytes = new Uint8Array(buffer);

    const webgpuOk = !forceWasm && await hasUsableWebGPU(powerPreference);
    const attempts = webgpuOk ? ["webgpu", "wasm"] : ["wasm"];
    let lastErr = null;

    for (const ep of attempts) {
        try {
            postProgress(id, `Compiling 6-Stem AI session (${ep.toUpperCase()})...`, 46);
            const sess = await ort.InferenceSession.create(modelBytes, {
                executionProviders: [ep],
                graphOptimizationLevel: "all",
                enableMemPattern: false
            });
            session6s = sess;
            session6sBackend = ep;
            return { session: sess, backend: ep };
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error("Failed to initialize 6-stem ONNX session");
}

function buildCrossfadeWindow(segLen, overlapSamples) {
    const win = new Float32Array(segLen);
    win.fill(1);
    const fade = Math.max(1, Math.min(overlapSamples, Math.floor(segLen / 2)));
    for (let i = 0; i < fade; i++) {
        const w = (i + 1) / (fade + 1);
        win[i] = w;
        win[segLen - 1 - i] = w;
    }
    return win;
}

async function run6Stem(id, left, right, forceWasm = false, powerPreference = "high-performance") {
    const ort = await loadOrt();
    const { session, backend } = await ensure6StemSession(id, forceWasm, powerPreference);

    const totalLen = left.length;
    const segLen = SIX_STEM_SEGMENT;
    const overlapSamples = Math.floor(segLen * SIX_STEM_OVERLAP);
    const stride = segLen - overlapSamples;
    const windowWeights = buildCrossfadeWindow(segLen, overlapSamples);

    // Build chunk start offsets covering the entire clip
    const starts = [0];
    if (totalLen > segLen) {
        let pos = stride;
        while (pos < totalLen - segLen) {
            starts.push(pos);
            pos += stride;
        }
        starts.push(Math.max(0, totalLen - segLen));
    }

    const outLeft = SIX_STEM_NAMES.map(() => new Float32Array(totalLen));
    const outRight = SIX_STEM_NAMES.map(() => new Float32Array(totalLen));
    const weightAcc = new Float32Array(totalLen);

    const inputName = (session.inputNames && session.inputNames[0]) || "mix";
    const outputName = (session.outputNames && session.outputNames[0]) || "stems";
    const chunkBuf = new Float32Array(2 * segLen);

    for (let c = 0; c < starts.length; c++) {
        const start = starts[c];
        const copyLen = Math.min(segLen, totalLen - start);
        const pct = 50 + (c / starts.length) * 46;
        postProgress(
            id,
            `Separating 6 stems — chunk ${c + 1}/${starts.length} (${backend.toUpperCase()})...`,
            pct
        );

        chunkBuf.fill(0);
        chunkBuf.set(left.subarray(start, start + copyLen), 0);
        chunkBuf.set(right.subarray(start, start + copyLen), segLen);

        const inputTensor = new ort.Tensor("float32", chunkBuf, [1, 2, segLen]);
        const feeds = { [inputName]: inputTensor };
        const outputs = await session.run(feeds);
        const outTensor = outputs[outputName] || outputs[Object.keys(outputs)[0]];
        const data = outTensor.data; // Shape: [1, 6, 2, segLen]

        const stemStride = 2 * segLen;
        for (let i = 0; i < copyLen; i++) {
            const w = starts.length === 1 ? 1 : windowWeights[i];
            const dstIdx = start + i;
            weightAcc[dstIdx] += w;
            for (let s = 0; s < 6; s++) {
                const base = s * stemStride;
                outLeft[s][dstIdx] += data[base + i] * w;
                outRight[s][dstIdx] += data[base + segLen + i] * w;
            }
        }

        try { inputTensor.dispose?.(); } catch (_) {}
        try { outTensor.dispose?.(); } catch (_) {}
    }

    // Normalize accumulated overlap weights
    for (let i = 0; i < totalLen; i++) {
        const inv = weightAcc[i] > 1e-6 ? 1 / weightAcc[i] : 1;
        for (let s = 0; s < 6; s++) {
            outLeft[s][i] *= inv;
            outRight[s][i] *= inv;
        }
    }

    const stems = {};
    SIX_STEM_NAMES.forEach((name, idx) => {
        stems[name] = { left: outLeft[idx], right: outRight[idx] };
    });

    return { backend, stems };
}

// ---------- Worker Message Loop ----------
self.addEventListener("message", async (e) => {
    const msg = e.data || {};
    if (msg.type !== "separate") return;
    const { id, stemCount, left, right, computeDevice = "gpu" } = msg;
    const forceCpu = computeDevice === "cpu";
    const powerPref = computeDevice === "igpu" ? "low-power" : "high-performance";

    try {
        let result = stemCount === 6
            ? await run6Stem(id, left, right, forceCpu, powerPref)
            : await run4Stem(id, left, right, forceCpu, powerPref);

        let check = validateAndSanitizeStems(result.stems);
        if (check.corrupted && result.backend === "webgpu") {
            postProgress(id, "GPU output glitch detected — retrying safely on CPU (WASM)...", 48);
            result = stemCount === 6
                ? await run6Stem(id, left, right, true, powerPref)
                : await run4Stem(id, left, right, true, powerPref);
            check = validateAndSanitizeStems(result.stems);
        }
        if (check.corrupted) {
            throw new Error("Audio separation produced corrupted output. Please try a Chromium browser (Chrome/Edge) or a 30s loop.");
        }

        postProgress(id, "Finalizing audio buffers...", 99);

        const transferables = [];
        Object.values(result.stems).forEach(({ left: l, right: r }) => {
            applyEdgeMicroFade(l);
            applyEdgeMicroFade(r);
            if (l?.buffer) transferables.push(l.buffer);
            if (r?.buffer) transferables.push(r.buffer);
        });

        self.postMessage(
            { type: "done", id, backend: result.backend, stems: result.stems },
            transferables
        );
    } catch (err) {
        self.postMessage({
            type: "error",
            id,
            message: (err && err.message) ? err.message : String(err)
        });
    }
});
