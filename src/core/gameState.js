// core/gameState.js
// Game state creation, wind and results. Plain JavaScript with no Phaser or browser dependencies.

import { randomInt } from './random.js';

/** Most the wind can change between turns, in wind units. */
export const MAX_WIND_CHANGE = 10;

/**
 * Strongest wind allowed for a wind variation setting.
 * @param {number} variation - Wind variation percentage (0-100)
 * @returns {number} Maximum wind strength (0-100)
 */
export function maxWindFor(variation) {
    return variation;
}

/**
 * Create the complete game state for a new game.
 * @param {Object} [config] - Game configuration from the setup form
 * @param {number} [config.numPlayers=2]
 * @param {number} [config.rounds=10]
 * @param {number} [config.turnTime=30] - Seconds per turn
 * @param {number} [config.windVariation=50] - Percentage (0-100)
 * @param {number} [config.gravity=60]
 * @param {import('./random.js').RandomSource} [random=Math.random] - Random source for the starting wind
 * @returns {Record<string, any>} Game state
 */
export function createGameState(config = {}, random = Math.random) {
    const windVariation = config.windVariation ?? 50;
    const numPlayers = config.numPlayers ?? 2;
    const maxWind = maxWindFor(windVariation);

    // Player numbers still in the game: 1, 2, 3...
    const playersAlive = [];
    for (let i = 1; i <= numPlayers; i++) {
        playersAlive.push(i);
    }

    const gameState = {
        wind: {
            current: randomInt(random, -maxWind, maxWind), // -100 to +100, negative = blowing left
            variation: windVariation // Controls the strongest wind allowed
        },
        gravity: config.gravity ?? 60,
        numPlayers,

        // Rounds and turns
        currentRound: 1,
        maxRounds: config.rounds ?? 10,
        currentPlayerIndex: 0, // 0-based index into playersAlive
        playersAlive,
        turnTimeLimit: config.turnTime ?? 30, // Seconds
        turnStartTime: null, // Timestamp when the current turn began (null = no active turn)
        hasPlayerFiredThisTurn: false, // Prevents multiple shots per turn
        turnTimer: null, // Timer ID for the countdown
        lastRemainingTime: null, // Remaining time when the timer was last stopped

        // Teleport
        teleportMode: false, // True when the current player is choosing where to teleport
        teleportPlayerNum: null // Player who started teleporting (for validation)
    };

    for (let i = 1; i <= numPlayers; i++) {
        gameState[`player${i}`] = { health: 100, kills: 0, deaths: 0 };
    }

    return gameState;
}

/**
 * Change the wind for a new turn by up to MAX_WIND_CHANGE either way, within the allowed range.
 * @param {{wind: {current: number, variation: number}}} gameState
 * @param {import('./random.js').RandomSource} [random=Math.random]
 */
export function updateWind(gameState, random = Math.random) {
    const maxWind = maxWindFor(gameState.wind.variation);
    const next = gameState.wind.current + randomInt(random, -MAX_WIND_CHANGE, MAX_WIND_CHANGE);
    gameState.wind.current = Math.max(-maxWind, Math.min(maxWind, next));
}

/**
 * Whether the game is over: one player or fewer left, or the last round has finished.
 * @param {{playersAlive: number[], currentRound: number, maxRounds: number}} gameState
 * @returns {boolean}
 */
export function shouldGameEnd(gameState) {
    return gameState.playersAlive.length <= 1 || gameState.currentRound > gameState.maxRounds;
}

/**
 * Players ranked for the results: survivors first, then by health, highest first.
 * @param {Record<string, any>} gameState
 * @param {Array<{name?: string}>|null} [playerData] - Player names from setup, in player order
 * @returns {Array<{number: number, name: string, health: number, isAlive: boolean, kills: number, deaths: number}>}
 */
export function getRankedPlayers(gameState, playerData = null) {
    const players = [];
    for (let i = 1; i <= gameState.numPlayers; i++) {
        const player = gameState[`player${i}`];
        const name = playerData?.[i - 1]?.name;
        players.push({
            number: i,
            name: name ? name.toUpperCase() : `PLAYER ${i}`,
            health: player.health,
            isAlive: gameState.playersAlive.includes(i),
            kills: player.kills || 0,
            deaths: player.deaths || 0
        });
    }

    players.sort((a, b) => {
        if (a.isAlive !== b.isAlive) {
            return b.isAlive ? 1 : -1;
        }
        return b.health - a.health;
    });

    return players;
}
