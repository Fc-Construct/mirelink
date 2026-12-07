// Phone-table UI

// Owns the right-side phone table (rows, color picker popup, variant
// selector, channel selector, hide/pin/baseline buttons, color refresh).
// Reads many globals from graphtool.js (table, gpath, baseline, activePhones,
// etc.) and from sibling modules (color.js, smoothing.js, normalization.js,
// prefBounds.js); cross-script let/const at top level resolve via the realm's
// shared global lexical environment.

// --- Row styling + channel-box layout helpers ---
function syncPinUI(p) {
    if (!p) return;
    let isPinned = !!p.pin;
    // 1. Sync bottom control panel pin button
    if (typeof table !== "undefined") {
        table.selectAll("tr").filter(q => q === p).select(".button-pin")
            .classed("selected", isPinned)
            .attr("data-pinned", isPinned ? "true" : "false")
            .attr("title", isPinned ? "Unpin graph" : "Pin graph");
    }
    // 2. Sync sidebar single-variant model row pin button
    if (!p.isTarget && (!p.fileNames || p.fileNames.length <= 1)) {
        doc.select("#phones").selectAll("div.phone-item")
            .filter(q => q === p)
            .select("button.phone-item-pin")
            .classed("pinned", isPinned)
            .attr("data-pinned", isPinned ? "true" : "false")
            .attr("title", isPinned ? "Unpin graph" : "Pin graph");
    }
    // 3. Sync sidebar variant tree row pin button (multi-variant models)
    let treeBase = p.copyOf || p;
    if (!p.isTarget && treeBase && treeBase.fileNames && treeBase.fileNames.length > 1 && treeBase.treeOpen && typeof renderVariantTree === "function") {
        renderVariantTree(treeBase);
    }
    if (typeof window.syncRefViewBarControls === "function") {
        window.syncRefViewBarControls();
    }
}

function isPrimaryRefTarget(p) {
    return !!(p && p.isTarget && (p.phone === "Custom Tilt" || (typeof tiltableTargets !== "undefined" && tiltableTargets.includes(p.dispName))));
}
window.isPrimaryRefTarget = isPrimaryRefTarget;

function togglePhonePin(p) {
    if (!p) return;
    p.pin = !p.pin;
    nextPN = null;
    syncPinUI(p);
    if (typeof userConfigApplicationActive !== "undefined" && !userConfigApplicationActive && typeof setUserConfig === "function") {
        setUserConfig();
    }
}
window.syncPinUI = syncPinUI;
window.togglePhonePin = togglePhonePin;

function setPhoneTr(phtr) {
    phtr.each(function (p) {
        if (!p) return;
        let activeMember = (typeof activePhones !== 'undefined')
            ? activePhones.find(q => q === p || q.copyOf === p || (p.objs && p.objs.includes(q)))
            : null;
        if (activeMember) {
            p.highlight = true;
            p.activeId = activeMember.id !== undefined ? activeMember.id : p.id;
        } else {
            p.highlight = p.active || false;
            p.activeId = p.id;
        }
    });
    phtr.classed("phone-highlighted", p => p && p.highlight)
        .style("border-color", p => (p && p.highlight) ? getDivColor(p.activeId !== undefined ? p.activeId : p.id, 1, p.hexColor, p) : null);

    let phoneItems = phtr.filter(p => p && !p.isTarget);

    // Pin button directly on single-variant active model rows (multi-variant models pin on individual variant rows)
    phoneItems.selectAll("button.phone-item-pin")
        .data(p => (p && p.highlight && (!p.fileNames || p.fileNames.length <= 1)) ? [p] : [])
        .join(
            enterSel => enterSel.insert("button", ".phone-item-add")
                .attr("type", "button")
                .attr("class", "phone-item-pin")
                .on("mousedown", function () {
                    d3.event.stopPropagation();
                    d3.event.preventDefault();
                })
                .on("click", function (p) {
                    d3.event.stopPropagation();
                    togglePhonePin(p);
                }),
            updateSel => updateSel,
            exitSel => exitSel.remove()
        )
        .classed("pinned", p => !!(p && p.pin))
        .attr("data-pinned", p => (p && p.pin) ? "true" : "false")
        .attr("title", p => (p && p.pin) ? "Unpin graph" : "Pin graph");

    phoneItems
        .select(".phone-item-add")
        .selectAll(".remove").data(p => (p && p.highlight) ? [p] : [])
        .join("span").attr("class", "remove").text("⊗")
        .on("mousedown", () => {
            d3.event.stopPropagation();
            d3.event.preventDefault();
        })
        .on("click", p => { d3.event.stopPropagation(); removeCopies(p); });
}

let channelbox_x = c => c?-86:-36,
    channelbox_tr = c => "translate("+channelbox_x(c)+",0)";

// --- Hide toggle and color-bar SVG data URI ---
let colorBar = p=>'url(\'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 8"><path d="M0 8v-8h1c0.05 1.5,-0.3 3,-0.16 5s0.1 2,0.15 3z" fill="'+getBgColor(p)+'"/></svg>\')';

function toggleHide(p) {
    if (!p) return;
    let wasHidden = !!p.hide;
    p.hide = !wasHidden;
    let isVisible = !p.hide;
    let t = table.selectAll("tr").filter(q=>q===p);
    t.select(".keyLine").on("click", isVisible ? null : toggleHide)
        .selectAll("path,.imbalance").attr("opacity", isVisible ? null : 0.5);
    t.select(".hideIcon")
        .classed("selected", isVisible)
        .attr("title", isVisible ? "Hide graph" : "Show graph");
    gpath.selectAll("path").filter(c=>c.p===p)
        .attr("opacity", isVisible ? null : 0);
    if (labelsShown) {
        clearLabels();
        drawLabels();
    }
    if (typeof window.syncGraphHeader === "function") {
        window.syncGraphHeader();
    }
    if (typeof window.syncRefViewBarControls === "function") {
        window.syncRefViewBarControls();
    }
}


// --- Seating selection helpers ---
function cycleSeating(p) {
    let n = Math.floor(validChannels(p).length / LR.length);
    if (n <= 1) return;
    let current = p.seating || "avg";
    let next;
    if (current === "avg") {
        next = "1";
    } else if (current === "all") {
        next = "avg";
    } else {
        let num = parseInt(current, 10);
        if (num < n) {
            next = String(num + 1);
        } else {
            next = "all";
        }
    }
    updateCurves(p, undefined, p.lr, next === "all", next);
    hl(p, true);
}

function updateSeatingOptions(selectElem, p) {
    let n = Math.floor(validChannels(p).length / LR.length);
    if (n <= 1) {
        selectElem.style("display", "none");
        return;
    }
    selectElem.style("display", null);
    let options = [
        { value: "avg", label: "AVG (" + n + ")" }
    ];
    for (let i = 1; i <= n; i++) {
        options.push({ value: String(i), label: "Seat " + i });
    }
    options.push({ value: "all", label: "All " + n });

    let sel = selectElem.selectAll("option").data(options, d => d.value);
    sel.exit().remove();
    sel.enter().append("option")
        .attr("value", d => d.value)
        .text(d => d.label);
    selectElem.property("value", p.seating || "avg");
}

// --- Main table builder + channel/comp wiring ---
function updatePhoneTable() {
    let phoneList = activePhones.filter(p => !p.isPrefBounds);
    phoneList.sort((a, b) => {
        if (a.isTarget && !b.isTarget) return -1;
        if (!a.isTarget && b.isTarget) return 1;
        return 0;
    });
    let c = table.selectAll("tr").data(phoneList, p=>p.fileName);
    c.exit().remove();

    let f = c.enter().append("tr")
        .attr("data-filename", p=>p.fileName)
        .attr("class", p => p.isTarget ? (isPrimaryRefTarget(p) ? "tr-target tr-ref-primary" : "tr-target") : "tr-headphone card-expanded"),
        td = () => f.append("td");
    f.style("color", p => p && !p.isTarget ? getDivColor(p.id, true, p.hexColor, p) : null);

    // When a new headphone enters on mobile, expand it and auto-collapse previous headphones
    if (f.filter(p => !p.isTarget).size() > 0) {
        c.filter(p => !p.isTarget).classed("card-expanded", false).classed("card-collapsed", true);
        f.filter(p => !p.isTarget).classed("card-expanded", true).classed("card-collapsed", false);
    }

    // Action buttons [Eye] [Pin] [X] are unified in td.row-actions at the end of the row
    
    let itemLine = td().attr("class","item-line item-target")
        .call(s=>s.filter(p=>!p.isTarget).attr("class","item-line item-phone")
                  .append("span").attr("class","brand").text(p=>p.dispBrand))
        .call(addModel);

    itemLine.filter(p => !p.isTarget)
        .append("span")
        .attr("class", "smoothing-warn")
        .style("margin-left", "6px")
        .style("cursor", "help")
        .style("font-size", "11px")
        .style("display", p => p.nonStandardSmoothing ? "inline-block" : "none")
        .html("⚠️")
        .attr("title", p => "Warning: Measurement smoothing is non-standard (" + (p.nonStandardSmoothing || "Unknown") + "). Standard MIRE measurements use 1/6 octave acoustic smoothing.");

    function toggleMobileCardAccordion(trNode) {
        if (window.innerWidth > 1000 || !trNode) return;
        let tr = d3.select(trNode);
        let wasExpanded = tr.classed("card-expanded");
        table.selectAll("tr.tr-headphone")
            .classed("card-expanded", false)
            .classed("card-collapsed", true);
        if (!wasExpanded) {
            tr.classed("card-expanded", true).classed("card-collapsed", false);
        }
    }

    // Click header to toggle accordion on mobile
    itemLine.filter(p => !p.isTarget).on("click", function() {
        if (window.innerWidth > 1000) return;
        if (d3.event && d3.event.target && (
            d3.event.target.closest(".variants") ||
            d3.event.target.closest(".variantName") ||
            d3.event.target.closest(".variantPopout") ||
            d3.event.target.closest(".smoothing-warn")
        )) {
            return;
        }
        toggleMobileCardAccordion(this.parentNode);
    });

    td().attr("class","curve-color").append("button")
        .style("background-color",p=>getColor_AC({p:p}))
        .call(makeColorPicker); // .filter(p=>!p.isTarget) if you want to exclude target from color picker
    td().attr("class","channels").call(addChannelControls);
    let sSel = f.filter(p=>!p.isTarget).append("td").attr("class","seating").style("display","none").append("select")
        .attr("class","seating-select")
        .attr("title","Select seating measurement (individual, average, or all)");
    sSel.each(function(p) { updateSeatingOptions(d3.select(this), p); });
    sSel.on("change", function(p) {
        let val = this.value;
        updateCurves(p, undefined, p.lr, val === "all", val);
        hl(p, true);
    });
    /* --- Disabled for MIRE layout: comp dropdown, baseline, and 90% buttons (can be re-enabled if needed) ---
    let cSel = f.filter(p=>!p.isTarget).append("td").attr("class", "comp").append("select");
    cSel.selectAll("option").data(["<no comp>", ...compTargets])
        .enter().append("option").text(d=>d);
    cSel.property("value", p=>p.comp);
    cSel.on("change", function(p) { handleComp(p, this.value); });
    td().attr("class","button button-baseline")
        .attr("title", "Set as baseline")
        .html("<svg viewBox='-170 -120 340 240'><use xlink:href='#baseline-icon'></use></svg>")
        .on("click", p => {
            let isBaselined = p===baseline.p || (p.basedOn && p.basedOn===baseline.p);
            setBaseline(isBaselined ? baseline0 : getBaseline(p));
        });

    function showNinetyInclusion(p) {
        let t = table.selectAll("tr").filter(q=>q===p);
        t.select(".button-ninety").classed("selected", !t.select(".button-ninety").classed("selected"));
        if (t.select(".button-ninety").classed("selected")) {
            // Calculate 90% Confidence Interval
            // let ch = calculateConfidenceIntervals(p.rawChannels);
            // Calculate 90% inclusion zone
            let rawChannels = [];
            if (p.fileNames) { // collecting raw channels from all variants
                let promises = p.fileNames.map(fileName => {
                    return new Promise((resolve, reject) => {
                        loadFiles({ ...p, fileName }, channels => {
                            if (channels) {
                                rawChannels = rawChannels.concat(channels);
                            }
                            resolve();
                        });
                    });
                });

                Promise.all(promises).then(() => {
                    let ch = calculateInclusionWindows(rawChannels);
                    let ninetyPercentInclusion = setBoundsPhone(p, ch);
                    showPhone(ninetyPercentInclusion);
                });
            } else {
                let ch = calculateInclusionWindows(p.rawChannels);
                let ninetyPercentInclusion = setBoundsPhone(p, ch);
                showPhone(ninetyPercentInclusion);
            }
        } else {
            let ninetyPercentInclusion = activePhones.filter(q=>q.fullName===p.fullName+inclusionName);
            removePhone(ninetyPercentInclusion[0]);
        }
    }
    f.filter(p=>!p.isTarget && !p.is90Bounds).append("td").attr("class","button button-ninety")
        .html("<svg width='100' height='100' viewBox='0 0 100 100' stroke-width='1.5'><use xlink:href='#ninety-icon'></use></svg>")
        .on("click", showNinetyInclusion);
    --- End disabled MIRE controls --- */

    let actionsTd = td().attr("class", "row-actions");
    actionsTd.filter(p => !p.isTarget)
        .append("span")
        .attr("class", "card-chevron")
        .attr("title", "Toggle channels & offset")
        .html("▾")
        .on("click", function() {
            if (d3.event) d3.event.stopPropagation();
            toggleMobileCardAccordion(this.closest("tr"));
        });
    actionsTd.append("span").attr("class", p => "button hideIcon" + (p && p.hide ? "" : " selected"))
        .attr("title", "Hide graph")
        .html("<svg viewBox='-2.5 0 19 12'><use xlink:href='#hide-icon'></use></svg>")
        .on("click", toggleHide);
    actionsTd.append("span").attr("class", p => "button button-pin" + (p && p.pin ? " selected" : ""))
        .attr("title", p => p && p.pin ? "Unpin graph" : "Pin graph")
        .attr("data-pinned", p => p && p.pin ? "true" : "false")
        .html("<svg viewBox='-135 -100 270 200'><use xlink:href='#pin-icon'></use></svg>")
        .on("click", function(p) {
            togglePhonePin(p);
        });
    actionsTd.append("span").attr("class","remove").text("")
        .attr("title", "Remove graph")
        .on("click", removePhone)
        .style("background-image",colorBar)
        .append("svg").call(addColorPicker); // .filter(p=>!p.isTarget) if you want to exclude target from color picker
    if (allowSquigDownload) {
        function saveSquiggle(p) {
            let channels = p.activeCurves.map(c => c.l);
            let LR = p.activeCurves.map(c => c.id.match(/(?<=\().(?=\))/)? c.id.match(/(?<=\().(?=\))/)[0] : "Target");
            
            let squig = document.createElement("a");
            squig.style.display = 'none';
            document.body.appendChild(squig);

            // this code is if you want to download the average curve if multiple channels are visible
            if (channels.length > 1) {
                let squigName = p.fullName + " AVG";
                p.comp ? squigName += " - Comp: " + p.comp : null;
                let filename = squigName + ".txt";
                let data = avgCurves(channels).map(d => d.join("\t")).join("\n");
                let blob = new Blob([data], {type: "text/plain; charset=utf-8"});
                let url = URL.createObjectURL(blob);

                squig.href = url;
                squig.download = filename;
                squig.click();
                URL.revokeObjectURL(url);
            } else {
                let squigName = p.fullName + " " + LR[0];
                p.comp ? squigName += " - " + p.comp : null;
                let filename = squigName + ".txt";
                let data = channels[0].map(d => d.join("\t")).join("\n");
                let blob = new Blob([data], {type: "text/plain; charset=utf-8"});
                let url = URL.createObjectURL(blob);

                squig.href = url;
                squig.download = filename;
                squig.click();
                URL.revokeObjectURL(url);
            }

            // cleanup
            document.body.removeChild(squig);
        }

        td().attr("class","button button-saveSquig")
            .html("<svg viewBox='0 0 24 24'><use xlink:href='#save-icon'></svg>")
            .on("click", saveSquiggle);
    }

    table.selectAll("tr").select(".button-pin")
        .classed("selected", p => !!(p && p.pin))
        .attr("data-pinned", p => p && p.pin ? "true" : "false")
        .attr("title", p => p && p.pin ? "Unpin graph" : "Pin graph");

    table.selectAll("tr").select(".hideIcon")
        .classed("selected", p => !(p && p.hide))
        .attr("title", p => (p && p.hide) ? "Show graph" : "Hide graph");

    table.selectAll("tr").classed("tr-ref-primary", p => isPrimaryRefTarget(p));
    syncPhoneTableColors();
    syncRefViewBarControls();
}

function getLivePrimaryRefTarget() {
    return (typeof activePhones !== "undefined")
        ? activePhones.find(isPrimaryRefTarget) || null
        : null;
}

function syncRefViewBarControls() {
    if (typeof d3 === "undefined") return;
    let targetsEl = d3.select("div.targets");
    let refGroup = targetsEl.select("div.ref-view-group");
    if (targetsEl.empty() || refGroup.empty()) return;

    let primaryRef = getLivePrimaryRefTarget();
    let refData = primaryRef ? [primaryRef] : [];

    // 1. Left color/line-style dot (aligns vertically with curve dots in table below)
    let colorWrap = refGroup.selectAll("div.ref-target-color")
        .data(refData, p => p.fileName)
        .join(enter => {
            let wrap = enter.append("div").attr("class", "ref-target-color");
            wrap.append("button")
                .attr("type", "button")
                .attr("title", "Customize Reference View color & line style")
                .call(makeColorPicker);
            return wrap;
        });

    if (primaryRef) {
        colorWrap.select("button")
            .datum(primaryRef)
            .style("background-color", p => {
                if (!p) return null;
                if (typeof targetColorCustom !== "undefined" && targetColorCustom) {
                    return targetColorCustom;
                }
                return getColor_AC({ p: p }).toString();
            });
    }

    // 2. Right-aligned controls: OFFSET + Eye (hide/show) + Pin
    let controlsWrap = targetsEl.selectAll("div.ref-target-controls")
        .data(refData, p => p.fileName)
        .join(enter => {
            let wrap = enter.append("div").attr("class", "ref-target-controls");

            let offsetPill = wrap.append("div")
                .attr("class", "offset-pill")
                .attr("title", "Offset: Add or subtract dB on the graph");
            offsetPill.append("span").attr("class", "offset-pill-label").text("OFFSET");
            offsetPill.append("input")
                .attrs({ type: "number", inputmode: "decimal", step: "0.1", value: 0 })
                .attr("placeholder", "0")
                .attr("title", "Offset: Add or subtract dB on the graph")
                .on("change input", function() {
                    let liveRef = getLivePrimaryRefTarget();
                    if (liveRef) setOffset(liveRef, +this.value);
                });

            let actions = wrap.append("div").attr("class", "ref-target-actions");
            actions.append("span")
                .attr("class", "button hideIcon")
                .html("<svg viewBox='-2.5 0 19 12'><use xlink:href='#hide-icon'></use></svg>")
                .on("click", function() {
                    let liveRef = getLivePrimaryRefTarget();
                    if (liveRef) toggleHide(liveRef);
                });
            actions.append("span")
                .attr("class", "button button-pin")
                .html("<svg viewBox='-135 -100 270 200'><use xlink:href='#pin-icon'></use></svg>")
                .on("click", function() {
                    let liveRef = getLivePrimaryRefTarget();
                    if (liveRef) togglePhonePin(liveRef);
                });

            return wrap;
        });

    if (primaryRef) {
        let offsetInput = controlsWrap.select(".offset-pill input").node();
        if (offsetInput && document.activeElement !== offsetInput) {
            offsetInput.value = primaryRef.offset || 0;
        }
        // Keep hidden mobile target row's offset input synced too
        if (typeof table !== "undefined") {
            let mobileInput = table.selectAll("tr.tr-ref-primary .offset-pill input").node();
            if (mobileInput && document.activeElement !== mobileInput) {
                mobileInput.value = primaryRef.offset || 0;
            }
        }
        controlsWrap.select(".hideIcon")
            .datum(primaryRef)
            .classed("selected", !primaryRef.hide)
            .attr("title", primaryRef.hide ? "Show reference curve" : "Hide reference curve");
        controlsWrap.select(".button-pin")
            .datum(primaryRef)
            .classed("selected", !!primaryRef.pin)
            .attr("data-pinned", primaryRef.pin ? "true" : "false")
            .attr("title", primaryRef.pin ? "Unpin reference curve" : "Pin reference curve");
    }
}
window.syncRefViewBarControls = syncRefViewBarControls;

function syncPhoneTableColors() {
    if (typeof table === "undefined") return;
    let allRows = table.selectAll("tr");
    allRows.style("color", p => {
        if (!p || p.isTarget) return null;
        return getDivColor(p.id, true, p.hexColor, p);
    });
    allRows.select("td.curve-color button")
        .style("background-color", p => {
            if (!p) return null;
            if (p.isTarget && typeof targetColorCustom !== "undefined" && targetColorCustom) {
                return targetColorCustom;
            }
            return getColor_AC({ p: p }).toString();
        });
    let modelRows = allRows.filter(p => p && !p.isTarget);
    modelRows.select(".remove")
        .style("background-image", colorBar)
        .select("svg").call(cpCircles);
    syncRefViewBarControls();
}
window.syncPhoneTableColors = syncPhoneTableColors;

function updateChannels(p, ch, comp) {
    if (comp) { // if comp exists means we are compensating
        // subtract the comp curve from the phone curve
        for (let i=0; i<ch.length; i++) {
            ch[i] = ch[i].map((d, j) => [d[0], d[1] - comp[Math.min(j, comp.length-1)]]);
        }
    }

    p.channels = ch;
    p.rawChannels = ch;
    if (p.activeCurves.length > 1) {
        for (let i=0; i<p.activeCurves.length; i++) {
            p.activeCurves[i].l = ch[i];
            p.activeCurves[i].p = p;
        }
    } else {
        p.activeCurves[0].l = avgCurves(ch);
    }
    normalizePhone(p);
    p.smooth = null;
    smoothPhone(p);
        
    // update the graph
    updatePaths();
}

function handleComp(p, opt) {
    if (!p.preComp) p.preComp = p.rawChannels; // save the original channels
    let ch = [...p.preComp]; // copy the original channels
    if (opt !== "<no comp>") {
        let compTarget = window.brandTarget.phoneObjs.find(p => p.dispName == opt);
        p.comp = opt;
        if (!compTarget.rawChannels) {
            loadFiles(compTarget, function (tch) { // Haruto: fuck promises imma just slap down a "it works for now" solution
                compTarget.rawChannels = tch;
                let comp = compTarget.rawChannels[0].map(d => d[1]);
            
                updateChannels(p, ch, comp);
            });
        } else {
            let comp = compTarget.rawChannels[0].map(d => d[1]);
        
            updateChannels(p, ch, comp);
        }
    } else {
        p.comp = opt;
        updateChannels(p, ch);
    }
}

// --- Per-row channel pills, variants, color picker popup, colorPhones ---
const EYE_OPEN_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M8 3.5C4.5 3.5 1.5 6 0 8.5c1.5 2.5 4.5 5 8 5s6.5-2.5 8-5c-1.5-2.5-4.5-5-8-5zm0 8.2A3.2 3.2 0 1 1 8 5.3a3.2 3.2 0 0 1 0 6.4zm0-5A1.8 1.8 0 1 0 8 10.3 1.8 1.8 0 0 0 8 6.7z"/></svg>';
const EYE_CLOSED_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"><path d="M2.5 7.5Q8 13.5 13.5 7.5" stroke-width="1.8" stroke-linecap="round"/><line x1="4.8" y1="10" x2="3.8" y2="12" stroke-width="1.4" stroke-linecap="round"/><line x1="8" y1="11" x2="8" y2="13.5" stroke-width="1.4" stroke-linecap="round"/><line x1="11.2" y1="10" x2="12.2" y2="12" stroke-width="1.4" stroke-linecap="round"/></svg>';

function addChannelControls(tdSelection) {
    tdSelection.each(function(p) {
        let td = d3.select(this);
        let container = td.append("div").attr("class", "channel-pills-group");

        if (p.isTarget) {
            let targetOffsetPill = container.append("div")
                .attr("class", "offset-pill")
                .attr("title", "Offset: Add or subtract dB on the graph");
            targetOffsetPill.append("span").attr("class", "offset-pill-label").text("OFFSET");
            targetOffsetPill.append("input")
                .attrs({type:"number", inputmode:"decimal", step:"0.1", value: 0})
                .property("value", p.offset || 0)
                .attr("placeholder", "0")
                .attr("title", "Offset: Add or subtract dB on the graph")
                .on("change input", function() {
                    setOffset(p, +this.value);
                });
            return;
        }

        const availInfo = getAvailableChannelInfo(p);

        const CHANNELS = [
            { key: "L", label: "Left" },
            { key: "R", label: "Right" },
            { key: "LR", label: "L + R" }
        ];

        const getPillOptions = (chKey) => {
            if (chKey === "L") {
                if (!availInfo.hasL) return [];
                if (availInfo.left.length === 1) {
                    let s = availInfo.left[0];
                    return [{ value: String(s.seatNum), label: s.label || ("L" + s.seatNum) }];
                }
                return [
                    { value: "avg", label: "AVG (" + availInfo.left.length + ")" },
                    { value: "all", label: "ALL (" + availInfo.left.length + ")" },
                    ...availInfo.left.map(s => ({ value: String(s.seatNum), label: s.label || ("L" + s.seatNum) }))
                ];
            }
            if (chKey === "R") {
                if (!availInfo.hasR) return [];
                if (availInfo.right.length === 1) {
                    let s = availInfo.right[0];
                    return [{ value: String(s.seatNum), label: s.label || ("R" + s.seatNum) }];
                }
                return [
                    { value: "avg", label: "AVG (" + availInfo.right.length + ")" },
                    { value: "all", label: "ALL (" + availInfo.right.length + ")" },
                    ...availInfo.right.map(s => ({ value: String(s.seatNum), label: s.label || ("R" + s.seatNum) }))
                ];
            }
            // L + R
            if (!availInfo.hasLR) return [];
            let allSeats = Array.from(new Set([
                ...availInfo.left.map(s => s.seatNum),
                ...availInfo.right.map(s => s.seatNum)
            ])).sort((a, b) => a - b);
            if (allSeats.length === 1) {
                return [{ value: String(allSeats[0]), label: "Seat " + allSeats[0] }];
            }
            return [
                { value: "avg", label: "AVG (" + allSeats.length + ")" },
                { value: "all", label: "ALL (" + allSeats.length + ")" },
                ...allSeats.map(sn => ({ value: String(sn), label: "Seat " + sn }))
            ];
        };

        CHANNELS.forEach(ch => {
            let options = getPillOptions(ch.key);
            let isAvail = options.length > 0;
            let hasMulti = options.length > 1;

            let pill = container.append("div")
                .attr("class", "channel-pill")
                .attr("data-channel", ch.key)
                .attr("data-available", isAvail ? "true" : "false");

            // 1. Eye Button
            pill.append("button")
                .attr("type", "button")
                .attr("class", "pill-eye")
                .property("disabled", !isAvail)
                .attr("title", isAvail ? ("Toggle " + ch.label + " visibility") : ("No " + ch.label + " measurement available"))
                .on("click", function() {
                    d3.event.stopPropagation();
                    if (!isAvail) return;
                    if (!p.channelState) setCurves(p);
                    p._userChannelOverride = true;
                    p.channelState[ch.key].visible = !p.channelState[ch.key].visible;
                    updateCurves(p);
                })
                .append("span").attr("class", "pill-eye-icon");

            // Divider
            pill.append("div").attr("class", "pill-divider");

            // 2. Cycle Label Button
            pill.append("button")
                .attr("type", "button")
                .attr("class", "pill-label")
                .property("disabled", !isAvail)
                .attr("title", !isAvail ? ("No " + ch.label + " measurement available") : (hasMulti ? "Click to cycle AVG / ALL" : (ch.label + " measurement")))
                .on("click", function() {
                    d3.event.stopPropagation();
                    if (!isAvail) return;
                    if (!p.channelState) setCurves(p);
                    p._userChannelOverride = true;
                    if (hasMulti) {
                        let curr = p.channelState[ch.key].seating;
                        let next = (curr === "all") ? "avg" : "all";
                        p.channelState[ch.key].seating = next;
                    }
                    p.channelState[ch.key].visible = true; // Ensure visible when clicking label
                    updateCurves(p);
                })
                .append("span").attr("class", "pill-label-text");

            // 3. Chevron Wrap with Native Select Overlay
            let chevronWrap = pill.append("div")
                .attr("class", "pill-chevron-wrap")
                .attr("title", isAvail ? ("Select seating for " + ch.label) : ("No " + ch.label + " measurements"));

            chevronWrap.append("span").attr("class", "pill-chevron-icon").text("▾");

            let select = chevronWrap.append("select")
                .attr("class", "pill-native-select")
                .property("disabled", !isAvail)
                .on("change", function() {
                    if (!isAvail) return;
                    let val = this.value;
                    if (!p.channelState) setCurves(p);
                    p._userChannelOverride = true;
                    p.channelState[ch.key].seating = val;
                    p.channelState[ch.key].visible = true;
                    updateCurves(p);
                });

            select.selectAll("option").data(options)
                .enter().append("option")
                .attr("value", d => d.value)
                .text(d => d.label);

            // Channel-specific hover highlighting
            pill.on("mouseenter", function() {
                if (!isAvail) return;
                hl(p, c => {
                    if (ch.key === "L") {
                        return c.channel === "L" || c.chIdx === 0 || (c.id && (c.id.indexOf(" (L") !== -1 || c.id.indexOf("- - L") !== -1));
                    }
                    if (ch.key === "R") {
                        return c.channel === "R" || c.chIdx === 1 || (c.id && (c.id.indexOf(" (R") !== -1 || c.id.indexOf("─ R") !== -1));
                    }
                    return c.channel === "AVG" || (c.id && c.id.indexOf("AVG") !== -1);
                });
            }).on("mouseleave", function() {
                hl(p, false);
            });
        });

        // Imbalance badge disabled for MIRE (see hasImbalance note in graphtool.js & README)
        // container.append("span")
        //     .attr("class", "imbalance-badge")
        //     .attr("title", "Channel imbalance detected")
        //     .text("⚠️")
        //     .style("display", hasImbalance(p) ? "inline-flex" : "none");

        // Headphone offset pill (Option A: sits next to L+R pill inside channel-pills-group)
        let offsetPill = container.append("div")
            .attr("class", "offset-pill")
            .attr("title", "Offset: Add or subtract dB on the graph");
        offsetPill.append("span").attr("class", "offset-pill-label").text("OFFSET");
        offsetPill.append("input")
            .attrs({type:"number", inputmode:"decimal", step:"0.1", value: 0})
            .property("value", p.offset || 0)
            .attr("placeholder", "0")
            .attr("title", "Offset: Add or subtract dB on the graph")
            .on("change input", function() {
                setOffset(p, +this.value);
            });

        renderPillsState(p, td);
    });
}

function renderPillsState(p, td) {
    if (!p || p.isTarget || !td || td.empty()) return;
    if (!p.channelState) setCurves(p);
    let state = p.channelState;
    let availInfo = getAvailableChannelInfo(p);

    td.select(".offset-pill input").property("value", p.offset || 0);

    td.selectAll(".channel-pill").each(function() {
        let pill = d3.select(this);
        let chKey = pill.attr("data-channel");
        let chState = state[chKey];
        if (!chState) return;

        let isAvail = isChannelAvailable(p, chKey);
        let isVisible = isAvail && !!chState.visible;

        pill.attr("data-available", isAvail ? "true" : "false");
        pill.attr("data-visible", isVisible ? "true" : "false");
        pill.select(".pill-eye").property("disabled", !isAvail);
        pill.select(".pill-label").property("disabled", !isAvail);
        pill.select(".pill-native-select").property("disabled", !isAvail);
        pill.select(".pill-eye-icon").html(isVisible ? EYE_OPEN_SVG : EYE_CLOSED_SVG);

        let st = chState.seating || "avg";
        let labelPrefix = (chKey === "L" ? "Left: " : chKey === "R" ? "Right: " : "L + R: ");
        let labelSuffix;
        if (!isAvail) {
            labelSuffix = "—";
        } else if (chKey === "L" && availInfo.left.length === 1) {
            labelSuffix = availInfo.left[0].label || ("L" + availInfo.left[0].seatNum);
            st = String(availInfo.left[0].seatNum);
        } else if (chKey === "R" && availInfo.right.length === 1) {
            labelSuffix = availInfo.right[0].label || ("R" + availInfo.right[0].seatNum);
            st = String(availInfo.right[0].seatNum);
        } else if (chKey === "LR" && availInfo.left.length === 1 && availInfo.right.length === 1 && availInfo.left[0].seatNum === availInfo.right[0].seatNum) {
            labelSuffix = "S" + availInfo.left[0].seatNum;
            st = String(availInfo.left[0].seatNum);
        } else {
            labelSuffix = (st === "avg") ? "AVG" : (st === "all") ? "ALL" : (chKey === "L" ? ("L" + st) : chKey === "R" ? ("R" + st) : ("S" + st));
        }
        pill.select(".pill-label-text").text(labelPrefix + labelSuffix);

        pill.select(".pill-native-select").property("value", isAvail ? st : "");
    });

    // Imbalance badge disabled for MIRE
    // td.select(".imbalance-badge")
    //     .style("display", hasImbalance(p) ? "inline-flex" : "none");
}

function updateChannelPills(p) {
    if (!p) {
        if (typeof table !== "undefined") {
            table.selectAll("tr").each(function(q) {
                renderPillsState(q, d3.select(this).select("td.channels"));
            });
        }
        return;
    }
    if (typeof table !== "undefined") {
        let tr = table.selectAll("tr").filter(q => q === p);
        renderPillsState(p, tr.select("td.channels"));
    }
}

function addKey(s) {
    addChannelControls(s);
}

function updateKey(s) {
    updateChannelPills();
}

function closeAllVariantPopovers() {
    d3.selectAll(".variant-names, .variant-popouts").remove();
    d3.selectAll(".variants").classed("popover-open", false);
}

d3.select(document).on("click.variantPopover", function() {
    if (d3.event && d3.event.target && d3.event.target.closest(".variants, .variant-names")) {
        return;
    }
    closeAllVariantPopovers();
});

function addModel(t) {
    let n = t.append("div").attr("class","phonename").text(p=>p.dispName);
    t.filter(p=>p.fileNames)
        .append("div").attr("class","variants")
        .call(function (s) {
            s.append("svg").attr("viewBox","0 -2 10 11")
                .append("path").attr("fill","currentColor")
                .attr("d","M1 2L5 6L9 2L8 1L6 3Q5 4 4 3L2 1Z");
        })
        .on("click", function (p) {
            if (d3.event) d3.event.stopPropagation();
            
            let parentTd = d3.select(this.parentElement);
            let n = parentTd.select(".phonename");
            let isAlreadyOpen = parentTd.select(".variant-names").size() > 0;
            
            closeAllVariantPopovers();
            if (isAlreadyOpen) return;
            
            d3.select(this).classed("popover-open", true);
            p.vars[p.fileName] = p.rawChannels;
            
            let q = p.copyOf || p,
                o = q.objs || [p],
                active_fns = o.map(v=>v.fileName),
                vars = p.fileNames.map((f,i) => {
                    let j = active_fns.indexOf(f);
                    return j!==-1 ? o[j] :
                        {fileName:f, dispName:q.dispNames[i]};
                });
                
            let nVariantNames = n.append("div").attr("class","variant-names");
            let d = nVariantNames.selectAll().data(vars).join("div")
                     .attr("class","variantName")
                     .classed("active", v => v.active)
                     .text(v=>v.dispName);

            d.on("click", function(v) {
                if (d3.event) d3.event.stopPropagation();
                closeAllVariantPopovers();
                if (!v.active) {
                    showVariant(q, v);
                }
            });
        });
}

function updateVariant(p, exclusive) {
    if (exclusive && typeof clearUnpinnedExcept === "function") {
        clearUnpinnedExcept(p, { skipRender: true, noBaselineTransition: true });
    }

    let tr = table.selectAll("tr").filter(q=>q===p);
    tr.attr("data-filename", p.fileName);
    tr.select(".phonename").text(p.dispName);

    if (typeof reconcileChannelDefaults === "function") {
        reconcileChannelDefaults();
    }

    let chTd = tr.select("td.channels");
    chTd.selectAll("*").remove();
    chTd.call(addChannelControls);
    normalizePhone(p);
    updatePaths();
    updatePhoneTable();
    d3.selectAll("#phones .phone-item,.target").call(setPhoneTr);
    if (!p.isTarget && p.fileNames) {
        let treeBase = p.copyOf || p;
        if (treeBase.treeOpen && typeof renderVariantTree === "function") {
            renderVariantTree(treeBase);
        }
    }
    if (typeof window.trackPhoneViewed === "function") {
        window.trackPhoneViewed(p, "variant");
    }
    if (typeof extraEnabled !== "undefined" && extraEnabled && typeof extraEQEnabled !== "undefined" && extraEQEnabled && typeof window.updateEQPhoneSelect === "function") {
        window.updateEQPhoneSelect();
    }
}
function changeVariant(p, update, trigger, exclusive) {
    let fn = p.fileName,
        ch = p.vars && p.vars[fn];
    function set(ch) {
        if (!ch) {
            if (!trigger && typeof showGraphNotice === "function") {
                showGraphNotice("Measurement files not found: " + (p.dispName || fn));
            }
            if (update === updateVariant && p._prevVariant) {
                p.fileName = p._prevVariant.fileName;
                p.dispName = p._prevVariant.dispName;
                delete p._prevVariant;
                let treeBase = p.copyOf || p;
                if (treeBase && treeBase.treeOpen && typeof renderVariantTree === "function") {
                    renderVariantTree(treeBase);
                }
            } else {
                let base = p.copyOf;
                if (base && base.objs) {
                    base.objs = base.objs.filter(q => q !== p && q.active);
                    if (base.objs.length === 0) delete base.objs;
                }
            }
            return;
        }
        delete p._prevVariant;
        if (p.vars) p.vars[fn] = ch;
        p.rawChannels = ch;
        p.smooth = undefined;
        let cached = parsedResultCache.get(fn);
        if (cached) {
            p.sampleLabels = cached.sampleLabels;
            p.sampleSeatings = cached.sampleSeatings;
            p.nonStandardSmoothing = cached.nonStandardSmoothing;
        }
        if (update === updateVariant) {
            if (!p._userChannelOverride) {
                delete p.channelState;
                p.avg = false;
                p.lr = undefined;
                p.seating = undefined;
            }
            smoothPhone(p);
            setCurves(p);
            update(p, exclusive ? 1 : 0, 0, trigger);
        } else {
            smoothPhone(p);
            update(p, exclusive ? 1 : 0, 0, trigger);
        }
    }
    if (ch) {
        set(ch);
    } else {
        loadFiles(p, set);
    }
}
function showVariant(p, c, trigger, exclusive) {
    // Prevent duplicate variant copies for the same fileName
    let existing = activePhones.find(q => q && q.active && (q === p || q.copyOf === p) && q.fileName === c.fileName);
    if (existing) {
        if (exclusive && typeof clearUnpinnedExcept === "function") {
            clearUnpinnedExcept(existing);
        }
        return;
    }
    if (!p.objs) { p.objs = p.active ? [p] : []; }
    if (!p.objs.some(q => q && q.fileName === c.fileName)) {
        p.objs.push(c);
    }
    c.copyOf = p;
    ["brand","dispBrand","fileNames","vars"].map(k => c[k] = p[k]);
    changeVariant(c, showPhone, trigger, !!exclusive);
}

function cpCircles(svg) {
    svg.selectAll("circle")
        .data(p => [[3,3,2],[6.6,4,1]].map(([cx,cy,r])=>({cx,cy,r,fill:getBgColor(p)})))
        .join("circle").attrs(d=>d);
}
function addColorPicker(svg) {
    svg.attr("viewBox","0 0 9 5.3");
    svg.append("rect").attrs({x:0,y:0,width:9,height:5.3,fill:"none"});
    svg.call(cpCircles);
    makeColorPicker(svg);
}
function hclToHex(hcl) {
    return d3.hcl(hcl).formatHex();
}
function createPopupMenu(p, x, y) {
    // Remove any existing popup
    d3.select(".colorStylePicker").remove();

    // Create the popup menu
    let popup = d3.select("body").append("div")
        .attr("class", "colorStylePicker")
        .style("position", "absolute")
        .style("left", `${x}px`)
        .style("top", `${y}px`)
        .style("padding", "10px")

    
    // Add a color wheel to the left side
    let colorWheelElement = popup.append("div").attr("class", "left-side").node();
    let colorWheel = new ReinventedColorWheel({
        appendTo: colorWheelElement,
        wheelDiameter: 150,
        wheelThickness: 10,
        handleDiameter: 16,
        wheelReflectsSaturation: true,
        hex: p.hexColor ? p.hexColor : hclToHex(getCurveColor(p.id, 0, p.hexColor, { p: p })),
        onChange: function(color) {
            p.hexColor = color.hex;
            input.node().value = color.hex;
            colorPhones();
        }
    })

    // Add a right side menu
    let menuRightSide = popup.append("div").attr("class", "right-side");

    // lmao why button when can div
    menuRightSide.append("div")
    .style("margin-bottom", "3px")
    .style("display", "flex")
    .style("flex-direction", "column")
    .style("align-items", "flex-end")
    .append("span").text("X").style("cursor", "pointer").on("click", function() {popup.remove();});

    // Add input row for hex code
    menuRightSide.append("div").style("margin-bottom", "3px").append("span").text("Custom Graph Color").style("margin-right", "108px");
    let hexMenu = menuRightSide.append("div").attr("class", "row");
    hexMenu.append("span").text("Hex Color");
    let input = hexMenu.append("input")
        .attr("type", "text")
        .attr("value", p.hexColor ? p.hexColor : hclToHex(getCurveColor(p.id, 0, p.hexColor, { p: p })))
        .on("input", function() {
            if (!this.value.startsWith("#")) {
                this.value = "#" + this.value.replace(/#/g, "");
            }
            if (this.value.match(/^#[0-9A-Fa-f]{6}$/)) {
                colorWheel.hex = this.value;
            }
        });

    // Add a button to apply random colors
    hexMenu.append("button").text("Random").on("click", function() {
        p.id = getPhoneNumber();
        delete p.hexColor;
        colorWheel.hex = hclToHex(getCurveColor(p.id, 0, null, { p: p }));
    });

    // Add a 2nd row for dash-style buttons
    menuRightSide.append("div").style("margin", "10px 0 3px 0").append("span").text("Custom Graph Dash-Style");
    let styleMenu = menuRightSide.append("div").attr("class", "row");

    let tick, space;
    function getDashStyle() {
        if (!p.dashStyle) {
            if (p.isTarget) {
                tick = 6;
                space = 3;
            } else if (p.isPrefBounds) {
                tick = 6;
                space = 3;
            } else {
                tick = 1;
                space = 0;
            }
        } else {
            let dash = p.dashStyle.split(", ");
            tick = dash[0];
            space = dash[1];
        }
    }
    function resolveDashStyle() {
        p.dashStyle = tick + ", " + space;
        updatePaths();
    }
    getDashStyle();

    styleMenu.append("span").text("Tick").attr("class", "tickText");
    styleMenu.append("input")
        .attr("class", "tickInput")
        .attr("type", "number")
        .attr("value", tick)
        .attr("min", 1)
        .on("input", function() {
            tick = this.value;
            resolveDashStyle();
        });
    styleMenu.append("span").text("Space").style("margin-left", "11px").attr("class", "spaceText");
    styleMenu.append("input")
        .attr("class", "spaceInput")
        .attr("type", "number")
        .attr("value", space)
        .attr("min", 0)
        .on("input", function() {
            space = this.value;
            resolveDashStyle();
        });
    
    // Add an event listener to close the popup when clicking outside of it
    document.addEventListener("click", function(event) {
        if (!popup.node().contains(event.target)) {
            popup.remove();
            document.removeEventListener("click", arguments.callee);
        }
    });
}
function makeColorPicker(elt) {
    elt.on("click", function (p) {
        // Get the bounding box of the clicked element
        let bbox = this.getBoundingClientRect();
        
        // Calculate the position for the popup menu
        let x = bbox.left + window.scrollX + 20;
        let y = bbox.top + window.scrollY - 150;

        createPopupMenu(p, x, y);
        d3.event.stopPropagation();
    });
}

function colorPhones() {
    updatePaths();
    if (typeof window.redrawEQOverlay === "function") {
        window.redrawEQOverlay();
    }
    if (typeof window.syncSavedEQPillColors === "function") {
        window.syncSavedEQPillColors();
    }
    let c = p => {
        let m = activePhones.find(q => q === p || q.copyOf === p);
        return m ? getDivColor(m.id, true, m.hexColor, m) : null;
    };
    doc.select("#phones").selectAll("div.phone-item")
        .style("border-color", c);
    syncPhoneTableColors();
    let t = table.selectAll("tr").filter(p => !p.isTarget)
        .select("td.channels"); // Key line
    t.select("svg").remove();
    t.append("svg").call(addKey);
}
