import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, getRankedPlayers, shouldGameEnd, updateWind, MAX_WIND_CHANGE } from '../../src/core/gameState.js';
import { createSeededRandom, randomInt } from '../../src/core/random.js';

/** A random source that always returns the same value. */
const fixed = (value) => () => value;

describe('random', () => {
    it('repeats the same sequence for the same seed', () => {
        const a = createSeededRandom(42);
        const b = createSeededRandom(42);
        const c = createSeededRandom(43);
        const seqA = [a(), a(), a()];
        assert.deepEqual(seqA, [b(), b(), b()]);
        assert.notDeepEqual(seqA, [c(), c(), c()]);
    });
    it('stays within 0 (inclusive) and 1 (exclusive)', () => {
        const random = createSeededRandom(7);
        for (let i = 0; i < 1000; i++) {
            const value = random();
            assert.ok(value >= 0 && value < 1);
        }
    });
    it('randomInt covers both ends of the range', () => {
        assert.equal(randomInt(fixed(0), -10, 10), -10);
        assert.equal(randomInt(fixed(0.9999), -10, 10), 10);
    });
});

describe('createGameState', () => {
    it('uses the defaults when no settings are given', () => {
        const state = createGameState({}, fixed(0.5));
        assert.equal(state.numPlayers, 2);
        assert.equal(state.maxRounds, 10);
        assert.equal(state.planningTimeLimit, 30);
        assert.equal(state.gravity, 60);
        assert.deepEqual(state.wind, { current: 0, variation: 50 });
        assert.deepEqual(state.playersAlive, [1, 2]);
        assert.equal(state.player3, undefined);
    });
    it('creates a full-health record for each player', () => {
        const state = createGameState({ numPlayers: 4 });
        assert.deepEqual(state.playersAlive, [1, 2, 3, 4]);
        for (let i = 1; i <= 4; i++) {
            assert.deepEqual(state[`player${i}`], { health: 100, points: 0, kills: 0, deaths: 0, specialShots: [], twoShots: 0, freeTeleports: 0, turret: null });
        }
    });
    it('records who plays, the difficulty and the planning time', () => {
        const players = [{ kind: 'human', name: 'Pat' }, { kind: 'cpu', name: 'Hal', level: 4 }];
        const state = createGameState({ players, difficulty: 4, planningTime: 25 });
        assert.equal(state.numPlayers, 2);
        assert.deepEqual(state.players, { player1: players[0], player2: players[1] });
        assert.equal(state.difficulty, 4);
        assert.equal(state.planningTimeLimit, 25);
        assert.equal(state.phase, null);
        assert.deepEqual(state.lockedActions, {});
    });
    it('keeps the starting wind within the variation setting', () => {
        assert.equal(createGameState({ windVariation: 30 }, fixed(0)).wind.current, -30);
        assert.equal(createGameState({ windVariation: 30 }, fixed(0.9999)).wind.current, 30);
        assert.equal(createGameState({ windVariation: 0 }, fixed(0.9999)).wind.current, 0);
    });
});

describe('updateWind', () => {
    it(`changes by at most ${MAX_WIND_CHANGE} each turn`, () => {
        const random = createSeededRandom(1);
        const state = { wind: { current: 0, variation: 100 } };
        for (let i = 0; i < 200; i++) {
            const before = state.wind.current;
            updateWind(state, random);
            assert.ok(Math.abs(state.wind.current - before) <= MAX_WIND_CHANGE);
        }
    });
    it('never goes past the strongest wind allowed', () => {
        const state = { wind: { current: 28, variation: 30 } };
        updateWind(state, fixed(0.9999));
        assert.equal(state.wind.current, 30);
        state.wind.current = -25;
        updateWind(state, fixed(0));
        assert.equal(state.wind.current, -30);
    });
});

describe('shouldGameEnd', () => {
    it('ends when one player or fewer is left', () => {
        assert.equal(shouldGameEnd({ playersAlive: [2], currentRound: 1, maxRounds: 5 }), true);
        assert.equal(shouldGameEnd({ playersAlive: [], currentRound: 1, maxRounds: 5 }), true);
    });
    it('ends only after the last round has finished', () => {
        assert.equal(shouldGameEnd({ playersAlive: [1, 2], currentRound: 5, maxRounds: 5 }), false);
        assert.equal(shouldGameEnd({ playersAlive: [1, 2], currentRound: 6, maxRounds: 5 }), true);
    });
});

describe('getRankedPlayers', () => {
    const state = {
        numPlayers: 3,
        playersAlive: [1, 3],
        player1: { health: 40, points: 50, kills: 1, deaths: 0 },
        player2: { health: 0, points: 200, kills: 2, deaths: 1 },
        player3: { health: 75, points: 10, kills: 0, deaths: 0 }
    };
    it('puts survivors first, then sorts by points, with a quarter of survivors\' health added', () => {
        // 50 + 10, 10 + 18.75 rounded, and 200 for the destroyed player
        assert.deepEqual(getRankedPlayers(state).map(p => [p.number, p.points]), [[1, 60], [3, 29], [2, 200]]);
    });
    it('orders destroyed players by points, and splits equal points by health', () => {
        const others = {
            numPlayers: 4,
            playersAlive: [3, 4],
            player1: { health: 0, points: 5 },
            player2: { health: 0, points: 30 },
            player3: { health: 20, points: 30 },
            player4: { health: 60, points: 20 }
        };
        assert.deepEqual(getRankedPlayers(others).map(p => p.number), [4, 3, 2, 1]);
    });
    it('uses setup names in capitals, or a default name', () => {
        const ranked = getRankedPlayers(state, [{ name: 'Ana' }, {}, { name: 'kim' }]);
        assert.deepEqual(ranked.map(p => p.name), ['ANA', 'KIM', 'PLAYER 2']);
    });
    it('reports kills, deaths and whether each player survived', () => {
        const loser = getRankedPlayers(state)[2];
        assert.deepEqual(loser, { number: 2, name: 'PLAYER 2', health: 0, isAlive: false, points: 200, kills: 2, deaths: 1 });
    });
});
