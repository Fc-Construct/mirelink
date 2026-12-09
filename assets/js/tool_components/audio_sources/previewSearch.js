// Apple iTunes 30-Second Commercial Song Preview Search (256 kbps AAC, 100% client-side CORS)
// Loads selected previews directly into MIRElink's EQ Demo dropdown & transport (zero duplicate playhead).

const ITUNES_SEARCH_URL = "https://itunes.apple.com/search";
const SEARCH_DEBOUNCE_MS = 280;

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

export function createPreviewSearch({ onNotice }) {
    let activePreviewUrl = null;
    let popoverOpen = false;
    let searchTimer = null;
    let abortCtrl = null;
    let lastAnchorEl = null;

    const popover = document.createElement("div");
    popover.id = "mire-song-search-popover";
    popover.className = "mas-popover hidden";
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", "Search 30-second song previews");
    popover.innerHTML = `
        <div class="mas-pop-header">
            <span class="mas-pop-title">Song Search <span class="mas-pill">30s · 256k AAC</span></span>
            <button type="button" class="mas-icon-btn mas-pop-close" title="Close">×</button>
        </div>
        <div class="mas-search-box">
            <input type="text" class="mas-search-input" placeholder="Search artist or song (e.g. Daft Punk, Fleetwood Mac)..." autocomplete="off" spellcheck="false" />
            <button type="button" class="mas-search-clear hidden" title="Clear">×</button>
        </div>
        <div class="mas-search-results">
            <div class="mas-empty-hint">Type any song to load a 30-second clip straight into the EQ Demo player — no local files needed.</div>
        </div>
        <div class="mas-pop-footer">
            <span>Previews via Apple iTunes · Loops in EQ Demo · RAM-only</span>
        </div>
    `;
    document.body.appendChild(popover);

    const searchInput = popover.querySelector(".mas-search-input");
    const clearBtn = popover.querySelector(".mas-search-clear");
    const resultsEl = popover.querySelector(".mas-search-results");
    const closeBtn = popover.querySelector(".mas-pop-close");

    function notify(msg) {
        if (typeof onNotice === "function") onNotice(msg);
    }

    async function selectTrack(track) {
        if (!track || !track.previewUrl) return;
        const bridge = window.mireAudioBridge;
        if (!bridge || typeof bridge.loadDemoPreview !== "function") {
            notify("Audio engine is still initializing. Try again in a moment.");
            return;
        }
        activePreviewUrl = track.previewUrl;
        closePopover();
        const ok = await bridge.loadDemoPreview({
            url: track.previewUrl,
            title: track.title,
            artist: track.artist
        });
        if (ok) {
            window.trackFeatureUsed?.("song_preview_played", "itunes_30s");
        } else {
            notify("Could not load that song preview. Try another result.");
        }
    }

    async function runSearch(query) {
        const q = (query || "").trim();
        if (!q) {
            resultsEl.innerHTML = `<div class="mas-empty-hint">Type any song to load a 30-second clip straight into the EQ Demo player — no local files needed.</div>`;
            return;
        }

        if (abortCtrl) abortCtrl.abort();
        abortCtrl = new AbortController();
        resultsEl.innerHTML = `<div class="mas-empty-hint">Searching iTunes catalog…</div>`;

        try {
            const url = `${ITUNES_SEARCH_URL}?term=${encodeURIComponent(q)}&media=music&entity=song&limit=7`;
            const resp = await fetch(url, { signal: abortCtrl.signal });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json();
            const items = (data.results || []).filter((r) => r && r.previewUrl);

            if (!items.length) {
                resultsEl.innerHTML = `<div class="mas-empty-hint">No 30-second previews found for "${escapeHtml(q)}".</div>`;
                return;
            }

            resultsEl.innerHTML = items.map((item, idx) => {
                const isCurrent = activePreviewUrl && activePreviewUrl === item.previewUrl;
                return `
                    <button type="button" class="mas-result-row ${isCurrent ? "active" : ""}" data-idx="${idx}">
                        <img class="mas-res-art" src="${escapeHtml(item.artworkUrl60 || "")}" alt="" loading="lazy" />
                        <div class="mas-res-info">
                            <div class="mas-res-title">${escapeHtml(item.trackName || "Unknown")}</div>
                            <div class="mas-res-artist">${escapeHtml(item.artistName || "")}${item.collectionName ? ` · ${escapeHtml(item.collectionName)}` : ""}</div>
                        </div>
                        <span class="mas-res-play">▶</span>
                    </button>
                `;
            }).join("");

            resultsEl.querySelectorAll(".mas-result-row").forEach((btn) => {
                btn.addEventListener("click", () => {
                    const item = items[Number(btn.dataset.idx)];
                    if (!item) return;
                    selectTrack({
                        id: item.trackId,
                        title: item.trackName || "Unknown Track",
                        artist: item.artistName || "",
                        artwork: item.artworkUrl60 || "",
                        previewUrl: item.previewUrl
                    });
                });
            });
        } catch (err) {
            if (err && err.name === "AbortError") return;
            resultsEl.innerHTML = `<div class="mas-empty-hint">Search failed (offline or rate-limited). Try again in a moment.</div>`;
        }
    }

    function positionPopover(anchorEl) {
        const isMobile = window.matchMedia && window.matchMedia("(max-width: 1000px)").matches;
        if (isMobile || !anchorEl) {
            popover.classList.add("mas-popover-modal");
            popover.style.left = "";
            popover.style.top = "";
            return;
        }
        popover.classList.remove("mas-popover-modal");
        const rect = anchorEl.getBoundingClientRect();
        const popW = Math.min(360, window.innerWidth - 24);
        const popH = 380;
        let left = rect.left;
        if (left + popW > window.innerWidth - 12) {
            left = window.innerWidth - popW - 12;
        }
        left = Math.max(12, left);

        let top = rect.bottom + 6;
        if (top + popH > window.innerHeight - 12) {
            top = Math.max(12, rect.top - popH - 6);
        }
        popover.style.left = `${Math.round(left)}px`;
        popover.style.top = `${Math.round(top)}px`;
    }

    function openPopover(anchorEl) {
        lastAnchorEl = anchorEl || lastAnchorEl;
        popoverOpen = true;
        popover.classList.remove("hidden");
        positionPopover(lastAnchorEl);
        requestAnimationFrame(() => {
            searchInput.focus();
            searchInput.select();
        });
    }

    function closePopover() {
        popoverOpen = false;
        popover.classList.add("hidden");
    }

    function togglePopover(anchorEl) {
        if (popoverOpen && anchorEl === lastAnchorEl) {
            closePopover();
        } else {
            openPopover(anchorEl);
        }
    }

    searchInput.addEventListener("input", () => {
        const val = searchInput.value;
        clearBtn.classList.toggle("hidden", !val);
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => runSearch(val), SEARCH_DEBOUNCE_MS);
    });
    searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            e.stopPropagation();
            closePopover();
        } else if (e.key === "Enter") {
            clearTimeout(searchTimer);
            runSearch(searchInput.value);
        }
    });
    clearBtn.addEventListener("click", () => {
        searchInput.value = "";
        clearBtn.classList.add("hidden");
        runSearch("");
        searchInput.focus();
    });
    closeBtn.addEventListener("click", closePopover);

    document.addEventListener("mousedown", (e) => {
        if (!popoverOpen) return;
        if (popover.contains(e.target)) return;
        if (e.target.closest(".mas-search-trigger")) return;
        closePopover();
    });

    return {
        togglePopover,
        openPopover,
        closePopover
    };
}
