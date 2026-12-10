// Pure statistical engine for ABX & Blind Preference (2-way and 3-way) tests:
// Exact binomial p-values, Wald's Sequential Probability Ratio Test (SPRT), and unbiased crypto RNG.

function randomUint32() {
    if (typeof window !== "undefined" && window.crypto && typeof window.crypto.getRandomValues === "function") {
        const arr = new Uint32Array(1);
        window.crypto.getRandomValues(arr);
        return arr[0];
    }
    if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
        const arr = new Uint32Array(1);
        globalThis.crypto.getRandomValues(arr);
        return arr[0];
    }
    return Math.floor(Math.random() * 0x100000000);
}

export function randomBit() {
    return (randomUint32() & 1) === 1 ? 1 : 0;
}

// Unbiased integer in [0, maxExclusive - 1] via rejection sampling
function randomInt(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let r = randomUint32();
    while (r >= limit) {
        r = randomUint32();
    }
    return r % maxExclusive;
}

// Unbiased Fisher-Yates shuffle returning a new array
export function randomPermute(items) {
    const out = Array.isArray(items) ? items.slice() : [];
    for (let i = out.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        const tmp = out[i];
        out[i] = out[j];
        out[j] = tmp;
    }
    return out;
}

function logFactorial(n) {
    let sum = 0;
    for (let i = 2; i <= n; i++) sum += Math.log(i);
    return sum;
}

function binomPmf(k, n, p0 = 0.5) {
    if (k < 0 || k > n || n < 0) return 0;
    if (p0 <= 0) return k === 0 ? 1 : 0;
    if (p0 >= 1) return k === n ? 1 : 0;
    const logP = logFactorial(n) - logFactorial(k) - logFactorial(n - k) +
        k * Math.log(p0) + (n - k) * Math.log(1 - p0);
    return Math.exp(logP);
}

// Exact upper-tail binomial p-value for H0: p = p0 vs H1: p > p0
export function binomialOneTailedP(k, n, p0 = 0.5) {
    if (n <= 0) return 1;
    let sum = 0;
    for (let i = Math.max(0, k); i <= n; i++) {
        sum += binomPmf(i, n, p0);
    }
    return Math.min(1, Math.max(0, sum));
}

// Exact two-tailed binomial p-value for H0: p = 0.5 vs H1: p != 0.5 (2-way Blind Preference)
export function binomialTwoTailedP(kA, n) {
    if (n <= 0) return 1;
    const m = Math.max(kA, n - kA);
    return Math.min(1, 2 * binomialOneTailedP(m, n, 0.5));
}

// Bonferroni-corrected exact upper-tail binomial p-value for 3-way Blind Preference (H0: p = 1/3 each)
export function binomialThreeWayP(counts, n) {
    if (n <= 0) return 1;
    const kA = (counts && counts.A) || 0;
    const kB = (counts && counts.B) || 0;
    const kC = (counts && counts.C) || 0;
    const kMax = Math.max(kA, kB, kC);
    return Math.min(1, 3 * binomialOneTailedP(kMax, n, 1 / 3));
}

export function formatPValue(p) {
    if (!Number.isFinite(p)) return "—";
    if (p < 0.0001) return "< 0.0001";
    if (p < 0.01) return p.toFixed(4);
    return p.toFixed(3);
}

// Wald's Sequential Probability Ratio Test (SPRT)
// ABX: H0 p=0.5 vs H1 p=0.75 (alpha=0.05, beta=0.10)
// Preference (2-way): Two-sided symmetric SPRT for p_A=0.75 or p_B=0.75 vs p=0.5 (alpha=0.05 total, beta=0.10)
// Preference (3-way): Three-arm symmetric SPRT for p_i=0.60 vs p0=1/3 (Bonferroni alpha=0.05/3 per arm, beta=0.10)
export function evaluateSPRT({ mode, countA, counts, total, minTrials = 6, maxTrials = 25 }) {
    const n = Math.max(0, total || 0);

    if (mode === "preference3") {
        const kA = Math.max(0, (counts && counts.A) || 0);
        const kB = Math.max(0, (counts && counts.B) || 0);
        const kC = Math.max(0, (counts && counts.C) || 0);
        const p0 = 1 / 3;
        const p1 = 0.60;
        const logPos = Math.log(p1 / p0);             // +0.587787
        const logNeg = Math.log((1 - p1) / (1 - p0)); // -0.510826
        const alphaSide = 0.05 / 3;
        const beta = 0.10;
        const upperBound = Math.log((1 - beta) / alphaSide); // ~3.9890
        const lowerBound = Math.log(beta / (1 - alphaSide)); // ~-2.2858

        const llrA = kA * logPos + (n - kA) * logNeg;
        const llrB = kB * logPos + (n - kB) * logNeg;
        const llrC = kC * logPos + (n - kC) * logNeg;
        const pValue = binomialThreeWayP({ A: kA, B: kB, C: kC }, n);

        const maxCount = Math.max(kA, kB, kC);
        const leaders = [];
        if (kA === maxCount) leaders.push("A");
        if (kB === maxCount) leaders.push("B");
        if (kC === maxCount) leaders.push("C");
        const uniqueLeader = leaders.length === 1 ? leaders[0] : null;

        let decision = "continue";
        if (n >= minTrials) {
            if (llrA >= upperBound && kA === maxCount && uniqueLeader === "A") decision = "prefer_a";
            else if (llrB >= upperBound && kB === maxCount && uniqueLeader === "B") decision = "prefer_b";
            else if (llrC >= upperBound && kC === maxCount && uniqueLeader === "C") decision = "prefer_c";
            else if (llrA <= lowerBound && llrB <= lowerBound && llrC <= lowerBound) decision = "no_preference";
            else if (n >= maxTrials) {
                if (pValue < 0.05 && uniqueLeader) {
                    decision = uniqueLeader === "A" ? "prefer_a" : (uniqueLeader === "B" ? "prefer_b" : "prefer_c");
                } else {
                    decision = "no_preference";
                }
            }
        }

        return {
            llr: Math.max(llrA, llrB, llrC),
            llrA,
            llrB,
            llrC,
            upperBound,
            lowerBound,
            pValue,
            decision,
            concluded: decision !== "continue",
            minTrials,
            maxTrials
        };
    }

    const k = Math.max(0, Math.min(n, countA || 0));
    const kOther = n - k;

    const p0 = 0.5;
    const p1 = 0.75;
    const logPos = Math.log(p1 / p0);           // +0.405465
    const logNeg = Math.log((1 - p1) / (1 - p0)); // -0.693147

    if (mode === "abx") {
        const alpha = 0.05;
        const beta = 0.10;
        const upperBound = Math.log((1 - beta) / alpha); // ~2.8904
        const lowerBound = Math.log(beta / (1 - alpha)); // ~-2.2513
        const llr = k * logPos + kOther * logNeg;
        const pValue = binomialOneTailedP(k, n);

        let decision = "continue";
        if (n >= minTrials) {
            if (llr >= upperBound) decision = "audible";
            else if (llr <= lowerBound) decision = "indistinguishable";
            else if (n >= maxTrials) decision = pValue < 0.05 ? "audible" : "indistinguishable";
        }
        return {
            llr,
            upperBound,
            lowerBound,
            pValue,
            decision,
            concluded: decision !== "continue",
            minTrials,
            maxTrials
        };
    }

    // Blind Preference (two-sided symmetric SPRT)
    const alphaSide = 0.025;
    const beta = 0.10;
    const upperBound = Math.log((1 - beta) / alphaSide); // ~3.5835
    const lowerBound = Math.log(beta / (1 - alphaSide)); // ~-2.2773
    const llrA = k * logPos + kOther * logNeg;
    const llrB = kOther * logPos + k * logNeg;
    const pValue = binomialTwoTailedP(k, n);

    let decision = "continue";
    if (n >= minTrials) {
        if (llrA >= upperBound) decision = "prefer_a";
        else if (llrB >= upperBound) decision = "prefer_b";
        else if (llrA <= lowerBound && llrB <= lowerBound) decision = "no_preference";
        else if (n >= maxTrials) {
            if (pValue < 0.05) decision = k > kOther ? "prefer_a" : "prefer_b";
            else decision = "no_preference";
        }
    }

    return {
        llr: Math.max(llrA, llrB),
        llrA,
        llrB,
        upperBound,
        lowerBound,
        pValue,
        decision,
        concluded: decision !== "continue",
        minTrials,
        maxTrials
    };
}

export function summarizeTestResult({ mode, stoppingRule, trials, nameA, nameB, nameC, useThreeWay = false }) {
    const n = trials.length;
    if (mode === "abx") {
        const correct = trials.filter(t => t.correct).length;
        const pValue = binomialOneTailedP(correct, n);
        const sprt = evaluateSPRT({ mode: "abx", countA: correct, total: n });
        const significant = stoppingRule === "sprt"
            ? (sprt.decision === "audible" || (sprt.decision === "continue" && n >= 6 && pValue < 0.05))
            : (n > 0 && pValue < 0.05);

        let headline = "Inconclusive";
        let detail = "";
        let tone = "neutral";
        if (n === 0) {
            headline = "No Trials Completed";
            detail = "Finish a few trials to see results.";
        } else if (significant) {
            headline = "Audible Difference Detected";
            detail = `You got ${correct}/${n} (${Math.round((correct / n) * 100)}%, p = ${formatPValue(pValue)}) comparing "${nameA}" and "${nameB}".`;
            tone = "pass";
        } else {
            headline = "No Reliable Difference";
            detail = `You got ${correct}/${n} (${Math.round((correct / n) * 100)}%, p = ${formatPValue(pValue)}). Not reliably above guessing.`;
            tone = "neutral";
        }

        return {
            mode,
            total: n,
            correct,
            pct: n > 0 ? Math.round((correct / n) * 100) : 0,
            pValue,
            significant,
            sprt,
            headline,
            detail,
            tone,
            winnerSlot: null
        };
    }

    // 3-way Blind Preference (A vs. B vs. C)
    if (useThreeWay) {
        const picksA = trials.filter(t => t.chosenProfile === "A").length;
        const picksB = trials.filter(t => t.chosenProfile === "B").length;
        const picksC = trials.filter(t => t.chosenProfile === "C").length;
        const counts = { A: picksA, B: picksB, C: picksC };
        const pValue = binomialThreeWayP(counts, n);
        const sprt = evaluateSPRT({ mode: "preference3", counts, total: n });

        const maxCount = Math.max(picksA, picksB, picksC);
        const leaders = [];
        if (picksA === maxCount) leaders.push("A");
        if (picksB === maxCount) leaders.push("B");
        if (picksC === maxCount) leaders.push("C");
        const winnerSlot = (n > 0 && leaders.length === 1) ? leaders[0] : null;
        const winnerName = winnerSlot === "A" ? nameA : (winnerSlot === "B" ? nameB : (winnerSlot === "C" ? nameC : null));

        const significant = stoppingRule === "sprt"
            ? (sprt.decision === "prefer_a" || sprt.decision === "prefer_b" || sprt.decision === "prefer_c" ||
               (sprt.decision === "continue" && n >= 6 && pValue < 0.05 && !!winnerSlot))
            : (n > 0 && pValue < 0.05 && !!winnerSlot);

        let headline = "No Clear Preference";
        let detail = "";
        let tone = "neutral";
        if (n === 0) {
            headline = "No Trials Completed";
            detail = "Finish a few trials to see results.";
        } else if (significant && winnerSlot) {
            headline = `You Preferred ${winnerName}`;
            detail = `Picked "${winnerName}" in ${maxCount}/${n} trials (${Math.round((maxCount / n) * 100)}%, p = ${formatPValue(pValue)}).`;
            tone = "pass";
        } else {
            headline = "No Clear Preference";
            detail = `Split ${picksA} for "${nameA}", ${picksB} for "${nameB}", ${picksC} for "${nameC}" (p = ${formatPValue(pValue)}).`;
            tone = "neutral";
        }

        return {
            mode,
            isThreeWay: true,
            total: n,
            picksA,
            picksB,
            picksC,
            pctA: n > 0 ? Math.round((picksA / n) * 100) : 0,
            pctB: n > 0 ? Math.round((picksB / n) * 100) : 0,
            pctC: n > 0 ? Math.round((picksC / n) * 100) : 0,
            pValue,
            significant,
            sprt,
            headline,
            detail,
            tone,
            winnerSlot
        };
    }

    // 2-way Blind Preference (A vs. B)
    const picksA = trials.filter(t => t.chosenProfile === "A").length;
    const picksB = n - picksA;
    const pValue = binomialTwoTailedP(picksA, n);
    const sprt = evaluateSPRT({ mode: "preference", countA: picksA, total: n });
    const significant = stoppingRule === "sprt"
        ? (sprt.decision === "prefer_a" || sprt.decision === "prefer_b" || (sprt.decision === "continue" && n >= 6 && pValue < 0.05))
        : (n > 0 && pValue < 0.05);

    const winnerSlot = picksA > picksB ? "A" : (picksB > picksA ? "B" : null);
    const winnerName = winnerSlot === "A" ? nameA : (winnerSlot === "B" ? nameB : null);
    const winnerCount = Math.max(picksA, picksB);

    let headline = "No Clear Preference";
    let detail = "";
    let tone = "neutral";
    if (n === 0) {
        headline = "No Trials Completed";
        detail = "Finish a few trials to see results.";
    } else if (significant && winnerSlot) {
        headline = `You Preferred ${winnerName}`;
        detail = `Picked "${winnerName}" in ${winnerCount}/${n} trials (${Math.round((winnerCount / n) * 100)}%, p = ${formatPValue(pValue)}).`;
        tone = "pass";
    } else {
        headline = "No Clear Preference";
        detail = `Split ${picksA} for "${nameA}" vs. ${picksB} for "${nameB}" (p = ${formatPValue(pValue)}).`;
        tone = "neutral";
    }

    return {
        mode,
        isThreeWay: false,
        total: n,
        picksA,
        picksB,
        picksC: 0,
        pctA: n > 0 ? Math.round((picksA / n) * 100) : 0,
        pctB: n > 0 ? Math.round((picksB / n) * 100) : 0,
        pctC: 0,
        pValue,
        significant,
        sprt,
        headline,
        detail,
        tone,
        winnerSlot
    };
}
