// Constants and presets for Peak Finder.

export const WINDOW_STORAGE_KEY = "mirelink_eq_by_ear_window_v1";

export const MIN_FREQ = 20;
export const MAX_FREQ = 20000;

export const MIN_Q = 0.3;
export const AUTO_MAX_Q = 6.0;    // Cap auto-computed Q so new notches aren't too razor-thin to hear
export const MANUAL_MAX_Q = 10.0; // Manual Width (Q) slider can still go up to 10.0

// Default to -6.0 dB so peaks are immediately obvious when sweeping back across the span.
export const INITIAL_BAND_GAIN = -6.0;

// -18 dBFS sine headroom prevents harsh ear-blasts when toggling Play at an exhibition.
export const SINE_HEADROOM_GAIN = Math.pow(10, -18 / 20); // ~0.1259

// Discrete Hz steps for Left/Right arrow keys (and mobile +/- buttons)
export const FREQ_STEP_SIZES = [10, 25, 50, 100, 250];

export const RANGE_PRESETS = [
    { id: "treble", label: "Treble", shortLabel: "4–20k",   from: 4000, to: 20000, defaultFreq: 8000, defaultStep: 100 },
    { id: "mids",   label: "Mids",   shortLabel: "250–4k",  from: 250,  to: 4000,  defaultFreq: 1000, defaultStep: 25 },
    { id: "bass",   label: "Bass",   shortLabel: "20–250",  from: 20,   to: 250,   defaultFreq: 60,   defaultStep: 10 },
    { id: "full",   label: "Full",   shortLabel: "Full",    from: 20,   to: 20000, defaultFreq: 1000, defaultStep: 50 }
];

export const DEFAULT_SWEEP_SPEED = 0.25; // octaves per second
export const MIN_SWEEP_SPEED = 0.08;
export const MAX_SWEEP_SPEED = 0.80;
