// Background Web Worker: lossless 16-bit stereo PCM -> FLAC encoder using libflac.js
// Keeps main thread and audio playback completely glitch-free while halving RAM usage.

const LIBFLAC_CDN_BASE = "https://cdn.jsdelivr.net/npm/libflacjs@5.6.0/dist/";
const LIBFLAC_CDN_URL = `${LIBFLAC_CDN_BASE}libflac.min.js`;
let flacReadyPromise = null;

function ensureFlacLoaded() {
    if (flacReadyPromise) return flacReadyPromise;
    flacReadyPromise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            flacReadyPromise = null;
            reject(new Error("FLAC encoder load timed out"));
        }, 15000);

        const done = (F) => {
            clearTimeout(timer);
            resolve(F);
        };

        try {
            // Point libflac.js to the CDN base so any companion wasm/mem files resolve properly inside a Worker
            self.FLAC_SCRIPT_LOCATION = LIBFLAC_CDN_BASE;
            if (typeof self.Flac === "undefined") {
                importScripts(LIBFLAC_CDN_URL);
            }
            const F = self.Flac;
            if (!F) {
                clearTimeout(timer);
                flacReadyPromise = null;
                reject(new Error("libflac unavailable"));
                return;
            }
            if (typeof F.isReady === "function" && F.isReady()) {
                done(F);
            } else if (typeof F.on === "function") {
                F.on("ready", () => done(F));
            } else {
                F.onready = () => done(F);
            }
        } catch (err) {
            clearTimeout(timer);
            flacReadyPromise = null;
            reject(err);
        }
    });
    return flacReadyPromise;
}

function encodeStereoInt16ToFlac(Flac, left, right, sampleRate) {
    const numSamples = Math.min(left.length, right.length);
    const enc = Flac.create_libflac_encoder(sampleRate, 2, 16, 5, numSamples, false);
    if (!enc) throw new Error("Failed to create FLAC encoder");

    const chunks = [];
    let totalBytes = 0;

    const writeCb = (buffer, bytes) => {
        const copy = new Uint8Array(bytes);
        copy.set(buffer.subarray(0, bytes));
        chunks.push(copy);
        totalBytes += bytes;
    };

    const status = Flac.init_encoder_stream(enc, writeCb, null);
    if (status !== 0 && status !== true) {
        try { Flac.FLAC__stream_encoder_delete(enc); } catch (_) {}
        throw new Error(`FLAC encoder init failed (${status})`);
    }

    const BLOCK = 16384;
    const interleaved = new Int32Array(BLOCK * 2);
    try {
        for (let offset = 0; offset < numSamples; offset += BLOCK) {
            const count = Math.min(BLOCK, numSamples - offset);
            const slice = count === BLOCK ? interleaved : new Int32Array(count * 2);
            for (let i = 0; i < count; i++) {
                slice[i * 2] = left[offset + i];
                slice[i * 2 + 1] = right[offset + i];
            }
            const ok = Flac.FLAC__stream_encoder_process_interleaved(enc, slice, count);
            if (!ok) throw new Error("FLAC encoding error");
        }
        Flac.FLAC__stream_encoder_finish(enc);
    } finally {
        try { Flac.FLAC__stream_encoder_delete(enc); } catch (_) {}
    }

    const out = new Uint8Array(totalBytes);
    let pos = 0;
    for (let i = 0; i < chunks.length; i++) {
        out.set(chunks[i], pos);
        pos += chunks[i].length;
    }
    return out;
}

self.onmessage = async (e) => {
    const { id, leftBuffer, rightBuffer, sampleRate } = e.data || {};
    try {
        const Flac = await ensureFlacLoaded();
        const left = new Int16Array(leftBuffer);
        const right = new Int16Array(rightBuffer);
        const flacBytes = encodeStereoInt16ToFlac(Flac, left, right, sampleRate || 48000);
        self.postMessage(
            { id, ok: true, flacBuffer: flacBytes.buffer },
            [flacBytes.buffer]
        );
    } catch (err) {
        self.postMessage({ id, ok: false, error: err?.message || "FLAC encode failed" });
    }
};
