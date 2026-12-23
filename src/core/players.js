// core/players.js
// Player helpers shared by the round rules and the CPU players: player keys, who is human,
// turret positions and what a projectile can hit. Plain JavaScript with no Phaser or browser
// dependencies.

import { levelPad, turretPositionForSlot } from './terrain.js';

/** Length of a turret's gun barrel, in pixels. Matches the drawing in turret.js. */
export const GUN_BARREL_LENGTH = 25;

/** How far above the turret's centre the barrel pivots, in pixels. Matches turret.js. */
export const GUN_PIVOT_OFFSET_Y = 5;

/**
 * Where a player's turret stands.
 * @typedef {Object} TurretState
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
 * Stand a player's turret in a slot (base placement or a teleport), levelling the ground there.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @param {import('./terrain.js').Terrain} terrain - Changed in place
 * @param {number} slot
 * @returns {TurretState}
 */
export function placeTurret(gameState, playerKey, terrain, slot) {
    levelPad(terrain, slot);
    /** @type {TurretState} */
    const turret = { ...turretPositionForSlot(terrain, slot), slot };
    gameState[playerKey].turret = turret;
    gameState[playerKey].slot = slot;
    return turret;
}

/**
 * Where a shot leaves a turret's gun, matching turret.getGunTipPosition().
 * @param {{x: number, y: number}} turret - Turret centre
 * @param {number} angle - Radians
 * @returns {{x: number, y: number}}
 */
export function gunTipPosition(turret, angle) {
    return {
        x: turret.x + Math.cos(angle) * GUN_BARREL_LENGTH,
        y: turret.y - GUN_PIVOT_OFFSET_Y + Math.sin(angle) * GUN_BARREL_LENGTH
    };
}

/**
 * Everything a projectile can hit this round: the terrain and every turret still on the map.
 * Turrets destroyed earlier in the round stay until the round ends.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @returns {{ world: import('./trajectory.js').FlightWorld, turrets: TurretState[], keyOfTurret: Map<TurretState, string> }}
 */
export function roundWorld(gameState, terrain) {
    const keyOfTurret = new Map();
    for (const key of alivePlayerKeys(gameState)) {
        const turret = gameState[key]?.turret;
        if (turret) keyOfTurret.set(turret, key);
    }
    const turrets = [...keyOfTurret.keys()];
    return {
        world: { terrain, turrets, width: terrain.width, height: terrain.height },
        turrets,
        keyOfTurret
    };
}
