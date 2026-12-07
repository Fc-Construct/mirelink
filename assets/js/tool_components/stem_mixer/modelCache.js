// Browser-side ONNX model downloader with streaming progress and persistent Cache API storage.
// Models are fetched from Hugging Face only on demand and cached locally across restarts.

const CACHE_NAME = "mirelink-stem-ai-models-v1";

export const AI_MODELS = {
    4: {
        id: "htdemucs-4s",
        label: "HTDemucs 4-Stem",
        sizeMB: 172,
        url: "https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx"
    },
    6: {
        id: "htdemucs-6s",
        label: "HTDemucs 6-Stem",
        sizeMB: 258,
        url: "https://huggingface.co/kramp/htdemucs-6s-webgpu-onnx/resolve/main/htdemucs_6s.onnx"
    }
};

function formatMB(bytes) {
    return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export async function isModelCached(stemCount) {
    const meta = AI_MODELS[stemCount] || AI_MODELS[4];
    if (typeof caches === "undefined") return false;
    try {
        const cache = await caches.open(CACHE_NAME);
        const match = await cache.match(meta.url);
        return !!match;
    } catch (_) {
        return false;
    }
}

export async function getCachedModelsSummary() {
    const [cached4, cached6] = await Promise.all([isModelCached(4), isModelCached(6)]);
    const approxMB = (cached4 ? AI_MODELS[4].sizeMB : 0) + (cached6 ? AI_MODELS[6].sizeMB : 0);
    const count = (cached4 ? 1 : 0) + (cached6 ? 1 : 0);
    return { count, approxMB, cached4, cached6 };
}

export async function clearCachedModels() {
    if (typeof caches === "undefined") return false;
    try {
        return await caches.delete(CACHE_NAME);
    } catch (_) {
        return false;
    }
}

export async function fetchOrLoadCachedModel(stemCount, onProgress) {
    const meta = AI_MODELS[stemCount] || AI_MODELS[4];
    const hasCacheApi = typeof caches !== "undefined";

    if (hasCacheApi) {
        try {
            const cache = await caches.open(CACHE_NAME);
            const cached = await cache.match(meta.url);
            if (cached) {
                onProgress?.(`Loading cached ${meta.label} model...`, 14);
                const buf = await cached.arrayBuffer();
                if (buf && buf.byteLength > 10_000_000) {
                    return { buffer: buf, fromCache: true, meta };
                }
            }
        } catch (_) {
            // Fall through to network fetch if Cache API fails
        }
    }

    onProgress?.(`Downloading ${meta.label} (~${meta.sizeMB} MB, cached after 1st use)...`, 4);
    const resp = await fetch(meta.url, { mode: "cors" });
    if (!resp.ok) {
        throw new Error(`Model download failed (HTTP ${resp.status})`);
    }

    const totalHeader = parseInt(resp.headers.get("content-length") || "0", 10);
    const expectedTotal = totalHeader > 0 ? totalHeader : meta.sizeMB * 1024 * 1024;

    if (!resp.body || typeof resp.body.getReader !== "function") {
        const buf = await resp.arrayBuffer();
        await storeInCache(meta.url, buf);
        return { buffer: buf, fromCache: false, meta };
    }

    const reader = resp.body.getReader();
    const chunks = [];
    let received = 0;
    let lastEmit = 0;

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;

        const now = performance.now();
        if (now - lastEmit > 160) {
            lastEmit = now;
            const frac = Math.min(0.99, received / Math.max(1, expectedTotal));
            const pct = 5 + frac * 35; // Download occupies 5% -> 40% of overall progress
            onProgress?.(
                `Downloading ${meta.label}: ${formatMB(received)} / ~${formatMB(expectedTotal)}`,
                pct
            );
        }
    }

    // Assemble single contiguous ArrayBuffer
    const combined = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
    }

    onProgress?.(`Caching ${meta.label} locally for instant future runs...`, 42);
    await storeInCache(meta.url, combined.buffer);
    return { buffer: combined.buffer, fromCache: false, meta };
}

async function storeInCache(url, arrayBuffer) {
    if (typeof caches === "undefined") return;
    try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(
            url,
            new Response(arrayBuffer.slice(0), {
                headers: {
                    "Content-Type": "application/octet-stream",
                    "Content-Length": String(arrayBuffer.byteLength)
                }
            })
        );
    } catch (_) {
        // Quota exceeded or private mode — non-fatal, inference still succeeds
    }
}
