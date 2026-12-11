// Phase 2 On-Device AI Stem Separator Bridge
// Resamples selected audio clip to 44.1 kHz stereo, delegates neural network inference
// to aiWorker.js (HTDemucs 4-stem / HTDemucs 6-stem via WebGPU/WASM), and converts
// the returned stereo Float32Arrays back into Web Audio AudioBuffers.

export { AI_MODELS, isModelCached, getCachedModelsSummary, clearCachedModels } from "./modelCache.js";

const DEMUCS_SAMPLE_RATE = 44100;

let activeWorker = null;
let lastWorkerDevice = null;
let jobCounter = 0;

function ensureWorker(computeDevice) {
    // WebGPU caches its chosen adapter per ONNX worker instance; respawn on device switch
    if (activeWorker && lastWorkerDevice && lastWorkerDevice !== computeDevice) {
        terminateWorker();
    }
    if (!activeWorker) {
        activeWorker = new Worker(new URL("./aiWorker.js", import.meta.url), {
            type: "module"
        });
        lastWorkerDevice = computeDevice;
    }
    return activeWorker;
}

function terminateWorker() {
    if (activeWorker) {
        try { activeWorker.terminate(); } catch (_) {}
        activeWorker = null;
        lastWorkerDevice = null;
    }
}

async function resampleTo44100Stereo(clipBuffer) {
    if (clipBuffer.sampleRate === DEMUCS_SAMPLE_RATE && clipBuffer.numberOfChannels >= 2) {
        return {
            left: new Float32Array(clipBuffer.getChannelData(0)),
            right: new Float32Array(clipBuffer.getChannelData(1))
        };
    }

    const targetFrames = Math.max(1, Math.round(clipBuffer.duration * DEMUCS_SAMPLE_RATE));
    const offline = new OfflineAudioContext(2, targetFrames, DEMUCS_SAMPLE_RATE);
    const src = offline.createBufferSource();
    src.buffer = clipBuffer;
    src.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    return {
        left: new Float32Array(rendered.getChannelData(0)),
        right: new Float32Array(rendered.getChannelData(1))
    };
}

function arraysToAudioBuffer(audioCtx, left, right) {
    const len = Math.max(1, left.length);
    const buf = audioCtx.createBuffer(2, len, DEMUCS_SAMPLE_RATE);
    buf.getChannelData(0).set(left);
    buf.getChannelData(1).set(right);
    return buf;
}

export async function runStemSeparation(audioCtx, clipBuffer, stemCount, abortSignal, onProgress, computeDevice = "gpu") {
    if (abortSignal?.aborted) throw new Error("aborted");

    onProgress?.("Resampling clip to 44.1 kHz stereo...", 2);
    const { left, right } = await resampleTo44100Stereo(clipBuffer);
    if (abortSignal?.aborted) throw new Error("aborted");

    const worker = ensureWorker(computeDevice);
    const jobId = ++jobCounter;

    const workerResult = await new Promise((resolve, reject) => {
        const cleanup = () => {
            worker.removeEventListener("message", onMessage);
            worker.removeEventListener("error", onError);
            if (abortSignal) abortSignal.removeEventListener("abort", onAbort);
        };

        const onAbort = () => {
            cleanup();
            // Terminate immediately to stop active GPU/CPU inference cleanly
            terminateWorker();
            reject(new Error("aborted"));
        };

        const onMessage = (e) => {
            const msg = e.data || {};
            if (msg.id !== jobId) return;
            if (msg.type === "progress") {
                onProgress?.(msg.label, msg.pct);
            } else if (msg.type === "done") {
                cleanup();
                resolve(msg);
            } else if (msg.type === "error") {
                cleanup();
                reject(new Error(msg.message || "AI separation failed"));
            }
        };

        const onError = (err) => {
            cleanup();
            terminateWorker();
            reject(new Error(err?.message || "AI Worker crashed or ran out of memory"));
        };

        worker.addEventListener("message", onMessage);
        worker.addEventListener("error", onError);
        if (abortSignal) abortSignal.addEventListener("abort", onAbort, { once: true });

        worker.postMessage(
            { type: "separate", id: jobId, stemCount, computeDevice, left, right },
            [left.buffer, right.buffer]
        );
    });

    const stemMap = {};
    Object.entries(workerResult.stems || {}).forEach(([stemId, ch]) => {
        stemMap[stemId] = arraysToAudioBuffer(audioCtx, ch.left, ch.right);
    });

    onProgress?.("Wiring mixer channel strips...", 100);
    return {
        stemMap,
        backend: (workerResult.backend || "wasm").toUpperCase()
    };
}
