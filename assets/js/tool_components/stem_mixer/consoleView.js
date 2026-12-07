// FOH Channel Strip Rack UI: vertical faders, Solo/Mute logic, and 12-segment LED meters.

import { LED_COUNT, FADER_UNITY, FADER_MAX, escapeHtml, faderToDbLabel } from "./constants.js";

export function createConsoleView({ rackEl, audioBus, onMixChange }) {
    let stripRefs = []; // [{ stem, stripEl, ledEls, lastLitCount, faderInput, valEl, soloBtn, muteBtn }]
    let lastMeterDraw = 0;

    function render(stems) {
        rackEl.style.setProperty("--sm-strip-count", String(stems.length));
        rackEl.innerHTML = "";
        stripRefs = [];

        stems.forEach((st, idx) => {
            const stripEl = document.createElement("div");
            stripEl.className = "sm-strip";
            stripEl.style.setProperty("--strip-color", st.color);

            let ledsHtml = "";
            for (let i = 0; i < LED_COUNT; i++) {
                ledsHtml += `<div class="sm-led" data-led="${i}"></div>`;
            }

            const keyNum = idx + 1;
            stripEl.innerHTML = `
                <span class="sm-strip-key" title="Shortcut key ${keyNum}: quick-press cycles Solo → Mute → Normal">${keyNum}</span>
                <div class="sm-strip-head">
                    <span class="sm-strip-ch">${escapeHtml(st.ch)}</span>
                    <span class="sm-strip-name">${escapeHtml(st.name)}</span>
                    <span class="sm-strip-sub">${escapeHtml(st.sub)}</span>
                </div>
                <div class="sm-fader-deck">
                    <div class="sm-meter" aria-hidden="true">${ledsHtml}</div>
                    <div class="sm-fader-wrap">
                        <div class="sm-fader-unity" title="Unity (0.0 dB)"></div>
                        <input type="range" class="sm-fader" min="0" max="${FADER_MAX}" step="1" value="${st.fader}" aria-label="${escapeHtml(st.name)} fader" title="Drag fader (-∞ to +6.0 dB) · Double-click to reset to 0.0 dB" />
                    </div>
                </div>
                <div class="sm-fader-val">${faderToDbLabel(st.fader)}</div>
                <div class="sm-sm-btns">
                    <button type="button" class="sm-ch-btn sm-solo-btn" title="Solo ${escapeHtml(st.name)} (Key ${keyNum})">S</button>
                    <button type="button" class="sm-ch-btn sm-mute-btn" title="Mute ${escapeHtml(st.name)} (Double-tap ${keyNum})">M</button>
                </div>
            `;

            const ref = {
                stem: st,
                stripEl,
                ledEls: Array.from(stripEl.querySelectorAll(".sm-led")),
                lastLitCount: 0,
                faderInput: stripEl.querySelector(".sm-fader"),
                valEl: stripEl.querySelector(".sm-fader-val"),
                soloBtn: stripEl.querySelector(".sm-solo-btn"),
                muteBtn: stripEl.querySelector(".sm-mute-btn")
            };

            ref.faderInput.addEventListener("input", () => {
                st.fader = parseInt(ref.faderInput.value, 10) || 0;
                ref.valEl.textContent = faderToDbLabel(st.fader);
                audioBus.applyGains(true);
                syncStripStates();
            });

            ref.faderInput.addEventListener("dblclick", () => {
                st.fader = FADER_UNITY;
                ref.faderInput.value = String(FADER_UNITY);
                ref.valEl.textContent = faderToDbLabel(FADER_UNITY);
                audioBus.applyGains(true);
                syncStripStates();
            });

            ref.soloBtn.addEventListener("click", () => {
                ref.soloBtn.blur();
                st.solo = !st.solo;
                if (st.solo && st.mute) st.mute = false;
                audioBus.applyGains(true);
                syncStripStates();
                onMixChange?.();
            });

            ref.muteBtn.addEventListener("click", () => {
                ref.muteBtn.blur();
                st.mute = !st.mute;
                if (st.mute && st.solo) st.solo = false;
                audioBus.applyGains(true);
                syncStripStates();
                onMixChange?.();
            });

            rackEl.appendChild(stripEl);
            stripRefs.push(ref);
        });

        syncStripStates();
    }

    function syncStripStates() {
        stripRefs.forEach(({ stem, stripEl, faderInput, valEl, soloBtn, muteBtn }) => {
            if (faderInput && Number(faderInput.value) !== stem.fader) {
                faderInput.value = String(stem.fader);
            }
            if (valEl) valEl.textContent = faderToDbLabel(stem.fader);
            stripEl.classList.toggle("is-muted-effective", !stem.audible || stem.fader === 0);
            stripEl.classList.toggle("is-soloed", !!stem.solo);
            soloBtn.classList.toggle("is-active", !!stem.solo);
            muteBtn.classList.toggle("is-active", !!stem.mute);
        });
    }

    function updateMeters() {
        const now = performance.now();
        if (now - lastMeterDraw < 33) return; // ~30 fps cap keeps main thread light alongside 16k-pt FFT
        lastMeterDraw = now;

        for (let s = 0; s < stripRefs.length; s++) {
            const ref = stripRefs[s];
            const { stem, ledEls } = ref;
            if (!stem.analyserNode || !ledEls) continue;
            stem.analyserNode.getByteTimeDomainData(stem.meterData);

            let sumSq = 0;
            const data = stem.meterData;
            for (let i = 0; i < data.length; i++) {
                const norm = (data[i] - 128) / 128;
                sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / data.length);
            const db = rms > 0.0005 ? 20 * Math.log10(rms) : -65;
            const litCount = Math.max(0, Math.min(LED_COUNT, Math.round(((db + 48) / 46) * LED_COUNT)));
            if (litCount === ref.lastLitCount) continue;
            ref.lastLitCount = litCount;

            for (let l = 0; l < LED_COUNT; l++) {
                if (l < litCount) {
                    if (l >= 10) ledEls[l].className = "sm-led lit-red";
                    else if (l >= 7) ledEls[l].className = "sm-led lit-amber";
                    else ledEls[l].className = "sm-led lit-green";
                } else {
                    ledEls[l].className = "sm-led";
                }
            }
        }
    }

    function clearMeters() {
        for (let s = 0; s < stripRefs.length; s++) {
            const ref = stripRefs[s];
            ref.lastLitCount = 0;
            for (let l = 0; l < ref.ledEls.length; l++) {
                ref.ledEls[l].className = "sm-led";
            }
        }
    }

    return { render, syncStripStates, updateMeters, clearMeters };
}
