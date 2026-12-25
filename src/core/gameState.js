// core/gameState.js
// Game state creation, wind and results. Plain JavaScript with no Phaser or browser dependencies.

import { randomInt } from './random.js';
import { survivalPoints } from './scoring.js';

/** Most the wind can change between turns, in wind units. */
export const MAX_WIND_CHANGE = 10;

/**
 * Strongest wind allowed for a wind variation setting.
 * @param {number} variation - Wind variation percentage (0-100)
 * @returns {number} Maximum wind strength (0-100)
 */
function maxWindFor(variation) {
    return variation;
}

/**
 * Create the complete game state for a new game.
 * @param {Object} [config] - Game configuration from the setup form
 * @param {number} [config.numPlayers=2]
 * @param {number} [config.rounds=10]
 * @param {number} [config.windVariation=50] - Percentage (0-100)
 * @param {number} [config.gravity=60]
 * @param {number} [config.planningTime=30] - Seconds of planning per round
 * @param {number} [config.difficulty=3] - Game difficulty, 1 to 5
 * @param {number} [config.bonusItems=0] - Bonus item balloons in the sky at once
 * @param {Array<{kind: 'human'|'cpu', name: string, level?: number}>} [config.players] - Who plays, in player order
 * @param {import('./random.js').RandomSource} [random=Math.random] - Random source for the starting wind
 * @returns {GameState} Game state
 */
export function createGameState(config = {}, random = Math.random) {
    const windVariation = config.windVariation ?? 50;
    const numPlayers = config.numPlayers ?? config.players?.length ?? 2;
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

        // Rounds
        currentRound: 1,
        maxRounds: config.rounds ?? 10,
        playersAlive,

        // Teleport
        teleportMode: false, // True while the human is choosing where to teleport

        // Plan-then-resolve rounds (see core/rounds.js)
        phase: null, // 'planning' | 'resolving' | null between rounds
        planningStartTime: null, // Clock time when planning started, in milliseconds
        planningTimeLimit: config.planningTime ?? 30, // Seconds
        lockedActions: {}, // Player key to a list of locked-in actions, cleared each round
        finishedPlanning: [], // Players who finished planning without using everything they could
        cpuPlans: {}, // CPU key to { lockAt, action } for this round
        players: {}, // Player key to { kind: 'human'|'cpu', name, level? }
        difficulty: config.difficulty ?? 3,
        cpuMemory: {}, // CPU key to what it remembers between rounds (see core/cpu.js)

        // Bonus items (see core/bonusItems.js)
        bonusItems: config.bonusItems ?? 0, // How many balloons there are at once
        balloons: [],
        wonBalloons: [], // Won this round, to make their replacements different
        nextBalloonId: 1,
        leaderTeleports: [], // Who won a bonus this round that teleports the leader
    };

    for (let i = 1; i <= numPlayers; i++) {
        gameState[`player${i}`] = { health: 100, points: 0, kills: 0, deaths: 0, specialShots: [], twoShots: 0, freeTeleports: 0, turret: null };
        const player = config.players?.[i - 1];
        if (player) gameState.players[`player${i}`] = { ...player };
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
 * Whether the game is over: the human player has been destroyed, one player or fewer is
 * left, or the last round has finished.
 * @param {Record<string, any>} gameState
 * @returns {boolean}
 */
export function shouldGameEnd(gameState) {
    const players = gameState.players || {};
    const humanNum = Object.keys(players)
        .filter(key => players[key].kind === 'human')
        .map(key => Number(key.replace('player', '')))[0];
    const humanDestroyed = humanNum !== undefined
        && (!gameState.playersAlive.includes(humanNum) || !(gameState[`player${humanNum}`]?.health > 0));
    return humanDestroyed || gameState.playersAlive.length <= 1 || gameState.currentRound > gameState.maxRounds;
}

/**
 * Players ranked for the results: survivors first, then by points, highest first. Survivors'
 * points include their bonus for the health they have left.
 * @param {Record<string, any>} gameState
 * @param {Array<{name?: string}>|null} [playerData] - Player names from setup, in player order
 * @returns {Array<{number: number, name: string, health: number, isAlive: boolean, points: number, kills: number, deaths: number}>}
 */
export function getRankedPlayers(gameState, playerData = null) {
    const players = [];
    for (let i = 1; i <= gameState.numPlayers; i++) {
        const player = gameState[`player${i}`];
        const name = playerData?.[i - 1]?.name;
        const isAlive = gameState.playersAlive.includes(i);
        players.push({
            number: i,
            name: name ? name.toUpperCase() : `PLAYER ${i}`,
            health: player.health,
            isAlive,
            points: player.points + (isAlive ? survivalPoints(player.health) : 0),
            kills: player.kills || 0,
            deaths: player.deaths || 0
        });
    }

    players.sort((a, b) => {
        if (a.isAlive !== b.isAlive) {
            return b.isAlive ? 1 : -1;
        }
        return b.points - a.points || b.health - a.health;
    });

    return players;
}
