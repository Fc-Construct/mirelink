// Filter-by-filter Diff Inspector for comparing any History Tree node against current HEAD

import { diffSnapshots, computeSnapshotMetrics } from "./historyStore.js";

function escapeHtml(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function fmtFreq(hz) {
    const n = Number(hz) || 0;
    if (n >= 1000) {
        const k = n / 1000;
        return (Math.abs(k - Math.round(k)) < 0.05 ? Math.round(k) : k.toFixed(1)) + " kHz";
    }
    return Math.round(n) + " Hz";
}

function fmtDb(v, signed = true) {
    const n = Math.round((Number(v) || 0) * 10) / 10;
    if (Math.abs(n) < 0.05) return "0.0 dB";
    return (signed && n > 0 ? "+" : "") + n.toFixed(1) + " dB";
}

function fmtQ(q) {
    return (Number(q) || 0).toFixed(2).replace(/0$/, "");
}

function fmtFilterCompact(f) {
    if (!f) return "—";
    return `${f.type} ${fmtFreq(f.freq)} · ${fmtDb(f.gain)} · Q ${fmtQ(f.q)}`;
}

export function renderDiffDrawer(drawerEl, compareNode, headNode, onClearCompare, onSendToBlindTest) {
    if (!drawerEl) return;
    if (!compareNode || !headNode) {
        drawerEl.classList.add("hidden");
        drawerEl.innerHTML = "";
        return;
    }

    drawerEl.classList.remove("hidden");
    const cmpLabel = compareNode.label || compareNode.autoSummary || "Compare Node";
    const headLabel = headNode.label || headNode.autoSummary || "Current";
    const sameNode = compareNode.id === headNode.id;

    const changes = sameNode ? [] : diffSnapshots(compareNode, headNode);
    const cmpMetrics = computeSnapshotMetrics(compareNode.scopes);
    const headMetrics = computeSnapshotMetrics(headNode.scopes);
    const deltaAutoGain = headMetrics.autoGainDb - cmpMetrics.autoGainDb;
    const deltaPreamp = headMetrics.preampDb - cmpMetrics.preampDb;

    let bodyHtml = "";
    if (sameNode) {
        bodyHtml = `<div class="eql-diff-empty">Click another node in the tree to compare changes and overlay it on the graph.</div>`;
    } else if (!changes.length) {
        bodyHtml = `<div class="eql-diff-empty">No active filter differences between these two states.</div>`;
    } else {
        bodyHtml = `<div class="eql-diff-list">` + changes.map((c) => {
            const scopeBadge = c.scope === "LR" ? "L+R" : c.scope;
            if (c.kind === "balance") {
                return `
                    <div class="eql-diff-row is-mod">
                        <span class="eql-diff-tag">~</span>
                        <span class="eql-diff-scope">BAL</span>
                        <span class="eql-diff-detail">${fmtDb(c.before)} → <strong>${fmtDb(c.after)}</strong></span>
                    </div>
                `;
            }
            if (c.kind === "added" || c.kind === "enabled") {
                return `
                    <div class="eql-diff-row is-add">
                        <span class="eql-diff-tag">+</span>
                        <span class="eql-diff-scope">${escapeHtml(scopeBadge)}</span>
                        <span class="eql-diff-detail">${escapeHtml(fmtFilterCompact(c.after))}</span>
                    </div>
                `;
            }
            if (c.kind === "removed" || c.kind === "disabled") {
                return `
                    <div class="eql-diff-row is-rem">
                        <span class="eql-diff-tag">−</span>
                        <span class="eql-diff-scope">${escapeHtml(scopeBadge)}</span>
                        <span class="eql-diff-detail">${escapeHtml(fmtFilterCompact(c.before))}</span>
                    </div>
                `;
            }
            // Modified
            const b = c.before;
            const a = c.after;
            const parts = [];
            if (b.type !== a.type) parts.push(`${b.type}→<strong>${a.type}</strong>`);
            else parts.push(a.type);
            if (Math.abs(b.freq - a.freq) >= 1) parts.push(`${fmtFreq(b.freq)}→<strong>${fmtFreq(a.freq)}</strong>`);
            else parts.push(fmtFreq(a.freq));
            if (Math.abs(b.gain - a.gain) >= 0.05) parts.push(`${fmtDb(b.gain)}→<strong>${fmtDb(a.gain)}</strong>`);
            else parts.push(fmtDb(a.gain));
            if (Math.abs(b.q - a.q) >= 0.01) parts.push(`Q ${fmtQ(b.q)}→<strong>${fmtQ(a.q)}</strong>`);
            else parts.push(`Q ${fmtQ(a.q)}`);

            return `
                <div class="eql-diff-row is-mod">
                    <span class="eql-diff-tag">~</span>
                    <span class="eql-diff-scope">${escapeHtml(scopeBadge)}</span>
                    <span class="eql-diff-detail">${parts.join(" · ")}</span>
                </div>
            `;
        }).join("") + `</div>`;
    }

    drawerEl.innerHTML = `
        <div class="eql-diff-header">
            <div class="eql-diff-titles">
                <span class="eql-diff-dot-cmp" title="Dashed amber curve on FR graph"></span>
                <span class="eql-diff-name" title="${escapeHtml(cmpLabel)}">${escapeHtml(cmpLabel)}</span>
                <span class="eql-diff-arrow">→</span>
                <span class="eql-diff-name is-head" title="${escapeHtml(headLabel)}">${escapeHtml(headLabel)}</span>
            </div>
            <div class="eql-diff-actions">
                ${!sameNode ? `<button type="button" class="eql-diff-blind-btn" data-act="blind-test-pair" title="Open Blind Lab with these two nodes pre-loaded">Blind Test</button>` : ""}
                <button type="button" class="eql-diff-close" data-act="clear-compare" title="Clear comparison and hide ghost curve">Clear</button>
            </div>
        </div>
        <div class="eql-diff-metrics">
            <span>Δ Pre-amp: <strong>${fmtDb(deltaPreamp)}</strong></span>
            <span>Δ Auto-Gain: <strong>${fmtDb(deltaAutoGain)}</strong></span>
            <span class="eql-diff-legend">Dashed = Compare</span>
        </div>
        ${bodyHtml}
    `;

    const clearBtn = drawerEl.querySelector('[data-act="clear-compare"]');
    if (clearBtn && typeof onClearCompare === "function") {
        clearBtn.addEventListener("click", onClearCompare);
    }
    const blindBtn = drawerEl.querySelector('[data-act="blind-test-pair"]');
    if (blindBtn && typeof onSendToBlindTest === "function") {
        blindBtn.addEventListener("click", () => onSendToBlindTest(compareNode.id, headNode.id));
    }
}
