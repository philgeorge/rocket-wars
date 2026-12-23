// Shared set-up for the round and CPU tests: a flat world and a game with placed turrets.
import { createGameState } from '../../src/core/gameState.js';
import { placeTurret } from '../../src/core/players.js';
import { createTerrain } from '../../src/core/terrain.js';

export const WORLD_WIDTH = 4000;
export const WORLD_HEIGHT = 800;
export const GROUND_Y = 700;

/**
 * Terrain with its surface at GROUND_Y everywhere, or at the heights given every 40px.
 * @param {(i: number) => number} [surfaceY]
 */
export function flatTerrain(surfaceY = () => GROUND_Y) {
    const points = Array.from({ length: WORLD_WIDTH / 40 + 1 }, (_, i) => ({ x: i * 40, y: surfaceY(i) }));
    return createTerrain(points, WORLD_WIDTH, WORLD_HEIGHT);
}

/**
 * A game with a human (player1) and CPUs, no wind, and turrets placed in the given slots.
 * @param {{ levels?: number[], slots?: number[], planningTime?: number }} [options]
 */
export function makeGame({ levels = [3, 3], slots = [10, 50, 90], planningTime = 30 } = {}) {
    const terrain = flatTerrain();
    const players = [{ kind: 'human', name: 'Pat' }, ...levels.map((level, i) => ({ kind: 'cpu', name: `Cpu${i}`, level }))];
    const gameState = createGameState({ players, planningTime, windVariation: 0 }, () => 0.5);
    players.forEach((_, i) => placeTurret(gameState, `player${i + 1}`, terrain, slots[i]));
    return { gameState, terrain };
}
