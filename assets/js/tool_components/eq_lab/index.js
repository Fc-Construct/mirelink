// Standalone Floating EQ Lab (Desktop-only modular add-on)
// Phase 1: Always-on Git-style Branching EQ History Tree + Filter Diff & FR Ghost Curve Compare
// Phase 2 (tab ready): Level-Matched Blind A/B & ABX Listening Lab

import { MOBILE_QUERY, SANDBOX_TREE_KEY, SVG } from "./constants.js";
import { createHistoryStore } from "./historyStore.js";
import { renderHistoryTree } from "./treeRenderer.js";
import { renderDiffDrawer } from "./diffView.js";
import { createBlindLabController } from "./blindLabView.js";
import {
    loadWindowState,
    saveWindowState,
    bringLabToFront,
    applyWindowGeometry,
    initDragAndResize
} from "./windowChrome.js";

(function initMireEQLabModule() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (typeof window.extraEnabled !== "undefined" && !window.extraEnabled) return;
    if (typeof window.extraEQEnabled !== "undefined" && !window.extraEQEnabled) return;

    const bridge = window.mireEQBridge;
    if (!bridge) return;

    const store = createHistoryStore();
    const winState = loadWindowState();

    const blindLab = createBlindLabController({
        bridge,
        store,
        onNotify: (msg) => notify(msg),
        onApplyWinner: (winnerProfile) => {
            if (!winnerProfile) return;
            if (winnerProfile.id && winnerProfile.id.startsWith("node:")) {
                const nodeId = winnerProfile.id.slice(5);
                const checked = store.checkoutNode(nodeId);
                if (checked) {
                    applyCheckedOutNode(checked, `Applied blind winner "${winnerProfile.shortName}".`);
                    return;
                }
            }
            bridge.applySnapshot({
                scopes: winnerProfile.scopes,
                balance: winnerProfile.balance || 0
            });
            store.commitEdit(bridge.getSnapshot(), "blind-winner", true);
            notify(`Applied blind winner "${winnerProfile.shortName}".`);
        }
    });

    let rootEl = null;
    let dom = null;
    let mounted = false;
    let clearConfirmTimer = null;
    let clearConfirmArmed = false;

    function isDesktop() {
        return !(window.matchMedia && window.matchMedia(MOBILE_QUERY).matches);
    }

    function notify(msg) {
        if (typeof window.showGraphNotice === "function") {
            window.showGraphNotice(msg);
        }
    }

    function isTypingTarget(el) {
        if (!el) return false;
        const tag = (el.tagName || "").toUpperCase();
        return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el.isContentEditable;
    }

    function syncTriggerButton() {
        const btn = document.getElementById("open-eq-lab");
        if (btn) {
            btn.classList.toggle("selected", winState.mode !== "closed");
        }
    }

    function syncCompareOverlayToGraph() {
        const cmpNode = store.getCompareNode();
        const headNode = store.getActiveNode();
        if (winState.mode === "expanded" && winState.activeTab === "history" && cmpNode && headNode && cmpNode.id !== headNode.id) {
            bridge.setCompareOverlay(cmpNode.scopes);
        } else {
            bridge.setCompareOverlay(null);
        }
    }

    function applyCheckedOutNode(node, noticeText) {
        if (!node) return;
        bridge.applySnapshot({
            scopes: node.scopes,
            balance: node.balance
        });
        syncCompareOverlayToGraph();
        if (noticeText) notify(noticeText);
    }

    function performUndo() {
        const node = store.undo();
        if (!node) return;
        applyCheckedOutNode(node);
    }

    function performRedo() {
        const node = store.redo();
        if (!node) return;
        applyCheckedOutNode(node);
    }

    function buildMarkup() {
        return `
            <div class="eql-resize-handle eql-resize-n" data-dir="n"></div>
            <div class="eql-resize-handle eql-resize-s" data-dir="s"></div>
            <div class="eql-resize-handle eql-resize-e" data-dir="e"></div>
            <div class="eql-resize-handle eql-resize-w" data-dir="w"></div>
            <div class="eql-resize-handle eql-resize-ne" data-dir="ne"></div>
            <div class="eql-resize-handle eql-resize-nw" data-dir="nw"></div>
            <div class="eql-resize-handle eql-resize-se" data-dir="se"></div>
            <div class="eql-resize-handle eql-resize-sw" data-dir="sw"></div>
            <div class="eql-resize-corner-grip" aria-hidden="true"></div>

            <div class="eql-frame">
                <div class="eql-header eql-expanded-only" data-drag="header">
                    <div class="eql-title-group">
                        <span class="eql-title-icon">${SVG.branch}</span>
                        <span class="eql-title-text">EQ Lab</span>
                        <div class="eql-tabs" role="tablist" aria-label="EQ Lab sections">
                            <button type="button" class="eql-tab-btn" role="tab" data-tab="history">History Tree</button>
                            <button type="button" class="eql-tab-btn" role="tab" data-tab="blind">Blind Tester</button>
                        </div>
                    </div>
                    <div class="eql-header-actions">
                        <button type="button" class="eql-icon-btn eql-info-btn" data-act="toggle-info" aria-expanded="false" title="About EQ Lab, statistics &amp; volume matching">${SVG.info}</button>
                        <button type="button" class="eql-icon-btn" data-act="minimize" title="Minimize">${SVG.minimize}</button>
                        <button type="button" class="eql-icon-btn" data-act="close" title="Close">${SVG.close}</button>
                    </div>
                </div>

                <div class="eql-info-popover hidden" data-role="info-popover" role="tooltip">
                    <p><strong>History Tree:</strong> Edits record automatically per preset. Click any earlier node to branch off without losing newer tweaks, double-click to rename, or compare two nodes on the graph.</p>
                    <p><strong>Blind Tester:</strong> Double-blind ABX Test randomizes both A/B and X every trial to check if you can tell them apart; Blind Preference supports 2 or 3 EQs (A/B/C) and randomizes Option 1/2/3 every trial to check which you prefer. Uses exact binomial p-values; <em>Adaptive</em> uses Wald's Sequential Probability Ratio Test (SPRT) to stop early once p &lt; 0.05 (approx. 6–25 trials). Use <strong>W / E / R</strong> to switch (Export <strong>E</strong> and Bypass <strong>B</strong> are locked during active tests).</p>
                    <p><strong>Auto Volume Match:</strong> All active rails are level-matched using ITU-R BS.1770 K-weighted loudness estimation with shared anti-clipping headroom, matching sidebar Bypass.</p>
                    <p><strong>Credit:</strong> History tree and blind testing workflow inspired by <a href="https://github.com/andrewsalinas09/Fletcher" target="_blank" rel="noopener noreferrer">Fletcher</a>.</p>
                </div>

                <div class="eql-mini-bar eql-minimized-only" data-drag="mini">
                    <div class="eql-title-group">
                        <span class="eql-title-icon">${SVG.branch}</span>
                        <span class="eql-mini-label" data-role="mini-label">EQ Lab · Sandbox</span>
                    </div>
                    <div class="eql-header-actions">
                        <button type="button" class="eql-icon-btn" data-act="expand" title="Expand">${SVG.expand}</button>
                        <button type="button" class="eql-icon-btn" data-act="close" title="Close">${SVG.close}</button>
                    </div>
                </div>

                <div class="eql-panel eql-expanded-only" data-panel="history">
                    <div class="eql-toolbar">
                        <div class="eql-context-pill" data-role="context-pill" title="Active History Tree scope">
                            <span class="eql-context-name" data-role="context-name">Sandbox</span>
                            <span class="eql-context-count" data-role="context-count">1 node</span>
                        </div>
                        <div class="eql-toolbar-actions">
                            <button type="button" class="eql-tool-btn" data-act="undo" title="Undo to parent node (Ctrl+Z)">${SVG.undo}<span>Undo</span></button>
                            <button type="button" class="eql-tool-btn" data-act="redo" title="Redo along active branch (Ctrl+Shift+Z)">${SVG.redo}<span>Redo</span></button>
                            <button type="button" class="eql-tool-btn eql-tool-subtle" data-act="clear-tree" title="Squash history into a single clean baseline">Clear</button>
                        </div>
                    </div>
                    <div class="eql-hint-bar">
                        <span>Click a node to jump or branch · Double-click to rename</span>
                    </div>
                    <div class="eql-tree-scroll" data-role="tree-scroll"></div>
                    <div class="eql-diff-drawer hidden" data-role="diff-drawer"></div>
                </div>

                <div class="eql-panel eql-expanded-only hidden" data-panel="blind"></div>
            </div>
        `;
    }

    function renderUI(scrollToHead = false) {
        if (!mounted || !dom) return;

        const tree = store.getActiveTree();
        const headNode = store.getActiveNode();
        const cmpNode = store.getCompareNode();
        const nodeCount = tree ? Object.keys(tree.nodes).length : 0;
        const treeLabel = tree ? tree.name : "Sandbox";

        dom.contextName.textContent = treeLabel;
        dom.contextCount.textContent = `${nodeCount} ${nodeCount === 1 ? "node" : "nodes"}`;
        dom.miniLabel.textContent = `EQ Lab · ${treeLabel} (${nodeCount})`;

        dom.undoBtn.disabled = !store.canUndo();
        dom.redoBtn.disabled = !store.canRedo();
        dom.clearBtn.disabled = nodeCount <= 1;

        dom.tabButtons.forEach((btn) => {
            const isActive = btn.dataset.tab === winState.activeTab;
            btn.classList.toggle("is-active", isActive);
            btn.setAttribute("aria-selected", isActive ? "true" : "false");
        });
        dom.historyPanel.classList.toggle("hidden", winState.activeTab !== "history");
        dom.blindPanel.classList.toggle("hidden", winState.activeTab !== "blind");

        if (winState.activeTab === "history") {
            renderHistoryTree(dom.treeScroll, tree, {
                onSelect: (nodeId) => {
                    const checked = store.checkoutNode(nodeId);
                    applyCheckedOutNode(checked);
                },
                onCompare: (nodeId) => {
                    store.setCompareNode(nodeId);
                    syncCompareOverlayToGraph();
                },
                onPin: (nodeId) => {
                    store.togglePin(nodeId);
                },
                onRename: (nodeId, nextLabel) => {
                    store.renameNode(nodeId, nextLabel);
                },
                onPromote: (nodeId) => {
                    const activeTree = store.getActiveTree();
                    const node = activeTree && activeTree.nodes[nodeId];
                    if (!node) return;
                    const defaultName = node.label ? node.label : "";
                    const created = bridge.createPresetFromSnapshot(defaultName, node.scopes, node.balance);
                    if (created) {
                        notify(`Saved branch node as "${created.name}".`);
                    }
                },
                onDelete: (nodeId) => {
                    const { removed, checkedOutNode } = store.deleteSubtree(nodeId);
                    if (removed && checkedOutNode) {
                        applyCheckedOutNode(checkedOutNode);
                    } else if (removed) {
                        syncCompareOverlayToGraph();
                    }
                },
                onRerender: () => renderUI(false)
            });

            renderDiffDrawer(dom.diffDrawer, cmpNode, headNode, () => {
                store.setCompareNode(null);
                syncCompareOverlayToGraph();
            }, (cmpId, headId) => {
                blindLab.setPairFromHistoryNodes(cmpId, headId);
                winState.activeTab = "blind";
                saveWindowState(winState);
                renderUI(false);
            });

            if (scrollToHead) {
                const headRow = dom.treeScroll.querySelector(".eql-node-row.is-head");
                if (headRow) {
                    headRow.scrollIntoView({ block: "nearest" });
                }
            }
        } else {
            blindLab.render(dom.blindPanel);
        }

        syncCompareOverlayToGraph();
    }

    function setWindowMode(nextMode) {
        if (nextMode !== "closed" && !isDesktop()) {
            notify("EQ Lab works on desktop only.");
            return;
        }
        winState.mode = nextMode;
        saveWindowState(winState);

        if (nextMode === "closed") {
            blindLab.stopIfActive();
            if (rootEl) rootEl.classList.add("hidden");
            bridge.setCompareOverlay(null);
            syncTriggerButton();
            return;
        }

        ensureMounted();
        rootEl.classList.remove("hidden");
        rootEl.setAttribute("data-mode", nextMode);
        applyWindowGeometry(rootEl, winState);
        bringLabToFront(rootEl);
        syncTriggerButton();
        renderUI(true);
    }

    function ensureMounted() {
        if (mounted) return;
        rootEl = document.createElement("div");
        rootEl.id = "mire-eq-lab";
        rootEl.className = "hidden";
        rootEl.setAttribute("data-mode", winState.mode === "minimized" ? "minimized" : "expanded");
        rootEl.setAttribute("role", "dialog");
        rootEl.setAttribute("aria-label", "EQ Lab");
        rootEl.innerHTML = buildMarkup();
        document.body.appendChild(rootEl);

        dom = {
            header: rootEl.querySelector('[data-drag="header"]'),
            miniBar: rootEl.querySelector('[data-drag="mini"]'),
            miniLabel: rootEl.querySelector('[data-role="mini-label"]'),
            infoBtn: rootEl.querySelector('[data-act="toggle-info"]'),
            infoPopover: rootEl.querySelector('[data-role="info-popover"]'),
            tabButtons: rootEl.querySelectorAll(".eql-tab-btn"),
            historyPanel: rootEl.querySelector('[data-panel="history"]'),
            blindPanel: rootEl.querySelector('[data-panel="blind"]'),
            contextName: rootEl.querySelector('[data-role="context-name"]'),
            contextCount: rootEl.querySelector('[data-role="context-count"]'),
            undoBtn: rootEl.querySelector('[data-act="undo"]'),
            redoBtn: rootEl.querySelector('[data-act="redo"]'),
            clearBtn: rootEl.querySelector('[data-act="clear-tree"]'),
            treeScroll: rootEl.querySelector('[data-role="tree-scroll"]'),
            diffDrawer: rootEl.querySelector('[data-role="diff-drawer"]')
        };

        initDragAndResize({
            rootEl,
            dragHandles: [dom.header, dom.miniBar],
            state: winState
        });

        rootEl.querySelectorAll('[data-act="minimize"]').forEach(b => b.addEventListener("click", () => {
            if (dom.infoPopover) dom.infoPopover.classList.add("hidden");
            setWindowMode("minimized");
        }));
        rootEl.querySelectorAll('[data-act="expand"]').forEach(b => b.addEventListener("click", () => setWindowMode("expanded")));
        rootEl.querySelectorAll('[data-act="close"]').forEach(b => b.addEventListener("click", () => {
            if (dom.infoPopover) dom.infoPopover.classList.add("hidden");
            setWindowMode("closed");
        }));

        if (dom.infoBtn && dom.infoPopover) {
            const setInfoOpen = (open) => {
                dom.infoPopover.classList.toggle("hidden", !open);
                dom.infoBtn.setAttribute("aria-expanded", open ? "true" : "false");
                dom.infoBtn.classList.toggle("is-active", open);
            };
            dom.infoBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                setInfoOpen(dom.infoPopover.classList.contains("hidden"));
            });
            document.addEventListener("click", (e) => {
                if (!dom.infoPopover || dom.infoPopover.classList.contains("hidden")) return;
                if (!dom.infoBtn.contains(e.target) && !dom.infoPopover.contains(e.target)) {
                    setInfoOpen(false);
                }
            });
            document.addEventListener("keydown", (e) => {
                if (e.key === "Escape" && dom.infoPopover && !dom.infoPopover.classList.contains("hidden")) {
                    setInfoOpen(false);
                }
            });
        }

        dom.tabButtons.forEach((btn) => {
            btn.addEventListener("click", () => {
                const nextTab = btn.dataset.tab === "blind" ? "blind" : "history";
                if (nextTab !== "blind") {
                    blindLab.stopIfActive();
                }
                winState.activeTab = nextTab;
                saveWindowState(winState);
                renderUI(false);
            });
        });

        dom.undoBtn.addEventListener("click", performUndo);
        dom.redoBtn.addEventListener("click", performRedo);

        dom.clearBtn.addEventListener("click", () => {
            if (!clearConfirmArmed) {
                clearConfirmArmed = true;
                dom.clearBtn.textContent = "Confirm?";
                dom.clearBtn.classList.add("is-confirming");
                clearTimeout(clearConfirmTimer);
                clearConfirmTimer = setTimeout(() => {
                    clearConfirmArmed = false;
                    if (dom && dom.clearBtn) {
                        dom.clearBtn.textContent = "Clear";
                        dom.clearBtn.classList.remove("is-confirming");
                    }
                }, 2800);
                return;
            }
            clearTimeout(clearConfirmTimer);
            clearConfirmArmed = false;
            dom.clearBtn.textContent = "Clear";
            dom.clearBtn.classList.remove("is-confirming");
            store.clearNonRootHistory();
            syncCompareOverlayToGraph();
            notify("Cleared EQ history to a clean baseline.");
        });

        mounted = true;
    }

    // Initialize silent background recorder immediately on load
    const initialSnap = bridge.getSnapshot();
    store.switchContext(initialSnap.treeKey || SANDBOX_TREE_KEY, initialSnap.presetName || "Sandbox", initialSnap, "init");

    // Subscribe to all EQ editor & preset lifecycle events (even while floating window is closed)
    bridge.subscribe((ev) => {
        if (!ev) return;
        if (ev.type === "commit") {
            store.commitEdit(ev.snapshot, ev.reason, !!ev.immediate);
        } else if (ev.type === "context") {
            store.switchContext(
                ev.treeKey || SANDBOX_TREE_KEY,
                (ev.snapshot && ev.snapshot.presetName) || "Sandbox",
                ev.snapshot,
                ev.reason
            );
        } else if (ev.type === "save-preset") {
            store.transferTreeOnSavePreset(ev.fromTreeKey, ev.toTreeKey, ev.presetName, ev.snapshot);
        } else if (ev.type === "delete-preset") {
            store.deletePresetTree(ev.presetId);
        } else if (ev.type === "rename-preset") {
            store.renamePresetTree(ev.presetId, ev.presetName);
        } else if (ev.type === "scope") {
            syncCompareOverlayToGraph();
        } else if (ev.type === "audio-state") {
            if (mounted && winState.mode === "expanded" && winState.activeTab === "blind") {
                blindLab.render(dom.blindPanel);
            }
        }
    });

    store.subscribe(() => {
        if (mounted && winState.mode !== "closed") {
            renderUI(true);
        }
    });

    // Keyboard shortcuts:
    // 1) Active Blind Tester hotkeys (W/E/R + block B) in capture phase so Export (E) & Bypass (B) never clash
    document.addEventListener("keydown", (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (isTypingTarget(e.target)) return;
        if (winState.mode === "expanded" && winState.activeTab === "blind" && blindLab.isActiveBlindSession()) {
            if (blindLab.handleKeyDown(e)) {
                e.stopPropagation();
                if (typeof e.stopImmediatePropagation === "function") {
                    e.stopImmediatePropagation();
                }
            }
        }
    }, true);

    // 2) History Undo/Redo: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y when EQ Lab is open or Equalizer tab is active
    document.addEventListener("keydown", (e) => {
        if (e.defaultPrevented) return;
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        if (isTypingTarget(e.target)) return;
        if (blindLab.isActiveBlindSession()) return;

        const labOpen = winState.mode === "expanded";
        const eqTabActive = typeof bridge.isEqualizerTabActive === "function" && bridge.isEqualizerTabActive();
        if (!labOpen && !eqTabActive) return;

        const lower = (e.key || "").toLowerCase();
        if (lower === "z") {
            if (e.shiftKey) {
                if (store.canRedo()) {
                    e.preventDefault();
                    performRedo();
                }
            } else {
                if (store.canUndo()) {
                    e.preventDefault();
                    performUndo();
                }
            }
        } else if (lower === "y") {
            if (store.canRedo()) {
                e.preventDefault();
                performRedo();
            }
        }
    });

    window.addEventListener("resize", () => {
        if (!mounted || !rootEl || winState.mode === "closed") return;
        if (!isDesktop()) {
            rootEl.classList.add("hidden");
            bridge.setCompareOverlay(null);
            return;
        }
        rootEl.classList.remove("hidden");
        applyWindowGeometry(rootEl, winState);
    });

    window.toggleEQLab = () => {
        if (winState.mode === "closed") {
            setWindowMode("expanded");
        } else if (winState.mode === "minimized") {
            setWindowMode("expanded");
        } else {
            setWindowMode("closed");
        }
    };

    window.openEQLab = (tab) => {
        if (tab === "history" || tab === "blind") {
            winState.activeTab = tab;
            saveWindowState(winState);
        }
        setWindowMode("expanded");
    };

    // Restore floating window if it was left open on desktop
    if (winState.mode !== "closed" && isDesktop()) {
        setWindowMode(winState.mode);
    } else {
        syncTriggerButton();
    }
})();
