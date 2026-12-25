// core/roundRecord.js
// A round written down as plain data, so it can be saved, sent and played again. It is in two parts, as they
// will be in online games: how the round starts, which everyone can know, and what each player chose, which
// has to stay secret until the round plays out. The rest (flights, hits, points) is worked out again from
// those by resolveRound. Everything here survives being turned into JSON and back.

import { alivePlayerKeys } from './players.js';
import { resolveRound } from './rounds.js';

/**
 * How a round starts: the game state without anyone's choices, or what CPU players are thinking.
 * @typedef {{ state: Record<string, any>, terrain: import('./terrain.js').Terrain }} RoundStart
 */

/**
 * A round that has been played.
 * @typedef {Object} RoundRecord
 * @property {RoundStart} start
 * @property {Record<string, import('./rounds.js').LockedAction[]>} actions - What each player did, by player key
 * @property {Outcome} outcome - How it came out, to check that it plays the same again
 */

/** @typedef {Record<string, { health: number, points: number }>} Outcome */

/**
 * A separate copy, as it would be after being saved as JSON.
 * @template T
 * @param {T} value
 * @returns {T}
 */
const copy = value => JSON.parse(JSON.stringify(value));

/**
 * Write down how a round starts.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @returns {RoundStart}
 */
export function roundStart(gameState, terrain) {
    const state = { ...gameState };
    // What players have chosen, how CPU players think, and what only matters to one player's screen or clock
    for (const key of ['lockedActions', 'finishedPlanning', 'cpuPlans', 'cpuMemory', 'phase', 'planningStartTime', 'teleportMode']) delete state[key];
    return copy({ state, terrain });
}

/**
 * Each player's health and points.
 * @param {Record<string, any>} gameState
 * @returns {Outcome}
 */
function outcomeOf(gameState) {
    return Object.fromEntries(alivePlayerKeys(gameState).map(key => [key, { health: gameState[key].health, points: gameState[key].points }]));
}

/**
 * Work out a round, as resolveRound does, and write it down.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @returns {{ events: import('./rounds.js').RoundEvent[], record: RoundRecord }}
 */
export function resolveAndRecord(gameState, terrain) {
    const start = roundStart(gameState, terrain);
    const events = resolveRound(gameState, terrain);
    // Taken afterwards, as CPU players still thinking are locked in as it is worked out
    return { events, record: { start, actions: copy(gameState.lockedActions), outcome: outcomeOf(gameState) } };
}

/**
 * Set a recorded round up again, ready to be worked out.
 * @param {RoundRecord} record - Not changed
 * @returns {{ gameState: Record<string, any>, terrain: import('./terrain.js').Terrain }}
 */
export function restoreRound({ start, actions }) {
    const { state, terrain } = copy(start);
    return {
        gameState: {
            ...state, lockedActions: copy(actions), finishedPlanning: [], cpuPlans: {}, cpuMemory: {},
            phase: null, planningStartTime: null, teleportMode: false
        },
        terrain
    };
}

/**
 * Whether a round that has been worked out again came out as it did when it was recorded. It can differ if the rules
 * have changed since.
 * @param {RoundRecord} record
 * @param {Record<string, any>} gameState - After resolveRound
 * @returns {boolean}
 */
export function hasSameOutcome({ outcome }, gameState) {
    const now = outcomeOf(gameState);
    return Object.keys(outcome).length === Object.keys(now).length
        && Object.keys(outcome).every(key => outcome[key].health === now[key]?.health && outcome[key].points === now[key].points);
}
