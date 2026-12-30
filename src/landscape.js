// landscape.js
// Draws the ground and moves it when explosions dig craters or pads are levelled. The ground
// itself (its heights and the rules for digging) is in core/terrain.js; this draws exactly that
// line, so what players see is what projectiles hit.

import { generateLandscapePoints } from './core/landscape.js';
import { copyTerrain, createTerrain, slotAtX, basePositionForSlot, SLOT_WIDTH } from './core/terrain.js';
import { landscapeSectionCount } from './core/worldSize.js';
import { info } from './logger.js';

export const GROUND_COLOUR = 0x3a5c2c;

/** How long the ground takes to sink into a crater, in milliseconds. */
export const GROUND_MOVE_MS = 500;

/**
 * Ground on its way to a new height.
 * @typedef {Object} GroundMove
 * @property {import('./core/terrain.js').GroundChange} change
 * @property {number} startTime - Clock time it started, in milliseconds
 * @property {number} done - Share of the move made so far, 0 to 1
 */

/**
 * Draw the landscape, generating one unless it is given. Sets scene.terrain, the ground as shown on screen.
 * @param {Scene} scene
 * @param {number} worldWidth
 * @param {number} worldHeight
 * @param {import('./core/terrain.js').Terrain} [terrain] - Copied, not changed
 */
export function setupLandscape(scene, worldWidth, worldHeight, terrain = undefined) {
    const numPoints = Math.floor(worldWidth / SLOT_WIDTH);
    const numSections = landscapeSectionCount(worldWidth);
    scene.terrain = terrain ? copyTerrain(terrain) : createTerrain(
        generateLandscapePoints({ width: worldWidth, worldHeight, groundY: worldHeight - 100, numPoints, numSections }), worldWidth, worldHeight);
    scene.landscapeGraphics = scene.add.graphics();
    /** @type {GroundMove[]} */
    scene.groundMoves = [];
    drawLandscape(scene);
    info(`🏔️ Landscape ${worldWidth}x${worldHeight}px: ${numSections} sections, ${scene.terrain.heights.length} ground points`);
}

/**
 * Draw the ground as one shape, from its line down to past the bottom of the world, so that it also fills
 * the bottom of a screen that shows more than the world's height.
 * @param {Scene} scene
 */
export function drawLandscape(scene) {
    /** How far past the bottom of the world, in pixels. */
    const EXTRA_DEPTH = 4000;

    const { heights, spacing, width, height } = scene.terrain;
    const bottom = height + EXTRA_DEPTH;
    const graphics = scene.landscapeGraphics;
    graphics.clear();
    graphics.fillStyle(GROUND_COLOUR, 1);
    graphics.beginPath();
    graphics.moveTo(0, bottom);
    heights.forEach((/** @type {number} */ y, /** @type {number} */ i) => graphics.lineTo(i * spacing, y));
    graphics.lineTo(width, bottom);
    graphics.closePath();
    graphics.fillPath();
}

/**
 * Start moving the ground. Moves add up, so they can overlap and start in any order.
 * @param {Scene} scene
 * @param {import('./core/terrain.js').GroundChange} change
 */
export function moveGround(scene, change) {
    scene.groundMoves.push({ change, startTime: scene.time.now, done: 0 });
}

/**
 * Called every frame: carry on any ground moves, with the bases riding on the ground.
 * @param {Scene} scene
 */
export function updateLandscape(scene) {
    if (!scene.groundMoves?.length) return;
    applyMoves(scene, (/** @type {GroundMove} */ move) => {
        const progress = Math.min(1, (scene.time.now - move.startTime) / GROUND_MOVE_MS);
        return 1 - Math.pow(1 - progress, 3); // Eases out towards the end
    });
}

/**
 * Finish every ground move straight away.
 * @param {Scene} scene
 */
export function finishGroundMoves(scene) {
    if (scene.groundMoves.length > 0) applyMoves(scene, () => 1);
}

/**
 * Make the ground on screen match the terrain a round ended with.
 * @param {Scene} scene
 * @param {import('./core/terrain.js').Terrain} terrain
 */
export function setGround(scene, terrain) {
    scene.groundMoves = [];
    scene.terrain.heights = [...terrain.heights];
    groundChanged(scene);
}

/**
 * Move the ground on to where each move should be by now.
 * @param {Scene} scene
 * @param {(move: GroundMove) => number} shareDone - From 0 to 1
 */
function applyMoves(scene, shareDone) {
    for (const move of scene.groundMoves) {
        const share = shareDone(move);
        const { first, drops } = move.change;
        drops.forEach((/** @type {number} */ drop, /** @type {number} */ i) => {
            scene.terrain.heights[first + i] += drop * (share - move.done);
        });
        move.done = share;
    }
    scene.groundMoves = scene.groundMoves.filter((/** @type {GroundMove} */ move) => move.done < 1);
    groundChanged(scene);
}

/**
 * Redraw the ground and stand every base on it.
 * @param {Scene} scene
 */
function groundChanged(scene) {
    drawLandscape(scene);
    for (const base of scene.bases ?? []) {
        const slot = slotAtX(scene.terrain, base.x);
        if (slot !== -1) base.y = basePositionForSlot(scene.terrain, slot).y;
    }
}
