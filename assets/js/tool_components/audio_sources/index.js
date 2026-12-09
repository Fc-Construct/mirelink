// Standalone Audio Sources Coordinator:
// - Song Search (Apple iTunes 30-second 256 kbps AAC previews -> integrates straight into EQ Demo!)
// - Browser Tab Audio Capture (1-click picker -> dedicated floating Tab Capture window with Auto-Record)

import { createPreviewSearch } from "./previewSearch.js";
import { createTabCapture, isTabCaptureSupported } from "./tabCapture.js";

(function initAudioSources() {
    let mounted = false;
    let previewSearch = null;
    let tabCapture = null;

    function notify(msg) {
        if (typeof window.showGraphNotice === "function") {
            window.showGraphNotice(msg);
        } else {
            console.info("[AudioSources]", msg);
        }
    }

    function sendToStems(trackInfo) {
        if (window.matchMedia && window.matchMedia("(max-width: 1000px)").matches) {
            notify("FOH Stem Mixer works on desktop only.");
            return;
        }
        if (typeof window.openStemMixerWithTrack === "function") {
            window.openStemMixerWithTrack(trackInfo);
        } else {
            notify("FOH Stem Mixer is still loading.");
        }
    }

    function syncTriggerButtons() {
        const live = !!(tabCapture && tabCapture.isLive());
        const clipCount = tabCapture ? tabCapture.getClipCount() : 0;
        const winOpen = !!(tabCapture && tabCapture.isWindowOpen());

        document.querySelectorAll(".mas-capture-trigger").forEach((btn) => {
            btn.classList.toggle("is-live", live);
            btn.classList.toggle("is-active", !live && (winOpen || clipCount > 0));
            const label = btn.querySelector(".mas-cap-label") || btn.querySelector("span");
            if (label) {
                if (live) {
                    label.textContent = "Tab Live";
                } else if (clipCount > 0) {
                    label.textContent = `Tab Capture (${clipCount})`;
                } else {
                    label.textContent = btn.dataset.shortLabel || "Capture Tab";
                }
            }
        });
    }

    let unsupportedToastTimer = null;
    function showAnchorToast(anchorEl, message) {
        let toast = document.getElementById("mas-anchor-toast");
        if (!toast) {
            toast = document.createElement("div");
            toast.id = "mas-anchor-toast";
            toast.className = "mas-anchor-toast hidden";
            toast.setAttribute("role", "status");
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.classList.remove("hidden");

        if (anchorEl && anchorEl.getBoundingClientRect) {
            const rect = anchorEl.getBoundingClientRect();
            const toastW = 260;
            let left = rect.right + 10;
            if (left + toastW > window.innerWidth - 12) {
                left = Math.max(12, rect.left);
                toast.style.top = `${Math.round(rect.bottom + 6)}px`;
            } else {
                toast.style.top = `${Math.round(rect.top)}px`;
            }
            toast.style.left = `${Math.round(left)}px`;
        } else {
            notify(message);
            return;
        }

        requestAnimationFrame(() => toast.classList.add("visible"));
        clearTimeout(unsupportedToastTimer);
        unsupportedToastTimer = setTimeout(() => {
            toast.classList.remove("visible");
            setTimeout(() => toast.classList.add("hidden"), 200);
        }, 3800);
    }

    function handleStateChange() {
        syncTriggerButtons();
        if (window.mireEQBridge && typeof window.mireEQBridge.notifyAudioState === "function") {
            window.mireEQBridge.notifyAudioState();
        }
    }

    function mountIntoEqSidebar() {
        if (mounted) return true;
        const extraDemo = document.querySelector("div.extra-panel div.extra-demo");
        if (!extraDemo) return false;

        mounted = true;

        const bar = document.createElement("div");
        bar.className = "mas-quick-sources";
        const captureSupported = isTabCaptureSupported();
        bar.innerHTML = `
            <div class="mas-quick-row">
                <div class="mas-search-btn-wrap">
                    <button type="button" id="mas-eq-search-btn" class="mas-source-btn mas-search-trigger" title="Search any song (30-second 256 kbps AAC preview — plays in EQ Demo)">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
                        <span>Song Search</span>
                        <span class="mas-inline-info" id="mas-search-info-btn" role="button" tabindex="0" aria-expanded="false" aria-label="About Song Search previews" title="About Song Search source">ⓘ</span>
                    </button>
                    <div class="mas-info-popover hidden" id="mas-search-info-popover" role="tooltip">
                        <p><strong>iTunes 30s Previews:</strong> Streams 256 kbps AAC clips directly from Apple's public iTunes catalog — no login or local files needed.</p>
                        <p><strong>Integrated in EQ Demo:</strong> Selected songs load straight into the EQ Demo player above (RAM-only).</p>
                    </div>
                </div>
                <button type="button" id="mas-eq-capture-btn" class="mas-source-btn mas-capture-trigger ${captureSupported ? "" : "mas-unsupported"}" data-short-label="Capture Tab" title="${captureSupported ? "Capture live audio from any browser tab (click again to open/hide the Tab Capture panel)" : "Only works on Chromium-based browsers"}">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4l-3 3-3-3H5a2 2 0 0 1-2-2V5zm2 0v10h14V5H5zm6 2v6l5-3-5-3z"/></svg>
                    <span class="mas-cap-label">Capture Tab</span>
                </button>
            </div>
        `;

        const eqDemoRow = extraDemo.querySelector(".eq-demo");
        if (eqDemoRow && eqDemoRow.nextSibling) {
            extraDemo.insertBefore(bar, eqDemoRow.nextSibling);
        } else {
            extraDemo.appendChild(bar);
        }

        const searchBtn = bar.querySelector("#mas-eq-search-btn");
        const searchInfoBtn = bar.querySelector("#mas-search-info-btn");
        const searchInfoPopover = bar.querySelector("#mas-search-info-popover");
        const captureBtn = bar.querySelector("#mas-eq-capture-btn");

        previewSearch = createPreviewSearch({ onNotice: notify });

        tabCapture = createTabCapture({
            onStateChange: handleStateChange,
            onSendToStems: sendToStems,
            onNotice: notify
        });

        const toggleSearchInfo = (e) => {
            e.preventDefault();
            e.stopPropagation();
            const hidden = searchInfoPopover.classList.toggle("hidden");
            searchInfoBtn.setAttribute("aria-expanded", String(!hidden));
        };
        searchInfoBtn.addEventListener("click", toggleSearchInfo);
        searchInfoBtn.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") toggleSearchInfo(e);
        });
        document.addEventListener("mousedown", (e) => {
            if (searchInfoPopover.classList.contains("hidden")) return;
            if (searchInfoPopover.contains(e.target) || searchInfoBtn.contains(e.target)) return;
            searchInfoPopover.classList.add("hidden");
            searchInfoBtn.setAttribute("aria-expanded", "false");
        });

        searchBtn.addEventListener("click", (e) => {
            if (e.target.closest("#mas-search-info-btn")) return;
            searchInfoPopover.classList.add("hidden");
            searchInfoBtn.setAttribute("aria-expanded", "false");
            previewSearch.togglePopover(searchBtn);
        });

        captureBtn.addEventListener("click", () => {
            if (!isTabCaptureSupported()) {
                showAnchorToast(captureBtn, "Sorry! Only works on Chromium-based browsers! Please try that instead.");
                return;
            }
            tabCapture.handleTriggerClick();
        });

        return true;
    }

    window.mireAudioSources = {
        openSearch: (anchorEl) => {
            if (!mounted) mountIntoEqSidebar();
            previewSearch?.togglePopover(anchorEl || document.getElementById("mas-eq-search-btn"));
        },
        toggleCapture: (anchorEl) => {
            if (!mounted) mountIntoEqSidebar();
            if (!isTabCaptureSupported()) {
                showAnchorToast(anchorEl || document.getElementById("mas-eq-capture-btn"), "Sorry! Only works on Chromium-based browsers! Please try that instead.");
                return;
            }
            tabCapture?.handleTriggerClick();
        },
        isTabCaptureSupported,
        getAudioState: () => {
            return tabCapture?.getAudioState() || null;
        },
        togglePlay: () => {
            if (tabCapture?.isClipActive()) {
                tabCapture.togglePlay();
                return true;
            }
            return false;
        },
        seek: (sec) => {
            if (tabCapture?.isClipActive()) {
                tabCapture.seek(sec);
                return true;
            }
            return false;
        },
        getActiveStemSource: () => {
            return tabCapture?.getActiveStemSource?.() || null;
        }
    };

    function boot() {
        if (mountIntoEqSidebar()) return;
        const obs = new MutationObserver(() => {
            if (mountIntoEqSidebar()) obs.disconnect();
        });
        obs.observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
