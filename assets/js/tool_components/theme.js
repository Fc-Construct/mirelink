// Floating Theme Switcher (Dark / Light / Contrast)
// Persists choice in localStorage as `theme-pref`. Default is `theme-dark`.
// Mounted inside div.graph-svg-wrap (outside svg#fr-graph) so it floats in the
// top-right corner of the graph while never appearing in 4K PNG exports or copies.
(function () {
    "use strict";

    const THEME_META = {
        "theme-dark": {
            label: "Dark Mode",
            tooltip: "Dark Mode (click to switch to Light)",
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
        },
        "theme-default": {
            label: "Light Mode",
            tooltip: "Light Mode (click to switch to Contrast)",
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
        },
        "theme-contrast": {
            label: "Contrast Mode",
            tooltip: "Contrast Mode (click to switch to Dark)",
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none"/></svg>'
        }
    };

    function applyThemeButtonVisual(themeButton, themePref) {
        const meta = THEME_META[themePref] || THEME_META["theme-dark"];
        themeButton.innerHTML = meta.svg;
        themeButton.setAttribute("title", meta.tooltip);
        themeButton.setAttribute("aria-label", meta.tooltip);
        themeButton.setAttribute("current-theme", themePref);
    }

    function themeChooser(command) {
        const docBody = document.querySelector("body");
        const themeButton = document.querySelector("button#theme");
        if (!docBody) return;

        let themeCurrent = (themeButton && themeButton.getAttribute("current-theme"))
            || localStorage.getItem("theme-pref")
            || "theme-dark";

        // Cycle through states: Dark -> Light (default) -> Contrast -> Dark
        if (command === "change") {
            if (themeCurrent === "theme-dark") {
                themeCurrent = "theme-default";
            } else if (themeCurrent === "theme-default") {
                themeCurrent = "theme-contrast";
            } else {
                themeCurrent = "theme-dark";
            }
            localStorage.setItem("theme-pref", themeCurrent);
        }

        const themePref = localStorage.getItem("theme-pref") || "theme-dark";

        docBody.classList.remove("theme-default", "theme-dark", "theme-contrast");
        if (themePref === "theme-dark") {
            docBody.classList.add("theme-dark");
        } else if (themePref === "theme-contrast") {
            docBody.classList.add("theme-contrast");
        } else {
            docBody.classList.add("theme-default");
        }

        if (themeButton) {
            applyThemeButtonVisual(themeButton, themePref);
        }
    }

    window.themeChooser = themeChooser;

    function mountFloatingThemeToggle() {
        if (typeof themingEnabled === "undefined" || !themingEnabled) return;
        if (document.querySelector("button#theme")) {
            themeChooser();
            return;
        }

        const host = document.querySelector("div.graph-svg-wrap")
            || document.querySelector("div.graph-sizer")
            || document.querySelector("div.miscTools");
        if (!host) return;

        const themeButton = document.createElement("button");
        themeButton.id = "theme";
        themeButton.type = "button";
        themeButton.className = "floating-theme-toggle";

        const initPref = localStorage.getItem("theme-pref") || "theme-dark";
        applyThemeButtonVisual(themeButton, initPref);

        // Stop pointer events from bubbling into graph pan/inspect/EQ handlers
        ["mousedown", "pointerdown", "touchstart", "dblclick"].forEach(evtName => {
            themeButton.addEventListener(evtName, function (e) {
                e.stopPropagation();
            });
        });

        themeButton.addEventListener("click", function (e) {
            e.stopPropagation();
            themeChooser("change");
        });

        host.appendChild(themeButton);
        themeChooser();
    }

    mountFloatingThemeToggle();
})();
