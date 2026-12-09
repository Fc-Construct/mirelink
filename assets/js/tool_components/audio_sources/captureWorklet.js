// Off-main-thread Web Audio worklet for lossless 16-bit stereo PCM capture
// and real-time RMS metering (used by Tab Audio Capture + Auto-Arm silence detection).

class MireCaptureProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.recording = false;
        this.chunkSize = 4096;
        this.bufL = new Int16Array(this.chunkSize);
        this.bufR = new Int16Array(this.chunkSize);
        this.bufOffset = 0;

        this.meterAccumSq = 0;
        this.meterSamples = 0;
        this.meterInterval = 2400; // ~50 ms at 48 kHz

        this.port.onmessage = (e) => {
            const msg = e.data || {};
            if (msg.type === "start") {
                this.recording = true;
                this.bufOffset = 0;
            } else if (msg.type === "stop") {
                if (this.recording && this.bufOffset > 0) {
                    const outL = this.bufL.slice(0, this.bufOffset);
                    const outR = this.bufR.slice(0, this.bufOffset);
                    this.port.postMessage(
                        { type: "chunk", left: outL, right: outR },
                        [outL.buffer, outR.buffer]
                    );
                }
                this.recording = false;
                this.bufOffset = 0;
                this.port.postMessage({ type: "stopped" });
            }
        };
    }

    process(inputs) {
        const input = inputs[0];
        if (!input || !input.length) return true;

        const ch0 = input[0];
        const ch1 = input.length > 1 ? input[1] : ch0;
        const len = ch0 ? ch0.length : 0;
        if (!len) return true;

        let sumSq = 0;
        for (let i = 0; i < len; i++) {
            const sL = ch0[i];
            const sR = ch1[i];
            sumSq += 0.5 * (sL * sL + sR * sR);

            if (this.recording) {
                const cL = sL < -1 ? -1 : (sL > 1 ? 1 : sL);
                const cR = sR < -1 ? -1 : (sR > 1 ? 1 : sR);
                this.bufL[this.bufOffset] = cL < 0 ? Math.round(cL * 32768) : Math.round(cL * 32767);
                this.bufR[this.bufOffset] = cR < 0 ? Math.round(cR * 32768) : Math.round(cR * 32767);
                this.bufOffset++;

                if (this.bufOffset >= this.chunkSize) {
                    const outL = this.bufL;
                    const outR = this.bufR;
                    this.bufL = new Int16Array(this.chunkSize);
                    this.bufR = new Int16Array(this.chunkSize);
                    this.bufOffset = 0;
                    this.port.postMessage(
                        { type: "chunk", left: outL, right: outR },
                        [outL.buffer, outR.buffer]
                    );
                }
            }
        }

        this.meterAccumSq += sumSq;
        this.meterSamples += len;
        if (this.meterSamples >= this.meterInterval) {
            const rms = Math.sqrt(this.meterAccumSq / this.meterSamples);
            const db = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
            this.port.postMessage({ type: "meter", rms, db });
            this.meterAccumSq = 0;
            this.meterSamples = 0;
        }

        return true;
    }
}

registerProcessor("mire-capture-processor", MireCaptureProcessor);
