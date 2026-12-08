// Git-style vertical branching tree renderer (SVG lane rails + interactive HTML rows)

import { LANE_COLORS, SVG } from "./constants.js";
import { countActiveBands } from "./historyStore.js";

const ROW_HEIGHT = 46;
const LANE_SPACING = 18;
const RAIL_PAD_LEFT = 14;
const RAIL_PAD_RIGHT = 12;

function escapeHtml(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatRelativeTime(ts) {
    if (!ts) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 10) return "just now";
    if (diffSec < 60) return `${diffSec}s ago`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
}

// Compute chronological top-to-bottom order and collision-free Git lanes
export function computeTreeLayout(tree) {
    if (!tree || !tree.nodes || !tree.nodes[tree.rootId]) {
        return { ordered: [], laneCount: 1, rowById: {}, laneById: {} };
    }

    // Topological chronological order: parent always appears before child
    const ordered = [];
    const visited = new Set();
    const allNodes = Object.values(tree.nodes).sort((a, b) => a.createdAt - b.createdAt);

    function ensureAdded(node) {
        if (!node || visited.has(node.id)) return;
        if (node.parentId && tree.nodes[node.parentId]) {
            ensureAdded(tree.nodes[node.parentId]);
        }
        visited.add(node.id);
        ordered.push(node);
    }

    ensureAdded(tree.nodes[tree.rootId]);
    allNodes.forEach(ensureAdded);

    const rowById = {};
    ordered.forEach((n, idx) => { rowById[n.id] = idx; });

    // Precompute deepest descendant row for every node so we know when a lane finishes
    const subtreeMaxRow = {};
    for (let i = ordered.length - 1; i >= 0; i--) {
        const n = ordered[i];
        let maxR = i;
        (n.childrenIds || []).forEach((cid) => {
            if (subtreeMaxRow[cid] !== undefined) {
                maxR = Math.max(maxR, subtreeMaxRow[cid]);
            }
        });
        subtreeMaxRow[n.id] = maxR;
    }

    // Assign lanes: first child stays on parent's lane; sibling branches pick lowest free lane
    const laneById = {};
    const laneOccupiedUntil = []; // lane index -> max row currently reserved

    function allocateLane(minLane, startRow, endRow) {
        for (let l = minLane; l < laneOccupiedUntil.length; l++) {
            if (laneOccupiedUntil[l] < startRow) {
                laneOccupiedUntil[l] = endRow;
                return l;
            }
        }
        const nextLane = laneOccupiedUntil.length;
        laneOccupiedUntil.push(endRow);
        return nextLane;
    }

    ordered.forEach((node, rowIdx) => {
        if (!node.parentId || !tree.nodes[node.parentId]) {
            laneById[node.id] = 0;
            laneOccupiedUntil[0] = Math.max(laneOccupiedUntil[0] || 0, subtreeMaxRow[node.id]);
            return;
        }
        const parent = tree.nodes[node.parentId];
        const parentLane = laneById[parent.id] ?? 0;
        const childPos = (parent.childrenIds || []).indexOf(node.id);

        if (childPos <= 0) {
            laneById[node.id] = parentLane;
            laneOccupiedUntil[parentLane] = Math.max(laneOccupiedUntil[parentLane] || 0, subtreeMaxRow[node.id]);
        } else {
            const parentRow = rowById[parent.id] ?? 0;
            const lane = allocateLane(parentLane + 1, parentRow, subtreeMaxRow[node.id]);
            laneById[node.id] = lane;
        }
    });

    const laneCount = Math.max(1, laneOccupiedUntil.length);
    return { ordered, laneCount, rowById, laneById };
}

function laneX(lane) {
    return RAIL_PAD_LEFT + lane * LANE_SPACING;
}

function rowY(rowIdx) {
    return rowIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
}

function laneColor(lane) {
    return LANE_COLORS[lane % LANE_COLORS.length];
}

function buildRailSvg(layout, tree) {
    const { ordered, laneCount, rowById, laneById } = layout;
    const width = RAIL_PAD_LEFT + Math.max(0, laneCount - 1) * LANE_SPACING + RAIL_PAD_RIGHT + 4;
    const height = Math.max(ROW_HEIGHT, ordered.length * ROW_HEIGHT);

    // Highlight active ancestry path from root to currentNodeId
    const activeAncestry = new Set();
    let cur = tree.nodes[tree.currentNodeId];
    let guard = 0;
    while (cur && guard++ < 500) {
        activeAncestry.add(cur.id);
        cur = cur.parentId ? tree.nodes[cur.parentId] : null;
    }

    const paths = [];
    ordered.forEach((node) => {
        if (!node.parentId || !tree.nodes[node.parentId]) return;
        const pRow = rowById[node.parentId];
        const cRow = rowById[node.id];
        if (pRow === undefined || cRow === undefined) return;

        const pLane = laneById[node.parentId] ?? 0;
        const cLane = laneById[node.id] ?? 0;
        const x1 = laneX(pLane);
        const y1 = rowY(pRow);
        const x2 = laneX(cLane);
        const y2 = rowY(cRow);
        const color = laneColor(cLane);
        const onActivePath = activeAncestry.has(node.id) && activeAncestry.has(node.parentId);
        const opacity = onActivePath ? 0.95 : 0.48;
        const strokeW = onActivePath ? 2.4 : 1.8;

        let d;
        if (pLane === cLane) {
            d = `M ${x1} ${y1} L ${x2} ${y2}`;
        } else {
            // Smooth fork curve right after parent row, then straight down into child
            const bendY = Math.min(y1 + ROW_HEIGHT * 0.72, (y1 + y2) / 2);
            const ctrl1Y = y1 + (bendY - y1) * 0.65;
            const ctrl2Y = y1 + (bendY - y1) * 0.35;
            d = `M ${x1} ${y1} C ${x1} ${ctrl1Y}, ${x2} ${ctrl2Y}, ${x2} ${bendY} L ${x2} ${y2}`;
        }
        paths.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-opacity="${opacity}" stroke-linecap="round" />`);
    });

    const dots = [];
    ordered.forEach((node, rowIdx) => {
        const lane = laneById[node.id] ?? 0;
        const cx = laneX(lane);
        const cy = rowY(rowIdx);
        const color = laneColor(lane);
        const isHead = node.id === tree.currentNodeId;
        const isCompare = node.id === tree.compareNodeId;

        if (isHead) {
            dots.push(`<circle cx="${cx}" cy="${cy}" r="8.5" fill="${color}" fill-opacity="0.22" />`);
            dots.push(`<circle cx="${cx}" cy="${cy}" r="5.2" fill="${color}" stroke="var(--background-color)" stroke-width="1.8" />`);
        } else if (isCompare) {
            dots.push(`<circle cx="${cx}" cy="${cy}" r="8" fill="#f59e0b" fill-opacity="0.22" />`);
            dots.push(`<circle cx="${cx}" cy="${cy}" r="4.8" fill="#f59e0b" stroke="var(--background-color)" stroke-width="1.6" />`);
        } else if (node.pinned) {
            dots.push(`<circle cx="${cx}" cy="${cy}" r="4.6" fill="var(--background-color)" stroke="${color}" stroke-width="2.2" />`);
        } else {
            dots.push(`<circle cx="${cx}" cy="${cy}" r="3.8" fill="${color}" fill-opacity="0.88" />`);
        }
    });

    return {
        railWidth: width,
        svgHtml: `<svg class="eql-rail-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${paths.join("")}${dots.join("")}</svg>`
    };
}

export function renderHistoryTree(containerEl, tree, callbacks) {
    if (!containerEl) return;
    if (!tree || !tree.nodes || !tree.nodes[tree.rootId]) {
        containerEl.innerHTML = `<div class="eql-empty">Start adjusting filters to build your EQ History Tree.</div>`;
        return;
    }

    const layout = computeTreeLayout(tree);
    const { ordered, laneById } = layout;
    const { railWidth, svgHtml } = buildRailSvg(layout, tree);

    const rowsHtml = ordered.map((node) => {
        const isHead = node.id === tree.currentNodeId;
        const isCompare = node.id === tree.compareNodeId;
        const isBranchPoint = (node.childrenIds || []).length > 1;
        const title = node.label || node.autoSummary || "Snapshot";
        const subText = node.label ? node.autoSummary : "";
        const bandCount = countActiveBands(node.scopes);
        const relTime = formatRelativeTime(node.updatedAt || node.createdAt);
        const color = laneColor(laneById[node.id] ?? 0);

        const badges = [];
        if (isHead) badges.push(`<span class="eql-badge eql-badge-head">HEAD</span>`);
        if (isCompare) badges.push(`<span class="eql-badge eql-badge-cmp">CMP</span>`);
        if (node.pinned && !node.isRoot) badges.push(`<span class="eql-badge eql-badge-pin">PIN</span>`);
        if (isBranchPoint) badges.push(`<span class="eql-badge eql-badge-fork" title="Branch point (${node.childrenIds.length} paths)">${node.childrenIds.length}x</span>`);

        return `
            <div class="eql-node-row${isHead ? " is-head" : ""}${isCompare ? " is-compare" : ""}${node.pinned ? " is-pinned" : ""}"
                 data-node-id="${escapeHtml(node.id)}"
                 style="height:${ROW_HEIGHT}px; --eql-lane-color:${color};">
              <div class="eql-node-gutter" style="width:${railWidth}px; flex:0 0 ${railWidth}px;"></div>
              <div class="eql-node-body">
                <div class="eql-node-top">
                  <span class="eql-node-title" data-role="title" title="Double-click to rename">${escapeHtml(title)}</span>
                  ${badges.join("")}
                </div>
                <div class="eql-node-meta">
                  ${subText ? `<span class="eql-node-sub">${escapeHtml(subText)}</span><span class="eql-meta-sep">·</span>` : ""}
                  <span>${bandCount} ${bandCount === 1 ? "band" : "bands"}</span>
                  ${Math.abs(node.balance || 0) >= 0.05 ? `<span class="eql-meta-sep">·</span><span>Bal ${node.balance > 0 ? "R" : "L"}${Math.abs(node.balance).toFixed(1)}</span>` : ""}
                  <span class="eql-meta-sep">·</span>
                  <span>${escapeHtml(relTime)}</span>
                </div>
              </div>
              <div class="eql-node-actions">
                <button type="button" class="eql-act-btn${isCompare ? " is-active" : ""}" data-act="compare" title="${isCompare ? "Stop comparing" : "Compare against current EQ (diff + ghost curve)"}">${SVG.compare}</button>
                ${!node.isRoot ? `<button type="button" class="eql-act-btn${node.pinned ? " is-active" : ""}" data-act="pin" title="${node.pinned ? "Unpin milestone" : "Pin milestone"}">${SVG.pin}</button>` : ""}
                <button type="button" class="eql-act-btn" data-act="promote" title="Save this node as a new Custom EQ Preset">${SVG.promote}</button>
                ${!node.isRoot ? `<button type="button" class="eql-act-btn eql-act-danger" data-act="delete" title="Prune this node and its descendants">${SVG.trash}</button>` : ""}
              </div>
            </div>
        `;
    }).join("");

    containerEl.innerHTML = `
        <div class="eql-tree-stage" style="min-height:${Math.max(ROW_HEIGHT, ordered.length * ROW_HEIGHT)}px;">
            ${svgHtml}
            <div class="eql-rows">${rowsHtml}</div>
        </div>
    `;

    // Bind row interactions
    containerEl.querySelectorAll(".eql-node-row").forEach((row) => {
        const nodeId = row.dataset.nodeId;

        row.addEventListener("click", (e) => {
            if (e.target.closest(".eql-node-actions") || e.target.closest("input.eql-inline-rename")) return;
            if (callbacks && typeof callbacks.onSelect === "function") {
                callbacks.onSelect(nodeId);
            }
        });

        const titleEl = row.querySelector('[data-role="title"]');
        if (titleEl) {
            titleEl.addEventListener("dblclick", (e) => {
                e.stopPropagation();
                e.preventDefault();
                const node = tree.nodes[nodeId];
                if (!node) return;
                const input = document.createElement("input");
                input.type = "text";
                input.className = "eql-inline-rename";
                input.value = node.label || node.autoSummary || "";
                input.placeholder = "Milestone label...";
                titleEl.replaceWith(input);
                input.focus();
                input.select();

                let committed = false;
                const finish = (save) => {
                    if (committed) return;
                    committed = true;
                    if (save && callbacks && typeof callbacks.onRename === "function") {
                        const val = input.value.trim();
                        callbacks.onRename(nodeId, val === node.autoSummary ? "" : val);
                    } else if (callbacks && typeof callbacks.onRerender === "function") {
                        callbacks.onRerender();
                    }
                };
                input.addEventListener("keydown", (ev) => {
                    ev.stopPropagation();
                    if (ev.key === "Enter") {
                        ev.preventDefault();
                        finish(true);
                    } else if (ev.key === "Escape") {
                        ev.preventDefault();
                        finish(false);
                    }
                });
                input.addEventListener("blur", () => finish(true));
            });
        }

        row.querySelectorAll(".eql-act-btn").forEach((btn) => {
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                const act = btn.dataset.act;
                if (!callbacks) return;
                if (act === "compare" && callbacks.onCompare) callbacks.onCompare(nodeId);
                else if (act === "pin" && callbacks.onPin) callbacks.onPin(nodeId);
                else if (act === "promote" && callbacks.onPromote) callbacks.onPromote(nodeId);
                else if (act === "delete" && callbacks.onDelete) callbacks.onDelete(nodeId);
            });
        });
    });
}
