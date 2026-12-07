// ============================================================================
// MIRElink Standalone "Find Similar" Acoustic FR Matcher
//
// Zero-touch architecture:
// - Completely independent from graphtool.js, eqPanel.js, and phoneTable.js.
//   Removing this script & its stylesheet cleanly disables the entire feature.
// - Reads precomputed base-model FR fingerprints from ./data/fr_index.json
//   (generated automatically by update_phonebook.py) and computes live
//   on-the-fly fingerprints for the active headphone, variant, EQ curve,
//   uploaded FR, or Reference View / Custom Tilt target.
//
// Objective Perceptual Sub-Band Methodology (60 / 18 / 22 — Weighted RMS):
// - 59-point canonical 1/6-octave log-spaced grid (20 Hz – 16 kHz)
// - Balanced L+R arithmetic average; perceptually weighted optimal single
//   volume-knob alignment across the core spectrum (~80 Hz – 6.5 kHz)
// - Mids & Presence (250 Hz – 6 kHz, 60% weight):
//     * Lower Mids (250 Hz – 1 kHz):       16%
//     * Upper Mids / Ear Gain (1 – 4 kHz): 44%
//     * Presence / Lower Treble (4 – 6 kHz): 18%
//     * 1/2-Octave Contour Slope (350 Hz – 5 kHz): 22% (catches tonal cliffs)
// - Bass (20 Hz – 250 Hz, 18% weight):
//     * Sub-bass (20 – 70 Hz):             20% (prevents roll-off from overruling mids)
//     * Mid-bass (70 – 250 Hz):            80%
// - Treble (6 kHz – 16 kHz, 22% weight):
//     * Mid-Treble (6 – 11 kHz, 82%) & Upper Air (11 – 16 kHz, 18%)
//     * Decomposed into 1/2-oct broadband bright/dark shift, peakiness/roughness
//       residual (raw - broadband), and moderated raw detail so narrow MIRE canal
//       notches do not hijack rankings while real bright/dark & peaky differences register.
// - Combined via Weighted RMS: sqrt(0.60 * Mids^2 + 0.18 * Bass^2 + 0.22 * Treble^2)
// - Reports both % match (exp(-dev / 4.8)) and unsigned ±dB deviation for
//   Overall and per-band (Bass / Mids / Treble).
// ============================================================================

(function () {
  "use strict";

  const FR_INDEX_URL = "./data/fr_index.json";
  const TOP_N = 5;
  const DECAY_DB = 4.8;

  const WEIGHT_MIDS = 0.60;
  const WEIGHT_BASS = 0.18;
  const WEIGHT_TREBLE = 0.22;

  // ~1/2-octave Gaussian-like smoothing kernel on the 1/6-octave grid
  const HALF_OCT_KERNEL = [0.06, 0.14, 0.22, 0.26, 0.22, 0.14, 0.06];

  const DISABLED_TOOLTIP = "Display a single model (or target) to find similar headphones";
  const ENABLED_TOOLTIP = "Find Top 5 headphones with the closest frequency response";

  const state = {
    indexData: null,
    indexPromise: null,
    bandIdx: null,
    isOpen: false,
    infoOpen: false,
    btnEl: null,
    panelEl: null,
    selectEl: null,
    toastEl: null,
    toastTimer: null,
    sourceSnapshot: null, // { label, subtitle, results: [...] }
    openTrees: new Set(), // base fileName keys with expanded variant trees
    syncRaf: null
  };

  function showDisabledToast(message) {
    if (!state.toastEl) {
      const el = document.createElement("div");
      el.className = "similar-toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
      state.toastEl = el;
    }
    state.toastEl.textContent = message || DISABLED_TOOLTIP;
    state.toastEl.classList.add("is-visible");
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      if (state.toastEl) state.toastEl.classList.remove("is-visible");
      state.toastTimer = null;
    }, 2400);
  }

  // --------------------------------------------------------------------------
  // Helpers: Globals & Active Curve Resolution
  // --------------------------------------------------------------------------
  function getActivePhones() {
    try {
      return typeof activePhones !== "undefined" && Array.isArray(activePhones) ? activePhones : [];
    } catch (_) {
      return [];
    }
  }

  function getAllPhones() {
    try {
      return Array.isArray(window.allPhones) ? window.allPhones : [];
    } catch (_) {
      return [];
    }
  }

  function isEQBypassed() {
    return !!document.querySelector("button.disable-filters.selected");
  }

  function hasUsableCurveData(obj) {
    if (!obj) return false;
    if (Array.isArray(obj.rawChannels) && obj.rawChannels.some(c => Array.isArray(c) && c.length > 2)) {
      return true;
    }
    if (Array.isArray(obj.channels) && obj.channels.some(c => Array.isArray(c) && c.length > 2)) {
      return true;
    }
    if (Array.isArray(obj.activeCurves) && obj.activeCurves.some(c => c && Array.isArray(c.l) && c.l.length > 2)) {
      return true;
    }
    return false;
  }

  function formatPhoneDisplayName(p) {
    if (!p) return "Curve";
    const brandName = p.brand && p.brand.name ? String(p.brand.name).trim() : (p.dispBrand ? String(p.dispBrand).trim() : "");
    const modelName = String(p.dispName || p.phone || p.fullName || p.fileName || "").trim();
    if (!brandName) return modelName || "Curve";
    if (modelName.toLowerCase().startsWith(brandName.toLowerCase())) return modelName;
    return brandName + " " + modelName;
  }

  function formatTargetDisplayName(t) {
    if (!t) return "Reference Target";
    const raw = String(t.fullName || t.dispName || t.phone || "Reference Target").trim();
    return raw.replace(/\s+/g, " ");
  }

  /**
   * Resolves the current eligible query target according to the rules:
   * - 1 base headphone (ignoring Reference View targets) -> use active non-bypassed EQ child if present, else the headphone itself.
   * - 0 base headphones -> allow 1 standalone non-bypassed EQ snapshot, OR 1 visible target (including Custom Tilt).
   * - 2+ base headphones (or 0 headphones with 0 or 2+ targets/EQs) -> ineligible (returns null).
   */
  function resolveQuerySource() {
    const phones = getActivePhones();
    const bypassed = isEQBypassed();

    const basePhones = phones.filter(
      q => q && q.active && !q.isTarget && !q.isPrefBounds && !q.eqParent && !q.isEQSnapshot
    );

    if (basePhones.length === 1) {
      const base = basePhones[0];
      const eqChild = phones.find(
        q => q && q.active && !q.hide && (q === base.eq || (q.isEQSnapshot && q.eqParent === base))
      );

      if (!bypassed && eqChild && hasUsableCurveData(eqChild)) {
        const baseLabel = formatPhoneDisplayName(base);
        return {
          kind: "eq",
          curveObj: eqChild,
          excludeModel: base.copyOf || base,
          label: baseLabel + " (EQ)",
          subtitle: "Matching against active EQ curve"
        };
      }

      if (hasUsableCurveData(base)) {
        return {
          kind: "phone",
          curveObj: base,
          excludeModel: base.copyOf || base,
          label: formatPhoneDisplayName(base),
          subtitle: base.copyOf ? "Matching against displayed variant" : "Matching against L+R average"
        };
      }
      return null;
    }

    if (basePhones.length === 0) {
      const standaloneEQs = phones.filter(
        q => q && q.active && !q.hide && q.isEQSnapshot && !q.eqParent
      );
      if (standaloneEQs.length === 1 && !bypassed && hasUsableCurveData(standaloneEQs[0])) {
        return {
          kind: "standalone_eq",
          curveObj: standaloneEQs[0],
          excludeModel: null,
          label: formatPhoneDisplayName(standaloneEQs[0]),
          subtitle: "Matching against standalone EQ curve"
        };
      }
      if (standaloneEQs.length > 1) return null;

      const activeTargets = phones.filter(q => q && q.active && !q.hide && q.isTarget);
      if (activeTargets.length === 1 && hasUsableCurveData(activeTargets[0])) {
        const target = activeTargets[0];
        return {
          kind: "target",
          curveObj: target,
          excludeModel: null,
          label: formatTargetDisplayName(target),
          subtitle: "Matching headphones closest to reference"
        };
      }
      return null;
    }

    // 2+ base headphones -> disabled
    return null;
  }

  // --------------------------------------------------------------------------
  // FR Resampling & Perceptual Sub-Band Weighted RMS Scoring Engine
  // --------------------------------------------------------------------------
  function buildBandIndices(freqs) {
    const subBass = [];
    const midBass = [];
    const lowerMids = [];
    const earGain = [];
    const presence = [];
    const midTreble = [];
    const upperAir = [];
    const slopeIdx = [];
    const alignWeights = new Array(freqs.length);
    let alignWeightSum = 0;

    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];

      // Perceptual weight per point for optimal single volume-knob alignment
      let w = 0.10;
      if (f < 60) w = 0.05;
      else if (f < 250) w = 0.50;
      else if (f < 1000) w = 1.00;
      else if (f <= 4000) w = 1.45;
      else if (f <= 6500) w = 0.75;
      alignWeights[i] = w;
      alignWeightSum += w;

      if (f < 70) {
        subBass.push(i);
      } else if (f < 250) {
        midBass.push(i);
      } else if (f < 1000) {
        lowerMids.push(i);
      } else if (f < 4000) {
        earGain.push(i);
      } else if (f < 6000) {
        presence.push(i);
      } else if (f < 11000) {
        midTreble.push(i);
      } else {
        upperAir.push(i);
      }

      if (i >= 3 && f >= 350 && f <= 5000) {
        slopeIdx.push(i);
      }
    }

    return {
      subBass,
      midBass,
      lowerMids,
      earGain,
      presence,
      midTreble,
      upperAir,
      slopeIdx,
      alignWeights,
      alignWeightSum
    };
  }

  function smoothHalfOct(vec) {
    const n = vec.length;
    const half = (HALF_OCT_KERNEL.length - 1) / 2;
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let wSum = 0;
      for (let d = -half; d <= half; d++) {
        const j = i + d;
        if (j >= 0 && j < n) {
          const w = HALF_OCT_KERNEL[d + half];
          sum += vec[j] * w;
          wSum += w;
        }
      }
      out[i] = wSum > 0 ? sum / wSum : vec[i];
    }
    return out;
  }

  function bandRms(arr, idxs) {
    if (!idxs.length) return 0;
    let sq = 0;
    for (let i = 0; i < idxs.length; i++) {
      const v = arr[idxs[i]];
      sq += v * v;
    }
    return Math.sqrt(sq / idxs.length);
  }

  function bandMeanAbs(arr, idxs) {
    if (!idxs.length) return 0;
    let sum = 0;
    for (let i = 0; i < idxs.length; i++) {
      sum += arr[idxs[i]];
    }
    return Math.abs(sum / idxs.length);
  }

  function resampleCurveLog(rawPts, gridFreqs) {
    if (!Array.isArray(rawPts) || rawPts.length < 2) return null;

    // Normalize and filter valid finite [freq, db] pairs
    const pts = [];
    for (let i = 0; i < rawPts.length; i++) {
      const pt = rawPts[i];
      if (!pt || pt.length < 2) continue;
      const f = Number(pt[0]);
      const db = Number(pt[1]);
      if (Number.isFinite(f) && Number.isFinite(db) && f > 0) {
        pts.push([f, db]);
      }
    }
    if (pts.length < 2) return null;

    // Ensure sorted by ascending frequency
    let sorted = true;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i][0] < pts[i - 1][0]) {
        sorted = false;
        break;
      }
    }
    if (!sorted) pts.sort((a, b) => a[0] - b[0]);

    const n = pts.length;
    const logF = new Float64Array(n);
    const vals = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      logF[i] = Math.log(pts[i][0]);
      vals[i] = pts[i][1];
    }

    const out = new Array(gridFreqs.length);
    let idx = 0;
    for (let g = 0; g < gridFreqs.length; g++) {
      const lgf = Math.log(gridFreqs[g]);
      while (idx < n - 1 && logF[idx + 1] < lgf) {
        idx++;
      }
      if (lgf <= logF[0]) {
        out[g] = vals[0];
      } else if (lgf >= logF[n - 1]) {
        out[g] = vals[n - 1];
      } else {
        const x0 = logF[idx];
        const x1 = logF[idx + 1];
        if (x1 === x0) {
          out[g] = vals[idx];
        } else {
          const t = (lgf - x0) / (x1 - x0);
          out[g] = vals[idx] + t * (vals[idx + 1] - vals[idx]);
        }
      }
    }
    return out;
  }

  function avgVectors(vecs) {
    const m = vecs[0].length;
    const out = new Array(m);
    const inv = 1 / vecs.length;
    for (let i = 0; i < m; i++) {
      let s = 0;
      for (let j = 0; j < vecs.length; j++) s += vecs[j][i];
      out[i] = s * inv;
    }
    return out;
  }

  /**
   * Computes a balanced L+R arithmetic average fingerprint on gridFreqs for any
   * live graph curve (standard headphone, variant, EQ curve, upload, or target).
   */
  function computeLiveFingerprint(curveObj, gridFreqs) {
    if (!curveObj) return null;

    // Prefer rawChannels (un-smoothed, un-offset, matching fr_index.json),
    // falling back to channels or activeCurves if unavailable.
    let srcChannels = null;
    if (Array.isArray(curveObj.rawChannels) && curveObj.rawChannels.some(c => Array.isArray(c) && c.length > 2)) {
      srcChannels = curveObj.rawChannels;
    } else if (Array.isArray(curveObj.channels) && curveObj.channels.some(c => Array.isArray(c) && c.length > 2)) {
      srcChannels = curveObj.channels;
    } else if (Array.isArray(curveObj.activeCurves) && curveObj.activeCurves.some(c => c && Array.isArray(c.l) && c.l.length > 2)) {
      srcChannels = curveObj.activeCurves.map(c => (c && c.l) ? c.l : null);
    }

    if (!srcChannels || !srcChannels.length) return null;

    let avgVec = null;
    const isTarget = !!curveObj.isTarget;

    if (!isTarget && srcChannels.length >= 2) {
      // graphtool.js stores Left seatings in [0, half) and Right seatings in [half, len)
      const half = Math.floor(srcChannels.length / 2);
      const leftVecs = [];
      const rightVecs = [];
      for (let i = 0; i < srcChannels.length; i++) {
        const c = srcChannels[i];
        if (!Array.isArray(c) || c.length < 2) continue;
        const r = resampleCurveLog(c, gridFreqs);
        if (!r) continue;
        if (i < half) leftVecs.push(r);
        else rightVecs.push(r);
      }

      if (leftVecs.length && rightVecs.length) {
        const lAvg = avgVectors(leftVecs);
        const rAvg = avgVectors(rightVecs);
        avgVec = avgVectors([lAvg, rAvg]);
      } else if (leftVecs.length) {
        avgVec = avgVectors(leftVecs);
      } else if (rightVecs.length) {
        avgVec = avgVectors(rightVecs);
      }
    } else {
      const validVecs = [];
      for (let i = 0; i < srcChannels.length; i++) {
        const c = srcChannels[i];
        if (!Array.isArray(c) || c.length < 2) continue;
        const r = resampleCurveLog(c, gridFreqs);
        if (r) validVecs.push(r);
      }
      if (validVecs.length) {
        avgVec = validVecs.length === 1 ? validVecs[0] : avgVectors(validVecs);
      }
    }

    if (!avgVec) return null;

    // Mean-center across 200 Hz – 4000 Hz anchor band
    let anchorSum = 0;
    let anchorCount = 0;
    for (let i = 0; i < gridFreqs.length; i++) {
      if (gridFreqs[i] >= 200 && gridFreqs[i] <= 4000) {
        anchorSum += avgVec[i];
        anchorCount++;
      }
    }
    const anchorMean = anchorCount > 0 ? anchorSum / anchorCount : 0;
    return avgVec.map(v => v - anchorMean);
  }

  function rmseToPct(rmse) {
    return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-rmse / DECAY_DB))));
  }

  function scorePair(queryVec, candVec, bandIdx) {
    const n = queryVec.length;

    // 1. Optimal single volume-knob alignment minimizing perceptually weighted error
    let offNum = 0;
    for (let i = 0; i < n; i++) {
      offNum += bandIdx.alignWeights[i] * (queryVec[i] - candVec[i]);
    }
    const offset = bandIdx.alignWeightSum > 0 ? offNum / bandIdx.alignWeightSum : 0;

    // 2. Decompose into raw difference, ~1/2-oct broadband trend, and peakiness residual
    const qBroad = smoothHalfOct(queryVec);
    const cBroad = smoothHalfOct(candVec);

    const diff = new Array(n);
    const diffBroad = new Array(n);
    const qPeak = new Array(n);
    const cPeak = new Array(n);
    for (let i = 0; i < n; i++) {
      diff[i] = queryVec[i] - (candVec[i] + offset);
      diffBroad[i] = qBroad[i] - (cBroad[i] + offset);
      qPeak[i] = queryVec[i] - qBroad[i];
      cPeak[i] = candVec[i] - cBroad[i];
    }

    // 3. Bass (20 – 250 Hz): Sub-bass (20 – 70 Hz, 20%) + Mid-bass (70 – 250 Hz, 80%)
    const subB = bandRms(diff, bandIdx.subBass);
    const midB = bandRms(diff, bandIdx.midBass);
    const devBass = Math.sqrt(0.20 * subB * subB + 0.80 * midB * midB);

    // 4. Mids & Presence (250 Hz – 6 kHz):
    //    Lower Mids (16%) + Ear Gain 1–4 kHz (44%) + Presence 4–6 kHz (18%) + 1/2-oct Contour Slope (22%)
    const lowM = bandRms(diff, bandIdx.lowerMids);
    const earG = bandRms(diff, bandIdx.earGain);
    const pres = bandRms(diff, bandIdx.presence);
    let slopeSq = 0;
    for (let i = 0; i < bandIdx.slopeIdx.length; i++) {
      const k = bandIdx.slopeIdx[i];
      const dSlope = (queryVec[k] - queryVec[k - 3]) - (candVec[k] - candVec[k - 3]);
      slopeSq += dSlope * dSlope;
    }
    const midSlope = bandIdx.slopeIdx.length
      ? Math.sqrt(slopeSq / bandIdx.slopeIdx.length) * 0.85
      : 0;
    const devMids = Math.sqrt(
      0.16 * lowM * lowM +
      0.44 * earG * earG +
      0.18 * pres * pres +
      0.22 * midSlope * midSlope
    );

    // 5. Treble (6 – 16 kHz): Mid-Treble (6 – 11 kHz, 82%) + Upper Air (11 – 16 kHz, 18%)
    //    Captures both broadband bright/dark balance AND peakiness/roughness without
    //    allowing narrow MIRE resonance shifts or extreme >11 kHz dips to hijack rankings.
    const mtBroad = bandRms(diffBroad, bandIdx.midTreble);
    const mtRaw = bandRms(diff, bandIdx.midTreble);
    const mtPeak = Math.abs(bandRms(qPeak, bandIdx.midTreble) - bandRms(cPeak, bandIdx.midTreble)) * 1.6;
    const midT = Math.sqrt(
      0.55 * mtBroad * mtBroad +
      0.25 * mtRaw * mtRaw +
      0.20 * mtPeak * mtPeak
    );

    const airBroad = bandMeanAbs(diffBroad, bandIdx.upperAir);
    const airPeak = Math.abs(bandRms(qPeak, bandIdx.upperAir) - bandRms(cPeak, bandIdx.upperAir)) * 1.2;
    const airT = Math.sqrt(
      0.75 * airBroad * airBroad +
      0.25 * airPeak * airPeak
    );

    const devTreble = Math.sqrt(0.82 * midT * midT + 0.18 * airT * airT);

    // 6. Weighted RMS (L2) overall score
    const devOverall = Math.sqrt(
      WEIGHT_MIDS * devMids * devMids +
      WEIGHT_BASS * devBass * devBass +
      WEIGHT_TREBLE * devTreble * devTreble
    );

    return {
      overall: { rmse: devOverall, pct: rmseToPct(devOverall) },
      bass: { rmse: devBass, pct: rmseToPct(devBass) },
      mids: { rmse: devMids, pct: rmseToPct(devMids) },
      treble: { rmse: devTreble, pct: rmseToPct(devTreble) }
    };
  }

  function isExcludedCandidate(cand, excludeModel) {
    if (!excludeModel || !cand) return false;
    const candFile = String(cand.file || "").trim();
    if (candFile) {
      if (excludeModel.fileName === candFile) return true;
      if (Array.isArray(excludeModel.fileNames) && excludeModel.fileNames.includes(candFile)) return true;
    }
    const exBrand = (excludeModel.brand && excludeModel.brand.name) ? excludeModel.brand.name : (excludeModel.dispBrand || "");
    const exName = excludeModel.phone || excludeModel.dispName || "";
    if (
      exBrand && exName &&
      String(cand.brand || "").toLowerCase() === String(exBrand).toLowerCase() &&
      String(cand.name || "").toLowerCase() === String(exName).toLowerCase()
    ) {
      return true;
    }
    return false;
  }

  function resolvePhoneObjForCandidate(cand) {
    const all = getAllPhones();
    if (!all.length || !cand) return null;

    // 1. Exact base file match
    if (cand.file) {
      const byFile = all.find(
        p => p && (p.fileName === cand.file || (Array.isArray(p.fileNames) && p.fileNames.includes(cand.file)))
      );
      if (byFile) return byFile;
    }

    // 2. Brand + model name fallback
    const bLower = String(cand.brand || "").toLowerCase();
    const nLower = String(cand.name || "").toLowerCase();
    return all.find(
      p => p && p.brand && String(p.brand.name || "").toLowerCase() === bLower &&
        String(p.phone || p.dispName || "").toLowerCase() === nLower
    ) || null;
  }

  // --------------------------------------------------------------------------
  // Index Fetching (lazy & cached)
  // --------------------------------------------------------------------------
  function loadFRIndex() {
    if (state.indexData) return Promise.resolve(state.indexData);
    if (state.indexPromise) return state.indexPromise;

    state.indexPromise = fetch(FR_INDEX_URL, { cache: "no-cache" })
      .then(res => {
        if (!res.ok) throw new Error("Failed to load FR similarity index (" + res.status + ")");
        return res.json();
      })
      .then(data => {
        if (!data || !Array.isArray(data.freqs) || !Array.isArray(data.models)) {
          throw new Error("Invalid FR similarity index format");
        }
        state.indexData = data;
        state.bandIdx = buildBandIndices(data.freqs);
        return data;
      })
      .catch(err => {
        state.indexPromise = null;
        throw err;
      });

    return state.indexPromise;
  }

  // --------------------------------------------------------------------------
  // Graph Interactions (100% using existing global helpers)
  // --------------------------------------------------------------------------
  function getActiveModelInstances(basePhone) {
    if (!basePhone) return [];
    const phones = getActivePhones();
    return phones.filter(
      q => q && q.active && !q.isTarget && !q.isPrefBounds && !q.eqParent && !q.isEQSnapshot &&
        (q === basePhone || q.copyOf === basePhone)
    );
  }

  function hasMultiVariants(basePhone) {
    return !!(basePhone && Array.isArray(basePhone.fileNames) && basePhone.fileNames.length > 1);
  }

  function getBaseVariantKey(basePhone) {
    if (!basePhone) return "";
    if (Array.isArray(basePhone.fileNames) && basePhone.fileNames.length) return basePhone.fileNames[0];
    return basePhone.fileName || basePhone.phone || "";
  }

  function addBaseModelToGraph(basePhone) {
    if (!basePhone) return;
    if (typeof showPhone === "function") {
      // Pass 0 (non-exclusive) so it stacks alongside the source headphone
      showPhone(basePhone, 0);
    }
  }

  function removeModelFromGraph(basePhone) {
    if (!basePhone) return;
    if (typeof removeCopies === "function") {
      removeCopies(basePhone);
      return;
    }
    const instances = getActiveModelInstances(basePhone);
    if (typeof removePhone === "function") {
      instances.forEach(inst => removePhone(inst));
    }
  }

  function toggleBaseModelOnGraph(basePhone) {
    if (!basePhone) return;
    const activeInsts = getActiveModelInstances(basePhone);
    if (activeInsts.length > 0) {
      removeModelFromGraph(basePhone);
    } else {
      addBaseModelToGraph(basePhone);
    }
    scheduleSync();
  }

  function toggleVariantOnGraph(basePhone, variant) {
    if (!basePhone || !variant) return;
    if (variant.activeObj) {
      if (typeof removePhone === "function") removePhone(variant.activeObj);
    } else if (typeof showVariant === "function") {
      // 4th arg false = additive (stacks alongside the source headphone)
      showVariant(basePhone, { fileName: variant.fileName, dispName: variant.dispName }, undefined, false);
    }
    scheduleSync();
  }

  function highlightActiveModel(basePhone, on) {
    if (!basePhone || typeof hl !== "function") return;
    const insts = getActiveModelInstances(basePhone);
    insts.forEach(q => {
      try {
        hl(q, on);
      } catch (_) {
        // Ignore if curve not yet drawn
      }
    });
  }

  // --------------------------------------------------------------------------
  // Formatting & UI Rendering
  // --------------------------------------------------------------------------
  function fmtDb(rmse) {
    return "\u00B1" + rmse.toFixed(1) + " dB";
  }

  function createChevronSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "similar-chevron");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M6 9l6 6 6-6");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2.2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
  }

  function renderVariantTreeInto(treeEl, basePhone) {
    treeEl.innerHTML = "";
    if (!basePhone || typeof variantsFor !== "function") return;

    const list = variantsFor(basePhone);
    list.forEach(v => {
      const row = document.createElement("div");
      row.className = "similar-variant-item" + (v.activeObj ? " variant-active" : "");
      row.setAttribute("data-filename", v.fileName);

      const nameSpan = document.createElement("span");
      nameSpan.className = "similar-variant-name";
      nameSpan.textContent = v.dispName;
      row.appendChild(nameSpan);

      if (v.activeObj) {
        const pinBtn = document.createElement("button");
        pinBtn.type = "button";
        pinBtn.className = "similar-variant-pin" + (v.activeObj.pin ? " pinned" : "");
        pinBtn.setAttribute("data-pinned", v.activeObj.pin ? "true" : "false");
        pinBtn.setAttribute("title", v.activeObj.pin ? "Unpin variant" : "Pin variant");
        pinBtn.setAttribute("aria-label", v.activeObj.pin ? "Unpin variant" : "Pin variant");
        pinBtn.addEventListener("mousedown", e => {
          e.stopPropagation();
          e.preventDefault();
        });
        pinBtn.addEventListener("click", e => {
          e.stopPropagation();
          if (v.activeObj && typeof window.togglePhonePin === "function") {
            window.togglePhonePin(v.activeObj);
            scheduleSync();
          }
        });
        row.appendChild(pinBtn);
      }

      const addSpan = document.createElement("button");
      addSpan.type = "button";
      addSpan.className = "similar-variant-add";
      addSpan.textContent = v.activeObj ? "\u00D7" : "+";
      addSpan.setAttribute("title", v.activeObj ? "Remove variant" : "Add variant to comparison");
      addSpan.addEventListener("mousedown", e => {
        e.stopPropagation();
        e.preventDefault();
      });
      addSpan.addEventListener("click", e => {
        e.stopPropagation();
        toggleVariantOnGraph(basePhone, v);
      });
      row.appendChild(addSpan);

      row.addEventListener("click", e => {
        e.stopPropagation();
        toggleVariantOnGraph(basePhone, v);
      });

      row.addEventListener("mouseenter", () => {
        if (v.activeObj && typeof hl === "function") {
          try { hl(v.activeObj, true); } catch (_) {}
        }
      });
      row.addEventListener("mouseleave", () => {
        if (v.activeObj && typeof hl === "function") {
          try { hl(v.activeObj, false); } catch (_) {}
        }
      });

      treeEl.appendChild(row);
    });
  }

  function renderPanelContent() {
    const panel = state.panelEl;
    if (!panel) return;
    panel.innerHTML = "";

    const snap = state.sourceSnapshot;

    // Slim single-line utility bar (no bulky 3-line header)
    const topbar = document.createElement("div");
    topbar.className = "similar-topbar";

    const contextEl = document.createElement("span");
    contextEl.className = "similar-topbar-label";
    if (snap && snap.label) {
      contextEl.textContent = "Top 5 \u00B7 " + snap.label;
      contextEl.title = snap.label;
    } else {
      contextEl.textContent = "Top 5 Similar";
    }

    const actions = document.createElement("div");
    actions.className = "similar-header-actions";

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "similar-icon-btn similar-info-btn" + (state.infoOpen ? " is-active" : "");
    infoBtn.textContent = "i";
    infoBtn.setAttribute("aria-label", "About similarity scoring methodology");
    infoBtn.setAttribute("aria-expanded", state.infoOpen ? "true" : "false");
    infoBtn.title = "How similarity is calculated";
    infoBtn.addEventListener("click", e => {
      e.stopPropagation();
      state.infoOpen = !state.infoOpen;
      renderPanelContent();
    });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "similar-icon-btn similar-close-btn";
    closeBtn.textContent = "\u00D7";
    closeBtn.setAttribute("aria-label", "Close Similar panel");
    closeBtn.title = "Close (Esc)";
    closeBtn.addEventListener("click", e => {
      e.stopPropagation();
      closeSimilarPanel();
    });

    actions.appendChild(infoBtn);
    actions.appendChild(closeBtn);
    topbar.appendChild(contextEl);
    topbar.appendChild(actions);
    panel.appendChild(topbar);

    // Collapsible methodology info card
    if (state.infoOpen) {
      const infoBox = document.createElement("div");
      infoBox.className = "similar-methodology";
      infoBox.innerHTML =
        "<p><strong>How Similarity is Calculated</strong></p>" +
        "<ul>" +
        "<li><strong>Alignment:</strong> Curves are L+R averaged on a 1/6-oct grid and matched with a single perceptually weighted volume offset across the core spectrum (~80 Hz \u2013 6.5 kHz).</li>" +
        "<li><strong>Mids (60%):</strong> Weighted across Lower Mids (250 Hz \u2013 1 kHz), Upper Mids / Ear Gain (1 \u2013 4 kHz), Presence (4 \u2013 6 kHz), and 1/2-oct midrange contour slope.</li>" +
        "<li><strong>Bass (18%):</strong> Split into Mid-Bass (70 \u2013 250 Hz, 80%) and Sub-Bass (20 \u2013 70 Hz, 20%) so deep sub-bass roll-off does not overpower midrange tuning.</li>" +
        "<li><strong>Treble (22%):</strong> Split into Mid-Treble (6 \u2013 11 kHz, 82%) and Upper Air (11 \u2013 16 kHz, 18%), combining broadband bright/dark level with peakiness/roughness so peaks count without narrow MIRE notches hijacking results.</li>" +
        "</ul>";
      panel.appendChild(infoBox);
    }

    // Loading / error / empty states
    const body = document.createElement("div");
    body.className = "similar-list";

    if (!snap) {
      const msg = document.createElement("div");
      msg.className = "similar-empty";
      msg.textContent = DISABLED_TOOLTIP;
      body.appendChild(msg);
      panel.appendChild(body);
      return;
    }

    if (snap.loading) {
      const msg = document.createElement("div");
      msg.className = "similar-empty";
      msg.textContent = "Finding matches\u2026";
      body.appendChild(msg);
      panel.appendChild(body);
      return;
    }

    if (snap.error) {
      const msg = document.createElement("div");
      msg.className = "similar-empty similar-error";
      msg.textContent = snap.error;
      body.appendChild(msg);
      panel.appendChild(body);
      return;
    }

    if (!snap.results || !snap.results.length) {
      const msg = document.createElement("div");
      msg.className = "similar-empty";
      msg.textContent = "No matches found.";
      body.appendChild(msg);
      panel.appendChild(body);
      return;
    }

    // Top 5 ranked cards
    snap.results.forEach((item, idx) => {
      const basePhone = item.phoneObj;
      const activeInsts = getActiveModelInstances(basePhone);
      const isPlotted = activeInsts.length > 0;
      const multiVar = hasMultiVariants(basePhone);
      const treeKey = getBaseVariantKey(basePhone) || item.cand.file;
      const isTreeOpen = multiVar && state.openTrees.has(treeKey);

      const card = document.createElement("div");
      card.className = "similar-card" + (isPlotted ? " is-plotted" : "");
      card.setAttribute("data-rank", String(idx + 1));

      // Top row: rank + name + pin + chevron + add/remove
      const topRow = document.createElement("div");
      topRow.className = "similar-card-top";

      const rankBadge = document.createElement("span");
      rankBadge.className = "similar-rank";
      rankBadge.textContent = "#" + (idx + 1);

      const nameBlock = document.createElement("div");
      nameBlock.className = "similar-name-block";

      const brandEl = document.createElement("span");
      brandEl.className = "similar-brand";
      brandEl.textContent = item.cand.brand;

      const modelEl = document.createElement("span");
      modelEl.className = "similar-model";
      modelEl.textContent = item.cand.name;

      nameBlock.appendChild(brandEl);
      nameBlock.appendChild(modelEl);

      const controls = document.createElement("div");
      controls.className = "similar-card-controls";

      // Pin button for active single-variant models (matches native sidebar)
      if (!multiVar && isPlotted) {
        const singleInst = activeInsts[0];
        const pinBtn = document.createElement("button");
        pinBtn.type = "button";
        pinBtn.className = "similar-pin" + (singleInst.pin ? " pinned" : "");
        pinBtn.setAttribute("data-pinned", singleInst.pin ? "true" : "false");
        pinBtn.setAttribute("title", singleInst.pin ? "Unpin model" : "Pin model");
        pinBtn.setAttribute("aria-label", singleInst.pin ? "Unpin model" : "Pin model");
        pinBtn.addEventListener("mousedown", e => {
          e.stopPropagation();
          e.preventDefault();
        });
        pinBtn.addEventListener("click", e => {
          e.stopPropagation();
          if (typeof window.togglePhonePin === "function") {
            window.togglePhonePin(singleInst);
            scheduleSync();
          }
        });
        controls.appendChild(pinBtn);
      }

      // Variant tree chevron (mirrors native sidebar model chevron)
      if (multiVar) {
        const chevBtn = document.createElement("button");
        chevBtn.type = "button";
        chevBtn.className = "similar-chevron-btn" + (isTreeOpen ? " tree-open" : "");
        chevBtn.setAttribute("aria-label", isTreeOpen ? "Collapse variants" : "Expand variants");
        chevBtn.setAttribute("aria-expanded", isTreeOpen ? "true" : "false");
        chevBtn.title = isTreeOpen ? "Hide variants" : "Show variants";
        chevBtn.appendChild(createChevronSvg());
        chevBtn.addEventListener("mousedown", e => {
          e.stopPropagation();
          e.preventDefault();
        });
        chevBtn.addEventListener("click", e => {
          e.stopPropagation();
          if (state.openTrees.has(treeKey)) state.openTrees.delete(treeKey);
          else state.openTrees.add(treeKey);
          renderPanelContent();
        });
        controls.appendChild(chevBtn);
      }

      // Add / remove button
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "similar-add-btn" + (isPlotted ? " is-remove" : "");
      addBtn.textContent = isPlotted ? "\u00D7" : "+";
      addBtn.setAttribute("title", isPlotted ? "Remove from comparison" : "Add to comparison");
      addBtn.setAttribute("aria-label", isPlotted ? "Remove from comparison" : "Add to comparison");
      addBtn.addEventListener("mousedown", e => {
        e.stopPropagation();
        e.preventDefault();
      });
      addBtn.addEventListener("click", e => {
        e.stopPropagation();
        toggleBaseModelOnGraph(basePhone);
      });
      controls.appendChild(addBtn);

      topRow.appendChild(rankBadge);
      topRow.appendChild(nameBlock);
      topRow.appendChild(controls);
      card.appendChild(topRow);

      // Score summary bar (Overall % & ±dB)
      const overallRow = document.createElement("div");
      overallRow.className = "similar-overall-row";

      const matchPill = document.createElement("span");
      matchPill.className = "similar-overall-pill";
      matchPill.innerHTML =
        "<strong>" + item.scores.overall.pct + "%</strong>" +
        "<span class=\"similar-sep\">\u00B7</span>" +
        "<span>" + fmtDb(item.scores.overall.rmse) + "</span>";

      const barTrack = document.createElement("div");
      barTrack.className = "similar-bar-track";
      const barFill = document.createElement("div");
      barFill.className = "similar-bar-fill";
      barFill.style.width = item.scores.overall.pct + "%";
      barTrack.appendChild(barFill);

      overallRow.appendChild(matchPill);
      overallRow.appendChild(barTrack);
      card.appendChild(overallRow);

      // Band breakdown (Bass / Mids / Treble — % and unsigned ±dB)
      const bandsRow = document.createElement("div");
      bandsRow.className = "similar-bands-row";

      const bands = [
        { key: "Bass", data: item.scores.bass, title: "Bass (20–250 Hz, 18% weight: 80% mid-bass, 20% sub-bass)" },
        { key: "Mids", data: item.scores.mids, title: "Mids & Presence (250 Hz–6 kHz, 60% weight: ear-gain, presence & contour)" },
        { key: "Treble", data: item.scores.treble, title: "Treble (6–16 kHz, 22% weight: broadband bright/dark & peakiness)" }
      ];

      bands.forEach(b => {
        const cell = document.createElement("div");
        cell.className = "similar-band-cell";
        cell.title = b.title;
        cell.innerHTML =
          "<span class=\"similar-band-label\">" + b.key + "</span>" +
          "<span class=\"similar-band-val\"><strong>" + b.data.pct + "%</strong> <em>" + fmtDb(b.data.rmse) + "</em></span>";
        bandsRow.appendChild(cell);
      });
      card.appendChild(bandsRow);

      // Expandable Variant Tree (mirrors native sidebar model tree)
      if (multiVar && isTreeOpen) {
        const treeEl = document.createElement("div");
        treeEl.className = "similar-variant-tree";
        renderVariantTreeInto(treeEl, basePhone);
        card.appendChild(treeEl);
      }

      // Clicking the card toggles the base model onto the graph for side-by-side comparison
      card.addEventListener("click", () => {
        toggleBaseModelOnGraph(basePhone);
      });

      card.addEventListener("mouseenter", () => highlightActiveModel(basePhone, true));
      card.addEventListener("mouseleave", () => highlightActiveModel(basePhone, false));

      body.appendChild(card);
    });

    panel.appendChild(body);
  }

  // --------------------------------------------------------------------------
  // Panel Open / Close & Button State Sync
  // --------------------------------------------------------------------------
  function syncButtonAndPanel() {
    state.syncRaf = null;
    const btn = state.btnEl;
    if (!btn) return;

    if (state.isOpen) {
      btn.classList.add("selected");
      btn.classList.remove("similar-disabled");
      btn.setAttribute("aria-disabled", "false");
      btn.setAttribute("aria-pressed", "true");
      btn.title = "Close Similar Headphones";
      // Refresh plotted/pin/variant states in-place without clearing results
      renderPanelContent();
      return;
    }

    const src = resolveQuerySource();
    const enabled = !!src;
    btn.classList.remove("selected");
    btn.classList.toggle("similar-disabled", !enabled);
    btn.setAttribute("aria-disabled", enabled ? "false" : "true");
    btn.setAttribute("aria-pressed", "false");
    btn.title = enabled ? ENABLED_TOOLTIP : DISABLED_TOOLTIP;
  }

  function scheduleSync() {
    if (state.syncRaf !== null) return;
    state.syncRaf = window.requestAnimationFrame(syncButtonAndPanel);
  }

  function closeSimilarPanel() {
    if (!state.isOpen) return;
    state.isOpen = false;
    state.infoOpen = false;
    if (state.selectEl) {
      state.selectEl.classList.remove("is-similar-open");
    }
    syncButtonAndPanel();
  }

  function openSimilarPanel() {
    const src = resolveQuerySource();
    if (!src) return;

    // Exit landscape mobile EQ split-screen if open so sidebar shows Similar cleanly
    if (document.body.classList.contains("landscape-eq-open")) {
      document.body.classList.remove("landscape-eq-open");
    }

    state.isOpen = true;
    state.infoOpen = false;
    state.openTrees.clear();
    state.sourceSnapshot = {
      label: src.label,
      subtitle: src.subtitle,
      loading: true,
      results: []
    };

    if (state.selectEl) {
      state.selectEl.classList.add("is-similar-open");
    }

    // On mobile drawer layouts, raise the sidebar drawer to show results immediately
    if (window.innerWidth <= 1000) {
      const mainEl = document.querySelector("main.main");
      if (mainEl) {
        mainEl.setAttribute("data-focused-panel", "secondary");
      }
    }

    syncButtonAndPanel();

    loadFRIndex()
      .then(indexData => {
        if (!state.isOpen) return;
        const queryVec = computeLiveFingerprint(src.curveObj, indexData.freqs);
        if (!queryVec) {
          state.sourceSnapshot = {
            label: src.label,
            subtitle: src.subtitle,
            error: "Could not read frequency response points for this curve.",
            results: []
          };
          renderPanelContent();
          return;
        }

        const scored = [];
        for (let i = 0; i < indexData.models.length; i++) {
          const cand = indexData.models[i];
          if (!cand || !Array.isArray(cand.db) || cand.db.length !== indexData.freqs.length) continue;
          if (isExcludedCandidate(cand, src.excludeModel)) continue;

          const phoneObj = resolvePhoneObjForCandidate(cand);
          if (!phoneObj) continue;

          const scores = scorePair(queryVec, cand.db, state.bandIdx);
          scored.push({ cand, phoneObj, scores });
        }

        scored.sort((a, b) => a.scores.overall.rmse - b.scores.overall.rmse);
        const top = scored.slice(0, TOP_N);

        state.sourceSnapshot = {
          label: src.label,
          subtitle: src.subtitle,
          results: top
        };
        renderPanelContent();
      })
      .catch(() => {
        if (!state.isOpen) return;
        state.sourceSnapshot = {
          label: src.label,
          subtitle: src.subtitle,
          error: "Unable to load similarity index. Please try again.",
          results: []
        };
        renderPanelContent();
      });
  }

  // --------------------------------------------------------------------------
  // DOM Injection & Observers (Zero-Touch Mount)
  // --------------------------------------------------------------------------
  function mountFindSimilar() {
    const miscTools = document.querySelector("div.tools div.miscTools");
    const selectEl = document.querySelector("div.select");
    if (!miscTools || !selectEl) return false;
    if (document.getElementById("similarBtn")) return true;

    state.selectEl = selectEl;

    // 1. Inject toolbar button next to Spread (#spreadBtn)
    const btn = document.createElement("button");
    btn.id = "similarBtn";
    btn.type = "button";
    btn.textContent = "similar";
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-disabled", "true");
    btn.classList.add("similar-disabled");
    btn.title = DISABLED_TOOLTIP;

    const spreadBtn = document.getElementById("spreadBtn");
    if (spreadBtn && spreadBtn.parentNode === miscTools) {
      spreadBtn.insertAdjacentElement("afterend", btn);
    } else {
      miscTools.appendChild(btn);
    }
    state.btnEl = btn;

    btn.addEventListener("click", e => {
      e.preventDefault();
      if (state.isOpen) {
        closeSimilarPanel();
        return;
      }
      if (btn.classList.contains("similar-disabled")) {
        showDisabledToast(DISABLED_TOOLTIP);
        return;
      }
      openSimilarPanel();
    });

    // 2. Inject sidebar panel inside div.select
    const panel = document.createElement("div");
    panel.className = "similar-panel";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Similar Headphones");
    selectEl.appendChild(panel);
    state.panelEl = panel;

    // 3. Clicking any sidebar tab (Brands / Models / Equalizer) cleanly exits Similar panel
    const tabButtons = selectEl.querySelectorAll("div.selector-tabs button");
    tabButtons.forEach(tabBtn => {
      tabBtn.addEventListener("click", () => {
        if (state.isOpen) closeSimilarPanel();
      });
    });

    // 4. Escape key closes Similar panel
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && state.isOpen) {
        closeSimilarPanel();
      }
    });

    // 5. Observe active curves table + control clicks to keep button/cards synced
    const curvesTbody = document.querySelector("tbody.curves");
    if (curvesTbody) {
      const obs = new MutationObserver(() => scheduleSync());
      obs.observe(curvesTbody, { childList: true, subtree: true, attributes: true });
    }

    // Listen for target clicks, custom tilt slider updates, and EQ bypass toggle
    document.addEventListener("click", e => {
      const target = e.target;
      if (!target || !target.closest) return;
      if (
        target.closest("div.targets") ||
        target.closest("div.customDF") ||
        target.closest("button.disable-filters") ||
        target.closest("div.extra-eq") ||
        target.closest("#phones") ||
        target.closest("table.manageTable")
      ) {
        // Defer slightly so core handlers finish updating activePhones
        window.setTimeout(scheduleSync, 40);
      }
    }, true);

    document.addEventListener("input", e => {
      if (e.target && e.target.closest && e.target.closest("div.customDF")) {
        window.setTimeout(scheduleSync, 60);
      }
    }, true);

    // Initial state sync (and delayed sync once async init phone finishes loading)
    scheduleSync();
    window.setTimeout(scheduleSync, 450);
    window.setTimeout(scheduleSync, 1400);

    // Preload FR index quietly in the background after initial page paint
    window.setTimeout(() => {
      loadFRIndex().catch(() => {});
    }, 1200);

    return true;
  }

  function initWhenReady() {
    if (mountFindSimilar()) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts++;
      if (mountFindSimilar() || attempts > 80) {
        window.clearInterval(timer);
      }
    }, 100);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWhenReady);
  } else {
    initWhenReady();
  }
})();
