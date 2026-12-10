// Entry point for Peak Finder (Guided Sine Sweep & 3-Point Peak Hunter).
// Coordinates the shared controller, desktop floating window, mobile "Exhibition Mini" sheet,
// capture-phase W/E/R + arrow + Space shortcuts, and live #fr-graph cursor overlay.

import { EQByEarController } from "./wizardState.js";
import { createDesktopView } from "./desktopView.js";
import { createMobileView } from "./mobileView.js";
import { renderGraphOverlay, clearGraphOverlay } from "./graphOverlay.js";

function initEQByEar() {
    if (window.__mireEQByEarInitialized) return;
    window.__mireEQByEarInitialized = true;

    const controller = new EQByEarController();
    const desktopView = createDesktopView(controller);
    const mobileView = createMobileView(controller);

    const mq = window.matchMedia ? window.matchMedia("(max-width: 1000px)") : null;
    const isMobileViewport = () => !!(mq ? mq.matches : window.innerWidth <= 1000);

    const syncAll = () => {
        const mobile = isMobileViewport();
        desktopView.render(controller.state, !mobile);
        mobileView.render(controller.state, mobile);
        if (controller.state.open) {
            renderGraphOverlay(controller.state);
        } else {
            clearGraphOverlay();
        }
        const launchBtn = document.getElementById("open-eq-by-ear");
        if (launchBtn) {
            launchBtn.classList.toggle("selected", controller.state.open);
        }
    };

    controller.subscribe(syncAll);

    // Capture-phase shortcuts when Peak Finder is open on desktop (yields to EQ Lab Blind Tester)
    window.addEventListener("keydown", (e) => {
        if (!controller.state.open || isMobileViewport() || desktopView.isMinimized()) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const target = e.target;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
            return;
        }
        // Yield W/E/R to EQ Lab Blind Tester if a blind test is currently running
        if (document.querySelector(".is-blind-locked")) return;

        const code = e.code;
        if (controller.state.activeTab === "wizard") {
            if (code === "KeyW") {
                e.preventDefault();
                e.stopPropagation();
                controller.markSlot("start");
                return;
            }
            if (code === "KeyE") {
                e.preventDefault();
                e.stopPropagation();
                controller.markSlot("center");
                return;
            }
            if (code === "KeyR") {
                e.preventDefault();
                e.stopPropagation();
                controller.markSlot("end");
                return;
            }
        }
        if (code === "ArrowLeft" || code === "ArrowRight") {
            e.preventDefault();
            e.stopPropagation();
            const mult = e.shiftKey ? 4 : 1;
            controller.nudgeByStep(code === "ArrowRight" ? 1 : -1, mult);
            return;
        }
        if (code === "Space") {
            e.preventDefault();
            e.stopPropagation();
            controller.togglePlay();
        }
    }, true);

    if (mq) {
        const onViewportChange = () => syncAll();
        if (typeof mq.addEventListener === "function") {
            mq.addEventListener("change", onViewportChange);
        } else if (typeof mq.addListener === "function") {
            mq.addListener(onViewportChange);
        }
    }
    window.addEventListener("resize", () => {
        if (controller.state.open) syncAll();
    });

    window.toggleEQByEar = () => controller.setOpen(!controller.state.open);
    window.openEQByEar = () => controller.setOpen(true);
    window.closeEQByEar = () => controller.setOpen(false);

    syncAll();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initEQByEar);
} else {
    initEQByEar();
}
