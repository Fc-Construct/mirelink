// Pure statistical engine for ABX & Blind A/B Preference tests:
// Exact binomial p-values, Wald's Sequential Probability Ratio Test (SPRT), and unbiased crypto RNG.

export function randomBit() {
    if (typeof window !== "undefined" && window.crypto && typeof window.crypto.getRandomValues === "function") {
        const arr = new Uint32Array(1);
        window.crypto.getRandomValues(arr);
        return (arr[0] & 1) === 1 ? 1 : 0;
    }
    return Math.random() < 0.5 ? 0 : 1;
}

function logFactorial(n) {
    let sum = 0;
    for (let i = 2; i <= n; i++) sum += Math.log(i);
    return sum;
}

function binomPmfHalf(k, n) {
    if (k < 0 || k > n || n < 0) return 0;
    const logP = logFactorial(n) - logFactorial(k) - logFactorial(n - k) + n * Math.log(0.5);
    return Math.exp(logP);
}

// Exact upper-tail binomial p-value for H0: p = 0.5 vs H1: p > 0.5 (ABX discrimination)
export function binomialOneTailedP(k, n) {
    if (n <= 0) return 1;
    let sum = 0;
    for (let i = Math.max(0, k); i <= n; i++) {
        sum += binomPmfHalf(i, n);
    }
    return Math.min(1, Math.max(0, sum));
}

// Exact two-tailed binomial p-value for H0: p = 0.5 vs H1: p != 0.5 (Blind A/B preference)
export function binomialTwoTailedP(kA, n) {
    if (n <= 0) return 1;
    const m = Math.max(kA, n - kA);
    return Math.min(1, 2 * binomialOneTailedP(m, n));
}

export function formatPValue(p) {
    if (!Number.isFinite(p)) return "—";
    if (p < 0.0001) return "< 0.0001";
    if (p < 0.01) return p.toFixed(4);
    return p.toFixed(3);
}

// Wald's Sequential Probability Ratio Test (SPRT)
// ABX: H0 p=0.5 vs H1 p=0.75 (alpha=0.05, beta=0.10)
// Preference: Two-sided symmetric SPRT for p_A=0.75 or p_B=0.75 vs p=0.5 (alpha=0.05 total, beta=0.10)
export function evaluateSPRT({ mode, countA, total, minTrials = 6, maxTrials = 25 }) {
    const n = Math.max(0, total || 0);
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

export function summarizeTestResult({ mode, stoppingRule, trials, nameA, nameB }) {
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

    // Blind Preference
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
        total: n,
        picksA,
        picksB,
        pctA: n > 0 ? Math.round((picksA / n) * 100) : 0,
        pctB: n > 0 ? Math.round((picksB / n) * 100) : 0,
        pValue,
        significant,
        sprt,
        headline,
        detail,
        tone,
        winnerSlot
    };
}
