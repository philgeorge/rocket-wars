import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findIdealShot, LOCK_IN_WINDOWS } from '../../src/core/cpu.js';
import { shouldGameEnd } from '../../src/core/gameState.js';
import { gunTipPosition, humanPlayerKey } from '../../src/core/players.js';
import { createSeededRandom } from '../../src/core/random.js';
import {
    canPlayerAct, endRound, lockInAction, lockInDueCpus, planningTimeRemaining, resolveRound,
    roundSummary, shouldStartResolution, startRound
} from '../../src/core/rounds.js';
import { GROUND_Y, makeGame } from './roundFixtures.js';

const T0 = 100000; // Clock time when planning starts

/** A shot from one player that lands on another, on the terrain as it is now. */
function shotAt(gameState, terrain, from, to) {
    const { angle, power } = findIdealShot(gameState, from, to, terrain);
    return { type: /** @type {'fire'} */ ('fire'), angle, power };
}

/** Start a round with CPU lock-ins planned but no CPU actions, so tests choose them. */
function startPlainRound(gameState, seed = 1) {
    startRound(gameState, T0, createSeededRandom(seed));
}

describe('startRound', () => {
    it('starts planning, clears last round\'s actions and plans each CPU\'s lock-in time', () => {
        const { gameState, terrain } = makeGame({ levels: [1, 5] });
        gameState.lockedActions = { player1: { type: 'teleport', chunkIndex: 3, lockedAt: 0 } };
        startRound(gameState, T0, createSeededRandom(2), terrain);
        assert.equal(gameState.phase, 'planning');
        assert.equal(gameState.planningStartTime, T0);
        assert.deepEqual(gameState.lockedActions, {});
        assert.deepEqual(Object.keys(gameState.cpuPlans), ['player2', 'player3']);
        for (const key of ['player2', 'player3']) {
            const [from, to] = LOCK_IN_WINDOWS[gameState.players[key].level];
            const { lockAt, action } = gameState.cpuPlans[key];
            assert.ok(lockAt >= from * 30000 && lockAt <= to * 30000);
            assert.equal(action.type, 'fire');
        }
    });
    it('changes the wind once, within the allowed range', () => {
        const { gameState } = makeGame();
        gameState.wind = { current: 20, variation: 50 };
        startPlainRound(gameState);
        assert.ok(Math.abs(gameState.wind.current - 20) <= 10);
    });
    it('leaves destroyed CPUs out', () => {
        const { gameState } = makeGame();
        gameState.player3.health = 0;
        startPlainRound(gameState);
        assert.deepEqual(Object.keys(gameState.cpuPlans), ['player2']);
    });
});

describe('planning', () => {
    it('counts the planning time down, never below 0', () => {
        const { gameState } = makeGame({ planningTime: 20 });
        assert.equal(planningTimeRemaining(gameState, T0), 20);
        startPlainRound(gameState);
        assert.equal(planningTimeRemaining(gameState, T0 + 5000), 15);
        assert.equal(planningTimeRemaining(gameState, T0 + 25000), 0);
    });
    it('lets each living player lock in one action while time remains', () => {
        const { gameState } = makeGame();
        assert.equal(canPlayerAct(gameState, 'player1'), false, 'not planning yet');
        startPlainRound(gameState);
        assert.equal(canPlayerAct(gameState, 'player1', T0 + 1000), true);
        assert.equal(lockInAction(gameState, 'player1', { type: 'fire', angle: -1, power: 0.5 }, T0 + 4200), true);
        assert.deepEqual(gameState.lockedActions.player1, { type: 'fire', angle: -1, power: 0.5, lockedAt: 4200 });
        assert.equal(lockInAction(gameState, 'player1', { type: 'teleport', chunkIndex: 5 }, T0 + 5000), false, 'only one action');
        assert.equal(gameState.lockedActions.player1.type, 'fire');
    });
    it('refuses destroyed players and late lock-ins', () => {
        const { gameState } = makeGame();
        startPlainRound(gameState);
        gameState.player2.health = 0;
        assert.equal(lockInAction(gameState, 'player2', { type: 'fire', angle: -1, power: 0.5 }, T0), false);
        assert.equal(lockInAction(gameState, 'player1', { type: 'fire', angle: -1, power: 0.5 }, T0 + 30000), false);
    });
    it('locks CPUs in when their planned time arrives, with that time as lockedAt', () => {
        const { gameState, terrain } = makeGame();
        startRound(gameState, T0, createSeededRandom(3), terrain);
        const [first, second] = ['player2', 'player3'].sort((a, b) => gameState.cpuPlans[a].lockAt - gameState.cpuPlans[b].lockAt);
        const firstAt = gameState.cpuPlans[first].lockAt;
        assert.deepEqual(lockInDueCpus(gameState, T0 + firstAt - 1), []);
        assert.deepEqual(lockInDueCpus(gameState, T0 + firstAt + 1), [first]);
        assert.equal(gameState.lockedActions[first].lockedAt, firstAt);
        assert.equal(gameState.lockedActions[second], undefined);
        assert.deepEqual(lockInDueCpus(gameState, T0 + firstAt + 2), [], 'not locked in twice');
    });
    it('ends when the human locks in or time runs out', () => {
        const { gameState } = makeGame();
        startPlainRound(gameState);
        assert.equal(humanPlayerKey(gameState), 'player1');
        assert.equal(shouldStartResolution(gameState, T0 + 1000), null);
        assert.equal(shouldStartResolution(gameState, T0 + 30000), 'timeout');
        lockInAction(gameState, 'player1', { type: 'fire', angle: -1, power: 0.5 }, T0 + 2000);
        assert.equal(shouldStartResolution(gameState, T0 + 2000), 'human_locked');
    });
});

describe('resolveRound', () => {
    it('locks in CPUs still thinking with their planned time, and fires in lock-in order', () => {
        const { gameState, terrain } = makeGame();
        startRound(gameState, T0, createSeededRandom(4), terrain);
        gameState.cpuPlans.player2.lockAt = 18000;
        gameState.cpuPlans.player3.lockAt = 7000;
        lockInAction(gameState, 'player1', { type: 'fire', angle: -Math.PI / 4, power: 0.3 }, T0 + 10000);
        const events = resolveRound(gameState, terrain);
        assert.equal(gameState.phase, 'resolving');
        assert.equal(gameState.lockedActions.player2.lockedAt, 18000);
        assert.deepEqual(events.filter(e => e.type === 'shot').map(e => e.playerKey), ['player3', 'player1', 'player2']);
    });
    it('breaks lock-in ties in player order', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        for (const key of ['player3', 'player2', 'player1']) {
            gameState.lockedActions[key] = { type: 'fire', angle: -Math.PI / 2, power: 0.2, lockedAt: 5000 };
        }
        const events = resolveRound(gameState, terrain);
        assert.deepEqual(events.filter(e => e.type === 'shot').map(e => e.playerKey), ['player1', 'player2', 'player3']);
    });
    it('flies a shot from the gun tip and damages the turret and terrain it hits', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        const shot = shotAt(gameState, terrain, 'player2', 'player1');
        gameState.lockedActions.player2 = { ...shot, lockedAt: 1000 };
        const events = resolveRound(gameState, terrain);
        const flight = events.find(e => e.type === 'shot');
        const tip = gunTipPosition(gameState.player2.turret, shot.angle);
        assert.deepEqual([flight.x, flight.y], [tip.x, tip.y]);
        assert.ok(flight.path.length > 10);
        assert.ok(events.some(e => e.type === 'explosion'));
        const damage = events.filter(e => e.type === 'damage' && e.playerKey === 'player1');
        assert.ok(damage.length > 0, 'player1 was hurt');
        assert.ok(damage.every(e => e.attackerKey === 'player2' || e.attackerKey === null));
        assert.equal(gameState.player1.health, 100 - damage.reduce((sum, e) => sum + e.amount, 0));
        assert.equal(gameState.player3.health, 100, 'player3 was far away');
    });
    it('wears the terrain down, then drops turrets onto lower ground', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        // Aim at the ground one chunk to the right of player1
        const target = gameState.player1.turret;
        gameState.player1.turret = { x: target.x + 40, y: target.y, chunkIndex: 11 };
        const shot = shotAt(gameState, terrain, 'player2', 'player1');
        gameState.player1.turret = target;
        // The ground under player1 has already sunk, so the impact's support check drops it
        Object.assign(terrain.chunks[10], { y: GROUND_Y + 40, height: 60 });
        gameState.lockedActions.player2 = { ...shot, lockedAt: 1000 };

        const events = resolveRound(gameState, terrain).map(e => ({ ...e, path: undefined }));
        const terrainEvent = events.find(e => e.type === 'terrain');
        assert.deepEqual(terrainEvent, { type: 'terrain', chunkIndex: 11, fromY: GROUND_Y, toY: GROUND_Y + 40, destroyed: false, path: undefined });
        assert.equal(terrain.chunks[11].y, GROUND_Y + 40);
        const fall = events.find(e => e.type === 'fall');
        assert.deepEqual(fall, { type: 'fall', playerKey: 'player1', fromY: GROUND_Y - 25, toY: GROUND_Y + 15, path: undefined });
        assert.equal(gameState.player1.turret.y, GROUND_Y + 15);
        assert.ok(events.some(e => e.type === 'damage' && e.cause === 'fall' && e.playerKey === 'player1' && e.amount === 10));
        assert.ok(events.indexOf(terrainEvent) < events.indexOf(fall));
    });
    it('teleports first, so a teleport dodges a shot aimed at the old position', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        gameState.lockedActions.player2 = { ...shotAt(gameState, terrain, 'player2', 'player1'), lockedAt: 1000 };
        gameState.lockedActions.player1 = { type: 'teleport', chunkIndex: 30, lockedAt: 9000 };
        const events = resolveRound(gameState, terrain);
        assert.equal(events[0].type, 'teleport');
        assert.equal(gameState.player1.turret.chunkIndex, 30);
        assert.equal(gameState.player1.health, 100);
    });
    it('blocks a teleport onto an occupied chunk', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        gameState.lockedActions.player1 = { type: 'teleport', chunkIndex: 50, lockedAt: 1000 };
        const events = resolveRound(gameState, terrain);
        assert.deepEqual(events, [{ type: 'teleport-blocked', playerKey: 'player1', chunkIndex: 50 }]);
        assert.equal(gameState.player1.turret.chunkIndex, 10);
    });
    it('still fires shots from players destroyed earlier in the round, and credits the kill', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        gameState.player1.health = 5;
        gameState.lockedActions.player2 = { ...shotAt(gameState, terrain, 'player2', 'player1'), lockedAt: 1000 };
        gameState.lockedActions.player1 = { ...shotAt(gameState, terrain, 'player1', 'player2'), lockedAt: 2000 };
        const events = resolveRound(gameState, terrain);
        const eliminated = events.findIndex(e => e.type === 'eliminated');
        assert.deepEqual(events[eliminated], { type: 'eliminated', playerKey: 'player1', killerKey: 'player2' });
        assert.equal(gameState.player2.kills, 1);
        assert.equal(gameState.player1.deaths, 1);
        const lastShot = events.findIndex(e => e.type === 'shot' && e.playerKey === 'player1');
        assert.ok(lastShot > eliminated, 'player1 fires after being destroyed');
        assert.ok(gameState.player2.health < 100, 'and the shot still hurts');
    });
    it('gives the same timeline for the same game', () => {
        const run = () => {
            const { gameState, terrain } = makeGame({ levels: [2, 4] });
            gameState.wind.variation = 60;
            startRound(gameState, T0, createSeededRandom(5), terrain);
            lockInAction(gameState, 'player1', { type: 'fire', angle: -0.6, power: 0.7 }, T0 + 3000);
            return resolveRound(gameState, terrain);
        };
        assert.deepEqual(run(), run());
    });
});

describe('endRound and the end of the game', () => {
    it('removes destroyed players and moves to the next round', () => {
        const { gameState } = makeGame();
        startPlainRound(gameState);
        gameState.player3.health = 0;
        assert.deepEqual(endRound(gameState), ['player3']);
        assert.deepEqual(gameState.playersAlive, [1, 2]);
        assert.equal(gameState.player3.turret, null);
        assert.equal(gameState.currentRound, 2);
        assert.equal(gameState.phase, null);
        assert.equal(shouldGameEnd(gameState), false);
    });
    it('ends the game once the human has been destroyed, even with CPUs left', () => {
        const { gameState } = makeGame({ levels: [3, 3, 3], chunks: [10, 40, 70, 90] });
        gameState.player1.health = 0;
        assert.equal(shouldGameEnd(gameState), true, 'before the round ends');
        endRound(gameState);
        assert.deepEqual(gameState.playersAlive, [2, 3, 4]);
        assert.equal(shouldGameEnd(gameState), true);
    });
    it('ends the game when one player is left or the rounds run out', () => {
        const { gameState } = makeGame();
        gameState.player2.health = 0;
        gameState.player3.health = 0;
        endRound(gameState);
        assert.equal(shouldGameEnd(gameState), true);
        const other = makeGame().gameState;
        other.currentRound = other.maxRounds + 1;
        assert.equal(shouldGameEnd(other), true);
    });
});

describe('roundSummary', () => {
    const nameOf = key => ({ player1: 'Pat', player2: 'Hal🤖', player3: 'Ava🤖' })[key];
    const damage = (playerKey, attackerKey, amount) => ({ type: 'damage', playerKey, attackerKey, cause: 'blast', amount, health: 50 });

    const nameOf4 = key => ({ player1: 'Pat', player2: 'Hal🤖', player3: 'Ava🤖', player4: 'Max🤖' })[key];

    it('names who destroyed whom first, without repeating their hits', () => {
        const events = [
            damage('player3', 'player2', 60),
            { type: 'eliminated', playerKey: 'player3', killerKey: 'player2' },
            { type: 'eliminated', playerKey: 'player1', killerKey: null }
        ];
        assert.deepEqual(roundSummary(/** @type {any} */ (events), nameOf), ['Hal🤖 destroyed Ava🤖', 'Pat was destroyed']);
    });
    it('then gives total hits, biggest first, including self damage', () => {
        const events = [damage('player1', 'player2', 10), damage('player1', 'player2', 15), damage('player3', 'player1', 20), damage('player2', 'player2', 40)];
        assert.deepEqual(roundSummary(/** @type {any} */ (events), nameOf), ['Hal🤖 hit themselves for 40', 'Hal🤖 hit Pat for 25', 'Pat hit Ava🤖 for 20']);
    });
    it('keeps at most three lines', () => {
        const events = [damage('player1', 'player2', 30), damage('player3', 'player2', 20), damage('player4', 'player3', 10), damage('player2', 'player4', 5)];
        assert.equal(roundSummary(/** @type {any} */ (events), nameOf4).length, 3);
    });
    it("always keeps the human's lines, in order with the rest", () => {
        const events = [
            damage('player3', 'player2', 50), damage('player4', 'player3', 40),
            damage('player2', 'player4', 30), damage('player2', 'player1', 8)
        ];
        assert.deepEqual(roundSummary(/** @type {any} */ (events), nameOf4, 'player1'),
            ['Hal🤖 hit Ava🤖 for 50', 'Ava🤖 hit Max🤖 for 40', 'Pat hit Hal🤖 for 8']);
    });
    it('says when nobody was hit', () => {
        assert.deepEqual(roundSummary([], nameOf), ['No hits this round']);
    });
});
