// Pure branching EQ History Tree data store, diff engine, and localStorage persistence.

import {
    HISTORY_STORAGE_KEY,
    SANDBOX_TREE_KEY,
    MAX_NODES_PER_TREE,
    COALESCE_WINDOW_MS
} from "./constants.js";

function cloneFilter(f) {
    return {
        type: (f && f.type) ? String(f.type) : "PK",
        freq: Number.isFinite(Number(f && f.freq)) ? Math.round(Number(f.freq) * 10) / 10 : 1000,
        gain: Number.isFinite(Number(f && f.gain)) ? Math.round(Number(f.gain) * 100) / 100 : 0,
        q: Number.isFinite(Number(f && f.q)) ? Math.round(Number(f.q) * 1000) / 1000 : 1,
        disabled: !!(f && f.disabled),
        baselineSlot: (f && typeof f.baselineSlot === "number") ? f.baselineSlot : null
    };
}

export function cloneScopes(scopes) {
    const s = scopes || {};
    return {
        LR: Array.isArray(s.LR) ? s.LR.map(cloneFilter) : [],
        L: Array.isArray(s.L) ? s.L.map(cloneFilter) : [],
        R: Array.isArray(s.R) ? s.R.map(cloneFilter) : []
    };
}

export function isFilterActive(f) {
    return !!(f && !f.disabled && f.type && f.freq > 0 && f.q > 0 && Math.abs(f.gain) >= 0.01);
}

export function countActiveBands(scopes) {
    if (!scopes) return 0;
    return (scopes.LR || []).filter(isFilterActive).length +
           (scopes.L || []).filter(isFilterActive).length +
           (scopes.R || []).filter(isFilterActive).length;
}

export function buildTotalChannelFilters(scopes, channel) {
    const clean = (arr) => (arr || []).filter(isFilterActive).map(cloneFilter);
    const shared = clean(scopes && scopes.LR);
    if (channel === "L") return shared.concat(clean(scopes && scopes.L));
    if (channel === "R") return shared.concat(clean(scopes && scopes.R));
    return shared;
}

export function computeSnapshotMetrics(scopes) {
    if (typeof window === "undefined" || !window.Equalizer) {
        return { preampDb: 0, autoGainDb: 0 };
    }
    const Eq = window.Equalizer;
    const totalL = buildTotalChannelFilters(scopes, "L");
    const totalR = buildTotalChannelFilters(scopes, "R");
    if (!totalL.length && !totalR.length) {
        return { preampDb: 0, autoGainDb: 0 };
    }
    const pL = Eq.calc_filters_preamp ? Eq.calc_filters_preamp(totalL) : 0;
    const pR = Eq.calc_filters_preamp ? Eq.calc_filters_preamp(totalR) : 0;
    const autoGainDb = Eq.calc_loudness_offset ? Eq.calc_loudness_offset(totalL, totalR, 48000) : 0;
    return {
        preampDb: Math.min(pL, pR),
        autoGainDb
    };
}

function normFilterSig(f) {
    return [
        f.disabled ? "0" : "1",
        f.type || "PK",
        Math.round((Number(f.freq) || 0) * 10),
        Math.round((Number(f.gain) || 0) * 100),
        Math.round((Number(f.q) || 0) * 100)
    ].join(":");
}

export function computeStateSignature(scopes, balance) {
    const s = scopes || {};
    const b = Math.round((Number(balance) || 0) * 10);
    return [
        "LR=" + (s.LR || []).map(normFilterSig).join(","),
        "L=" + (s.L || []).map(normFilterSig).join(","),
        "R=" + (s.R || []).map(normFilterSig).join(","),
        "B=" + b
    ].join("|");
}

function formatFreq(hz) {
    const n = Number(hz) || 0;
    if (n >= 1000) {
        const k = n / 1000;
        return (Math.abs(k - Math.round(k)) < 0.05 ? Math.round(k) : k.toFixed(1)) + " kHz";
    }
    return Math.round(n) + " Hz";
}

function formatGain(db) {
    const n = Math.round((Number(db) || 0) * 10) / 10;
    if (Math.abs(n) < 0.05) return "0.0 dB";
    return (n > 0 ? "+" : "") + n.toFixed(1) + " dB";
}

function formatQ(q) {
    const n = Number(q) || 0;
    return n.toFixed(2).replace(/0$/, "");
}

function filtersMeaningfullyEqual(a, b) {
    if (!a || !b) return false;
    return a.disabled === b.disabled &&
        a.type === b.type &&
        Math.abs((a.freq || 0) - (b.freq || 0)) < 0.5 &&
        Math.abs((a.gain || 0) - (b.gain || 0)) < 0.05 &&
        Math.abs((a.q || 0) - (b.q || 0)) < 0.005;
}

// Compute detailed filter-by-filter diff between baseNode (A) and targetNode (B)
export function diffSnapshots(baseSnap, targetSnap) {
    const changes = [];
    const scopes = ["LR", "L", "R"];

    scopes.forEach((sc) => {
        const listA = (baseSnap && baseSnap.scopes && baseSnap.scopes[sc]) || [];
        const listB = (targetSnap && targetSnap.scopes && targetSnap.scopes[sc]) || [];
        const maxLen = Math.max(listA.length, listB.length);

        for (let i = 0; i < maxLen; i++) {
            const a = listA[i] || null;
            const b = listB[i] || null;
            if (a && b && filtersMeaningfullyEqual(a, b)) continue;

            const activeA = isFilterActive(a);
            const activeB = isFilterActive(b);

            if (!a && b) {
                if (activeB) {
                    changes.push({ kind: "added", scope: sc, bandIndex: i, before: null, after: b });
                }
            } else if (a && !b) {
                if (activeA) {
                    changes.push({ kind: "removed", scope: sc, bandIndex: i, before: a, after: null });
                }
            } else if (a && b) {
                if (!activeA && activeB) {
                    changes.push({
                        kind: a.disabled && !b.disabled && Math.abs(a.gain) >= 0.05 ? "enabled" : "added",
                        scope: sc,
                        bandIndex: i,
                        before: a,
                        after: b
                    });
                } else if (activeA && !activeB) {
                    changes.push({
                        kind: !a.disabled && b.disabled && Math.abs(b.gain) >= 0.05 ? "disabled" : "removed",
                        scope: sc,
                        bandIndex: i,
                        before: a,
                        after: b
                    });
                } else if (activeA && activeB) {
                    changes.push({ kind: "modified", scope: sc, bandIndex: i, before: a, after: b });
                }
            }
        }
    });

    const balA = Number(baseSnap && baseSnap.balance) || 0;
    const balB = Number(targetSnap && targetSnap.balance) || 0;
    if (Math.abs(balA - balB) >= 0.05) {
        changes.push({ kind: "balance", scope: "BAL", before: balA, after: balB });
    }

    return changes;
}

export function summarizeDiff(prevSnap, nextSnap, reason) {
    if (reason === "reset") return "Reset to flat";
    if (reason === "import") {
        const count = countActiveBands(nextSnap && nextSnap.scopes);
        return `Imported APO (${count} ${count === 1 ? "band" : "bands"})`;
    }
    if (reason === "sort") return "Sorted bands by frequency";

    const changes = diffSnapshots(prevSnap, nextSnap);
    if (!changes.length) {
        if (reason === "add-band") return "Added empty band";
        if (reason === "remove-band") return "Removed band";
        return "Adjusted filter rack";
    }

    if (changes.length === 1) {
        const c = changes[0];
        const scopeTag = c.scope === "LR" ? "" : `[${c.scope}] `;
        if (c.kind === "balance") {
            const side = c.after === 0 ? "Center" : (c.after < 0 ? `L ${Math.abs(c.after).toFixed(1)} dB` : `R ${c.after.toFixed(1)} dB`);
            return `Balance: ${side}`;
        }
        if (c.kind === "added") {
            return `${scopeTag}${c.after.type} ${formatFreq(c.after.freq)}: ${formatGain(c.after.gain)}`;
        }
        if (c.kind === "enabled") {
            return `${scopeTag}Enabled ${c.after.type} ${formatFreq(c.after.freq)}`;
        }
        if (c.kind === "disabled") {
            return `${scopeTag}Muted ${c.before.type} ${formatFreq(c.before.freq)}`;
        }
        if (c.kind === "removed") {
            return `${scopeTag}Cleared ${c.before.type} ${formatFreq(c.before.freq)}`;
        }
        if (c.kind === "modified") {
            const fA = c.before;
            const fB = c.after;
            const typeChanged = fA.type !== fB.type;
            const freqChanged = Math.abs(fA.freq - fB.freq) >= 1;
            const gainChanged = Math.abs(fA.gain - fB.gain) >= 0.05;
            const qChanged = Math.abs(fA.q - fB.q) >= 0.01;

            if (typeChanged) {
                return `${scopeTag}${fA.type}→${fB.type} @ ${formatFreq(fB.freq)}`;
            }
            if (qChanged && !freqChanged && !gainChanged) {
                return `${scopeTag}${fB.type} ${formatFreq(fB.freq)}: Q ${formatQ(fB.q)}`;
            }
            if (gainChanged && !freqChanged) {
                return `${scopeTag}${fB.type} ${formatFreq(fB.freq)}: ${formatGain(fB.gain)}`;
            }
            return `${scopeTag}${fB.type} ${formatFreq(fB.freq)} (${formatGain(fB.gain)})`;
        }
    }

    const activeDelta = changes.filter(c => c.kind !== "balance").length;
    if (activeDelta > 1) {
        return `Updated ${activeDelta} filters`;
    }
    return `Updated ${changes.length} settings`;
}

function makeNodeId() {
    return "n_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
}

function createTree(key, name, initialSnapshot) {
    const rootId = makeNodeId();
    const scopes = cloneScopes(initialSnapshot && initialSnapshot.scopes);
    const balance = Number.isFinite(Number(initialSnapshot && initialSnapshot.balance))
        ? Number(initialSnapshot.balance)
        : 0;
    const activeCount = countActiveBands(scopes);
    const rootLabel = key === SANDBOX_TREE_KEY
        ? (activeCount > 0 ? "Session Start" : "Flat Baseline")
        : "Saved Baseline";

    const rootNode = {
        id: rootId,
        parentId: null,
        childrenIds: [],
        lastVisitedChildId: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        label: "",
        autoSummary: rootLabel,
        reason: "root",
        pinned: true,
        isRoot: true,
        scopes,
        balance,
        sig: computeStateSignature(scopes, balance)
    };

    return {
        key,
        name: name || (key === SANDBOX_TREE_KEY ? "Sandbox" : "Custom EQ"),
        rootId,
        currentNodeId: rootId,
        compareNodeId: null,
        nodes: { [rootId]: rootNode }
    };
}

export function createHistoryStore() {
    let trees = {};
    let activeTreeKey = SANDBOX_TREE_KEY;
    const subscribers = new Set();

    function notify() {
        subscribers.forEach((fn) => {
            try { fn(); } catch (_) {}
        });
    }

    function persist() {
        try {
            if (typeof window !== "undefined" && window.localStorage) {
                window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify({
                    version: 1,
                    trees
                }));
            }
        } catch (_) {}
    }

    function load() {
        try {
            if (typeof window === "undefined" || !window.localStorage) return;
            const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (parsed && parsed.trees && typeof parsed.trees === "object") {
                Object.keys(parsed.trees).forEach((k) => {
                    const t = parsed.trees[k];
                    if (!t || !t.rootId || !t.nodes || !t.nodes[t.rootId]) return;
                    if (!t.nodes[t.currentNodeId]) t.currentNodeId = t.rootId;
                    if (t.compareNodeId && !t.nodes[t.compareNodeId]) t.compareNodeId = null;
                    Object.values(t.nodes).forEach((n) => {
                        n.scopes = cloneScopes(n.scopes);
                        n.balance = Number.isFinite(Number(n.balance)) ? Number(n.balance) : 0;
                        n.childrenIds = Array.isArray(n.childrenIds)
                            ? n.childrenIds.filter(cid => !!t.nodes[cid])
                            : [];
                        n.sig = computeStateSignature(n.scopes, n.balance);
                    });
                    trees[k] = t;
                });
            }
        } catch (_) {
            trees = {};
        }
    }

    function ensureTree(key, name, snapshot) {
        const k = key || SANDBOX_TREE_KEY;
        if (!trees[k] || !trees[k].nodes || !trees[k].nodes[trees[k].rootId]) {
            trees[k] = createTree(k, name, snapshot);
            persist();
        } else if (name && trees[k].name !== name) {
            trees[k].name = name;
        }
        return trees[k];
    }

    function pruneIfOverLimit(tree) {
        const ids = Object.keys(tree.nodes);
        if (ids.length <= MAX_NODES_PER_TREE) return;

        // Collect protected ancestry of currentNodeId and compareNodeId
        const protectedIds = new Set([tree.rootId, tree.currentNodeId]);
        if (tree.compareNodeId) protectedIds.add(tree.compareNodeId);

        const protectAncestors = (startId) => {
            let cur = startId ? tree.nodes[startId] : null;
            let guard = 0;
            while (cur && guard++ < 500) {
                protectedIds.add(cur.id);
                cur = cur.parentId ? tree.nodes[cur.parentId] : null;
            }
        };
        protectAncestors(tree.currentNodeId);
        protectAncestors(tree.compareNodeId);

        while (Object.keys(tree.nodes).length > MAX_NODES_PER_TREE) {
            const leaves = Object.values(tree.nodes)
                .filter(n => n.childrenIds.length === 0 && !n.pinned && !n.label && !protectedIds.has(n.id))
                .sort((a, b) => a.createdAt - b.createdAt);
            if (!leaves.length) break;
            const victim = leaves[0];
            const parent = victim.parentId ? tree.nodes[victim.parentId] : null;
            if (parent) {
                parent.childrenIds = parent.childrenIds.filter(cid => cid !== victim.id);
                if (parent.lastVisitedChildId === victim.id) {
                    parent.lastVisitedChildId = parent.childrenIds[parent.childrenIds.length - 1] || null;
                }
            }
            delete tree.nodes[victim.id];
        }
    }

    function switchContext(treeKey, name, snapshot, reason) {
        const k = treeKey || SANDBOX_TREE_KEY;
        activeTreeKey = k;
        const tree = ensureTree(k, name, snapshot);

        if (snapshot) {
            const incomingSig = computeStateSignature(snapshot.scopes, snapshot.balance);
            const cur = tree.nodes[tree.currentNodeId];
            if (cur && cur.sig !== incomingSig) {
                // Check if any existing node already matches (e.g., reloading a saved state)
                const matched = Object.values(tree.nodes)
                    .filter(n => n.sig === incomingSig)
                    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
                if (matched && reason !== "reset") {
                    tree.currentNodeId = matched.id;
                } else {
                    commitSnapshotToTree(tree, snapshot, reason || "external", true);
                }
            }
        }
        persist();
        notify();
        return tree;
    }

    function commitSnapshotToTree(tree, snapshot, reason, immediate) {
        const scopes = cloneScopes(snapshot.scopes);
        const balance = Number.isFinite(Number(snapshot.balance)) ? Number(snapshot.balance) : 0;
        const sig = computeStateSignature(scopes, balance);
        const cur = tree.nodes[tree.currentNodeId];

        if (!cur) return null;
        if (cur.sig === sig) return cur;

        const now = Date.now();
        const canCoalesce = !immediate &&
            !cur.isRoot &&
            !cur.pinned &&
            !cur.label &&
            cur.childrenIds.length === 0 &&
            cur.parentId &&
            tree.nodes[cur.parentId] &&
            (reason === "input" || reason === "wheel" || reason === "balance") &&
            cur.reason === reason &&
            (now - cur.updatedAt) <= COALESCE_WINDOW_MS;

        if (canCoalesce) {
            const parent = tree.nodes[cur.parentId];
            const prevChanges = diffSnapshots(parent, cur);
            const nextChanges = diffSnapshots(parent, { scopes, balance });
            const sameSingleTarget = prevChanges.length === 1 &&
                nextChanges.length === 1 &&
                prevChanges[0].scope === nextChanges[0].scope &&
                prevChanges[0].bandIndex === nextChanges[0].bandIndex;

            if (sameSingleTarget) {
                cur.scopes = scopes;
                cur.balance = balance;
                cur.sig = sig;
                cur.updatedAt = now;
                cur.autoSummary = summarizeDiff(parent, cur, reason);
                persist();
                notify();
                return cur;
            }
        }

        const newId = makeNodeId();
        const node = {
            id: newId,
            parentId: cur.id,
            childrenIds: [],
            lastVisitedChildId: null,
            createdAt: now,
            updatedAt: now,
            label: "",
            autoSummary: summarizeDiff(cur, { scopes, balance }, reason),
            reason: reason || "edit",
            pinned: false,
            isRoot: false,
            scopes,
            balance,
            sig
        };

        tree.nodes[newId] = node;
        cur.childrenIds.push(newId);
        cur.lastVisitedChildId = newId;
        tree.currentNodeId = newId;

        pruneIfOverLimit(tree);
        persist();
        notify();
        return node;
    }

    function commitEdit(snapshot, reason, immediate) {
        const key = (snapshot && snapshot.treeKey) || activeTreeKey || SANDBOX_TREE_KEY;
        const name = (snapshot && snapshot.presetName) || (key === SANDBOX_TREE_KEY ? "Sandbox" : "Custom EQ");
        activeTreeKey = key;
        const tree = ensureTree(key, name, snapshot);
        return commitSnapshotToTree(tree, snapshot, reason, immediate);
    }

    function checkoutNode(nodeId) {
        const tree = trees[activeTreeKey];
        if (!tree || !tree.nodes[nodeId]) return null;
        const target = tree.nodes[nodeId];
        tree.currentNodeId = nodeId;

        // Remember path down to this node for Redo along the active branch
        let child = target;
        let guard = 0;
        while (child && child.parentId && tree.nodes[child.parentId] && guard++ < 500) {
            const p = tree.nodes[child.parentId];
            p.lastVisitedChildId = child.id;
            child = p;
        }
        persist();
        notify();
        return target;
    }

    function canUndo() {
        const tree = trees[activeTreeKey];
        if (!tree) return false;
        const cur = tree.nodes[tree.currentNodeId];
        return !!(cur && cur.parentId && tree.nodes[cur.parentId]);
    }

    function canRedo() {
        const tree = trees[activeTreeKey];
        if (!tree) return false;
        const cur = tree.nodes[tree.currentNodeId];
        return !!(cur && cur.childrenIds && cur.childrenIds.length > 0);
    }

    function undo() {
        if (!canUndo()) return null;
        const tree = trees[activeTreeKey];
        const cur = tree.nodes[tree.currentNodeId];
        return checkoutNode(cur.parentId);
    }

    function redo() {
        if (!canRedo()) return null;
        const tree = trees[activeTreeKey];
        const cur = tree.nodes[tree.currentNodeId];
        const nextId = (cur.lastVisitedChildId && tree.nodes[cur.lastVisitedChildId])
            ? cur.lastVisitedChildId
            : cur.childrenIds[cur.childrenIds.length - 1];
        return checkoutNode(nextId);
    }

    function setCompareNode(nodeId) {
        const tree = trees[activeTreeKey];
        if (!tree) return null;
        if (!nodeId || !tree.nodes[nodeId] || tree.compareNodeId === nodeId) {
            tree.compareNodeId = null;
        } else {
            tree.compareNodeId = nodeId;
        }
        persist();
        notify();
        return tree.compareNodeId ? tree.nodes[tree.compareNodeId] : null;
    }

    function renameNode(nodeId, nextLabel) {
        const tree = trees[activeTreeKey];
        if (!tree || !tree.nodes[nodeId]) return;
        tree.nodes[nodeId].label = String(nextLabel || "").trim().slice(0, 60);
        persist();
        notify();
    }

    function togglePin(nodeId) {
        const tree = trees[activeTreeKey];
        if (!tree || !tree.nodes[nodeId]) return;
        const node = tree.nodes[nodeId];
        if (node.isRoot) return;
        node.pinned = !node.pinned;
        persist();
        notify();
    }

    function deleteSubtree(nodeId) {
        const tree = trees[activeTreeKey];
        if (!tree || !tree.nodes[nodeId]) return { removed: false, checkedOutNode: null };
        const node = tree.nodes[nodeId];
        if (node.isRoot) return { removed: false, checkedOutNode: null };

        // Gather node and all descendants
        const toDelete = new Set();
        const stack = [nodeId];
        while (stack.length) {
            const id = stack.pop();
            if (toDelete.has(id)) continue;
            toDelete.add(id);
            const n = tree.nodes[id];
            if (n && Array.isArray(n.childrenIds)) {
                n.childrenIds.forEach(cid => stack.push(cid));
            }
        }

        const parentId = node.parentId;
        const parent = parentId ? tree.nodes[parentId] : null;
        if (parent) {
            parent.childrenIds = parent.childrenIds.filter(cid => cid !== nodeId);
            if (parent.lastVisitedChildId && toDelete.has(parent.lastVisitedChildId)) {
                parent.lastVisitedChildId = parent.childrenIds[parent.childrenIds.length - 1] || null;
            }
        }

        toDelete.forEach(id => { delete tree.nodes[id]; });

        let checkedOutNode = null;
        if (toDelete.has(tree.currentNodeId)) {
            tree.currentNodeId = (parent && tree.nodes[parent.id]) ? parent.id : tree.rootId;
            checkedOutNode = tree.nodes[tree.currentNodeId];
        }
        if (tree.compareNodeId && toDelete.has(tree.compareNodeId)) {
            tree.compareNodeId = null;
        }

        persist();
        notify();
        return { removed: true, checkedOutNode };
    }

    function clearNonRootHistory() {
        const tree = trees[activeTreeKey];
        if (!tree) return null;
        const cur = tree.nodes[tree.currentNodeId] || tree.nodes[tree.rootId];
        const fresh = createTree(tree.key, tree.name, cur);
        fresh.nodes[fresh.rootId].autoSummary = "Clean Baseline";
        trees[activeTreeKey] = fresh;
        persist();
        notify();
        return fresh.nodes[fresh.rootId];
    }

    function transferTreeOnSavePreset(fromKey, toPresetId, presetName, snapshot) {
        if (!toPresetId) return;
        const srcKey = fromKey || SANDBOX_TREE_KEY;
        const srcTree = trees[srcKey];

        if (srcKey === SANDBOX_TREE_KEY && srcTree && srcTree.nodes && srcTree.nodes[srcTree.rootId]) {
            // Move Sandbox tree onto the new preset, then start a clean Sandbox tree later if needed
            const cloned = JSON.parse(JSON.stringify(srcTree));
            cloned.key = toPresetId;
            cloned.name = presetName || "Custom EQ";
            trees[toPresetId] = cloned;
            delete trees[SANDBOX_TREE_KEY];
        } else {
            trees[toPresetId] = createTree(toPresetId, presetName, snapshot);
        }

        activeTreeKey = toPresetId;
        if (snapshot) {
            const cur = trees[toPresetId].nodes[trees[toPresetId].currentNodeId];
            const sig = computeStateSignature(snapshot.scopes, snapshot.balance);
            if (cur && cur.sig !== sig) {
                commitSnapshotToTree(trees[toPresetId], snapshot, "save", true);
            }
        }
        persist();
        notify();
    }

    function deletePresetTree(presetId) {
        if (!presetId || !trees[presetId]) return;
        delete trees[presetId];
        if (activeTreeKey === presetId) {
            activeTreeKey = SANDBOX_TREE_KEY;
        }
        persist();
        notify();
    }

    function renamePresetTree(presetId, presetName) {
        if (!presetId || !trees[presetId]) return;
        trees[presetId].name = presetName || trees[presetId].name;
        persist();
        notify();
    }

    function getActiveTree() {
        return trees[activeTreeKey] || null;
    }

    function getActiveNode() {
        const tree = trees[activeTreeKey];
        return tree ? (tree.nodes[tree.currentNodeId] || null) : null;
    }

    function getCompareNode() {
        const tree = trees[activeTreeKey];
        return (tree && tree.compareNodeId) ? (tree.nodes[tree.compareNodeId] || null) : null;
    }

    function subscribe(fn) {
        if (typeof fn !== "function") return () => {};
        subscribers.add(fn);
        return () => subscribers.delete(fn);
    }

    load();

    return {
        ensureTree,
        switchContext,
        commitEdit,
        checkoutNode,
        canUndo,
        canRedo,
        undo,
        redo,
        setCompareNode,
        renameNode,
        togglePin,
        deleteSubtree,
        clearNonRootHistory,
        transferTreeOnSavePreset,
        deletePresetTree,
        renamePresetTree,
        getActiveTree,
        getActiveNode,
        getCompareNode,
        subscribe
    };
}
