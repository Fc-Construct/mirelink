// Blind Listening Lab controller & renderer (ABX Discrimination + 2-way / 3-way Blind Preference)
// Uses unified BS.1770-4 K-weighted multi-rail audio switching via window.mireEQBridge.

import { SVG } from "./constants.js";
import { computeStateSignature, countActiveBands } from "./historyStore.js";
import { randomBit, randomPermute, evaluateSPRT, summarizeTestResult, formatPValue } from "./blindStats.js";

const EMPTY_SCOPES = { LR: [], L: [], R: [] };

function escapeHtml(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function fmtDb(v, signed = true) {
    const n = Math.round((Number(v) || 0) * 10) / 10;
    if (Math.abs(n) < 0.05) return "0.0 dB";
    return (signed && n > 0 ? "+" : "") + n.toFixed(1) + " dB";
}

function formatTimeShort(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
}

function parseTimeField(raw, maxSec) {
    const txt = String(raw || "").trim();
    if (!txt) return null;
    let val = NaN;
    if (txt.includes(":")) {
        const parts = txt.split(":").map(p => parseFloat(p));
        if (parts.length === 2 && parts.every(Number.isFinite)) {
            val = parts[0] * 60 + parts[1];
        }
    } else {
        val = parseFloat(txt.replace(/s$/i, ""));
    }
    if (!Number.isFinite(val)) return null;
    const hi = (isFinite(maxSec) && maxSec > 0) ? maxSec : 36000;
    return Math.max(0, Math.min(hi, val));
}

function describeCandidate(cand) {
    if (!cand) return "0 active bands";
    const bands = countActiveBands(cand.scopes);
    const parts = [bands === 0 ? "Flat · 0 bands" : `${bands} active ${bands === 1 ? "band" : "bands"}`];
    if (Math.abs(cand.balance || 0) >= 0.05) {
        parts.push(`Bal ${cand.balance > 0 ? "R" : "L"}${Math.abs(cand.balance).toFixed(1)} dB`);
    }
    return parts.join(" · ");
}

export function createBlindLabController({ bridge, store, onNotify, onApplyWinner }) {
    const state = {
        phase: "setup", // "setup" | "running" | "results"
        mode: "abx", // "abx" | "preference"
        stoppingRule: "sprt", // "sprt" | "fixed"
        fixedTrials: 10,
        sourceAId: "flat",
        sourceBId: "head",
        sourceCId: "",
        useProfileC: false,
        // Frozen snapshots for the active/completed test
        profileA: null,
        profileB: null,
        profileC: null,
        pairMetrics: null,
        // Running trial state
        trials: [],
        currentTrial: null,
        activeButton: null, // ABX: "A"|"B"|"X"; Preference: "1"|"2"|"3"; Results: "A"|"B"|"C"|null
        auditionedButtons: new Set(),
        // Completed result summary
        resultSummary: null,
        // Playback A-B loop zone state
        loopEnabled: false,
        loopStartSec: 0,
        loopEndSec: 0,
        lastTrackSig: ""
    };

    let containerEl = null;
    let transportTimer = null;
    let draggingHandle = null; // null | "seek" | "start" | "end"

    function syncLoopTrackMetadata(audio) {
        if (!audio) return;
        const dur = (audio.seekable && isFinite(audio.duration) && audio.duration > 0) ? audio.duration : 0;
        const sig = `${audio.source || "demo"}::${audio.trackLabel || ""}::${Math.round(dur)}`;
        if (sig !== state.lastTrackSig) {
            state.lastTrackSig = sig;
            state.loopStartSec = 0;
            state.loopEndSec = dur;
            state.loopEnabled = false;
        } else if (dur > 0 && state.loopEndSec <= 0) {
            state.loopEndSec = dur;
        }
    }

    function updateScrubberDOM(audio) {
        if (!containerEl) return;
        const bar = containerEl.querySelector('[data-role="audio-bar"]');
        if (!bar) return;

        syncLoopTrackMetadata(audio);
        const dur = (audio && audio.seekable && audio.duration > 0) ? audio.duration : 0;
        const cur = (audio && isFinite(audio.currentTime)) ? audio.currentTime : 0;

        // Enforce A-B repeat zone while playing
        if (audio && audio.isPlaying && dur > 0 && state.loopEnabled && state.loopEndSec > state.loopStartSec + 0.4) {
            if (cur >= state.loopEndSec || cur < state.loopStartSec - 0.35) {
                if (typeof bridge.seekActiveAudio === "function") {
                    bridge.seekActiveAudio(state.loopStartSec);
                }
            }
        }

        const pct = dur > 0 ? Math.max(0, Math.min(100, (cur / dur) * 100)) : 0;
        const startPct = dur > 0 ? Math.max(0, Math.min(100, (state.loopStartSec / dur) * 100)) : 0;
        const endPct = dur > 0 ? Math.max(startPct, Math.min(100, (state.loopEndSec / dur) * 100)) : 100;

        const playheadFill = bar.querySelector('[data-role="scrubber-fill"]');
        const playheadThumb = bar.querySelector('[data-role="scrubber-thumb"]');
        const loopBand = bar.querySelector('[data-role="loop-band"]');
        const handleStart = bar.querySelector('[data-role="handle-start"]');
        const handleEnd = bar.querySelector('[data-role="handle-end"]');
        const timeText = bar.querySelector('[data-role="time-readout"]');

        if (playheadFill) playheadFill.style.width = `${pct.toFixed(2)}%`;
        if (playheadThumb) playheadThumb.style.left = `${pct.toFixed(2)}%`;
        if (loopBand) {
            loopBand.style.left = `${startPct.toFixed(2)}%`;
            loopBand.style.width = `${Math.max(0, endPct - startPct).toFixed(2)}%`;
            loopBand.classList.toggle("is-active", state.loopEnabled);
        }
        if (handleStart) {
            handleStart.style.left = `${startPct.toFixed(2)}%`;
            handleStart.classList.toggle("is-active", state.loopEnabled);
        }
        if (handleEnd) {
            handleEnd.style.left = `${endPct.toFixed(2)}%`;
            handleEnd.classList.toggle("is-active", state.loopEnabled);
        }
        if (timeText && dur > 0) {
            timeText.textContent = `${formatTimeShort(cur)} / ${formatTimeShort(dur)}`;
        }
    }

    function startTransportPolling() {
        if (transportTimer !== null) return;
        transportTimer = setInterval(() => {
            if (!containerEl || !containerEl.isConnected || containerEl.classList.contains("hidden")) {
                stopTransportPolling();
                return;
            }
            const audio = typeof bridge.getAudioState === "function" ? bridge.getAudioState() : null;
            if (!audio) return;
            const prevSig = state.lastTrackSig;
            const dur = (audio.seekable && isFinite(audio.duration) && audio.duration > 0) ? audio.duration : 0;
            const nextSig = `${audio.source || "demo"}::${audio.trackLabel || ""}::${Math.round(dur)}`;
            if (nextSig !== prevSig) {
                // Track changed or metadata finished loading -> re-render audio bar cleanly
                render();
                return;
            }
            updateScrubberDOM(audio);
        }, 90);
    }

    function stopTransportPolling() {
        if (transportTimer !== null) {
            clearInterval(transportTimer);
            transportTimer = null;
        }
    }

    function buildCandidateList() {
        const candidates = [];
        const tree = store.getActiveTree();
        const headNode = store.getActiveNode();

        candidates.push({
            id: "flat",
            group: "Reference",
            name: "Flat (No EQ)",
            shortName: "Flat",
            scopes: EMPTY_SCOPES,
            balance: 0
        });

        if (headNode) {
            const headLabel = headNode.label || headNode.autoSummary || "Current EQ";
            candidates.push({
                id: "head",
                group: "Current",
                name: `Current EQ (${headLabel})`,
                shortName: headLabel,
                scopes: headNode.scopes,
                balance: headNode.balance || 0
            });
        }

        if (tree && tree.nodes) {
            const nodes = Object.values(tree.nodes).sort((a, b) => b.updatedAt - a.updatedAt);
            nodes.forEach((n) => {
                if (headNode && n.id === headNode.id) return;
                const label = n.label || n.autoSummary || "Snapshot";
                const bands = countActiveBands(n.scopes);
                candidates.push({
                    id: `node:${n.id}`,
                    group: `History Tree (${tree.name})`,
                    name: `${label} (${bands} ${bands === 1 ? "band" : "bands"})`,
                    shortName: label,
                    scopes: n.scopes,
                    balance: n.balance || 0
                });
            });
        }

        const presets = (typeof bridge.getPresets === "function") ? bridge.getPresets() : [];
        presets.forEach((p) => {
            candidates.push({
                id: `preset:${p.id}`,
                group: "Saved Custom EQ Presets",
                name: p.modelLabel ? `${p.name} · ${p.modelLabel}` : p.name,
                shortName: p.name,
                scopes: p.scopes,
                balance: p.balance || 0
            });
        });

        return candidates;
    }

    function resolveCandidate(candidates, id, fallbackId) {
        return candidates.find(c => c.id === id) ||
               candidates.find(c => c.id === fallbackId) ||
               candidates[0];
    }

    function isThreeWayPreference() {
        return state.mode === "preference" && !!state.useProfileC;
    }

    function pickDistinctThirdCandidateId(candidates, candA, candB) {
        const sigA = computeStateSignature(candA.scopes, candA.balance);
        const sigB = computeStateSignature(candB.scopes, candB.balance);
        const distinct = candidates.find(c => {
            if (c.id === candA.id || c.id === candB.id) return false;
            const sig = computeStateSignature(c.scopes, c.balance);
            return sig !== sigA && sig !== sigB;
        });
        if (distinct) return distinct.id;
        const otherId = candidates.find(c => c.id !== candA.id && c.id !== candB.id);
        return otherId ? otherId.id : candB.id;
    }

    function nextTrialAssignment() {
        if (state.mode === "abx") {
            // Double-blind ABX: randomize both which profile sits behind A/B AND which button X matches
            const swapAB = randomBit() === 1;
            const buttonASlot = swapAB ? "B" : "A";
            const buttonBSlot = swapAB ? "A" : "B";
            const xMatchesBtnB = randomBit() === 1;
            return {
                index: state.trials.length + 1,
                buttonASlot,
                buttonBSlot,
                xButton: xMatchesBtnB ? "B" : "A",
                xSlot: xMatchesBtnB ? buttonBSlot : buttonASlot
            };
        }
        if (isThreeWayPreference()) {
            // 3-way Blind Preference: uniformly shuffle [A, B, C] across Options 1, 2, 3
            const order = randomPermute(["A", "B", "C"]);
            return {
                index: state.trials.length + 1,
                option1Slot: order[0],
                option2Slot: order[1],
                option3Slot: order[2]
            };
        }
        // 2-way Blind Preference: randomize which profile sits on Option 1 vs Option 2
        const swap = randomBit() === 1;
        return {
            index: state.trials.length + 1,
            option1Slot: swap ? "B" : "A",
            option2Slot: swap ? "A" : "B"
        };
    }

    function selectAuditionButton(btnKey) {
        if (state.phase === "running" && state.currentTrial) {
            let physicalSlot = "A";
            if (state.mode === "abx") {
                if (btnKey === "A") physicalSlot = state.currentTrial.buttonASlot;
                else if (btnKey === "B") physicalSlot = state.currentTrial.buttonBSlot;
                else physicalSlot = state.currentTrial.xSlot;
            } else {
                if (btnKey === "3" && state.currentTrial.option3Slot) {
                    physicalSlot = state.currentTrial.option3Slot;
                } else if (btnKey === "2") {
                    physicalSlot = state.currentTrial.option2Slot;
                } else {
                    physicalSlot = state.currentTrial.option1Slot;
                }
            }
            state.activeButton = btnKey;
            state.auditionedButtons.add(btnKey);
            bridge.selectBlindSlot(physicalSlot);
            render();
        } else if (state.phase === "results") {
            const slot = (btnKey === "C" && state.profileC) ? "C" : (btnKey === "B" ? "B" : "A");
            state.activeButton = slot;
            bridge.selectBlindSlot(slot);
            render();
        }
    }

    function startTest() {
        const candidates = buildCandidateList();
        const candA = resolveCandidate(candidates, state.sourceAId, "flat");
        const candB = resolveCandidate(candidates, state.sourceBId, "head");
        const threeWay = isThreeWayPreference();
        const candC = threeWay
            ? resolveCandidate(candidates, state.sourceCId, pickDistinctThirdCandidateId(candidates, candA, candB))
            : null;

        const sigA = computeStateSignature(candA.scopes, candA.balance);
        const sigB = computeStateSignature(candB.scopes, candB.balance);
        const sigC = candC ? computeStateSignature(candC.scopes, candC.balance) : null;
        if (sigA === sigB || (threeWay && (sigA === sigC || sigB === sigC))) {
            if (onNotify) {
                onNotify(threeWay
                    ? "Two or more profiles are identical. Pick three different EQs to start."
                    : "A and B are identical. Pick two different EQs to start.");
            }
            return;
        }

        state.profileA = { ...candA };
        state.profileB = { ...candB };
        state.profileC = candC ? { ...candC } : null;
        state.trials = [];
        state.resultSummary = null;
        state.phase = "running";
        state.currentTrial = nextTrialAssignment();
        state.auditionedButtons = new Set();

        const startBtn = state.mode === "abx" ? "A" : "1";
        const initialPhysicalSlot = state.mode === "abx"
            ? state.currentTrial.buttonASlot
            : state.currentTrial.option1Slot;
        state.activeButton = startBtn;
        state.auditionedButtons.add(startBtn);

        state.pairMetrics = bridge.startBlindAudio({
            profileA: state.profileA,
            profileB: state.profileB,
            profileC: state.profileC,
            initialSlot: initialPhysicalSlot,
            masked: true
        });

        render();
    }

    function concludeTest() {
        state.phase = "results";
        state.currentTrial = null;
        const threeWay = !!state.profileC && state.mode === "preference";
        state.resultSummary = summarizeTestResult({
            mode: state.mode,
            stoppingRule: state.stoppingRule,
            trials: state.trials,
            nameA: state.profileA.shortName,
            nameB: state.profileB.shortName,
            nameC: state.profileC ? state.profileC.shortName : "",
            useThreeWay: threeWay
        });

        // Unmask visuals while keeping rails warm for post-test unblinded auditioning
        bridge.setBlindMasked(false);
        const defaultSlot = state.resultSummary.winnerSlot || "A";
        state.activeButton = defaultSlot;
        bridge.selectBlindSlot(defaultSlot);
        render();
    }

    function submitTrialVote(voteValue) {
        if (state.phase !== "running" || !state.currentTrial) return;

        const threeWay = isThreeWayPreference();
        if (state.mode === "abx") {
            const guessButton = voteValue === "B" ? "B" : "A";
            const actualButton = state.currentTrial.xButton;
            state.trials.push({
                index: state.currentTrial.index,
                actualButton,
                actualProfile: state.currentTrial.xSlot,
                guessButton,
                correct: guessButton === actualButton
            });
        } else {
            const chosenOpt = (threeWay && voteValue === "3") ? "3" : (voteValue === "2" ? "2" : "1");
            const chosenProfile = chosenOpt === "3"
                ? state.currentTrial.option3Slot
                : (chosenOpt === "2" ? state.currentTrial.option2Slot : state.currentTrial.option1Slot);
            state.trials.push({
                index: state.currentTrial.index,
                chosenOpt,
                chosenProfile
            });
        }

        const n = state.trials.length;
        let shouldStop = false;
        if (state.stoppingRule === "fixed") {
            shouldStop = n >= state.fixedTrials;
        } else if (threeWay) {
            const counts = {
                A: state.trials.filter(t => t.chosenProfile === "A").length,
                B: state.trials.filter(t => t.chosenProfile === "B").length,
                C: state.trials.filter(t => t.chosenProfile === "C").length
            };
            const sprt = evaluateSPRT({ mode: "preference3", counts, total: n });
            shouldStop = sprt.concluded;
        } else {
            const countA = state.mode === "abx"
                ? state.trials.filter(t => t.correct).length
                : state.trials.filter(t => t.chosenProfile === "A").length;
            const sprt = evaluateSPRT({ mode: state.mode, countA, total: n });
            shouldStop = sprt.concluded;
        }

        if (shouldStop) {
            concludeTest();
            return;
        }

        // Advance to next blind trial and switch seamlessly to fresh start button
        state.currentTrial = nextTrialAssignment();
        state.auditionedButtons = new Set();
        const nextBtn = state.mode === "abx" ? "A" : "1";
        const nextSlot = state.mode === "abx"
            ? state.currentTrial.buttonASlot
            : state.currentTrial.option1Slot;
        state.activeButton = nextBtn;
        state.auditionedButtons.add(nextBtn);
        bridge.selectBlindSlot(nextSlot);
        render();
    }

    function exitToSetup() {
        bridge.stopBlindAudio();
        state.phase = "setup";
        state.currentTrial = null;
        state.activeButton = null;
        state.auditionedButtons = new Set();
        render();
    }

    function abortAndReveal() {
        if (state.trials.length > 0) {
            concludeTest();
        } else {
            exitToSetup();
        }
    }

    function setPairFromHistoryNodes(nodeAId, nodeBId) {
        if (state.phase !== "setup") {
            bridge.stopBlindAudio();
            state.phase = "setup";
            state.currentTrial = null;
            state.activeButton = null;
        }
        const head = store.getActiveNode();
        state.useProfileC = false;
        state.sourceAId = (head && nodeAId === head.id) ? "head" : (nodeAId ? `node:${nodeAId}` : "flat");
        state.sourceBId = (head && nodeBId === head.id) ? "head" : (nodeBId ? `node:${nodeBId}` : "head");
        render();
    }

    function isActiveBlindSession() {
        return state.phase === "running" || state.phase === "results";
    }

    function stopIfActive() {
        stopTransportPolling();
        if (state.phase !== "setup") {
            exitToSetup();
        }
    }

    function handleKeyDown(e) {
        if (state.phase !== "running") return false;
        const k = (e.key || "").toLowerCase();
        // Block Bypass (B) while a blind test is running so it can't interfere
        if (k === "b") {
            e.preventDefault();
            return true;
        }
        if (state.mode === "abx") {
            if (k === "w") { e.preventDefault(); selectAuditionButton("A"); return true; }
            if (k === "e") { e.preventDefault(); selectAuditionButton("B"); return true; }
            if (k === "r") { e.preventDefault(); selectAuditionButton("X"); return true; }
        } else {
            if (k === "w") { e.preventDefault(); selectAuditionButton("1"); return true; }
            if (k === "e") { e.preventDefault(); selectAuditionButton("2"); return true; }
            if (k === "r" && isThreeWayPreference()) { e.preventDefault(); selectAuditionButton("3"); return true; }
        }
        return false;
    }

    function renderAudioStatusBar() {
        const audio = typeof bridge.getAudioState === "function"
            ? bridge.getAudioState()
            : { isPlaying: false, trackLabel: "Pink Noise", currentTime: 0, duration: 0, seekable: false };
        syncLoopTrackMetadata(audio);

        const label = audio.trackLabel || "Pink Noise";
        const btnLabel = audio.isPlaying ? "Pause" : "Play";
        const dur = (audio.seekable && audio.duration > 0) ? audio.duration : 0;
        const cur = isFinite(audio.currentTime) ? audio.currentTime : 0;
        const pct = dur > 0 ? Math.max(0, Math.min(100, (cur / dur) * 100)) : 0;
        const startPct = dur > 0 ? Math.max(0, Math.min(100, (state.loopStartSec / dur) * 100)) : 0;
        const endPct = dur > 0 ? Math.max(startPct, Math.min(100, (state.loopEndSec / dur) * 100)) : 100;
        const isCustomLoop = dur > 0 && (state.loopStartSec > 0.5 || state.loopEndSec < dur - 0.5);

        const scrubberHtml = dur > 0 ? `
            <div class="eql-scrubber-row">
                <div class="eql-scrubber-track" data-role="scrubber-track" title="Click to seek · Drag brackets to set repeat zone">
                    <div class="eql-loop-band${state.loopEnabled ? " is-active" : ""}" data-role="loop-band" style="left:${startPct.toFixed(2)}%;width:${Math.max(0, endPct - startPct).toFixed(2)}%"></div>
                    <div class="eql-scrubber-fill" data-role="scrubber-fill" style="width:${pct.toFixed(2)}%"></div>
                    <div class="eql-scrubber-thumb" data-role="scrubber-thumb" style="left:${pct.toFixed(2)}%"></div>
                    <div class="eql-loop-handle is-start${state.loopEnabled ? " is-active" : ""}" data-role="handle-start" title="Drag loop start" style="left:${startPct.toFixed(2)}%"></div>
                    <div class="eql-loop-handle is-end${state.loopEnabled ? " is-active" : ""}" data-role="handle-end" title="Drag loop end" style="left:${endPct.toFixed(2)}%"></div>
                </div>
                <span class="eql-time-readout" data-role="time-readout">${formatTimeShort(cur)} / ${formatTimeShort(dur)}</span>
            </div>
            <div class="eql-loop-controls">
                <button type="button" class="eql-loop-toggle-btn${state.loopEnabled ? " is-active" : ""}" data-role="loop-enabled" aria-pressed="${state.loopEnabled ? "true" : "false"}" title="Toggle repeating between the start and end times">
                    <span class="eql-loop-check">${state.loopEnabled ? "✓" : ""}</span>
                    <span>Repeat zone</span>
                </button>
                <div class="eql-loop-inputs">
                    <input type="text" class="eql-time-input" data-role="loop-start" value="${formatTimeShort(state.loopStartSec)}" aria-label="Loop start time" title="Start time (seconds or m:ss)" />
                    <span class="eql-loop-sep">–</span>
                    <input type="text" class="eql-time-input" data-role="loop-end" value="${formatTimeShort(state.loopEndSec)}" aria-label="Loop end time" title="End time (seconds or m:ss)" />
                    ${isCustomLoop ? `<button type="button" class="eql-loop-reset" data-act="reset-loop" title="Reset repeat zone to full track">Reset</button>` : ""}
                </div>
            </div>
        ` : "";

        return `
            <div class="eql-audio-bar${audio.isPlaying ? " is-playing" : ""}" data-role="audio-bar">
                <div class="eql-audio-top">
                    <div class="eql-audio-status" title="${escapeHtml(label)}">
                        <span class="eql-audio-dot"></span>
                        <span class="eql-audio-track">${escapeHtml(label)}</span>
                        <span class="eql-audio-state">${audio.isPlaying ? "Playing" : "Paused"}</span>
                    </div>
                    <button type="button" class="eql-tool-btn eql-audio-toggle" data-act="toggle-demo">${btnLabel}</button>
                </div>
                ${scrubberHtml}
            </div>
        `;
    }

    function buildOptionGroupsHtml(candidates, selectedId) {
        const groups = new Map();
        candidates.forEach((c) => {
            if (!groups.has(c.group)) groups.set(c.group, []);
            groups.get(c.group).push(c);
        });
        let html = "";
        groups.forEach((items, groupName) => {
            html += `<optgroup label="${escapeHtml(groupName)}">`;
            items.forEach((c) => {
                const sel = c.id === selectedId ? " selected" : "";
                html += `<option value="${escapeHtml(c.id)}"${sel}>${escapeHtml(c.name)}</option>`;
            });
            html += `</optgroup>`;
        });
        return html;
    }

    function renderSetup() {
        const candidates = buildCandidateList();
        const candA = resolveCandidate(candidates, state.sourceAId, "flat");
        const candB = resolveCandidate(candidates, state.sourceBId, "head");
        state.sourceAId = candA.id;
        state.sourceBId = candB.id;

        const threeWay = isThreeWayPreference();
        let candC = null;
        if (threeWay) {
            const fallbackC = pickDistinctThirdCandidateId(candidates, candA, candB);
            candC = resolveCandidate(candidates, state.sourceCId, fallbackC);
            state.sourceCId = candC.id;
        }

        const sigA = computeStateSignature(candA.scopes, candA.balance);
        const sigB = computeStateSignature(candB.scopes, candB.balance);
        const sigC = candC ? computeStateSignature(candC.scopes, candC.balance) : null;
        const identical = (sigA === sigB) || (threeWay && (sigA === sigC || sigB === sigC));

        const profileActionsHtml = state.mode === "preference"
            ? `<div class="eql-profile-actions">
                ${!threeWay ? `<button type="button" class="eql-link-btn" data-act="add-profile-c" title="Compare 3 EQs at once">+ Add Profile C</button>` : ""}
                <button type="button" class="eql-link-btn" data-act="swap-ab" title="Swap A and B">Swap A ↔ B</button>
               </div>`
            : `<button type="button" class="eql-link-btn" data-act="swap-ab" title="Swap A and B">Swap A ↔ B</button>`;

        const profileCCardHtml = threeWay && candC ? `
            <label class="eql-profile-card is-c">
                <div class="eql-profile-card-head">
                    <span class="eql-slot-tag eql-slot-c">C</span>
                    <span class="eql-profile-card-title">Profile C</span>
                    <button type="button" class="eql-card-remove-btn" data-act="remove-profile-c" title="Remove Profile C" aria-label="Remove Profile C">×</button>
                </div>
                <select class="eql-select" data-role="select-c">${buildOptionGroupsHtml(candidates, candC.id)}</select>
                <span class="eql-profile-card-meta">${escapeHtml(describeCandidate(candC))}</span>
            </label>
        ` : "";

        containerEl.innerHTML = `
            <div class="eql-blind-wrap">
                ${renderAudioStatusBar()}

                <div class="eql-blind-section">
                    <div class="eql-blind-label">Test Type</div>
                    <div class="eql-seg-group">
                        <button type="button" class="eql-seg-btn${state.mode === "abx" ? " is-active" : ""}" data-set-mode="abx">
                            <strong>ABX Test</strong>
                            <span>Can I tell A and B apart?</span>
                        </button>
                        <button type="button" class="eql-seg-btn${state.mode === "preference" ? " is-active" : ""}" data-set-mode="preference">
                            <strong>Blind Preference</strong>
                            <span>Which do I prefer? (2–3 EQs)</span>
                        </button>
                    </div>
                </div>

                <div class="eql-blind-section">
                    <div class="eql-blind-label">Length</div>
                    <div class="eql-stop-row">
                        <div class="eql-pill-toggle">
                            <button type="button" class="eql-pill-opt${state.stoppingRule === "sprt" ? " is-active" : ""}" data-set-rule="sprt" title="Stops automatically once a clear result is reached">Adaptive</button>
                            <button type="button" class="eql-pill-opt${state.stoppingRule === "fixed" ? " is-active" : ""}" data-set-rule="fixed" title="Run a set number of trials">Fixed</button>
                        </div>
                        ${state.stoppingRule === "fixed" ? `
                            <select class="eql-select eql-trials-select" data-role="fixed-trials" aria-label="Number of trials">
                                ${[8, 10, 12, 16, 20].map(n => `<option value="${n}"${state.fixedTrials === n ? " selected" : ""}>${n} trials</option>`).join("")}
                            </select>
                        ` : `<span class="eql-rule-note">Stops automatically when p &lt; 0.05 (approx. 6–25 trials)</span>`}
                    </div>
                </div>

                <div class="eql-blind-section eql-profiles-section">
                    <div class="eql-blind-label-row">
                        <span class="eql-blind-label">Profiles</span>
                        ${profileActionsHtml}
                    </div>
                    <div class="eql-profile-cards${threeWay ? " is-three" : ""}">
                        <label class="eql-profile-card is-a">
                            <div class="eql-profile-card-head">
                                <span class="eql-slot-tag eql-slot-a">A</span>
                                <span class="eql-profile-card-title">Profile A</span>
                            </div>
                            <select class="eql-select" data-role="select-a">${buildOptionGroupsHtml(candidates, candA.id)}</select>
                            <span class="eql-profile-card-meta">${escapeHtml(describeCandidate(candA))}</span>
                        </label>
                        <label class="eql-profile-card is-b">
                            <div class="eql-profile-card-head">
                                <span class="eql-slot-tag eql-slot-b">B</span>
                                <span class="eql-profile-card-title">Profile B</span>
                            </div>
                            <select class="eql-select" data-role="select-b">${buildOptionGroupsHtml(candidates, candB.id)}</select>
                            <span class="eql-profile-card-meta">${escapeHtml(describeCandidate(candB))}</span>
                        </label>
                        ${profileCCardHtml}
                    </div>
                </div>

                ${identical ? `
                    <div class="eql-match-card is-warn">
                        <span>${threeWay ? "Two or more profiles are identical. Pick three different EQs to start." : "A and B are identical. Pick two different EQs to start."}</span>
                    </div>
                ` : ""}

                <div class="eql-blind-footer">
                    <button type="button" class="eql-primary-btn" data-act="start-test"${identical ? " disabled" : ""}>
                        ${SVG.lab}
                        <span>Start ${state.mode === "abx" ? "ABX" : (threeWay ? "3-Way Preference" : "Blind Preference")} Test</span>
                    </button>
                </div>
            </div>
        `;

        bindCommonAudioButtons();

        containerEl.querySelectorAll("[data-set-mode]").forEach(btn => {
            btn.addEventListener("click", () => {
                state.mode = btn.dataset.setMode === "preference" ? "preference" : "abx";
                render();
            });
        });
        containerEl.querySelectorAll("[data-set-rule]").forEach(btn => {
            btn.addEventListener("click", () => {
                state.stoppingRule = btn.dataset.setRule === "fixed" ? "fixed" : "sprt";
                render();
            });
        });
        const trialsSel = containerEl.querySelector('[data-role="fixed-trials"]');
        if (trialsSel) {
            trialsSel.addEventListener("change", () => {
                state.fixedTrials = parseInt(trialsSel.value, 10) || 10;
            });
        }
        const selA = containerEl.querySelector('[data-role="select-a"]');
        const selB = containerEl.querySelector('[data-role="select-b"]');
        const selC = containerEl.querySelector('[data-role="select-c"]');
        if (selA) selA.addEventListener("change", () => { state.sourceAId = selA.value; render(); });
        if (selB) selB.addEventListener("change", () => { state.sourceBId = selB.value; render(); });
        if (selC) selC.addEventListener("change", () => { state.sourceCId = selC.value; render(); });

        const addCBtn = containerEl.querySelector('[data-act="add-profile-c"]');
        if (addCBtn) {
            addCBtn.addEventListener("click", () => {
                state.useProfileC = true;
                state.sourceCId = pickDistinctThirdCandidateId(candidates, candA, candB);
                render();
            });
        }
        const remCBtn = containerEl.querySelector('[data-act="remove-profile-c"]');
        if (remCBtn) {
            remCBtn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                state.useProfileC = false;
                render();
            });
        }

        const swapBtn = containerEl.querySelector('[data-act="swap-ab"]');
        if (swapBtn) {
            swapBtn.addEventListener("click", () => {
                const tmp = state.sourceAId;
                state.sourceAId = state.sourceBId;
                state.sourceBId = tmp;
                render();
            });
        }
        const startBtn = containerEl.querySelector('[data-act="start-test"]');
        if (startBtn) startBtn.addEventListener("click", startTest);
    }

    function renderRunning() {
        const trialNum = state.trials.length + 1;
        const progressLabel = state.stoppingRule === "fixed"
            ? `Trial ${trialNum} / ${state.fixedTrials}`
            : `Trial ${trialNum} · Adaptive`;
        const progressPct = state.stoppingRule === "fixed"
            ? Math.round((state.trials.length / state.fixedTrials) * 100)
            : Math.min(95, Math.round((state.trials.length / 16) * 100));

        const isAbx = state.mode === "abx";
        const threeWay = isThreeWayPreference();
        const heardX = state.auditionedButtons.has("X");
        const heardAllPref = state.auditionedButtons.has("1") &&
            state.auditionedButtons.has("2") &&
            (!threeWay || state.auditionedButtons.has("3"));

        const auditionHtml = isAbx ? `
            <div class="eql-audition-grid is-three">
                <button type="button" class="eql-audition-btn${state.activeButton === "A" ? " is-playing" : ""}" data-audition="A" title="Listen to A (shortcut: W)">
                    <kbd class="eql-pad-kbd">W</kbd>
                    <span class="eql-audition-key">A</span>
                </button>
                <button type="button" class="eql-audition-btn${state.activeButton === "B" ? " is-playing" : ""}" data-audition="B" title="Listen to B (shortcut: E)">
                    <kbd class="eql-pad-kbd">E</kbd>
                    <span class="eql-audition-key">B</span>
                </button>
                <button type="button" class="eql-audition-btn is-mystery${state.activeButton === "X" ? " is-playing" : ""}" data-audition="X" title="Listen to Mystery X (shortcut: R)">
                    <kbd class="eql-pad-kbd">R</kbd>
                    <span class="eql-audition-key">X</span>
                </button>
            </div>
        ` : (threeWay ? `
            <div class="eql-audition-grid is-three">
                <button type="button" class="eql-audition-btn is-mystery${state.activeButton === "1" ? " is-playing" : ""}" data-audition="1" title="Listen to Option 1 (shortcut: W)">
                    <kbd class="eql-pad-kbd">W</kbd>
                    <span class="eql-audition-key is-option">Option 1</span>
                </button>
                <button type="button" class="eql-audition-btn is-mystery${state.activeButton === "2" ? " is-playing" : ""}" data-audition="2" title="Listen to Option 2 (shortcut: E)">
                    <kbd class="eql-pad-kbd">E</kbd>
                    <span class="eql-audition-key is-option">Option 2</span>
                </button>
                <button type="button" class="eql-audition-btn is-mystery${state.activeButton === "3" ? " is-playing" : ""}" data-audition="3" title="Listen to Option 3 (shortcut: R)">
                    <kbd class="eql-pad-kbd">R</kbd>
                    <span class="eql-audition-key is-option">Option 3</span>
                </button>
            </div>
        ` : `
            <div class="eql-audition-grid is-two">
                <button type="button" class="eql-audition-btn is-mystery${state.activeButton === "1" ? " is-playing" : ""}" data-audition="1" title="Listen to Option 1 (shortcut: W)">
                    <kbd class="eql-pad-kbd">W</kbd>
                    <span class="eql-audition-key is-option">Option 1</span>
                </button>
                <button type="button" class="eql-audition-btn is-mystery${state.activeButton === "2" ? " is-playing" : ""}" data-audition="2" title="Listen to Option 2 (shortcut: E)">
                    <kbd class="eql-pad-kbd">E</kbd>
                    <span class="eql-audition-key is-option">Option 2</span>
                </button>
            </div>
        `);

        const voteHtml = isAbx ? `
            <div class="eql-vote-prompt">${heardX ? "Which one is X?" : "Listen to X, then choose:"}</div>
            <div class="eql-vote-grid">
                <button type="button" class="eql-vote-btn" data-vote="A">X is A</button>
                <button type="button" class="eql-vote-btn" data-vote="B">X is B</button>
            </div>
        ` : (threeWay ? `
            <div class="eql-vote-prompt">${heardAllPref ? "Which sounded best?" : "Compare 1, 2, and 3, then vote:"}</div>
            <div class="eql-vote-grid is-three">
                <button type="button" class="eql-vote-btn" data-vote="1">Prefer 1</button>
                <button type="button" class="eql-vote-btn" data-vote="2">Prefer 2</button>
                <button type="button" class="eql-vote-btn" data-vote="3">Prefer 3</button>
            </div>
        ` : `
            <div class="eql-vote-prompt">${heardAllPref ? "Which sounded better?" : "Compare 1 and 2, then vote:"}</div>
            <div class="eql-vote-grid">
                <button type="button" class="eql-vote-btn" data-vote="1">Prefer 1</button>
                <button type="button" class="eql-vote-btn" data-vote="2">Prefer 2</button>
            </div>
        `);

        containerEl.innerHTML = `
            <div class="eql-blind-wrap is-running">
                ${renderAudioStatusBar()}

                <div class="eql-trial-header">
                    <div class="eql-trial-title">${escapeHtml(progressLabel)}</div>
                    <button type="button" class="eql-tool-btn" data-act="abort-test">${state.trials.length > 0 ? "Reveal" : "Cancel"}</button>
                </div>

                <div class="eql-progress-track">
                    <div class="eql-progress-fill" style="width:${progressPct}%"></div>
                </div>

                <div class="eql-trial-stage">
                    ${auditionHtml}
                    <div class="eql-vote-card">${voteHtml}</div>
                </div>

                <div class="eql-blind-footnote">
                    <span>Volume-matched automatically · Results stay hidden until the end.</span>
                </div>
            </div>
        `;

        bindCommonAudioButtons();

        containerEl.querySelectorAll("[data-audition]").forEach(btn => {
            btn.addEventListener("click", () => selectAuditionButton(btn.dataset.audition));
        });
        containerEl.querySelectorAll("[data-vote]").forEach(btn => {
            btn.addEventListener("click", () => submitTrialVote(btn.dataset.vote));
        });
        const abortBtn = containerEl.querySelector('[data-act="abort-test"]');
        if (abortBtn) abortBtn.addEventListener("click", abortAndReveal);
    }

    function renderResults() {
        const res = state.resultSummary;
        if (!res) {
            exitToSetup();
            return;
        }
        const isAbx = res.mode === "abx";
        const isThreeWay = !!res.isThreeWay && !!state.profileC;

        const statCardsHtml = isAbx ? `
            <div class="eql-stat-card">
                <span class="eql-stat-label">Score</span>
                <strong class="eql-stat-val">${res.correct} / ${res.total} (${res.pct}%)</strong>
            </div>
            <div class="eql-stat-card">
                <span class="eql-stat-label">p-value</span>
                <strong class="eql-stat-val">${formatPValue(res.pValue)}</strong>
            </div>
            <div class="eql-stat-card">
                <span class="eql-stat-label">Outcome</span>
                <strong class="eql-stat-val">${res.significant ? "Audible" : "Unclear"}</strong>
            </div>
        ` : `
            <div class="eql-stat-card">
                <span class="eql-stat-label">Split</span>
                <strong class="eql-stat-val${isThreeWay ? " is-compact" : ""}">${isThreeWay ? `A: ${res.picksA} · B: ${res.picksB} · C: ${res.picksC}` : `A: ${res.picksA} · B: ${res.picksB}`}</strong>
            </div>
            <div class="eql-stat-card">
                <span class="eql-stat-label">p-value</span>
                <strong class="eql-stat-val">${formatPValue(res.pValue)}</strong>
            </div>
            <div class="eql-stat-card">
                <span class="eql-stat-label">Trials</span>
                <strong class="eql-stat-val">${res.total}</strong>
            </div>
        `;

        const chipsHtml = state.trials.map((t) => {
            if (isAbx) {
                const profLabel = t.actualProfile === "A" ? state.profileA.shortName : state.profileB.shortName;
                return `<span class="eql-trial-chip ${t.correct ? "is-hit" : "is-miss"}" title="Trial ${t.index}: X matched ${t.actualButton} (${escapeHtml(profLabel)}), guessed ${t.guessButton}">#${t.index} ${t.correct ? "✓" : "✗"}</span>`;
            }
            const chipCls = t.chosenProfile === "C" ? "is-c" : (t.chosenProfile === "B" ? "is-b" : "is-a");
            return `<span class="eql-trial-chip ${chipCls}" title="Trial ${t.index}: Option ${t.chosenOpt} was Profile ${t.chosenProfile}">#${t.index} ${t.chosenProfile}</span>`;
        }).join("");

        const winnerProfile = res.winnerSlot === "A"
            ? state.profileA
            : (res.winnerSlot === "B" ? state.profileB : (res.winnerSlot === "C" ? state.profileC : null));

        const unblindCCardHtml = isThreeWay ? `
            <div class="eql-unblind-card">
                <div class="eql-unblind-card-head">
                    <span class="eql-slot-tag eql-slot-c">C</span>
                    <span class="eql-unblind-name" title="${escapeHtml(state.profileC.name)}">${escapeHtml(state.profileC.name)}</span>
                </div>
                <button type="button" class="eql-tool-btn eql-listen-btn${state.activeButton === "C" ? " is-active-rail" : ""}" data-listen-res="C">Listen C</button>
            </div>
        ` : "";

        containerEl.innerHTML = `
            <div class="eql-blind-wrap is-results">
                <div class="eql-verdict-banner is-${res.tone}">
                    <div class="eql-verdict-title">${escapeHtml(res.headline)}</div>
                    <div class="eql-verdict-detail">${escapeHtml(res.detail)}</div>
                </div>

                <div class="eql-stat-grid">${statCardsHtml}</div>

                <div class="eql-unblind-cards${isThreeWay ? " is-three" : ""}">
                    <div class="eql-unblind-card">
                        <div class="eql-unblind-card-head">
                            <span class="eql-slot-tag eql-slot-a">A</span>
                            <span class="eql-unblind-name" title="${escapeHtml(state.profileA.name)}">${escapeHtml(state.profileA.name)}</span>
                        </div>
                        <button type="button" class="eql-tool-btn eql-listen-btn${state.activeButton === "A" ? " is-active-rail" : ""}" data-listen-res="A">Listen A</button>
                    </div>
                    <div class="eql-unblind-card">
                        <div class="eql-unblind-card-head">
                            <span class="eql-slot-tag eql-slot-b">B</span>
                            <span class="eql-unblind-name" title="${escapeHtml(state.profileB.name)}">${escapeHtml(state.profileB.name)}</span>
                        </div>
                        <button type="button" class="eql-tool-btn eql-listen-btn${state.activeButton === "B" ? " is-active-rail" : ""}" data-listen-res="B">Listen B</button>
                    </div>
                    ${unblindCCardHtml}
                </div>

                ${chipsHtml ? `<div class="eql-trial-chips">${chipsHtml}</div>` : ""}

                <div class="eql-results-actions">
                    ${winnerProfile ? `<button type="button" class="eql-primary-btn" data-act="apply-winner">Apply ${escapeHtml(winnerProfile.shortName)}</button>` : ""}
                    <button type="button" class="eql-tool-btn eql-action-fill" data-act="run-again">Run Again</button>
                    <button type="button" class="eql-tool-btn eql-action-fill" data-act="new-setup">Back</button>
                </div>
            </div>
        `;

        containerEl.querySelectorAll("[data-listen-res]").forEach(btn => {
            btn.addEventListener("click", () => selectAuditionButton(btn.dataset.listenRes));
        });
        const applyBtn = containerEl.querySelector('[data-act="apply-winner"]');
        if (applyBtn && winnerProfile) {
            applyBtn.addEventListener("click", () => {
                bridge.stopBlindAudio();
                state.phase = "setup";
                if (typeof onApplyWinner === "function") {
                    onApplyWinner(winnerProfile);
                }
                render();
            });
        }
        const againBtn = containerEl.querySelector('[data-act="run-again"]');
        if (againBtn) againBtn.addEventListener("click", startTest);
        const setupBtn = containerEl.querySelector('[data-act="new-setup"]');
        if (setupBtn) setupBtn.addEventListener("click", exitToSetup);
    }

    function bindCommonAudioButtons() {
        const playBtn = containerEl.querySelector('[data-act="toggle-demo"]');
        if (playBtn) {
            playBtn.addEventListener("click", () => {
                const audio = typeof bridge.getAudioState === "function" ? bridge.getAudioState() : null;
                if (audio && !audio.isPlaying && audio.seekable && state.loopEnabled && state.loopEndSec > state.loopStartSec + 0.4) {
                    if (audio.currentTime < state.loopStartSec || audio.currentTime >= state.loopEndSec) {
                        if (typeof bridge.seekActiveAudio === "function") {
                            bridge.seekActiveAudio(state.loopStartSec);
                        }
                    }
                }
                if (typeof bridge.toggleDemoPlay === "function") {
                    bridge.toggleDemoPlay();
                    setTimeout(() => render(), 70);
                }
            });
        }

        const trackEl = containerEl.querySelector('[data-role="scrubber-track"]');
        const loopCheck = containerEl.querySelector('[data-role="loop-enabled"]');
        const startInput = containerEl.querySelector('[data-role="loop-start"]');
        const endInput = containerEl.querySelector('[data-role="loop-end"]');
        const resetLoopBtn = containerEl.querySelector('[data-act="reset-loop"]');

        if (loopCheck) {
            loopCheck.addEventListener("click", () => {
                state.loopEnabled = !state.loopEnabled;
                loopCheck.classList.toggle("is-active", state.loopEnabled);
                loopCheck.setAttribute("aria-pressed", state.loopEnabled ? "true" : "false");
                const chk = loopCheck.querySelector(".eql-loop-check");
                if (chk) chk.textContent = state.loopEnabled ? "✓" : "";
                const audio = typeof bridge.getAudioState === "function" ? bridge.getAudioState() : null;
                if (state.loopEnabled && audio && audio.isPlaying && state.loopEndSec > state.loopStartSec + 0.4) {
                    if (audio.currentTime < state.loopStartSec || audio.currentTime >= state.loopEndSec) {
                        bridge.seekActiveAudio(state.loopStartSec);
                    }
                }
                updateScrubberDOM(audio);
            });
        }

        const commitTimeInputs = () => {
            const audio = typeof bridge.getAudioState === "function" ? bridge.getAudioState() : null;
            const dur = (audio && audio.duration > 0) ? audio.duration : state.loopEndSec;
            if (!dur || dur <= 0) return;
            const parsedStart = startInput ? parseTimeField(startInput.value, dur) : state.loopStartSec;
            const parsedEnd = endInput ? parseTimeField(endInput.value, dur) : state.loopEndSec;
            let nextStart = parsedStart !== null ? parsedStart : state.loopStartSec;
            let nextEnd = parsedEnd !== null ? parsedEnd : state.loopEndSec;
            if (nextEnd < nextStart + 1) {
                nextEnd = Math.min(dur, nextStart + 1);
                if (nextEnd - nextStart < 1) nextStart = Math.max(0, nextEnd - 1);
            }
            state.loopStartSec = nextStart;
            state.loopEndSec = nextEnd;
            state.loopEnabled = true;
            if (audio && audio.isPlaying && (audio.currentTime < nextStart || audio.currentTime >= nextEnd)) {
                bridge.seekActiveAudio(nextStart);
            }
            render();
        };

        [startInput, endInput].forEach((inp) => {
            if (!inp) return;
            inp.addEventListener("change", commitTimeInputs);
            inp.addEventListener("keydown", (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    inp.blur();
                }
            });
        });

        if (resetLoopBtn) {
            resetLoopBtn.addEventListener("click", () => {
                const audio = typeof bridge.getAudioState === "function" ? bridge.getAudioState() : null;
                state.loopStartSec = 0;
                state.loopEndSec = (audio && audio.duration > 0) ? audio.duration : 0;
                state.loopEnabled = false;
                render();
            });
        }

        if (trackEl) {
            const clientXToSec = (clientX) => {
                const audio = typeof bridge.getAudioState === "function" ? bridge.getAudioState() : null;
                const dur = (audio && audio.duration > 0) ? audio.duration : 0;
                if (dur <= 0) return null;
                const rect = trackEl.getBoundingClientRect();
                if (!rect.width) return null;
                const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
                return { sec: frac * dur, dur, audio };
            };

            const applyDragAt = (clientX) => {
                const info = clientXToSec(clientX);
                if (!info) return;
                if (draggingHandle === "start") {
                    state.loopStartSec = Math.min(info.sec, Math.max(0, state.loopEndSec - 1));
                    state.loopEnabled = true;
                    if (startInput) startInput.value = formatTimeShort(state.loopStartSec);
                    if (loopCheck) {
                        loopCheck.classList.add("is-active");
                        loopCheck.setAttribute("aria-pressed", "true");
                        const chk = loopCheck.querySelector(".eql-loop-check");
                        if (chk) chk.textContent = "✓";
                    }
                    updateScrubberDOM(info.audio);
                } else if (draggingHandle === "end") {
                    state.loopEndSec = Math.max(info.sec, Math.min(info.dur, state.loopStartSec + 1));
                    state.loopEnabled = true;
                    if (endInput) endInput.value = formatTimeShort(state.loopEndSec);
                    if (loopCheck) {
                        loopCheck.classList.add("is-active");
                        loopCheck.setAttribute("aria-pressed", "true");
                        const chk = loopCheck.querySelector(".eql-loop-check");
                        if (chk) chk.textContent = "✓";
                    }
                    updateScrubberDOM(info.audio);
                } else if (draggingHandle === "seek") {
                    if (typeof bridge.seekActiveAudio === "function") {
                        bridge.seekActiveAudio(info.sec);
                    }
                    updateScrubberDOM({ ...info.audio, currentTime: info.sec });
                }
            };

            trackEl.addEventListener("mousedown", (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                if (e.target.closest('[data-role="handle-start"]')) draggingHandle = "start";
                else if (e.target.closest('[data-role="handle-end"]')) draggingHandle = "end";
                else draggingHandle = "seek";

                applyDragAt(e.clientX);
                const onMove = (ev) => applyDragAt(ev.clientX);
                const onUp = () => {
                    const wasLoopDrag = draggingHandle === "start" || draggingHandle === "end";
                    draggingHandle = null;
                    document.removeEventListener("mousemove", onMove);
                    document.removeEventListener("mouseup", onUp);
                    if (wasLoopDrag) render();
                };
                document.addEventListener("mousemove", onMove);
                document.addEventListener("mouseup", onUp);
            });
        }

        startTransportPolling();
    }

    function render(targetEl) {
        if (targetEl) containerEl = targetEl;
        if (!containerEl) return;
        if (state.phase === "running") renderRunning();
        else if (state.phase === "results") {
            stopTransportPolling();
            renderResults();
        } else renderSetup();
    }

    return {
        render,
        setPairFromHistoryNodes,
        isActiveBlindSession,
        stopIfActive,
        handleKeyDown
    };
}
