/*
Biquad algorithms are taken from:
https://github.com/jaakkopasanen/AutoEq/blob/master/biquad.py
https://github.com/mohayonao/biquad-coeffs/tree/master/packages/biquad-coeffs-cookbook
*/

Equalizer = (function() {
    let config = {
        // Change sample rate will affect the curve of filters close to nyquist frequency
        // Here I choosed a common used value, but not all DSP software use this sample rate for EQ
        DefaultSampleRate: 48000,
        /* AutoEQ disabled for MIRE workflow (preserved for future use)
        // Avoid filters close to nyquist frequency by default, because the behavior is implementation dependent
        // https://github.com/jaakkopasanen/AutoEq/issues/240
        // https://github.com/jaakkopasanen/AutoEq/issues/411
        AutoEQRange: [20, 15000],
        // Minimum and maximum Q for AutoEQ feature
        OptimizeQRange: [.3, 3],
        // Minimum and maximum Gain for AutoEQ feature
        OptimizeGainRange: [-16, 16],
        */
        // Use to get response diff by EQ before smoothing
        GraphicEQRawFrequences: ( // ~= 1/96 octave
            new Array(Math.ceil(Math.log(20000 / 20) / Math.log(1.0072))).fill(null)
            .map((_, i) => 20 * Math.pow(1.0072, i))),
        // Smoothed 127 bands frequencies for graphic eq (wavelet)
        GraphicEQFrequences: Array.from(new Set(
            new Array(Math.ceil(Math.log(20000 / 20) / Math.log(1.0563))).fill(null)
            .map((_, i) => Math.floor(20 * Math.pow(1.0563, i))))).sort((a, b) => a - b),
    };

    // let inst = null;

    let interp = function (fv, fr) {
        if (!fr || !fr.length) {
            return fv.map(f => [f, 0]);
        }
        let i = 0;
        return fv.map(f => {
            for (; i < fr.length-1; ++i) {
                let [f0, v0] = fr[i];
                let [f1, v1] = fr[i+1];
                if (i == 0 && f < f0) {
                    return [f, v0];
                } else if (f >= f0 && f < f1) {
                    let v = v0 + (v1 - v0) * (f - f0) / (f1 - f0);
                    return [f, v];
                }
            }
            return [f, fr[fr.length-1][1]];
        });
    };

    let lowshelf = function (freq, q, gain, sampleRate) {
        freq = freq / (sampleRate || config.DefaultSampleRate);
        freq = Math.max(1e-6, Math.min(freq, 1));
        q    = Math.max(1e-4, Math.min(q, 1000));
        gain = Math.max(-40, Math.min(gain, 40));

        let w0 = 2 * Math.PI * freq;
        let sin = Math.sin(w0);
        let cos = Math.cos(w0);
        let a = Math.pow(10, (gain / 40));
        let alpha = sin / (2 * q);
        let alphamod = (2 * Math.sqrt(a) * alpha) || 0;

        let a0 =          ((a+1) + (a-1) * cos + alphamod);
        let a1 = -2 *     ((a-1) + (a+1) * cos           );
        let a2 =          ((a+1) + (a-1) * cos - alphamod);
        let b0 =      a * ((a+1) - (a-1) * cos + alphamod);
        let b1 =  2 * a * ((a-1) - (a+1) * cos           );
        let b2 =      a * ((a+1) - (a-1) * cos - alphamod);

        return [ 1.0, a1/a0, a2/a0, b0/a0, b1/a0, b2/a0 ];
    };

    let highshelf = function (freq, q, gain, sampleRate) {
        freq = freq / (sampleRate || config.DefaultSampleRate);
        freq = Math.max(1e-6, Math.min(freq, 1));
        q    = Math.max(1e-4, Math.min(q, 1000));
        gain = Math.max(-40, Math.min(gain, 40));

        let w0 = 2 * Math.PI * freq;
        let sin = Math.sin(w0);
        let cos = Math.cos(w0);
        let a = Math.pow(10, (gain / 40));
        let alpha = sin / (2 * q);
        let alphamod = (2 * Math.sqrt(a) * alpha) || 0;

        let a0 =          ((a+1) - (a-1) * cos + alphamod);
        let a1 =  2 *     ((a-1) - (a+1) * cos           );
        let a2 =          ((a+1) - (a-1) * cos - alphamod);
        let b0 =      a * ((a+1) + (a-1) * cos + alphamod);
        let b1 = -2 * a * ((a-1) + (a+1) * cos           );
        let b2 =      a * ((a+1) + (a-1) * cos - alphamod);

        return [ 1.0, a1/a0, a2/a0, b0/a0, b1/a0, b2/a0 ];
    };

    let peaking = function (freq, q, gain, sampleRate) {
        freq = freq / (sampleRate || config.DefaultSampleRate);
        freq = Math.max(1e-6, Math.min(freq, 1));
        q    = Math.max(1e-4, Math.min(q, 1000));
        gain = Math.max(-40, Math.min(gain, 40));

        let w0 = 2 * Math.PI * freq;
        let sin = Math.sin(w0);
        let cos = Math.cos(w0);
        let a = Math.pow(10, (gain / 40));
        let alpha = sin / (2 * q);

        let a0 =  1 + alpha / a;
        let a1 = -2 * cos;
        let a2 =  1 - alpha / a;
        let b0 =  1 + alpha * a;
        let b1 = -2 * cos;
        let b2 =  1 - alpha * a;

        return [ 1.0, a1/a0, a2/a0, b0/a0, b1/a0, b2/a0 ];
    };

    let calc_gains = function (freqs, coeffs, sampleRate) {
        sampleRate = sampleRate || config.DefaultSampleRate;
        let gains = new Array(freqs.length).fill(0);

        for (let i = 0; i < coeffs.length; ++i) {
            let [ a0, a1, a2, b0, b1, b2] = coeffs[i];
            for (let j = 0; j < freqs.length; ++j) {
                let w = 2 * Math.PI * freqs[j] / sampleRate;
                let phi = 4 * Math.pow(Math.sin(w / 2), 2);
                let c = (
                    10 * Math.log10(Math.pow(b0 + b1 + b2, 2) +
                        (b0 * b2 * phi - (b1 * (b0 + b2) + 4 * b0 * b2)) * phi) -
                    10 * Math.log10(Math.pow(a0 + a1 + a2, 2) +
                        (a0 * a2 * phi - (a1 * (a0 + a2) + 4 * a0 * a2)) * phi));
                gains[j] += c;
            }
        }
        return gains;
    };

    let calc_preamp = function (fr1, fr2) {
        let maxGain = -Infinity;
        for (let i = 0; i < fr1.length; ++i) {
            maxGain = Math.max(maxGain, fr2[i][1] - fr1[i][1]);
        }
        return -maxGain;
    };

    let calc_filters_preamp = function (filters, sampleRate) {
        if (!filters || !filters.length) return 0;
        let coeffs = filters_to_coeffs(filters, sampleRate);
        if (!coeffs.length) return 0;
        let gains = calc_gains(config.GraphicEQRawFrequences, coeffs, sampleRate);
        let maxBoost = 0;
        for (let i = 0; i < gains.length; ++i) {
            if (gains[i] > maxBoost) maxBoost = gains[i];
        }
        return -maxBoost;
    };

    // ITU-R BS.1770-4 K-weighting coefficients at 48 kHz (Stage 1 pre-filter shelf + Stage 2 RLB high-pass)
    const K_WEIGHT_COEFFS_48K = [
        [1.0, -1.69065929318241, 0.73248077421585, 1.53512485958697, -2.69169618940638, 1.19839281085285],
        [1.0, -1.99004745483398, 0.99007225036621, 1.0, -2.0, 1.0]
    ];
    const LOUDNESS_FREQS = (function() {
        let count = 128;
        let fMin = Math.log(20);
        let fMax = Math.log(20000);
        let arr = new Array(count);
        for (let i = 0; i < count; ++i) {
            arr[i] = Math.exp(fMin + (fMax - fMin) * (i / (count - 1)));
        }
        return arr;
    })();
    const LOUDNESS_K_WEIGHTS = (function() {
        let kDb = calc_gains(LOUDNESS_FREQS, K_WEIGHT_COEFFS_48K, 48000);
        return kDb.map(db => Math.pow(10, db / 10));
    })();
    const LOUDNESS_K_WEIGHT_SUM = LOUDNESS_K_WEIGHTS.reduce((a, b) => a + b, 0);

    // Returns dB trim needed to match perceived loudness of active stereo EQ chains against flat bypass
    let calc_loudness_offset = function (filtersL, filtersR, sampleRate, balanceDb) {
        let coeffsL = filters_to_coeffs(filtersL || [], sampleRate);
        let coeffsR = filters_to_coeffs(filtersR || [], sampleRate);
        let bal = Number.isFinite(Number(balanceDb)) ? Math.max(-10, Math.min(10, Number(balanceDb))) : 0;
        let balGainL = bal > 0 ? Math.pow(10, -bal / 10) : 1; // power ratio (dB/10)
        let balGainR = bal < 0 ? Math.pow(10, bal / 10) : 1;

        if (!coeffsL.length && !coeffsR.length && Math.abs(bal) < 0.05) return 0;

        let gainsL = coeffsL.length ? calc_gains(LOUDNESS_FREQS, coeffsL, sampleRate) : null;
        let gainsR = coeffsR.length ? calc_gains(LOUDNESS_FREQS, coeffsR, sampleRate) : null;

        let weightedPowerSum = 0;
        for (let i = 0; i < LOUDNESS_FREQS.length; ++i) {
            let pL = (gainsL ? Math.pow(10, gainsL[i] / 10) : 1) * balGainL;
            let pR = (gainsR ? Math.pow(10, gainsR[i] / 10) : 1) * balGainR;
            weightedPowerSum += LOUDNESS_K_WEIGHTS[i] * 0.5 * (pL + pR);
        }

        let powerRatio = weightedPowerSum / LOUDNESS_K_WEIGHT_SUM;
        if (!isFinite(powerRatio) || powerRatio <= 1e-6) return 0;
        let offsetDb = -10 * Math.log10(powerRatio);
        return Math.max(-24, Math.min(12, offsetDb));
    };

    // Unified app-wide multi-rail BS.1770-4 K-weighted loudness matching & shared anti-clipping headroom
    // Supports 2 rails (Flat vs. EQ bypass, ABX, 2-way Preference) or 3 rails (3-way Blind Preference)
    let calc_multi_gain_state = function (chains, sampleRate, masterVolFraction) {
        let sr = sampleRate || config.DefaultSampleRate;
        let list = Array.isArray(chains) ? chains : [];
        let autoGains = [];
        let peakPreamps = [];
        let worstMatchedBoostDb = 0;

        for (let i = 0; i < list.length; ++i) {
            let ch = list[i] || {};
            let chL = ch.L || [];
            let chR = ch.R || [];
            let chBal = Number.isFinite(Number(ch.balance)) ? Number(ch.balance) : 0;

            let autoGain = calc_loudness_offset(chL, chR, sr, chBal);
            let pL = calc_filters_preamp(chL, sr);
            let pR = calc_filters_preamp(chR, sr);
            let peak = Math.max(-pL, -pR);

            autoGains.push(autoGain);
            peakPreamps.push(Math.min(pL, pR));
            if (peak + autoGain > worstMatchedBoostDb) {
                worstMatchedBoostDb = peak + autoGain;
            }
        }

        let volFrac = Number.isFinite(Number(masterVolFraction))
            ? Math.max(0, Math.min(1, Number(masterVolFraction)))
            : 1;
        let masterHeadroomDb = (volFrac > 1e-4) ? (-20 * Math.log10(volFrac)) : 48;
        let freeHeadroomDb = Math.max(0, masterHeadroomDb - 0.2);
        let overflowDb = Math.max(0, worstMatchedBoostDb - freeHeadroomDb);

        return {
            autoGains: autoGains,
            peakPreamps: peakPreamps,
            autoGainA: autoGains[0] || 0,
            autoGainB: autoGains[1] || 0,
            autoGainC: autoGains[2] || 0,
            peakPreampA: peakPreamps[0] || 0,
            peakPreampB: peakPreamps[1] || 0,
            peakPreampC: peakPreamps[2] || 0,
            sharedSafetyDb: overflowDb > 0 ? -overflowDb : 0
        };
    };

    // Unified app-wide pair-wise BS.1770-4 K-weighted loudness matching & shared anti-clipping headroom
    // Used identically for normal Flat vs. EQ bypass and Blind Lab Profile A vs. Profile B
    let calc_pair_gain_state = function (chainA, chainB, sampleRate, masterVolFraction) {
        return calc_multi_gain_state([chainA, chainB], sampleRate, masterVolFraction);
    };

    /* AutoEQ disabled for MIRE workflow (preserved for future use)
    let autoeq = async function (fr, frTarget, maxFilters, mode, smooth = true) {
        if (!inst)
            inst = await AutoEq.make();

        maxFilters = Math.min(Math.max(maxFilters, 1), 32);

        const dst = AutoEq.interp(frTarget.map(x => x[0]), frTarget.map(x => x[1])),
              src = AutoEq.interp(fr.map(x => x[0]), fr.map(x => x[1]));

        const c = AutoEq.CONFIGS.STANDARD(
            maxFilters,
            config.AutoEQRange[0],
            config.AutoEQRange[1],
            config.OptimizeGainRange[0],
            config.OptimizeGainRange[1],
            config.OptimizeQRange[0],
            config.OptimizeQRange[1]
        );

        if (maxFilters <= 3) {
            // with 3 or less filters shelving filters are not worth it so just use peaking
            c.specs = Array(maxFilters).fill({
                type: AutoEq.Type.PK,
                f0: [config.AutoEQRange[0], config.AutoEQRange[1]],
                gain: [config.OptimizeGainRange[0], config.OptimizeGainRange[1]],
                q: [config.OptimizeQRange[0], config.OptimizeQRange[1]],
            });
        }

        c.smooth = smooth;

        const res = AutoEq.run(inst, dst, src, c,
            smooth ? (mode === 'OE' ? AutoEq.Smooth.OE : AutoEq.Smooth.IE) : AutoEq.Smooth.NONE);
        if (!res)
            return [[], 0];

        function round(x, n) {
            const f = Math.pow(10, n);
            return Math.round(f*x) / f;
        }

        const out = [];
        for (const filt of res.filters) {
            out.push({
                type: filt.type === 'HSC' ? 'HSQ' : filt.type === 'LSC' ? 'LSQ' : 'PK',
                freq: round(filt.f0, 0),
                gain: round(filt.gain, 1),
                q: round(filt.q, 2),
            });
        }

        out.sort((a, b) => a.freq - b.freq);

        console.log(`[autoeq] took: ${res.time.toFixed(0)} ms`);

        return [out, round(res.amp, 2)];
    };
    */

    let filters_to_coeffs = function (filters, sampleRate) {
        return filters.map(f => {
            if (!f.freq || !f.gain || !f.q) {
                return null;
            } else if (f.type === "LSQ") {
                return lowshelf(f.freq, f.q, f.gain, sampleRate);
            } else if (f.type === "HSQ") {
                return highshelf(f.freq, f.q, f.gain, sampleRate);
            } else if (f.type === "PK") {
                return peaking(f.freq, f.q, f.gain, sampleRate);
            }
            return null;
        }).filter(f => f);
    };

    let apply = function (fr, filters, sampleRate) {
        let freqs = new Array(fr.length).fill(null);
        for (let i = 0; i < fr.length; ++i) {
            freqs[i] = fr[i][0];
        }
        let coeffs = filters_to_coeffs(filters, sampleRate);
        let gains = calc_gains(freqs, coeffs, sampleRate);
        let fr_eq = new Array(fr.length).fill(null);
        for (let i = 0; i < fr.length; ++i) {
            fr_eq[i] = [fr[i][0], fr[i][1] + gains[i]];
        }
        return fr_eq;
    };

    let as_graphic_eq = function (filters, sampleRate) {
        let rawFS = config.GraphicEQRawFrequences, fs = config.GraphicEQFrequences;
        let coeffs = filters_to_coeffs(filters, sampleRate);
        let gains = calc_gains(rawFS, coeffs, sampleRate);
        let rawFR = rawFS.map((f, i) => [f, gains[i]]);
        let i = 0;
        let resultFR = fs.map((f, j) => {
            let freqTo = (j < fs.length-1) ? Math.sqrt(f * fs[j+1]) : 20000;
            let points = [];
            for (; i < rawFS.length; ++i) {
                if (rawFS[i] < freqTo) {
                    points.push(rawFR[i][1]);
                } else {
                    break
                }
            }
            let avg = points.reduce((a, b) => a + b, 0) / points.length;
            return [f, avg];
        });
        let maxGain = resultFR.reduce((a, b) => a > b[1] ? a : b[1], -Infinity);
        resultFR = resultFR.map(([f, v]) => [f, v-maxGain]);
        return resultFR;
    };

    return {
        config,
        interp,
        lowshelf,
        highshelf,
        peaking,
        calc_gains,
        calc_preamp,
        calc_filters_preamp,
        calc_loudness_offset,
        calc_multi_gain_state,
        calc_pair_gain_state,
        apply,
        as_graphic_eq
        // autoeq
    }
})();