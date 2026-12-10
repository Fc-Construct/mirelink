# Fc-Construct's MIRE Squiglink

An open-canal **MIRE (Microphone-in-Real-Ear)** headphone frequency response database and graphing tool, maintained by **Fc-Construct**.

---

## 1. What is MIRElink?

Most Squiglink instances are built around coupler rigs (like 711 or 5128). This app is customized specifically for **open-canal MIRE measurements** on a real human head, adding per-seating controls, channel tracking, and tools built around how open-canal data actually behaves.

* **Open-Canal MIRE:** Measured with miniature probe microphones at the entrance of Fc-Construct's unoccluded ear canal while wearing over-ear headphones, capturing real Head-Related Transfer Functions (HRTF).
* **Seating Variance:** Pad seal and headphone position matter a lot on a real head, so models are measured across multiple seatings per ear (`L1..L3`, `R1..R3`) along with seal and pad variations (like wearing glasses vs. a clean seal).

---

## 2. Key Changes vs.  Squiglink

If you're already familiar with Squiglink, here's the short list of the key updates and features added to MIRElink (click any item to jump to how it works):

* **[IEC 25 dB/decade plotting, 7 curated themes & 4K 16:9 exports](#graph-styling--exports):** Standardized acoustic aspect ratio, direct 4K Save (`E`) and clipboard screenshots, inline-editable graph headers, color-blind safe palette, 7 full-app themes (**Dark Mode** default), and compact share URLs.
* **[Open-canal multi-seating & variant controls](#browsing-channels-seatings--reference-views):** Independent `Left`, `Right`, and `L+R` pills with individual `L1..R3` seatings, expandable pad/glasses variant trees, inline pinning, and live custom tilt presets anchored at 500 Hz.
* **[Find Similar matcher](#how-find-similar-works):** Ranks the Top 5 closest headphones in the database for any single plotted curve, EQ, upload, or target using a 60/18/22 perceptual sub-band match.
* **[Calculate band tool, locked Inspect & Spread shading](#analysis-tools):** Drag any frequency range for `Δ L/R`, `Δ Models`, and `Δ vs. Ref`, keep Inspect labels from swapping when curves cross, and overlay min–max seating variance.
* **[On-graph Annotate tool](#graph-annotate-annotatejs):** Desktop-only floating markup bar for drawing freehand notes, Rough.js arrows and circles, translucent highlight boxes, and resizable text directly on the graph so they export cleanly at 4K.
* **[Overhauled Parametric EQ, EQ Lab, Peak Finder, live FFT, Music Player, Song Search, Tab Capture & FOH Stem Mixer](#parametric-eq-eq-lab-live-fft-music-player-song-search-tab-capture--foh-stem-mixer):** 8–20 band PEQ with draggable graph nodes, K-weighted loudness-matched Bypass, additive L/R trims, a floating **EQ Lab** (Git-style branching History Tree + double-blind ABX & 2–3 EQ Preference tester with A–B repeat zone), **Peak Finder** (guided 3-point sine-sweep peak hunter with desktop floating window and mobile exhibition drawer), a real-time 16384-point FFT underlay, a floating local music player, **iTunes 30s Song Search**, a floating **Browser Tab Audio Capture** deck with lossless `WAV → FLAC` Auto-Record, and an on-device AI 4/6-stem FOH console routed straight through the EQ.
* **[Zero-404 background pre-loading & Quick Guide](#data-pipeline-quick-guide--dev-setup):** Static file inventory with idle background caching so switching models is instant, plus a standalone walkthrough and keyboard shortcuts.

---

## 3. Architecture & How It Works

### Graph, Styling & Exports
Stock Squiglink renders a wider, non-standard aspect ratio with fixed titles and manual download prompts. MIRElink standardizes the plot geometry, export pipeline, and visual hierarchy for direct sharing.

#### IEC 60263 25 dB/Decade Aspect Ratio
The live `#fr-graph` SVG follows the IEC 60263 25 dB/decade acoustic plotting standard on the default 40 dB Y-axis scale. `W0 = 800` with horizontal padding `l: 36`, `r: 14` gives a plot width of `W = 750` across 3 decades (`20 Hz – 20 kHz`, or `250.0` units/decade). Vertical height on the 40 dB scale is `H = 400.0` (`10.0` units/dB) inside an `800 × 434` viewBox (`pad.t = 8`, `pad.b = 26`), with outside-left Y-axis ticks formatted as `0 dB |`.

#### 4K 16:9 Exports (`export4k.js`)
Save and screenshot logic lives in `export4k.js` instead of `graphtool.js`. Clicking **Save** or **Screenshot** clones the live `#fr-graph` SVG as-is (curves, line styles, labels, drawn annotations, and current theme colors, while stripping transient UI handles) and centers it inside a padded **4K 16:9 (`3840 × 2160`)** canvas without stretching the 25 dB/decade proportions. **Save** (hotkey `E`) downloads a `.png` directly with an auto-generated filename (appending `"Annotated"` when visible annotations are on the graph); **Screenshot** copies straight to the clipboard on desktop, or opens the native OS Share sheet (`navigator.share`) on mobile.

#### Auto-Generated & Editable Graph Headers (`graphHeader.js`)
The graph title builds itself from the active headphones joined with `" vs. "`, dropping repeated brand names (e.g. `Sennheiser HE1 vs. HD 600`) and keeping model names from splitting awkwardly across lines. Both the title and subtitle (default `"1/6 Smoothing | Fc-Construct DF-HRTF | MIRE"`) are inline editable fields right on the graph so you can tweak them before exporting.

#### Color-Blind Safe Palette, Line Styles & Curve Labels
* Uses 12 HCL hues picked to stay distinguishable for red-green color blindness. The first active headphone always gets Index 0 (Cobalt Blue), and additional models hold onto their assigned color slots even when other models are removed.
* Right channel is solid (`─ R`), Left channel is dashed (`- - L`), and Reference Views use a fine dotted line (`2, 4` at 55% opacity) so targets don't clash with left-channel dashes.
* Model labels stack up to 8 deep in the bottom-left and spill 9–16 into the top-left whitespace. Label widths are measured from actual rendered text (`getBBox().width + 14px`), stepping font size down (`12.5px` → `11px` → `10px`) when crowded. Static labels live in `g.labels-layer` separate from `g.tools-layer` so they don't jump when using Inspect or Calculate.

#### Layout, Theming (`theme.js`) & Compact Share URLs
* The frequency region bar (`Sub bass` through `Upper Treble/Air`) sits directly above `div.graph-sizer`, aligned to the log X-axis on desktop with container-width (`cqw`) typography that scales smoothly as the graph resizes. On desktop, dragging the bottom handle bar (`div.graph-resize-bar`) proportionally shrinks or expands the viewport graph (double-click to reset) without affecting 4K exports. Site branding (`Fc-Construct`), social links, and `Gaming Imaging Test Lab` / `Reviewer App` links sit at the top of the left sidebar (`header.header`) so the graph starts right at the top of the viewport.
* **7-Theme System (`style-alt-theme.css`, `themes.css`, `theme.js`):** Defaults to **Dark Mode (`theme-dark`)** (Studio Black) and cycles through **Dark Mode**, **Light Mode** (softened gallery paper & charcoal), **Dracula**, **Monokai**, **Tokyo Night**, **TR-808**, and **Rosé Pine** via a toolbar icon button (`button#theme.toolbar-theme-toggle`) beside `Guide` with custom per-theme SVG icons (also accessible in the mobile toolbar). Core Light/Dark tokens live in `style-alt-theme.css`, while the 5 custom palettes live in a modular `themes.css` controlled by `ACTIVE_THEMES` in `theme.js`. Switching themes updates `data-theme-mode="dark" | "light"` on `<body>` so all floating sub-windows (**EQ Lab**, **Peak Finder**, **FOH Stem Mixer**, **Music Player**, **Audio Sources**, **Annotate**, **Find Similar**, **Quick Guide**) and the dotted `10 dB` tilt target curve (`--graph-target-text`) inherit the active palette automatically.
* Share links (`graphtool.js`, `eqPanel.js`) use compact params like `?s=Model_A,Model_B` and omit default target/slider/`500 Hz` values to keep URLs short, while preserving custom targets (`r=0`), preference sliders (`t`, `b`, `tr`, `e`), normalization (`n=200` or `n=60d`), seating spread (`sp=1`), and active EQ (`eq=...`). Older `?share=...` URLs still work.

---

### Browsing, Channels, Seatings & Reference Views
Stock Squiglink assumes a single L/R coupler pair per model. MIRElink replaces that with multi-seating channel controls, nested pad/glasses variant trees, and persistent custom reference views built for real-ear measurements.

#### Sidebar Navigation, Variant Trees & Inline Pinning
* Models with extra pad, glasses, or mode measurements show a chevron (`svg.tree-chevron`) that expands a nested variant list right under the main model.
* Clicking a model or variant switches to it solo (preserving pinned curves, closing unrelated trees, and clearing unpinned EQ curves since EQs belong to a specific headphone). Clicking `+` / `×` (or `Ctrl+Click`) adds or removes models from comparison and resets temporary channel/seating overrides when removed.
* Active models and variants have a pin toggle right beside `×` in the sidebar, synced two-way with the bottom control table. EQ curves stay in the Equalizer tab, graph, and bottom table so they never clutter the Models list.

#### Channel & Seating Controls (`phoneTable.js`)
* Each active headphone gets three independent channel pills (`Left`, `Right`, `L+R`), each with an eye toggle (`👁` / `⌣`), a clickable text label to flip `AVG` ↔ `ALL`, and a `▾` dropdown to pick a single seating (`L1`, `R2`, etc.).
* Channels aren't mutually exclusive. When `L+R` is on, separate `Left`/`Right` traces dim to 45% opacity, and hovering a pill isolates that channel at full opacity.
* Real seating numbers from filenames (`L3`, `R3`, etc.) are preserved, and missing channels stay visible as grayed-out disabled pills so rows don't shift around.
* **Auto-switching:** Solo models default to `Left` + `Right`, collapsing to `L + R AVG` when a shared EQ is turned on. With 2+ models plotted, unpinned non-overridden curves switch to `R (AVG)` (or match single-channel seatings like `R3` ↔ `R3` when comparing against a single-side measurement), returning to `L + R` once you drop back to one model. Any manual pill click overrides auto-switching until that model is removed.
* **Imbalance warning disabled:** `hasImbalance()` averages all Left seatings against all Right seatings, and the automatic `⚠️` imbalance badge is turned off. Small broadband L/R differences from ear anatomy and fit are normal on open-canal MIRE, so it's better to compare the plotted `Left` vs. `Right` curves directly or check `Δ L/R` with **Calculate**.

#### Reference Views, Tilt Anchor & Normalization
* Defaults to `10 dB downwards tilt` (`-1 dB/Oct`) with one-click switching to flat `Fc-Construct DF-HRTF`. On desktop, Reference View presets, custom views, curve color/offset/hide/pin controls, and a `+` button to expand `Preference Adjustments` (live Tilt, Bass, Treble, and Ear Gain sliders) are unified into a single bar below the graph; custom presets save in `localStorage` (`CUSTOM 1`, `CUSTOM 2`, ...), can be double-clicked to rename or deleted with `×`, and persist in shared URLs.
* **500 Hz tilt anchor & 0.1 dB Offset:** The `-1 dB/Octave` tilt uses `tilt * Math.log2(frequency / referenceFrequency)`. A completely symmetric ±5 dB split across 20 Hz to 20 kHz would pivot at the geometric mean ($\sqrt{20 \times 20,000} \approx 632.46\text{ Hz}$), but Reference Views anchor at **`500 Hz, 0 dB`** (`+4.64 dB` at 20 Hz, `-5.32 dB` at 20 kHz) and only move vertically if shifted with their own `OFFSET`. All `OFFSET` controls (headphone rows, target rows, and the desktop Reference View bar) step in **`0.1 dB`** increments.
* **Visible-curve normalization:** Headphones normalize using only the curves currently visible on screen (`─ R` in comparisons, `L + R` midpoint when solo, `AVG`, or selected seatings), crossing the active Reference View at `norm_fr` (default `500 Hz`) or loudness-matching in `dB` mode.
* **Smoothing detection:** Reads REW header comments on load. Standard `1/6 octave` files stay badge-free; anything else (`1/12 octave`, `None`, etc.) gets a small `⚠️` badge with a tooltip.

---

### Analysis Tools
Beyond basic visual comparison, MIRElink adds quantitative frequency-band tools and an acoustic FR matcher built specifically around open-canal MIRE behavior.

#### How "Find Similar" Works
The **Similar** button (next to **Spread**) compares whatever single curve you have on screen against every base headphone in the database and ranks the **Top 5** closest matches. It's built as its own standalone module (`findSimilar.js`, `find-similar.css`, and `data/fr_index.json`) without modifying the core graph engine.

1. **Resampling onto a shared 59-point grid:**
   * `update_phonebook.py` precomputes one balanced L+R arithmetic-average curve per base headphone (ignoring variants) onto a **59-point `1/6`-octave log-spaced grid from `20 Hz – 16 kHz`** and saves it to `data/fr_index.json` (mirrored to `/public/data/fr_index.json`).
   * When you click **Similar**, whatever single curve is plotted (a stock headphone, a Glasses/pad variant, a live EQ'd curve, an uploaded `.txt` file, or a Reference View / Custom Tilt) gets resampled onto that exact same 59-point grid on the fly.
2. **Perceptually weighted volume alignment:**
   * Before scoring, each candidate is level-aligned against your curve with a single volume offset that minimizes the perceptually weighted error across the core audible range (`~80 Hz – 6.5 kHz`). That way your graph normalization frequency or manual `OFFSET` never biases the rankings, and deep ear-gain scoops don't artificially tilt bass or treble.
3. **Splitting into perceptual sub-bands (`60 / 18 / 22` weights):**
   * **Mids & Presence (`250 Hz – 6 kHz`, `60%` weight):** Sub-weighted across Lower Mids (`250 Hz – 1 kHz`, `16%`), Upper Mids / Ear Gain (`1 – 4 kHz`, `44%`), Presence (`4 – 6 kHz`, `18%`), and `1/2`-octave midrange contour slope (`350 Hz – 5 kHz`, `22%`) so vocal-presence balance and tonal shelves carry proper weight.
   * **Bass (`20 Hz – 250 Hz`, `18%` weight):** Split into Mid-Bass (`70 – 250 Hz`, `80%`) and Sub-Bass (`20 – 70 Hz`, `20%`) so open-back sub-bass roll-off registers without overruling closer midrange matches.
   * **Treble (`6 kHz – 16 kHz`, `22%` weight):** Split into Mid-Treble (`6 – 11 kHz`, `82%`) and Upper Air (`11 – 16 kHz`, `18%`). Within each sub-band, the curve is decomposed into a `1/2`-octave broadband bright/dark trend plus a peakiness/roughness residual (`raw − broadband`) and moderated raw detail, catching both bright/dark shelves and peakiness without letting narrow MIRE ear-canal notch shifts hijack rankings.
4. **Combining the score & reading `%` vs. `±dB`:**
   * The three band errors are combined with **Weighted RMS**:
     $$\text{dev} = \sqrt{0.60 \cdot \text{Mids}^2 + 0.18 \cdot \text{Bass}^2 + 0.22 \cdot \text{Treble}^2}$$
     Squaring each band means small ~0.5–1 dB differences barely hurt a match, while a big error in any band pulls the overall score down noticeably.
   * That weighted dB deviation maps to a percentage via $100 \cdot e^{-\text{dev}/4.8}$ and displays alongside the unsigned **`±dB`** error for **Overall**, **Bass**, **Mids**, and **Treble**. As a rough rule of thumb:
     * **`±1.0 dB` $\approx$ `81%`** (very close overall tuning)
     * **`±2.0 dB` $\approx$ `66%`** (similar family, noticeable band differences)
     * **`±3.0 dB` $\approx$ `54%`** (loosely related / outlier)
5. **Eligibility & sidebar behavior:**
   * Enabled when 1 headphone (ignoring Reference Views) or 1 standalone EQ / Reference View / Custom Tilt is plotted; grayed out with a tooltip when 2+ models are on screen.
   * Always excludes the selected headphone's own model family (including its variants) so it doesn't recommend a pad or glasses variant of the same headphone.
   * Clicking any match card (or `+` / `×`, pin, or its variant arrow) stacks matches onto the graph side-by-side without closing the results panel.

#### Calculate Band Tool (`calculateBand.js`)
Click **`∫ calculate`** (or press `C`) to drag across any frequency range ($f_0 \rightarrow f_1$) on the graph. It calculates log-frequency-weighted absolute dB differences using whatever curves are currently visible: `Δ L/R` (when both channels are on), `Δ Models` (for two visible models), and `Δ avg vs. Ref` / `Δ vs. Ref` (up to 4 models). It's mutually exclusive with **Inspect**, centers its badge around `+10 dB` below the header, and resets whenever models are added or removed.

#### Inspect Crosshair & Seating Spread Envelope
* **Inspect (`I`):** Locks the cursor readout in a fixed top-to-bottom order (**Reference View**, then **R**, then **L**) so rows don't swap when curves cross, and clamps its `getBBox()` inside the plot margins so values don't clip at `20 Hz` or `20 kHz`.
* **Spread (`#spreadBtn`, hotkey `S`):** Draws a passive min–max variance band in `g.spread-layer` behind curves whenever multi-seating `AVG` or `ALL` views are active, staying synced across zoom, baseline mode, hover isolation, recoloring, 4K exports, and share URLs.

#### Graph Annotate (`annotate.js`)
Desktop-only (`> 1000px`) standalone markup tool (`annotate.js`, `annotate.css`, and local `rough.js`) for calling out peaks, dips, and frequency regions right inside MIRElink instead of exporting into PowerPoint or Photoshop first.
* **Two-layer SVG architecture:** Drawn artwork lives in `g.annotate-layer` inside `#fr-graph`'s `800 × 434` viewBox (mapped via `getScreenCTM().inverse()`), so every stroke exports vector-sharp through `export4k.js`. Interactive hit-capture, dashed selection boxes, and drag/resize handles live in a separate `g.annotate-ui-layer` that `export4k.js` strips automatically on Save (`E`) or Screenshot.
* **Tools & styling:** Opens a draggable floating pill bar directly under the graph title with **Freehand Pen** (default, smooth quadratic-spline paths), **Arrow** and **Oval/Circle** (rendered with **Rough.js** using fixed per-item seeds for an Excalidraw-style hand-drawn look without jittering on move), **Highlight Box** (subtle 7% translucent fill + solid outline), **Inline Text** (`Shantell Sans` font with corner-handle font resizing and double-click editing), and **Select / Move**. Defaults to red with 5 color swatches (including a theme-adaptive ink swatch) and 3 stroke/text sizes.
* **Persistence, Undo/Redo & Model Note:** Annotations stay in memory across headphone switches and remain visible after closing the toolbar until cleared. Undo/Redo (`Ctrl+Z` / `Ctrl+Y`) tracks only drawing, editing, moving, deleting, and clearing annotations (never tool switches or note toggles). Drawing your first item records the active headphone name so you can optionally toggle an `"Annotated for: <Model>"` corner stamp onto the graph (off by default, with a one-click **Update model** option if you switch headphones).

---

### Parametric EQ, EQ Lab, Live FFT, Music Player, Song Search, Tab Capture & FOH Stem Mixer
Stock Squiglink's equalizer is a basic table with simple track demo playback and AutoEQ. MIRElink turns it into an interactive stereo PEQ workspace with on-graph node editing, a floating **EQ Lab** (branching edit history & double-blind testing), **Peak Finder** (guided 3-point sine sweep), loudness-matched A/B switching, a real-time FFT, a full local music player, zero-file **Song Search** & **Browser Tab Audio Capture**, and an on-device AI stem mixer for practicing EQ on isolated instruments. All floating panels (**Tab Capture**, **Music Player**, **EQ Lab**, **Peak Finder**, **FOH Stem Mixer**) and toast notices default to opening right beside the left sidebar for clean visual flow.

#### Parametric EQ & Auto-Saving Presets (`eqPanel.js`, `equalizer.js`)
* Starts with 8 default bands (`60 Hz LSQ Q=0.71`, `200 / 500 / 1000 / 3000 / 6000 / 8000 Hz PK Q=1.0`, `10000 Hz HSQ Q=0.71`, `0.1 dB` gain steps) evaluated as `48 kHz` RBJ biquads, expandable up to `20` bands. AutoEQ is intentionally disabled because coupler-style auto-fitting doesn't fit open-canal MIRE data.
* Filter scopes, channel balance, bypass state, target model, overlay toggle, and plotted EQ curves share one session state. Saved profiles (`CUSTOM EQ 1`, `2`, ...) persist in `localStorage` and auto-save edits while selected; clicking **Reset** deselects the active preset first so your saved profile isn't overwritten.
* Maintains three additive filter banks (`L = (L+R) + Left`, `R = (L+R) + Right`) for both plotted curves and live playback, showing both **Export Peak `Pre-amp`** (worst-case peak headroom for Equalizer APO / Wavelet export) and live **`Auto-Gain`**.
* **Unified Loudness-Matched Bypass (`B`) & Multi-Rail Parallel Biquads:** Both normal Flat-vs-EQ Bypass and the Blind Tester share `Equalizer.calc_multi_gain_state()` (with `calc_pair_gain_state()` for 2-rail callers), evaluating 2 or 3 L/R EQ chains (including channel balance) against `48 kHz` **ITU-R BS.1770-4 K-weighting** on a 128-point log (`1/f` pink) grid with a volume-aware shared anti-clipping guard so no path clips or jumps in volume. Up to three parallel stereo biquad rails (`Bus A / B / C`) stay pre-wired and crossfade smoothly via Web Audio `setTargetAtTime` (`6–7 ms` time constant) with zero clicks.
* **On-graph EQ curve & nodes (`g.eq-handles-layer`):** Plots the active scope's EQ transfer curve centered on the graph reference (matching the active EQ curve's color, dimming when bypassed). Double-clicking the graph on the Equalizer tab starts EQ and drops the nearest default band (`1–8`) at the cursor; once active, double-clicking empty space adds a new band (`9+`), double-clicking a default node (`1–8`) resets it, and double-clicking an added node (`9+`) deletes it. Supports `Shift+Drag` for 4× fine control and scroll wheel over a node for `Q`.

#### EQ Lab: Branching History Tree & Blind Tester (`eq_lab/`)
Desktop-only (`> 1000px`) standalone floating window organized as native ES modules (`assets/js/tool_components/eq_lab/` + `assets/css/eq-lab.css`), launched beside **Music Player** at the top of the Equalizer tab. Inspired by [Fletcher](https://github.com/andrewsalinas09/Fletcher)'s branching edit history and blind listening lab workflows. Rather than duplicating EQ sliders, it acts as a two-way controller/observer wired to `eqPanel.js` through `window.mireEQBridge`, with a top-bar `ⓘ` popover summarizing the statistical and loudness-matching methodology.
* **Git-Style Branching History Tree (`historyStore.js`, `treeRenderer.js`, `diffView.js`):**
  * Runs silently in the background even while EQ Lab is closed, committing snapshots on gesture end (handle drag release, debounced typing/wheel, or discrete actions like Import/Reset/Sort) with rapid same-band coalescing to avoid tree spam.
  * Keeps an independent persistent tree per Saved Custom EQ Preset plus a Sandbox scratch tree (transferring cleanly onto the new preset on **Save EQ**), capped at `150` nodes per tree (oldest unpinned leaves auto-prune).
  * Renders a vertical Git-style lane graph with curved SVG branch connectors, active `HEAD` / `CMP` / `PIN` / fork badges, inline double-click renaming, `Ctrl+Z` / `Ctrl+Shift+Z` (`Ctrl+Y`) along the active branch, subtree pruning, and one-click promotion of any node into a standalone Saved Preset.
  * Clicking **Compare** on any node opens a filter-by-filter diff drawer (`+` / `−` / `~` across `L+R`, `L`, `R`, Balance, `Δ Pre-amp`, and `Δ Auto-Gain`), overlays an amber dashed ghost curve (`path.eq-compare-line`) on `#fr-graph`, and provides a one-click **Blind Test** button to send both nodes straight to the Blind Tester.
* **Double-Blind ABX & 2–3 EQ Preference Tester (`blindLabView.js`, `blindStats.js`):**
  * Compares any two states in **ABX Test** or **2–3 states (`A / B / C` via `+ Add Profile C`)** in **Blind Preference** (**Flat**, **Current EQ**, any **History Tree node**, or any **Saved Custom EQ Preset**) across pre-wired stereo biquad rails (`Bus A / B / C`) with automatic BS.1770-4 K-weighted volume matching and unified shared headroom.
  * **ABX Test** runs fully **double-blind**: on every trial, both which physical profile sits behind buttons `A`/`B` and which button mystery `X` matches are independently randomized using `crypto.getRandomValues`. **Blind Preference** randomly assigns `Option 1` / `Option 2` (or uniformly permutes `Option 1` / `2` / `3` in 3-way mode) every trial.
  * Calculates exact binomial `p`-values (one-tailed for ABX, two-tailed for 2-way Preference, Bonferroni-corrected exact upper-tail against $p_0 = 1/3$ for 3-way Preference) with either **Fixed** (`8–20` trials) or **Adaptive** stopping (Wald's SPRT, auto-stopping at `p < 0.05` across `6–25` trials). Results stay hidden until reveal, followed by unblinded `Listen A` / `B` (`/ C`) auditioning and one-click **Apply** for the winner.
  * **Anti-bias locking & shortcuts:** Freezes sidebar EQ controls and graph interaction (unblurred so you can still reference the curve) and forces the live FFT to **Pre-EQ input only** while trials run. Uses **`W` / `E` / `R`** (`W`/`E` for 2-way Preference; `W`/`E`/`R` for ABX and 3-way Preference) intercepted in the capture phase so Export (`E`) and Bypass (`B`) never misfire while `1–6` and `Space` stay free for the Stem Mixer and playback.
  * **Dynamic audio bar & A–B Repeat Zone:** Tracks whichever audio source is active (Demo, Uploaded Song, Music Player, or Stem Mixer) with Play/Pause, an interactive seek scrubber, and a **Repeat zone** toggle with draggable in/out brackets and `From`–`To` inputs (seconds or `m:ss`) to loop a specific passage during testing.

#### Peak Finder: Guided 3-Point Sine Sweep (`eq_by_ear/`)
Standalone responsive tool (`assets/js/tool_components/eq_by_ear/` + `assets/css/eq-by-ear.css`) that replaces the sidebar Tone Generator, launched from the **Peak Finder** button on the `Parametric Equalizer` header row. Inspired by **DMS**'s 3-point peak-hunting method and frequency tape ([eqbyear.com](https://eqbyear.com) / [DMS3tv/eqbyear](https://github.com/DMS3tv/eqbyear)).
* **Interactive SVG Frequency Tape & Safe Audio Routing (`sweepTape.js`, `toneEngine.js`):** Click or drag directly along the dynamic log-frequency ruler (with `-18 dBFS` headroom and smooth `15 ms` ramps) to start and sweep a sine tone through MIRElink's PEQ rails, K-weighted Auto-Gain, channel balance, and `#fft-canvas`. Includes `−` / `+` arrow-key step-size controls (`1–1000 Hz`), a dial-in **Auto-Sweep** (`0.08 – 0.80 oct/s`), **Free Tone** custom range mode, and a live vertical cursor + mark span on `#fr-graph` (stripped on 4K export).
* **3-Point Marking & Per-Ear Matching (`dsp.js`, `wizardState.js`):** Click `[W] Start` / `[E] Center` / `[R] End` (or use keyboard shortcuts `W` / `E` / `R`, `←`/`→` nudge, `Space` Play/Stop—yielding to EQ Lab during active blind tests) to compute `Q = fc / |end - start|` (clamped `0.3 – 10.0`) and immediately preview a `±6.0 dB` Peak/Dip filter to dial back smooth. Selecting `L` or `R` pans the tone to that ear and writes directly into MIRElink's additive `Left` or `Right` EQ bank.
* **Desktop Window + Mobile "Exhibition Mini" (`desktopView.js`, `mobileView.js`):** Renders as a draggable floating window on desktop (`> 1000px`) and a compact one-handed bottom drawer on mobile (`≤ 1000px`) for quick headphone testing at audio shows, inheriting all 7 built-in themes.

#### Real-Time `16384`-Point `1/12`-Octave FFT (`#fft-canvas`)
Routes Pink Noise, Scarlet Fire, uploaded songs, the `20 Hz – 20 kHz` Peak Finder sine sweep, and the Music Player through independent L/R `BiquadFilterNode` chains and an attenuation-only balance stage. Dual `16384`-point `AnalyserNode` taps sample **Pre-EQ** and **Post-EQ** before the master volume slider (`70%` default) so meter height doesn't change with listening volume. Fractional-bin linear power is summed across `120` log-spaced `1/12`-octave bands (`20 Hz – 20 kHz`) with sub-bin low-frequency interpolation so pink noise plots flat, with selectable **Bars** / **Wave**, **Post-EQ** / **Pre-EQ**, **Slow** / **Fast** ballistics (`0.89`/`0.74`, `8`/`14 dB/s`), and `1000 ms` **Peak Hold**.

#### Floating Music Player (`musicPlayer.js`)
Desktop-only (`> 1000px`) floating player (full library view + collapsed mini bar) routed through `window.mireAudioBridge` straight into MIRElink's EQ, Auto-Gain, channel balance, and FFT.
* Saves track metadata and Chromium File System Access handles in IndexedDB without copying audio files into browser storage. On Chromium browsers, clicking **Reconnect** restores read access across restarts; on other browsers (like Firefox), tracks stay loaded for the current session.
* Parses `ID3v1/ID3v2`, `FLAC` Vorbis comments, `OGG/Opus`, `MP4/M4A`, `WAV`, and `AIFF` headers directly in the browser for search, playlists, and resizable/reorderable columns.
* Cover art is never pre-cached across the track list; it's read only for the currently playing track and its `ObjectURL` is revoked immediately when switching or stopping.

#### Song Search & Browser Tab Audio Capture (`audio_sources/`)
Standalone ES-module audio onboarding suite (`assets/js/tool_components/audio_sources/` + `assets/css/audio-sources.css`) launched right below the EQ Demo transport controls (and mirrored in the Music Player header) so users can audition familiar music through MIRElink's EQ, FFT, EQ Lab, and Stem Mixer without needing local audio files.
* **Song Search (`previewSearch.js`):** Queries Apple's public iTunes Search API (`256 kbps AAC` 30-second previews, 100% client-side CORS, works on desktop & mobile across all browsers). Selecting a track loads it straight into the native **EQ Demo** dropdown and transport (Play/Pause, scrubber, Master Volume, `Stems`, and EQ Lab A–B Repeat / ABX) with zero duplicate playhead. Includes an inline `ⓘ` popover explaining the iTunes RAM-only source.
* **Browser Tab Audio Capture (`tabCapture.js`, `captureWorklet.js`, `wavEncoder.js`, `flacWorker.js`):** Desktop Chromium feature (shows an anchored notice on non-Chromium browsers) that routes live 48 kHz stereo audio from **any** browser tab (YouTube, Spotify Web, Tidal, Instagram, Twitch, etc.) through `window.mireAudioBridge` with browser voice-processing disabled (`echoCancellation`, `noiseSuppression`, `autoGainControl: false`), `suppressLocalAudioPlayback: true` (zero echo), `surfaceSwitching: "include"` (1-click Chrome *"Share this tab instead"* hopping), and an explicit `displaySurface === "browser"` guard rejecting Window/Screen capture.
* **Floating Tab Capture Deck & Lossless Auto-Record (`WAV → FLAC` in RAM):** Clicking **Capture Tab** launches the tab picker immediately and opens a draggable floating window (with minimize-to-mini-bar). **Auto-Record on sound** is enabled by default — capturing 1:1 16-bit stereo PCM via an off-main-thread `AudioWorklet` whenever audio rises above `-55 dBFS` and auto-stopping after 3 seconds of silence (with automatic dead-air trimming and a 25-minute single-clip guard). Clips play instantaneously as 16-bit WAV while a background Web Worker (`libflac.js`) compresses them to lossless 16-bit FLAC (~50% smaller). Each clip row supports unified inline waveform scrubbing, **`✂` waveform trim handles**, **double-click rename**, **Pin** protection against eviction, and a **300 MB** session-RAM cap with oldest-first eviction of unpinned clips.
* **RAM-only Stem Mixer guardrail:** Sending a 30s Song Search preview or Tab Capture clip to the FOH Stem Mixer supports full AI separation and live mixing while disabling `.zip` stem export (local uploaded files remain required for `.zip` downloads).

#### FOH Stem Mixer (`stem_mixer/`)
Desktop-only (`> 1000px`) standalone floating console organized as native ES modules (`assets/js/tool_components/stem_mixer/` + `assets/css/stem-mixer.css`). Launched from the **Stems** button beside EQ Demo or inside the Music Player header (or via direct file drop), it bridges the active track and routes its summed master bus through `window.mireAudioBridge` so isolated instruments flow live into MIRElink's PEQ, Auto-Gain, channel balance, and real-time FFT.
* **Loop picker & chorus detection (`waveformPicker.js`, `constants.js`):** Lazy-loads `wavesurfer.js` + Regions (with an automatic native Canvas fallback) to drag/resize a **30-second practice loop** or select the full track. An RMS loudness scan auto-places the 30-second window on the loudest section of the song, and `Space` previews the loop directly through the master bridge before splitting.
* **On-device AI separation (`aiWorker.js`, `separator.js`, `modelCache.js`):** Resamples the selected clip to `44.1 kHz` stereo and runs **Demucs v4** inside a background Web Worker via `onnxruntime-web` (WebGPU hardware acceleration with automatic single-threaded WASM fallback on static hosts like GitHub Pages):
  * **4 Stems (`htdemucs`, ~172 MB):** *Vocals, Drums, Bass, Other* (via `demucs-web` + `timcsy/demucs-web-onnx`).
  * **6 Stems (`htdemucs_6s`, ~258 MB):** Adds dedicated *Guitar* and *Piano* strips (via `kramp/htdemucs-6s-webgpu-onnx` with 7.8 s overlap-add crossfading).
  * Models download on demand from Hugging Face and stay cached in the browser's **Cache API** (`mirelink-stem-ai-models-v1`), with a one-click **Clear Cached Models** button inside the `ⓘ` info popover.
* **FOH console, session switching & stem export (`audioBus.js`, `consoleView.js`, `stemExporter.js`):** Sample-locked multi-track playback with vertical faders (`-∞` to `+6.0 dB`, `0.0 dB` unity at 75% throw, double-click to reset), 12-segment live LED meters, `5 ms` loop-seam edge micro-fades, and `4 ms` click-free gain ramps. Keeps up to **5 recent splits** cached in session memory with a one-click switcher in both Setup and Console views so you can swap songs without re-splitting, and includes a **Download ▾** menu to export all 4 or 6 stems in a single `.zip` as **16-bit WAV** or **lossless FLAC** (lazy-loaded `libflac.js`). Keyboard shortcuts while the console is open: `1–4` / `1–6` quick-press cycles **Solo → Mute → Normal** (a delayed press cleanly returns to Normal), `Space` toggles Play/Pause, and quick double-tap `Space` clears all Solos/Mutes without interrupting playback.

---

### Data Pipeline, Quick Guide & Dev Setup
Instead of probing filenames over HTTP at runtime like stock Squiglink, MIRElink builds a static file inventory and FR index ahead of time and pre-loads measurements in the background.

#### Phonebook Sync, File Inventory & Background Pre-loading
* `phone_book.json` stays the hand-curated source of truth for ordering, brand grouping, and naming.
* `update_phonebook.py` scans `/data/` for raw `.txt` files, merges new measurement prefixes into `phone_book.json` without overwriting manual edits, nests parenthesized modes (`(ANC 100)`, `(Bass)`, etc.) and `G` / `Glasses` tags in either order (putting `(Mode)` ahead of `(Mode) Glasses`), generates `file_inventory.json` (so the browser never guesses filenames or triggers 404s), builds `data/fr_index.json` for **Similar**, and mirrors updated files to `/public/`.
* At runtime (`graphtool.js`), two in-memory caches (`rawFileCache` and `parsedResultCache`) make switching back to a model instant. Two seconds after load, `requestIdleCallback` starts sequentially pre-loading the rest of the library in the background; clicking a model mid-prefetch joins the existing `Promise` (`inFlightLoads`) instead of fetching it twice.

#### Quick Guide & Keyboard Shortcuts (`guidedTour.js`, `guided-tour.css`)
Implemented as a self-contained overlay layer with all copy (the first-visit prompt, 7-step walkthrough, top-right `Guide` toggle, hover tooltips, global shortcuts `I`, `C`, `S`, `L`, `B`, `E`, `Space`, `?`, `Esc`, and sidebar `ⓘ` popovers `#eq-info-popover` / `#upload-info-popover`) kept in a single `GUIDE_CONFIG` block at the top of `guidedTour.js`.

#### Dev Sandbox Asset Mirroring (`vite.config.ts`)
In the preview environment, `/public/` acts as the static serving root. A Vite plugin (`autoSyncAssetsPlugin` in `vite.config.ts`) automatically mirrors `/assets/` into `/public/assets/` (plus `README.md`) on startup, build, and requests so all edits stay in `/assets/`.

---

### Browser Storage & Local Persistence
MIRElink runs 100% client-side with no user accounts or server uploads. All persistence stays inside your browser, bounded to fixed caps so storage doesn't bloat over time. Note that a **hard refresh (`Ctrl + Shift + R`)** only reloads page code/CSS—it does *not* wipe `localStorage`, `IndexedDB`, or the `Cache API` (clearing **"Site data"** in browser settings resets them).

| Storage Layer | Key / Store Name | What It Saves | Typical Footprint | Persists Across Reload? |
| :--- | :--- | :--- | :--- | :---: |
| **`localStorage`** | `theme-pref` | Selected theme (Dark Mode default; 7 themes total) | < 1 KB | Yes |
| **`localStorage`** | `mirelink_custom_views_v1` | Saved Custom Reference Views (`CUSTOM 1`, `2`, ...) & tilt sliders | < 10 KB | Yes |
| **`localStorage`** | `mirelink_saved_eq_v1` | Saved Parametric EQ presets (`CUSTOM EQ 1`, `2`, ...) | < 20 KB | Yes |
| **`localStorage`** | `mirelink_eq_history_v1` | Per-preset & Sandbox branching EQ History Trees (capped at 150 nodes/tree) | < 100 KB | Yes |
| **`localStorage`** | `mirelink_eq_lab_window_v1` | EQ Lab floating window geometry & active tab | < 1 KB | Yes |
| **`localStorage`** | `mirelink_eq_by_ear_window_v1` | Peak Finder desktop floating window geometry | < 1 KB | Yes |
| **`localStorage`** | `mirelink_music_player_state_v1` | Music Player window geometry, columns, sort, shuffle/repeat | < 5 KB | Yes |
| **`localStorage`** | `mirelink_stem_mixer_state_v1` | FOH Stem Mixer window geometry, 4/6-stem mode, loop preference | < 2 KB | Yes |
| **`localStorage`** | `mirelink_tab_capture_window_v1` | Floating Tab Capture window position | < 1 KB | Yes |
| **`localStorage`** | `userConfig*`, `guidedTour` keys | Graph normalization/view prefs & Quick Guide dismissal state | < 5 KB | Yes |
| **`IndexedDB`** | `mirelink_music_library_v1` | Music Player track metadata, playlists & Chromium folder handles (*never copies audio files*) | ~1–5 MB | Yes |
| **`Cache API`** | `mirelink-stem-ai-models-v1` | Downloaded Demucs v4 `.onnx` weights (only if used; hard-capped at 2 files max; clearable in Stem Mixer `ⓘ`) | 0 MB unused · 172 MB (4s) · 430 MB max (4s+6s) | Yes |
| **Tab RAM** | In-memory caches (`rawFileCache`, `parsedResultCache`, `stemResultCache`, captured FLAC clips, uploaded FR/audio, annotations) | Measurement `.txt` prefetch cache, active uploaded curves/songs, Tab Capture clips (300 MB cap), last 5 separated stem splits, and active graph annotations | Session-only *(0 B on disk)* | No (clears on refresh/close) |

---

## 4. REW Export & File Naming Reminder

### Exporting REW Measurements
1. Take measurements in REW (typically 3 seatings per ear: `L1..L3` and `R1..R3`).
2. Apply **1/6-octave acoustic smoothing**.
3. Apply Left and Right **DF-HRTF compensation**.
4. Export as text (`.txt`, tab/space separated): **File $\rightarrow$ Export $\rightarrow$ Export measurement as text**.

### Filename Standard
Format: `[Brand] [Model] [Glass or Variant] [Channel][Seating].txt`

* Clean Seal: `Sony MDR-MV1 L1.txt`
* Eyeglasses Seal: `Sony MDR-MV1 G L1.txt`
* Multi-Word Brand: `Audio Technica ATH R50x L1.txt`
* Mode / Pad Variant Tag: `Loewe Leo (ANC 100) R3.txt` (both `Model G (Mode)` and `Model (Mode) G` are supported)

Upload `.txt` files directly into **`/data/`** on GitHub to update the phonebook automatically.