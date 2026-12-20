// core/settings.js
// Game setup settings for one human against CPU players: the saved settings, reading older
// saved settings, and turning settings into the configuration a game starts with.
// Plain JavaScript with no Phaser or browser dependencies (storage.js does the saving).

import { chooseCpuPlayers, cpuDisplayName } from './cpu.js';

/** Most CPU opponents in a game. */
export const MAX_CPUS = 5;

/** Default name for the human player. */
export const DEFAULT_PLAYER_NAME = 'Player';

/**
 * Settings chosen on the setup forms and saved between visits.
 * @typedef {Object} GameSettings
 * @property {number} numCpus - CPU opponents, 1 to MAX_CPUS
 * @property {number} rounds
 * @property {number} planningTime - Seconds per round
 * @property {number} windVariation - Percentage, 0 to 100
 * @property {number} gravity
 * @property {string} playerName - The human's name ('' for the default)
 * @property {number} difficulty - Game difficulty, 1 to 5
 */

/** @type {GameSettings} */
export const DEFAULT_SETTINGS = {
    numCpus: 1,
    rounds: 5,
    planningTime: 30,
    windVariation: 30,
    gravity: 60,
    playerName: '',
    difficulty: 3
};

/**
 * Whole number within a range, or the fallback when the value isn't a number.
 * @param {any} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
function wholeInRange(value, min, max, fallback) {
    const number = Number(value);
    if (value === null || value === undefined || value === '' || !Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, Math.round(number)));
}

/**
 * Read saved settings, filling in defaults and fixing out-of-range values. Older saved
 * settings (several player names, numPlayers, turnTime) still load: player 1's name becomes
 * the human's name, the old turn time becomes the planning time, and the difficulty defaults
 * to 3.
 * @param {any} saved - Parsed saved settings, or null
 * @returns {GameSettings}
 */
export function normaliseSettings(saved) {
    const raw = saved && typeof saved === 'object' ? saved : {};
    const legacyName = raw.playerNames?.player1;
    const name = typeof raw.playerName === 'string' ? raw.playerName
        : typeof legacyName === 'string' && !/^Player \d$/.test(legacyName) ? legacyName : '';
    const legacyCpus = raw.numPlayers !== undefined ? Number(raw.numPlayers) - 1 : undefined;
    return {
        numCpus: wholeInRange(raw.numCpus ?? legacyCpus, 1, MAX_CPUS, DEFAULT_SETTINGS.numCpus),
        rounds: wholeInRange(raw.rounds, 2, 20, DEFAULT_SETTINGS.rounds),
        planningTime: wholeInRange(raw.planningTime ?? raw.turnTime, 10, 60, DEFAULT_SETTINGS.planningTime),
        windVariation: wholeInRange(raw.windVariation, 0, 100, DEFAULT_SETTINGS.windVariation),
        gravity: wholeInRange(raw.gravity, 20, 100, DEFAULT_SETTINGS.gravity),
        playerName: name.trim().slice(0, 10),
        difficulty: wholeInRange(raw.difficulty, 1, 5, DEFAULT_SETTINGS.difficulty)
    };
}

/**
 * The configuration a game starts with: the settings, the chosen CPU players, and the older
 * fields the scene still reads (numPlayers, playerNames, turnTime).
 * @param {GameSettings} settings
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {GameSettings & {
 *   numPlayers: number,
 *   turnTime: number,
 *   players: Array<{kind: 'human'|'cpu', name: string, level?: number}>,
 *   playerNames: Record<string, string>
 * }}
 */
export function buildGameConfig(settings, random = Math.random) {
    const humanName = settings.playerName.trim() || DEFAULT_PLAYER_NAME;
    const cpus = chooseCpuPlayers(settings.numCpus, settings.difficulty, random, humanName);
    /** @type {Array<{kind: 'human'|'cpu', name: string, level?: number}>} */
    const players = [
        { kind: 'human', name: humanName },
        ...cpus.map(cpu => ({ kind: /** @type {'cpu'} */ ('cpu'), name: cpuDisplayName(cpu.name), level: cpu.level }))
    ];
    /** @type {Record<string, string>} */
    const playerNames = {};
    players.forEach((player, i) => { playerNames[`player${i + 1}`] = player.name; });
    return {
        ...settings,
        numPlayers: players.length,
        turnTime: settings.planningTime,
        players,
        playerNames
    };
}
