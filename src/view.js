// view.js
// How much of the world each screen shows, and where the panels go around it. The full height of the
// world always fits, so a phone held sideways zooms out. See docs/features/Zoom.md. No Phaser or
// browser code, so it can be tested.

import { WORLD_HEIGHT } from './constants.js';

/** How far the camera zooms out in the middle of a flight, unless fitting the world's height needs more. */
const REPLAY_ZOOM = 0.6;

/** Space beside the action panel's edges, in pixels, when the panels are at the sides. */
export const SIDE_MARGIN = 10;

/** Size of the action panel when the panels are at the sides, in pixels. */
export const SIDE_ACTION_PANEL = { width: 192, height: 112 };

/**
 * The zoom that fits the full height of the world on a screen, but never closer than 1.
 * @param {number} screenHeight
 * @returns {number}
 */
export function fittedZoom(screenHeight) {
    return Math.min(1, screenHeight / WORLD_HEIGHT);
}

/**
 * The zoom for looking over the landscape: the middle of a flight, and the opening sweep.
 * @param {number} screenHeight
 * @returns {number}
 */
export function farZoom(screenHeight) {
    return Math.min(REPLAY_ZOOM, fittedZoom(screenHeight));
}

/**
 * The zoom for the replay's big moments, such as winning a balloon. It moves in part of the way on a
 * short screen, as at 1x the ground could be out of sight.
 * @param {number} screenHeight
 * @returns {number}
 */
export function closeZoom(screenHeight) {
    /** How much closer than the fitted zoom, at most. */
    const CLOSER = 1.65;

    return Math.min(1, fittedZoom(screenHeight) * CLOSER);
}

/**
 * Whether the panels go down the sides, to leave the middle of a short, wide screen clear. The
 * bases would be behind the action panel if it was at the bottom.
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {boolean}
 */
export function hasSidePanels(screenWidth, screenHeight) {
    const SHORT = 500;
    return screenWidth > screenHeight && screenHeight < SHORT;
}

/**
 * Where a panel goes along the bottom of the screen: the middle, or the right-hand corner when the
 * panels are at the sides.
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @param {number} width - Of the panel
 * @param {number} height
 * @returns {{ x: number, y: number }} Its top left corner
 */
export function bottomPanelPosition(screenWidth, screenHeight, width, height) {
    /** Space under a panel in the middle, in pixels. */
    const BOTTOM_MARGIN = 20;

    return hasSidePanels(screenWidth, screenHeight)
        ? { x: screenWidth - width - SIDE_MARGIN, y: screenHeight - height - SIDE_MARGIN }
        : { x: Math.round((screenWidth - width) / 2), y: screenHeight - height - BOTTOM_MARGIN };
}

/**
 * How far past each end of the world the camera can go, so that a base there can be brought out from
 * behind the panels at the sides, or the phone's own camera.
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @param {import('./safeArea.js').SafeArea} safeArea
 * @returns {{ left: number, right: number }} In world pixels
 */
export function spacePastWorld(screenWidth, screenHeight, { left, right, top, bottom }) {
    /** Width of the round and wind panel, which is the widest on the left, with a little to spare. */
    const LEFT_PANEL_WIDTH = 140;

    const zoom = fittedZoom(screenHeight);
    // The panels are laid out within the safe area
    const isAtSides = hasSidePanels(screenWidth - left - right, screenHeight - top - bottom);
    return {
        left: (left + (isAtSides ? LEFT_PANEL_WIDTH + SIDE_MARGIN * 2 : 0)) / zoom,
        right: (right + (isAtSides ? SIDE_ACTION_PANEL.width + SIDE_MARGIN * 2 : 0)) / zoom
    };
}

/**
 * What to say about rotating the screen, if it would make a big difference to how much shows.
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {string|null}
 */
export function rotateTip(screenWidth, screenHeight) {
    /** How many times as much of the world's width has to show one way as the other. */
    const BIG_DIFFERENCE = 2;

    const now = screenWidth / fittedZoom(screenHeight);
    const rotated = screenHeight / fittedZoom(screenWidth);
    if (rotated >= now * BIG_DIFFERENCE) return 'Rotate to see more.';
    if (now >= rotated * BIG_DIFFERENCE) return 'Rotate to zoom in.';
    return null;
}
