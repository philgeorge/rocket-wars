// core/worldSize.js
// How wide the world is. It is sized by how far a shot can reach, so players stay within range
// of each other: with 2 players the world is one shot's reach wide, so they can always hit each
// other; it grows steadily to two reaches wide at 10 players, where a shot covers about half the
// world. It is never more than two reaches wide, so a player in the middle can always reach
// both edges. Teleporting lets players move into or out of range.
// Plain JavaScript with no Phaser or browser dependencies.

import { flightConditions, simulateShot } from './trajectory.js';
import { CHUNK_WIDTH, TURRET_HEIGHT_ABOVE_CHUNK } from './terrain.js';

/** Player counts where the world is one reach wide, and two reaches wide (the most). */
export const FEWEST_PLAYERS = 2;
export const MOST_PLAYERS = 10;

/** Roughly how wide each flat stretch or mountain of the landscape is, in pixels. */
export const LANDSCAPE_SECTION_WIDTH = 550;

/**
 * How far a full-power shot travels across flat ground with no wind, at the best angle.
 * @param {number} gravitySetting - 20 to 100
 * @returns {number} Pixels
 */
export function shotReach(gravitySetting) {
    const groundY = 1000;
    const launchY = groundY - TURRET_HEIGHT_ABOVE_CHUNK;
    const world = { chunks: [], turrets: [], width: Infinity, height: groundY };
    const conditions = flightConditions(gravitySetting, 0);
    let best = 0;
    for (let degrees = 15; degrees <= 75; degrees++) {
        const angle = -degrees * Math.PI / 180;
        const outcome = simulateShot({ x: 0, y: launchY, angle, power: 1 }, conditions, world);
        best = Math.max(best, outcome.x);
    }
    return best;
}

/**
 * World width for a game: one shot's reach for 2 players, growing evenly to two reaches for 10
 * players or more. A whole number of chunks wide.
 * @param {number} numPlayers
 * @param {number} gravitySetting - 20 to 100
 * @returns {number} Pixels
 */
export function worldWidthFor(numPlayers, gravitySetting) {
    const players = Math.max(FEWEST_PLAYERS, Math.min(MOST_PLAYERS, numPlayers));
    const reaches = 1 + (players - FEWEST_PLAYERS) / (MOST_PLAYERS - FEWEST_PLAYERS);
    return Math.round((shotReach(gravitySetting) * reaches) / CHUNK_WIDTH) * CHUNK_WIDTH;
}

/**
 * How many landscape sections (alternating flat stretches and mountains) fit a world, about
 * LANDSCAPE_SECTION_WIDTH each. Always odd, so the world starts and ends with flat ground.
 * @param {number} worldWidth
 * @returns {number}
 */
export function landscapeSectionCount(worldWidth) {
    return Math.max(3, 2 * Math.round((worldWidth / LANDSCAPE_SECTION_WIDTH - 1) / 2) + 1);
}
