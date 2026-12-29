// core/players.js
// Player helpers shared by the round rules and the CPU players: player keys, who is human,
// base positions and what a projectile can hit. Plain JavaScript with no Phaser or browser
// dependencies.

import { levelPad, basePositionForSlot } from './terrain.js';

/** Length of a base's gun barrel, in pixels. Matches the drawing in base.js. */
export const GUN_BARREL_LENGTH = 25;

/** How far above the base's centre the barrel pivots, in pixels. Matches base.js. */
export const GUN_PIVOT_OFFSET_Y = 5;

/**
 * Where a player's base stands.
 * @typedef {Object} PlacedBase
 * @property {number} x - Centre
 * @property {number} y
 * @property {number} slot - Base slot it stands in (see terrain.js)
 */

/**
 * Key of a player number, e.g. 2 -> 'player2'.
 * @param {number} playerNum
 * @returns {string}
 */
export function playerKeyOf(playerNum) {
    return `player${playerNum}`;
}

/**
 * Keys of the players still in the game, in player order.
 * @param {Record<string, any>} gameState
 * @returns {string[]}
 */
export function alivePlayerKeys(gameState) {
    return gameState.playersAlive.map(playerKeyOf);
}

/**
 * Key of the human player, or null if the game has none.
 * @param {Record<string, any>} gameState
 * @returns {string|null}
 */
export function humanPlayerKey(gameState) {
    const players = gameState.players || {};
    return Object.keys(players).find(key => players[key].kind === 'human') ?? null;
}

/**
 * Whether a player is a CPU.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @returns {boolean}
 */
export function isCpuPlayer(gameState, playerKey) {
    return gameState.players?.[playerKey]?.kind === 'cpu';
}

/**
 * Stand a player's base in a slot (at the start or a teleport), levelling the ground there.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @param {import('./terrain.js').Terrain} terrain - Changed in place
 * @param {number} slot
 * @returns {PlacedBase}
 */
export function placeBase(gameState, playerKey, terrain, slot) {
    levelPad(terrain, slot);
    /** @type {PlacedBase} */
    const base = { ...basePositionForSlot(terrain, slot), slot };
    gameState[playerKey].base = base;
    gameState[playerKey].slot = slot;
    return base;
}

/**
 * Where a shot leaves a base's gun, matching base.getGunTipPosition().
 * @param {{x: number, y: number}} base - Base centre
 * @param {number} angle - Radians
 * @returns {{x: number, y: number}}
 */
export function gunTipPosition(base, angle) {
    return {
        x: base.x + Math.cos(angle) * GUN_BARREL_LENGTH,
        y: base.y - GUN_PIVOT_OFFSET_Y + Math.sin(angle) * GUN_BARREL_LENGTH
    };
}

/**
 * Everything a projectile can hit this round: the terrain and every base still on the map.
 * Bases destroyed earlier in the round stay until the round ends.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @returns {{ world: import('./trajectory.js').FlightWorld, bases: PlacedBase[], keyOfBase: Map<PlacedBase, string> }}
 */
export function roundWorld(gameState, terrain) {
    const keyOfBase = new Map();
    for (const key of alivePlayerKeys(gameState)) {
        const base = gameState[key]?.base;
        if (base) keyOfBase.set(base, key);
    }
    const bases = [...keyOfBase.keys()];
    return {
        world: { terrain, bases, width: terrain.width, height: terrain.height },
        bases,
        keyOfBase
    };
}
