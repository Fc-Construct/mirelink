// Pure-JS 16-bit stereo PCM helpers: instant WAV encoding, silence trimming,
// waveform peak extraction, and sample-accurate slicing for the trim UI.

export function concatInt16Chunks(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Int16Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
        out.set(chunks[i], offset);
        offset += chunks[i].length;
    }
    return out;
}

export function trimSilencePcm(left, right, sampleRate, thresholdDb = -55, padMs = 60) {
    const len = Math.min(left.length, right.length);
    if (len === 0) return { left, right, trimmed: false };

    const threshLinear = Math.pow(10, thresholdDb / 20);
    const threshInt = Math.max(1, Math.floor(threshLinear * 32767));
    const windowSize = Math.max(64, Math.floor(sampleRate * 0.01)); // 10 ms windows

    let start = 0;
    for (let i = 0; i < len; i += windowSize) {
        const end = Math.min(len, i + windowSize);
        let peak = 0;
        for (let j = i; j < end; j++) {
            const a = Math.abs(left[j]);
            const b = Math.abs(right[j]);
            if (a > peak) peak = a;
            if (b > peak) peak = b;
        }
        if (peak >= threshInt) {
            start = i;
            break;
        }
        if (end === len) {
            // Entire clip is below threshold
            return { left: new Int16Array(0), right: new Int16Array(0), trimmed: true };
        }
    }

    let endIdx = len;
    for (let i = len; i > start; i -= windowSize) {
        const s = Math.max(start, i - windowSize);
        let peak = 0;
        for (let j = s; j < i; j++) {
            const a = Math.abs(left[j]);
            const b = Math.abs(right[j]);
            if (a > peak) peak = a;
            if (b > peak) peak = b;
        }
        if (peak >= threshInt) {
            endIdx = i;
            break;
        }
    }

    const padSamples = Math.floor((padMs / 1000) * sampleRate);
    const finalStart = Math.max(0, start - padSamples);
    const finalEnd = Math.min(len, endIdx + padSamples);

    if (finalStart === 0 && finalEnd === len) {
        return { left, right, trimmed: false };
    }
    return {
        left: left.slice(finalStart, finalEnd),
        right: right.slice(finalStart, finalEnd),
        trimmed: true
    };
}

export function slicePcmBySeconds(left, right, sampleRate, startSec, endSec) {
    const len = Math.min(left.length, right.length);
    const s = Math.max(0, Math.min(len, Math.floor(startSec * sampleRate)));
    const e = Math.max(s, Math.min(len, Math.floor(endSec * sampleRate)));
    return {
        left: left.slice(s, e),
        right: right.slice(s, e)
    };
}

export function buildWaveformPeaks(left, right, buckets = 160) {
    const len = Math.min(left.length, right.length);
    const peaks = new Float32Array(buckets);
    if (len === 0) return peaks;

    const step = len / buckets;
    for (let b = 0; b < buckets; b++) {
        const s = Math.floor(b * step);
        const e = Math.min(len, Math.max(s + 1, Math.floor((b + 1) * step)));
        // Stride sampling for fast peak calculation on long clips
        const stride = Math.max(1, Math.floor((e - s) / 128));
        let maxAbs = 0;
        for (let i = s; i < e; i += stride) {
            const a = Math.abs(left[i]);
            const r = Math.abs(right[i]);
            if (a > maxAbs) maxAbs = a;
            if (r > maxAbs) maxAbs = r;
        }
        peaks[b] = Math.min(1, maxAbs / 32768);
    }
    return peaks;
}

export function encodeInt16WavBlob(left, right, sampleRate) {
    const numSamples = Math.min(left.length, right.length);
    const numChannels = 2;
    const bytesPerSample = 2;
    const dataBytes = numSamples * numChannels * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);

    const writeStr = (off, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
    view.setUint16(32, numChannels * bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataBytes, true);

    const pcm = new Int16Array(buffer, 44, numSamples * 2);
    for (let i = 0; i < numSamples; i++) {
        pcm[i * 2] = left[i];
        pcm[i * 2 + 1] = right[i];
    }

    return new Blob([buffer], { type: "audio/wav" });
}
