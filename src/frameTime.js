// frameTime.js
// Frame timing helpers so per-frame tuning values behave the same at any refresh rate.
//
// Many values in the game were tuned assuming 60 frames per second (for example
// "multiply velocity by 0.99 each frame"). On a 120Hz screen that ran twice as often,
// and at 30fps half as often. These helpers convert such values to elapsed time.

const BASELINE_FRAME_MS = 1000 / 60;
const MAX_FRAME_MS = 100; // Ignore long stalls (tab switches, GC pauses) so things don't jump

let frameScale = 1;
let frameSeconds = BASELINE_FRAME_MS / 1000;

/**
 * Record the elapsed time of the current frame. Call once at the start of the scene update.
 * @param {number} deltaMs - Milliseconds since the previous frame (Phaser's update delta)
 */
export function setFrameDelta(deltaMs) {
    const clamped = Math.min(Math.max(deltaMs || 0, 0), MAX_FRAME_MS);
    frameScale = clamped / BASELINE_FRAME_MS;
    frameSeconds = clamped / 1000;
}

/**
 * Elapsed time of the current frame in seconds, with long stalls clamped like getFrameScale.
 * @returns {number}
 */
export function getFrameSeconds() {
    return frameSeconds;
}

/**
 * How many 60fps frames the current frame represents (1 at 60fps, 0.5 at 120Hz, 2 at 30fps).
 * Multiply per-frame distances or speeds by this.
 * @returns {number}
 */
export function getFrameScale() {
    return frameScale;
}

/**
 * Convert a per-frame multiplier tuned at 60fps (such as a decay of 0.94) to the current frame.
 * @param {number} perFrameFactor - Multiplier that was applied once per 60fps frame
 * @returns {number}
 */
export function scaleFactor(perFrameFactor) {
    return Math.pow(perFrameFactor, frameScale);
}

/**
 * Convert a per-frame lerp amount tuned at 60fps (such as 0.08) to the current frame.
 * @param {number} perFrameLerp - Fraction of the remaining distance covered per 60fps frame
 * @returns {number}
 */
export function scaleLerp(perFrameLerp) {
    return 1 - Math.pow(1 - perFrameLerp, frameScale);
}
