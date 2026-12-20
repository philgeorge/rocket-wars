// Shared set-up for the round and CPU tests: a flat world and a game with placed turrets.
import { createGameState } from '../../src/core/gameState.js';
import { placeTurret } from '../../src/core/players.js';
import { createChunks } from '../../src/core/terrain.js';

export const WORLD_WIDTH = 4000;
export const WORLD_HEIGHT = 800;
export const GROUND_Y = 700;

/**
 * Terrain with its surface at GROUND_Y everywhere, or at the heights given per chunk.
 * @param {(i: number) => number} [surfaceY]
 */
export function flatTerrain(surfaceY = () => GROUND_Y) {
    const points = Array.from({ length: WORLD_WIDTH / 40 }, (_, i) => ({ x: i * 40, y: surfaceY(i) }));
    return { chunks: createChunks(points, WORLD_WIDTH, WORLD_HEIGHT, 40), width: WORLD_WIDTH, height: WORLD_HEIGHT };
}

/**
 * A game with a human (player1) and CPUs, no wind, and turrets placed on the given chunks.
 * @param {{ levels?: number[], chunks?: number[], planningTime?: number }} [options]
 */
export function makeGame({ levels = [3, 3], chunks = [10, 50, 90], planningTime = 30 } = {}) {
    const terrain = flatTerrain();
    const players = [{ kind: 'human', name: 'Pat' }, ...levels.map((level, i) => ({ kind: 'cpu', name: `Cpu${i}`, level }))];
    const gameState = createGameState({ players, planningTime, windVariation: 0 }, () => 0.5);
    players.forEach((_, i) => placeTurret(gameState, `player${i + 1}`, terrain.chunks, chunks[i]));
    return { gameState, terrain };
}
