// Floating Theme Switcher
// Persists choice in localStorage as `theme-pref`. Default is `theme-dracula`.
// To bypass or remove any theme, simply comment out its key in ACTIVE_THEMES.
(function () {
    "use strict";

    // Ordered cycle list (index 0 is default) — comment out any theme to bypass it cleanly
    const ACTIVE_THEMES = [
        "theme-dracula",
        "theme-dark",
        "theme-default",
        "theme-monokai",
        "theme-tokyo",
        "theme-808",
        "theme-rosepine"
    ];

    const THEME_META = {
        "theme-dracula": {
            label: "Dracula",
            mode: "dark",
            // Cartoon Dracula: widow's peak hairline, popped collar wings, eyes & fangs
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 10c0-4.2 3-7 7-7s7 2.8 7 7v4c0 3.8-3 7-7 7s-7-3.2-7-7v-4z"/><path d="M5.5 9.5L9 7.5l3 3 3-3 3.5 2"/><path d="M3 16l2-2.5M21 16l-2-2.5"/><circle cx="9.2" cy="13" r="1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="13" r="1" fill="currentColor" stroke="none"/><path d="M8.5 16.2h7"/><path d="M9.6 16.2l.8 2.2.8-2.2M12.8 16.2l.8 2.2.8-2.2" fill="currentColor"/></svg>'
        },
        "theme-dark": {
            label: "Dark Mode",
            mode: "dark",
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
        },
        "theme-default": {
            label: "Light Mode",
            mode: "light",
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
        },
        "theme-monokai": {
            label: "Monokai",
            mode: "dark",
            // Code brackets / spark
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="8 6 2 12 8 18"/><polyline points="16 6 22 12 16 18"/><line x1="14" y1="4" x2="10" y2="20"/></svg>'
        },
        "theme-tokyo": {
            label: "Tokyo Night",
            mode: "dark",
            // Tokyo Tower silhouette
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v4"/><path d="M12 6l-5 15M12 6l5 15"/><path d="M9 11h6M7.2 15.5h9.6"/><path d="M9.5 21a2.5 2.5 0 0 1 5 0"/><path d="M5 21h14"/></svg>'
        },
        "theme-808": {
            label: "TR-808",
            mode: "dark",
            // Drum machine step sequencer silhouette
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="7.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="16.5" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>'
        },
        "theme-rosepine": {
            label: "Rosé Pine",
            mode: "dark",
            // Pine tree
            svg: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l-5 7h3l-4 7h12l-4-7h3l-5-7z"/><path d="M12 17v4"/></svg>'
        }
    };

    const ALL_THEME_CLASSES = Object.keys(THEME_META);

    function getNextTheme(current) {
        const idx = ACTIVE_THEMES.indexOf(current);
        if (idx === -1) return ACTIVE_THEMES[0];
        return ACTIVE_THEMES[(idx + 1) % ACTIVE_THEMES.length];
    }

    function applyThemeButtonVisual(themeButton, themePref) {
        const meta = THEME_META[themePref] || THEME_META[ACTIVE_THEMES[0]];
        const nextMeta = THEME_META[getNextTheme(themePref)] || THEME_META[ACTIVE_THEMES[0]];
        const tooltip = `${meta.label} (click to switch to ${nextMeta.label})`;
        themeButton.innerHTML = meta.svg;
        themeButton.setAttribute("title", tooltip);
        themeButton.setAttribute("aria-label", tooltip);
        themeButton.setAttribute("current-theme", themePref);
    }

    function themeChooser(command) {
        const docBody = document.querySelector("body");
        const themeButton = document.querySelector("button#theme");
        if (!docBody) return;

        let themeCurrent = (themeButton && themeButton.getAttribute("current-theme"))
            || localStorage.getItem("theme-pref")
            || ACTIVE_THEMES[0];

        if (command === "change") {
            themeCurrent = getNextTheme(themeCurrent);
            localStorage.setItem("theme-pref", themeCurrent);
        }

        const storedPref = localStorage.getItem("theme-pref");
        const themePref = ACTIVE_THEMES.includes(storedPref) ? storedPref : ACTIVE_THEMES[0];

        docBody.classList.remove(...ALL_THEME_CLASSES);
        docBody.classList.add(themePref);
        docBody.setAttribute("data-theme-mode", (THEME_META[themePref] && THEME_META[themePref].mode) || "dark");

        if (themeButton) {
            applyThemeButtonVisual(themeButton, themePref);
        }
    }

    window.themeChooser = themeChooser;

    function mountToolbarThemeToggle() {
        if (typeof themingEnabled === "undefined" || !themingEnabled) return;
        if (document.querySelector("button#theme")) {
            themeChooser();
            return;
        }

        const toolsBar = document.querySelector("div.tools");
        if (!toolsBar) return;

        const slot = document.createElement("div");
        slot.className = "theme-toolbar-slot";

        const themeButton = document.createElement("button");
        themeButton.id = "theme";
        themeButton.type = "button";
        themeButton.className = "toolbar-theme-toggle";

        const storedInit = localStorage.getItem("theme-pref");
        const initPref = ACTIVE_THEMES.includes(storedInit) ? storedInit : ACTIVE_THEMES[0];
        applyThemeButtonVisual(themeButton, initPref);

        themeButton.addEventListener("click", function (e) {
            e.stopPropagation();
            e.stopImmediatePropagation();
            themeChooser("change");
        });

        slot.appendChild(themeButton);
        toolsBar.appendChild(slot);
        themeChooser();
    }

    mountToolbarThemeToggle();
})();
