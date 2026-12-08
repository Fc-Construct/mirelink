// Standalone FOH Stem Mixer DOM shell template and element references.

import { SVG } from "./constants.js";

export function buildStemMixerMarkup() {
    return `
        <div class="sm-resize-handle sm-resize-n" data-dir="n"></div>
        <div class="sm-resize-handle sm-resize-s" data-dir="s"></div>
        <div class="sm-resize-handle sm-resize-e" data-dir="e"></div>
        <div class="sm-resize-handle sm-resize-w" data-dir="w"></div>
        <div class="sm-resize-handle sm-resize-ne" data-dir="ne"></div>
        <div class="sm-resize-handle sm-resize-nw" data-dir="nw"></div>
        <div class="sm-resize-handle sm-resize-se" data-dir="se"></div>
        <div class="sm-resize-handle sm-resize-sw" data-dir="sw"></div>
        <div class="sm-resize-corner-grip" aria-hidden="true"></div>

        <div class="sm-frame">
            <!-- Expanded Header -->
            <div class="sm-header sm-expanded-only">
                <div class="sm-title-group">
                    <span class="sm-title-icon">${SVG.sliders}</span>
                    <span class="sm-title-text">FOH Stem Mixer</span>
                </div>
                <div class="sm-header-actions">
                    <button type="button" class="sm-icon-btn sm-info-btn" aria-expanded="false" title="About FOH Stem Mixer">ⓘ</button>
                    <button type="button" class="sm-icon-btn sm-minimize-btn" title="Minimize console">${SVG.minimize}</button>
                    <button type="button" class="sm-icon-btn sm-close-btn" title="Close FOH Stem Mixer">${SVG.close}</button>

                    <div class="sm-popover sm-info-popover hidden" role="tooltip">
                        <p><strong>Local Processing:</strong> Uses Demucs v4 (HTDemucs) directly on your device. Chrome/Edge/Brave use fast WebGPU acceleration; Firefox runs safely on CPU (WASM), which is slower. Your audio files stay on your computer and are never uploaded.</p>
                        <p><strong>EQ Practice:</strong> Output runs straight into MIRElink's Parametric EQ and live FFT graph, so soloing an instrument shows its frequency response while you adjust EQ.</p>
                        <p><strong>Model Cache:</strong> 4-Stem (~172 MB) and 6-Stem (~258 MB) models download once and stay cached in your browser.</p>
                        <div class="sm-popover-footer">
                            <span class="sm-popover-cache-text">No models cached</span>
                            <button type="button" class="sm-btn sm-clear-cache-btn" disabled>Clear Cached Models</button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Expanded Body -->
            <div class="sm-body sm-expanded-only">
                <!-- VIEW 1: Setup & Clip Selector -->
                <div class="sm-view sm-setup-view">
                    <div class="sm-source-bar">
                        <div class="sm-source-meta">
                            <span class="sm-source-badge">No Track</span>
                            <span class="sm-source-title">Drop an audio file or load from MIRElink</span>
                        </div>
                        <div class="sm-source-actions">
                            <button type="button" class="sm-btn sm-load-file-btn" title="Choose a local audio file">+ Audio File</button>
                            <button type="button" class="sm-btn sm-grab-eq-btn hidden" title="Pull uploaded song from EQ Demo">From EQ Demo</button>
                        </div>
                    </div>

                    <div class="sm-recent-bar hidden">
                        <span class="sm-recent-label">Session splits:</span>
                        <div class="sm-recent-chips"></div>
                    </div>

                    <div class="sm-wave-card">
                        <div class="sm-wave-head">
                            <span class="sm-wave-label">1. Practice Loop</span>
                            <div class="sm-clip-pills">
                                <button type="button" class="sm-clip-pill sm-pill-loop is-active">30s Loop</button>
                                <button type="button" class="sm-clip-pill sm-pill-full">Full Track</button>
                            </div>
                        </div>

                        <div class="sm-wave-stage">
                            <div class="sm-wave-empty">
                                <strong>Drop an audio file here or click to browse</strong>
                                <span>You can also send a song straight from Music Player or EQ Demo</span>
                            </div>
                            <div class="sm-wavesurfer-host hidden"></div>
                            <canvas class="sm-fallback-canvas hidden"></canvas>
                        </div>

                        <div class="sm-wave-foot">
                            <span class="sm-wave-range-info">Load a track to pick your 30-second practice loop</span>
                            <div class="sm-wave-tools">
                                <button type="button" class="sm-btn sm-suggest-btn" disabled title="Auto-find the loudest, busiest 30 seconds">${SVG.sparkles}<span>Auto-Suggest 30s</span></button>
                                <button type="button" class="sm-btn sm-preview-btn" disabled title="Audition selected loop (Space)">${SVG.play}<span>Preview Loop</span></button>
                            </div>
                        </div>
                    </div>

                    <div class="sm-section-card">
                        <div class="sm-wave-label" style="margin-bottom:8px;">2. Stem Split</div>
                        <div class="sm-mode-grid">
                            <button type="button" class="sm-mode-card sm-mode-4 is-selected">
                                <div class="sm-mode-card-head">
                                    <span class="sm-mode-card-title">4 Stems</span>
                                    <span class="sm-mode-tag">Default</span>
                                </div>
                                <div class="sm-mode-stems">Vocals · Drums · Bass · Other</div>
                                <div class="sm-mode-note">Cleaner separation, faster.</div>
                            </button>
                            <button type="button" class="sm-mode-card sm-mode-6">
                                <div class="sm-mode-card-head">
                                    <span class="sm-mode-card-title">6 Stems</span>
                                    <span class="sm-mode-tag">Extended</span>
                                </div>
                                <div class="sm-mode-stems">Vocals · Drums · Bass · Guitar · Piano · Other</div>
                                <div class="sm-mode-note">Splits out guitar &amp; piano (may have slight bleed).</div>
                            </button>
                        </div>
                        <div class="sm-disclaimer">
                            Processed locally on your computer. First run downloads the model once (~170–260 MB) and takes ~15–60s depending on clip length.
                        </div>
                    </div>

                    <div class="sm-progress-box hidden">
                        <div class="sm-progress-row">
                            <span class="sm-progress-label">Preparing...</span>
                            <span class="sm-progress-pct">0%</span>
                        </div>
                        <div class="sm-progress-track">
                            <div class="sm-progress-fill"></div>
                        </div>
                        <div style="display:flex;justify-content:flex-end;">
                            <button type="button" class="sm-btn sm-cancel-sep-btn">Cancel</button>
                        </div>
                    </div>

                    <div class="sm-setup-actions">
                        <span class="sm-cache-hint"></span>
                        <div class="sm-setup-cta-group">
                            <button type="button" class="sm-btn sm-open-cached-btn hidden" title="Reopen cached stems for this song without re-splitting">Open Cached</button>
                            <div class="sm-split-btn-wrap">
                                <div class="sm-split-btn-group">
                                    <button type="button" class="sm-btn sm-btn-primary sm-separate-btn" disabled>Split Stems</button>
                                    <button type="button" class="sm-btn sm-btn-primary sm-device-toggle-btn" aria-expanded="false" aria-label="Choose processing device" title="Choose processing device (GPU / iGPU / CPU)">▾</button>
                                </div>
                                <div class="sm-device-menu hidden" role="menu">
                                    <button type="button" class="sm-device-opt" data-device="gpu" role="menuitem">
                                        <span class="sm-device-opt-head"><strong>GPU</strong><span class="sm-device-check">✓</span></span>
                                        <span class="sm-device-opt-sub">Dedicated / high performance</span>
                                        <span class="sm-device-opt-note">Laptops: may need High Performance GPU set for Chromium in Windows Graphics settings</span>
                                    </button>
                                    <button type="button" class="sm-device-opt" data-device="igpu" role="menuitem">
                                        <span class="sm-device-opt-head"><strong>iGPU</strong><span class="sm-device-check">✓</span></span>
                                        <span class="sm-device-opt-sub">Integrated / lower power</span>
                                    </button>
                                    <button type="button" class="sm-device-opt" data-device="cpu" role="menuitem">
                                        <span class="sm-device-opt-head"><strong>CPU</strong><span class="sm-device-check">✓</span></span>
                                        <span class="sm-device-opt-sub">WebAssembly (slower, most compatible)</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- VIEW 2: FOH Mixing Console -->
                <div class="sm-view sm-console-view hidden">
                    <div class="sm-console-top">
                        <div class="sm-console-track">
                            <div class="sm-console-track-row">
                                <span class="sm-console-track-name">No Track</span>
                                <select class="sm-session-select hidden" aria-label="Switch cached stem split" title="Switch between cached stem splits from this session"></select>
                            </div>
                            <span class="sm-console-track-sub">00:00 – 00:30</span>
                        </div>
                        <div class="sm-console-top-btns">
                            <div class="sm-download-wrap">
                                <button type="button" class="sm-btn sm-download-btn" aria-expanded="false" title="Download all separated stems as a ZIP">Download ▾</button>
                                <div class="sm-download-menu hidden" role="menu">
                                    <button type="button" class="sm-download-opt" data-format="wav" role="menuitem">
                                        <strong>WAV (.zip)</strong>
                                        <span>16-bit stereo PCM</span>
                                    </button>
                                    <button type="button" class="sm-download-opt" data-format="flac" role="menuitem">
                                        <strong>FLAC (.zip)</strong>
                                        <span>Lossless, smaller file</span>
                                    </button>
                                </div>
                            </div>
                            <button type="button" class="sm-btn sm-reset-mix-btn" title="Reset all faders to 0.0 dB and clear Solo/Mute">Reset Mix</button>
                            <button type="button" class="sm-btn sm-back-setup-btn" title="Change loop range, track, or 4/6-stem mode">← Clip / Mode</button>
                        </div>
                    </div>

                    <div class="sm-transport-bar">
                        <button type="button" class="sm-play-main sm-console-play-btn" title="Play / Pause">${SVG.play}</button>
                        <button type="button" class="sm-icon-btn sm-console-loop-btn is-active" title="Looping ON">${SVG.loop}</button>
                        <span class="sm-time-text sm-console-elapsed">00:00</span>
                        <input type="range" class="sm-range sm-seek-slider sm-console-seek" min="0" max="100" step="0.1" value="0" aria-label="Seek clip" />
                        <span class="sm-time-text sm-console-total">00:30</span>
                    </div>

                    <div class="sm-rack"></div>
                    <div class="sm-shortcut-hint">
                        <span><kbd class="sm-key-range">1–4</kbd> Quick-press: <strong>Solo → Mute → Normal</strong></span>
                        <span class="sm-shortcut-sep" aria-hidden="true">|</span>
                        <span><kbd>Space</kbd> Play / Pause</span>
                        <span class="sm-shortcut-sep" aria-hidden="true">|</span>
                        <span><kbd>Space ×2</kbd> Clear all</span>
                    </div>
                </div>
            </div>

            <!-- Master Bus Footer -->
            <div class="sm-master-footer sm-expanded-only">
                <div class="sm-bridge-status">
                    <span class="sm-bridge-dot"></span>
                    <span class="sm-bridge-status-text">Ready → MIRElink PEQ &amp; FFT</span>
                </div>
                <div class="sm-master-vol">
                    <button type="button" class="sm-icon-btn sm-master-vol-btn" title="Master Mute / Unmute">${SVG.volume}</button>
                    <input type="range" class="sm-range sm-master-vol-slider" min="0" max="100" step="0.5" value="70" aria-label="Master Volume" />
                    <span class="sm-master-vol-pct">70%</span>
                </div>
            </div>

            <!-- Minimized Bar -->
            <div class="sm-mini-bar sm-minimized-only">
                <div class="sm-mini-info">
                    <span class="sm-title-icon">${SVG.sliders}</span>
                    <span class="sm-mini-title">FOH Stem Mixer</span>
                    <span class="sm-mini-tag">Setup</span>
                </div>
                <div class="sm-mini-controls">
                    <button type="button" class="sm-icon-btn sm-mini-play-btn" title="Play / Pause" disabled>${SVG.play}</button>
                    <button type="button" class="sm-icon-btn sm-expand-btn" title="Expand FOH Stem Mixer">${SVG.expand}</button>
                    <button type="button" class="sm-icon-btn sm-mini-close-btn" title="Close FOH Stem Mixer">${SVG.close}</button>
                </div>
            </div>

            <div class="sm-drop-overlay hidden">Drop audio file to load in FOH Stem Mixer</div>
        </div>

        <input type="file" class="sm-file-input" accept="audio/*" style="display:none" />
    `;
}

export function queryStemMixerDom(rootEl) {
    const q = (sel) => rootEl.querySelector(sel);
    return {
        header: q(".sm-header"),
        miniBar: q(".sm-mini-bar"),
        infoBtn: q(".sm-info-btn"),
        infoPopover: q(".sm-info-popover"),
        popoverCacheText: q(".sm-popover-cache-text"),
        clearCacheBtn: q(".sm-clear-cache-btn"),
        minimizeBtn: q(".sm-minimize-btn"),
        expandBtn: q(".sm-expand-btn"),
        closeBtn: q(".sm-close-btn"),
        miniCloseBtn: q(".sm-mini-close-btn"),
        dropOverlay: q(".sm-drop-overlay"),
        fileInput: q(".sm-file-input"),
        setupView: q(".sm-setup-view"),
        consoleView: q(".sm-console-view"),
        sourceBadge: q(".sm-source-badge"),
        sourceTitle: q(".sm-source-title"),
        loadFileBtn: q(".sm-load-file-btn"),
        grabEqBtn: q(".sm-grab-eq-btn"),
        recentBar: q(".sm-recent-bar"),
        recentChips: q(".sm-recent-chips"),
        clipPillLoop: q(".sm-pill-loop"),
        clipPillFull: q(".sm-pill-full"),
        waveEmpty: q(".sm-wave-empty"),
        wsHost: q(".sm-wavesurfer-host"),
        fallbackCanvas: q(".sm-fallback-canvas"),
        waveRangeInfo: q(".sm-wave-range-info"),
        suggestBtn: q(".sm-suggest-btn"),
        previewBtn: q(".sm-preview-btn"),
        modeCard4: q(".sm-mode-4"),
        modeCard6: q(".sm-mode-6"),
        progressBox: q(".sm-progress-box"),
        progressLabel: q(".sm-progress-label"),
        progressPct: q(".sm-progress-pct"),
        progressFill: q(".sm-progress-fill"),
        cancelSepBtn: q(".sm-cancel-sep-btn"),
        cacheHint: q(".sm-cache-hint"),
        openCachedBtn: q(".sm-open-cached-btn"),
        separateBtn: q(".sm-separate-btn"),
        deviceToggleBtn: q(".sm-device-toggle-btn"),
        deviceMenu: q(".sm-device-menu"),
        consoleTrackName: q(".sm-console-track-name"),
        sessionSelect: q(".sm-session-select"),
        consoleTrackSub: q(".sm-console-track-sub"),
        downloadBtn: q(".sm-download-btn"),
        downloadMenu: q(".sm-download-menu"),
        resetMixBtn: q(".sm-reset-mix-btn"),
        backSetupBtn: q(".sm-back-setup-btn"),
        consolePlayBtn: q(".sm-console-play-btn"),
        consoleLoopBtn: q(".sm-console-loop-btn"),
        consoleElapsedTime: q(".sm-console-elapsed"),
        consoleTotalTime: q(".sm-console-total"),
        consoleSeek: q(".sm-console-seek"),
        rack: q(".sm-rack"),
        shortcutKeyRange: q(".sm-key-range"),
        bridgeStatus: q(".sm-bridge-status"),
        bridgeStatusText: q(".sm-bridge-status-text"),
        masterVolBtn: q(".sm-master-vol-btn"),
        masterVolSlider: q(".sm-master-vol-slider"),
        masterVolPct: q(".sm-master-vol-pct"),
        miniTitle: q(".sm-mini-title"),
        miniTag: q(".sm-mini-tag"),
        miniPlayBtn: q(".sm-mini-play-btn")
    };
}
