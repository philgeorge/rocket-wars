// humanPlayer.js
// The human player in the scene: their turret, and whether they can act right now.

import { canPlayerAct } from './core/rounds.js';
import { humanPlayerKey } from './core/players.js';

/**
 * The human player's turret, or null.
 * @param {Scene} scene
 * @returns {any}
 */
export function humanTurret(scene) {
    const key = scene.gameState ? humanPlayerKey(scene.gameState) : null;
    return (key && scene.turrets?.find(turret => turret.team === key)) || null;
}

/**
 * Whether the human can still lock in an action this round (planning is on, they're alive,
 * haven't locked in and time hasn't run out).
 * @param {Scene} scene
 * @returns {boolean}
 */
export function canHumanAct(scene) {
    const gameState = scene.gameState;
    if (!gameState || scene.gameEnded) return false;
    const key = humanPlayerKey(gameState);
    return !!key && canPlayerAct(gameState, key, scene.time.now);
}
