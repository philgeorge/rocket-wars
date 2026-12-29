// core/settings.js
// Game setup settings for one human against CPU players: the saved settings, and turning
// settings into the configuration a game starts with.
// Plain JavaScript with no Phaser or browser dependencies (storage.js does the saving).

import { chooseCpuPlayers, cpuDisplayName } from './cpu.js';

/**
 * Most CPU opponents in a game. To raise it, also add team colours (TEAM_COLORS in
 * src/constants.js) and CPU names (at least this many at each level, in cpuNames.js); unit
 * tests check both.
 */
export const MAX_CPUS = 5;

/** Most bonus item balloons in the sky at once. */
export const MAX_BONUS_ITEMS = 8;

/**
 * Strongest wind in a game, out of 100. Not a setting: enough to make players adjust their aim each
 * round without it deciding where every shot lands.
 */
export const WIND_VARIATION = 20;

/** Gravity in every game. Not a setting: changing it makes little difference to how the game plays. */
export const GRAVITY = 60;

/** Most players in a game: the human and the CPUs. */
export const MAX_PLAYERS = MAX_CPUS + 1;

/** Default name for the human player. */
export const DEFAULT_PLAYER_NAME = 'Player';

/**
 * Settings chosen on the setup forms and saved between visits.
 * @typedef {Object} GameSettings
 * @property {number} numCpus - CPU opponents, 1 to MAX_CPUS
 * @property {number} rounds
 * @property {number} planningTime - Seconds per round
 * @property {number} bonusItems - Bonus item balloons in the sky at once, 0 to MAX_BONUS_ITEMS
 * @property {string} playerName - The human's name ('' for the default)
 * @property {number} difficulty - Game difficulty, 1 to 5
 * @property {boolean} sound - Whether sound is on
 */

/** @type {GameSettings} */
export const DEFAULT_SETTINGS = {
    numCpus: 1,
    rounds: 5,
    planningTime: 45,
    bonusItems: 3,
    playerName: '',
    difficulty: 3,
    sound: false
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
 * Read saved settings, filling in defaults and fixing out-of-range values.
 * @param {any} saved - Parsed saved settings, or null
 * @returns {GameSettings}
 */
export function normaliseSettings(saved) {
    const raw = saved && typeof saved === 'object' ? saved : {};
    const name = typeof raw.playerName === 'string' ? raw.playerName : '';
    return {
        numCpus: wholeInRange(raw.numCpus, 1, MAX_CPUS, DEFAULT_SETTINGS.numCpus),
        rounds: wholeInRange(raw.rounds, 2, 20, DEFAULT_SETTINGS.rounds),
        planningTime: wholeInRange(raw.planningTime, 20, 60, DEFAULT_SETTINGS.planningTime),
        bonusItems: wholeInRange(raw.bonusItems, 0, MAX_BONUS_ITEMS, DEFAULT_SETTINGS.bonusItems),
        playerName: name.trim().slice(0, 10),
        difficulty: wholeInRange(raw.difficulty, 1, 5, DEFAULT_SETTINGS.difficulty),
        sound: typeof raw.sound === 'boolean' ? raw.sound : DEFAULT_SETTINGS.sound
    };
}

/**
 * The configuration a game starts with: the settings, the wind and gravity every game has, the
 * chosen CPU players, and the older fields the scene still reads (numPlayers, playerNames).
 * @param {GameSettings} settings
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @param {(message: string) => void} [warn] - Told when the CPUs can't match the settings exactly
 * @returns {GameSettings & {
 *   windVariation: number,
 *   gravity: number,
 *   numPlayers: number,
 *   players: Array<{kind: 'human'|'cpu', name: string, level?: number}>,
 *   playerNames: Record<string, string>
 * }}
 */
export function buildGameConfig(settings, random = Math.random, warn = () => {}) {
    const humanName = settings.playerName.trim() || DEFAULT_PLAYER_NAME;
    const cpus = chooseCpuPlayers(settings.numCpus, settings.difficulty, random, humanName, undefined, warn);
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
        windVariation: WIND_VARIATION,
        gravity: GRAVITY,
        numPlayers: players.length,
        players,
        playerNames
    };
}
