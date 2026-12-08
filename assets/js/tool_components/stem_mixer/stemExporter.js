// Modular Stem Exporter: encodes separated AudioBuffer stems to 16-bit stereo WAV
// or lossless 16-bit stereo FLAC (lazy-loaded libflac.js) and bundles them into a
// single standard .zip archive (pure JS Store ZIP + IEEE CRC-32, zero dependencies).

const LIBFLAC_CDN_URL = "https://cdn.jsdelivr.net/npm/libflacjs@5.6.0/dist/libflac.min.js";
let flacLoadPromise = null;

// ---------- Pure-JS IEEE CRC-32 Table ----------
const CRC32_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        tbl[n] = c >>> 0;
    }
    return tbl;
})();

function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

// ---------- Pure-JS ZIP Packager (Method 0 / Store) ----------
function buildZipBlob(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

    for (const { name, data } of entries) {
        const nameBytes = encoder.encode(name);
        const checksum = crc32(data);
        const size = data.byteLength;

        // Local file header (30 bytes + filename)
        const lh = new ArrayBuffer(30 + nameBytes.length);
        const lv = new DataView(lh);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true); // version needed
        lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
        lv.setUint16(8, 0, true); // method: store
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, checksum, true);
        lv.setUint32(18, size, true);
        lv.setUint32(22, size, true);
        lv.setUint16(26, nameBytes.length, true);
        lv.setUint16(28, 0, true);
        new Uint8Array(lh, 30).set(nameBytes);

        localParts.push(new Uint8Array(lh), data);

        // Central directory header (46 bytes + filename)
        const ch = new ArrayBuffer(46 + nameBytes.length);
        const cv = new DataView(ch);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, checksum, true);
        cv.setUint32(20, size, true);
        cv.setUint32(24, size, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true);
        new Uint8Array(ch, 46).set(nameBytes);

        centralParts.push(new Uint8Array(ch));
        offset += lh.byteLength + size;
    }

    let centralSize = 0;
    centralParts.forEach((p) => { centralSize += p.byteLength; });

    // End of central directory record (22 bytes)
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
        type: "application/zip"
    });
}

// ---------- 16-bit Stereo WAV Encoder ----------
function encodeWav16Stereo(audioBuffer) {
    const numChannels = 2;
    const sampleRate = audioBuffer.sampleRate || 44100;
    const frames = audioBuffer.length;
    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;

    const dataBytes = frames * numChannels * 2;
    const out = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(out);

    const writeStr = (off, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataBytes, true);

    let pos = 44;
    for (let i = 0; i < frames; i++) {
        const l = Math.max(-1, Math.min(1, left[i]));
        const r = Math.max(-1, Math.min(1, right[i]));
        view.setInt16(pos, l < 0 ? Math.round(l * 0x8000) : Math.round(l * 0x7fff), true);
        pos += 2;
        view.setInt16(pos, r < 0 ? Math.round(r * 0x8000) : Math.round(r * 0x7fff), true);
        pos += 2;
    }
    return new Uint8Array(out);
}

// ---------- Lazy-Loaded 16-bit Stereo FLAC Encoder (libflac.js) ----------
function loadLibFlac() {
    if (!flacLoadPromise) {
        flacLoadPromise = new Promise((resolve, reject) => {
            const finishWhenReady = () => {
                const Flac = window.Flac;
                if (!Flac) {
                    reject(new Error("FLAC encoder failed to initialize."));
                    return;
                }
                if (typeof Flac.isReady === "function" && Flac.isReady()) {
                    resolve(Flac);
                    return;
                }
                if (typeof Flac.on === "function") {
                    Flac.on("ready", () => resolve(Flac));
                } else {
                    Flac.onready = () => resolve(Flac);
                }
            };

            if (window.Flac) {
                finishWhenReady();
                return;
            }
            const script = document.createElement("script");
            script.src = LIBFLAC_CDN_URL;
            script.async = true;
            script.onload = finishWhenReady;
            script.onerror = () => {
                flacLoadPromise = null;
                reject(new Error("Could not load FLAC encoder from CDN. Try WAV instead."));
            };
            document.head.appendChild(script);
        });
    }
    return flacLoadPromise;
}

async function encodeFlac16Stereo(audioBuffer) {
    const Flac = await loadLibFlac();
    const sampleRate = audioBuffer.sampleRate || 44100;
    const channels = 2;
    const bitsPerSample = 16;
    const frames = audioBuffer.length;
    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;

    const encoder = Flac.create_libflac_encoder(sampleRate, channels, bitsPerSample, 5, frames, false);
    if (!encoder) throw new Error("Could not allocate FLAC encoder.");

    const chunks = [];
    let totalBytes = 0;

    const writeCb = (encodedData, bytesCount) => {
        const copy = new Uint8Array(bytesCount);
        copy.set(encodedData.subarray(0, bytesCount));
        chunks.push(copy);
        totalBytes += bytesCount;
    };

    const status = Flac.init_encoder_stream(encoder, writeCb, null);
    if (status !== 0 && status !== true) {
        try { Flac.FLAC__stream_encoder_delete(encoder); } catch (_) {}
        throw new Error("Could not start FLAC stream encoder.");
    }

    // Feed 16,384 stereo frames per block as 32-bit signed integers (libFLAC C API requirement)
    const BLOCK_FRAMES = 16384;
    const blockI32 = new Int32Array(BLOCK_FRAMES * 2);

    try {
        for (let offset = 0; offset < frames; offset += BLOCK_FRAMES) {
            const count = Math.min(BLOCK_FRAMES, frames - offset);
            const buf = count === BLOCK_FRAMES ? blockI32 : new Int32Array(count * 2);
            for (let i = 0; i < count; i++) {
                const l = Math.max(-1, Math.min(1, left[offset + i]));
                const r = Math.max(-1, Math.min(1, right[offset + i]));
                buf[i * 2] = l < 0 ? Math.round(l * 0x8000) : Math.round(l * 0x7fff);
                buf[i * 2 + 1] = r < 0 ? Math.round(r * 0x8000) : Math.round(r * 0x7fff);
            }
            const ok = Flac.FLAC__stream_encoder_process_interleaved(encoder, buf, count);
            if (!ok) throw new Error("FLAC encoding failed mid-stream.");
        }
        Flac.FLAC__stream_encoder_finish(encoder);
    } finally {
        Flac.FLAC__stream_encoder_delete(encoder);
    }

    const out = new Uint8Array(totalBytes);
    let pos = 0;
    for (const c of chunks) {
        out.set(c, pos);
        pos += c.byteLength;
    }
    return out;
}

// ---------- Public Export Helper ----------
function sanitizeFilename(name) {
    return String(name || "Track")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
        .replace(/\s+/g, "_")
        .slice(0, 64) || "Track";
}

export async function exportStemsAsZip({ stems, trackTitle, format = "wav", onProgress }) {
    if (!stems || !stems.length) throw new Error("No separated stems to export.");
    const ext = format === "flac" ? "flac" : "wav";
    const safeTitle = sanitizeFilename(trackTitle);
    const entries = [];

    for (let i = 0; i < stems.length; i++) {
        const st = stems[i];
        if (!st.buffer) continue;
        onProgress?.(`Encoding ${ext.toUpperCase()} (${i + 1}/${stems.length})...`);
        // Yield briefly so the browser repaints progress text cleanly
        await new Promise((r) => setTimeout(r, 10));

        const bytes = ext === "flac"
            ? await encodeFlac16Stereo(st.buffer)
            : encodeWav16Stereo(st.buffer);

        const idxPrefix = String(i + 1).padStart(2, "0");
        entries.push({
            name: `${idxPrefix}_${sanitizeFilename(st.name)}.${ext}`,
            data: bytes
        });
    }

    onProgress?.("Building ZIP...");
    await new Promise((r) => setTimeout(r, 10));
    const zipBlob = buildZipBlob(entries);
    const url = URL.createObjectURL(zipBlob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeTitle}_${stems.length}stems_${ext}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
}
