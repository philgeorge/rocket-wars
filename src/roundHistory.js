// roundHistory.js
// Saves the rounds of the latest game in localStorage, so they can be watched again (see roundReplay.js)
// or copied out to investigate. Rounds are written down by core/roundRecord.js.

import { GAME_VERSION } from './constants.js';
import { info, warn } from './logger.js';

const STORAGE_KEY = 'lastGame';

/** The way games are saved. Raise it when saved rounds change, so older ones, which can't be played, are ignored. */
const FORMAT = 2;

/**
 * A saved round: what happened, with the size of the screen it was seen on, as the camera depends on that.
 * @typedef {import('./core/roundRecord.js').RoundRecord & { screen: { width: number, height: number } }} SavedRound
 */

/**
 * @typedef {Object} SavedGame
 * @property {number} format - See FORMAT
 * @property {string} version - The game version it was played on, as the rules may have changed since
 * @property {SavedRound[]} rounds
 */

/**
 * Save a round after those before it. The first round of a game replaces the last game.
 * @param {import('./core/roundRecord.js').RoundRecord} record
 * @param {{ width: number, height: number }} screen
 */
export function saveRound(record, { width, height }) {
    try {
        const round = record.start.state.currentRound;
        const rounds = (loadLastGame()?.rounds ?? []).filter(saved => saved.start.state.currentRound < round);
        const game = { format: FORMAT, version: GAME_VERSION, rounds: round === 1 ? [] : rounds };
        game.rounds.push({ ...record, screen: { width, height } });
        const text = JSON.stringify(game);
        localStorage.setItem(STORAGE_KEY, text);
        info(`💾 Saved round ${round} (${Math.round(text.length / 1024)} KB for the game so far)`);
    } catch (error) {
        // Such as storage being full: the game itself doesn't need it
        warn('Failed to save the round:', error);
    }
}

/**
 * The latest game's rounds, or null if there are none that can still be played.
 * @returns {SavedGame|null}
 */
export function loadLastGame() {
    try {
        const game = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
        return game?.format === FORMAT && Array.isArray(game.rounds) && game.rounds.length > 0 ? game : null;
    } catch (error) {
        warn('Failed to load the last game:', error);
        return null;
    }
}

/**
 * One round as text, to paste somewhere else.
 * @param {SavedGame} game
 * @param {number} index
 * @returns {string}
 */
export function roundAsText({ version, rounds }, index) {
    return JSON.stringify({ version, ...rounds[index] });
}
