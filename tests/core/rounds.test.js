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
import { KILL_POINTS } from '../../src/core/scoring.js';
import { makeGame } from './roundFixtures.js';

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
        gameState.lockedActions = { player1: [{ type: 'teleport', slot: 3, lockedAt: 0 }] };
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
        assert.deepEqual(gameState.lockedActions.player1, [{ type: 'fire', angle: -1, power: 0.5, fromSlot: 10, lockedAt: 4200 }]);
        assert.equal(lockInAction(gameState, 'player1', { type: 'teleport', slot: 5 }, T0 + 5000), false, 'only one action');
        assert.equal(gameState.lockedActions.player1.length, 1);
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
        assert.equal(gameState.lockedActions[first][0].lockedAt, firstAt);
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
        assert.equal(gameState.lockedActions.player2[0].lockedAt, 18000);
        assert.deepEqual(events.filter(e => e.type === 'shot').map(e => e.playerKey), ['player3', 'player1', 'player2']);
    });
    it('breaks lock-in ties in player order', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        for (const key of ['player3', 'player2', 'player1']) {
            gameState.lockedActions[key] = [{ type: 'fire', angle: -Math.PI / 2, power: 0.2, lockedAt: 5000 }];
        }
        const events = resolveRound(gameState, terrain);
        assert.deepEqual(events.filter(e => e.type === 'shot').map(e => e.playerKey), ['player1', 'player2', 'player3']);
    });
    it('flies a shot from the gun tip and damages the turret and terrain it hits', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        const shot = shotAt(gameState, terrain, 'player2', 'player1');
        gameState.lockedActions.player2 = [{ ...shot, lockedAt: 1000 }];
        const events = resolveRound(gameState, terrain);
        const flight = events.find(e => e.type === 'shot');
        const tip = gunTipPosition(gameState.player2.turret, shot.angle);
        assert.deepEqual([flight.x, flight.y], [tip.x, tip.y]);
        assert.ok(flight.path.length > 10);
        assert.ok(events.some(e => e.type === 'explosion'));
        const damage = events.filter(e => e.type === 'damage' && e.playerKey === 'player1');
        assert.ok(damage.length > 0, 'player1 was hurt');
        assert.ok(damage.every(e => e.attackerKey === 'player2'));
        assert.equal(gameState.player1.health, 100 - damage.reduce((sum, e) => sum + e.amount, 0));
        assert.equal(gameState.player3.health, 100, 'player3 was far away');
    });
    /** Shoot at the ground a distance to the right of player1, from player2. */
    function shootBeside(gameState, terrain, distance) {
        const target = gameState.player1.turret;
        gameState.player1.turret = { ...target, x: target.x + distance, y: target.y + 21 };
        const shot = shotAt(gameState, terrain, 'player2', 'player1');
        gameState.player1.turret = target;
        gameState.lockedActions.player2 = [{ ...shot, lockedAt: 1000 }];
        return resolveRound(gameState, terrain);
    }
    it('drops a turret when a near miss digs into its pad, which stays level', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        const fromY = gameState.player1.turret.y;
        const before = [...terrain.heights];
        const events = shootBeside(gameState, terrain, 45);
        assert.equal(events.find(e => e.type === 'shot').outcome, 'terrain');

        const ground = events.find(e => e.type === 'terrain');
        before.splice(ground.first, ground.drops.length, ...ground.drops.map((drop, i) => before[ground.first + i] + drop));
        before.forEach((y, i) => assert.ok(Math.abs(y - terrain.heights[i]) < 1e-9, `the event gives the new ground at ${i}`));

        const fall = events.find(e => e.type === 'fall');
        const { turret } = gameState.player1;
        assert.equal(fall.playerKey, 'player1');
        assert.equal(fall.fromY, fromY);
        assert.equal(fall.toY, turret.y);
        assert.ok(turret.y > fromY + 1, `dropped ${turret.y - fromY}px`);
        const pad = terrain.heights.slice(50, 56);
        assert.ok(pad.every(y => y === pad[0]), 'the pad is level');
        assert.equal(turret.y, pad[0] - 21);
        assert.ok(events.indexOf(ground) < events.indexOf(fall));
        assert.ok(events.some(e => e.type === 'damage' && e.cause === 'fall' && e.attackerKey === 'player2' && e.points > 0), 'and takes fall damage, scored by the shooter');
    });
    it('leaves a turret alone when the crater misses its pad', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        const events = shootBeside(gameState, terrain, 130);
        assert.ok(events.some(e => e.type === 'terrain'));
        assert.ok(!events.some(e => e.type === 'fall'));
    });
    it('digs under a turret it hits directly, less than the same shot into the ground', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        const fromY = gameState.player1.turret.y;
        gameState.lockedActions.player2 = [{ ...shotAt(gameState, terrain, 'player2', 'player1'), lockedAt: 1000 }];
        const events = resolveRound(gameState, terrain);
        assert.equal(events.find(e => e.type === 'shot').outcome, 'turret');
        const drop = gameState.player1.turret.y - fromY;
        assert.ok(drop > 0 && drop < 33, `dropped ${drop}px`);
        const pad = terrain.heights.slice(50, 56);
        assert.ok(pad.every(y => y === pad[0]), 'it stands on a level pad in the crater');
        assert.deepEqual(events.filter(e => e.type === 'damage').map(e => e.cause), ['direct'], 'no fall damage on top');
    });
    it('teleports first, so a teleport dodges a shot aimed at the old position', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        gameState.lockedActions.player2 = [{ ...shotAt(gameState, terrain, 'player2', 'player1'), lockedAt: 1000 }];
        gameState.lockedActions.player1 = [{ type: 'teleport', slot: 30, lockedAt: 9000 }];
        const events = resolveRound(gameState, terrain);
        assert.equal(events[0].type, 'teleport');
        assert.equal(gameState.player1.turret.slot, 30);
        assert.equal(gameState.player1.health, 100);
    });
    it('levels the ground where a teleport lands', () => {
        const { gameState, terrain } = makeGame();
        for (let i = 150; i <= 155; i++) terrain.heights[i] = 700 - (i - 150) * 10;
        startPlainRound(gameState);
        gameState.lockedActions.player1 = [{ type: 'teleport', slot: 30, lockedAt: 1000 }];
        const [event] = resolveRound(gameState, terrain);
        assert.deepEqual(event.ground, { first: 150, drops: [-25, -15, -5, 5, 15, 25] });
        assert.equal(gameState.player1.turret.y, 675 - 21);
    });
    it('blocks a teleport into an occupied slot, or one right beside it', () => {
        for (const slot of [49, 50, 51]) {
            const { gameState, terrain } = makeGame();
            startPlainRound(gameState);
            gameState.lockedActions.player1 = [{ type: 'teleport', slot, lockedAt: 1000 }];
            const events = resolveRound(gameState, terrain);
            assert.deepEqual(events, [{ type: 'teleport-blocked', playerKey: 'player1', slot }]);
            assert.equal(gameState.player1.turret.slot, 10);
        }
    });
    it('still fires shots from players destroyed earlier in the round, and credits the kill', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        gameState.player1.health = 5;
        gameState.lockedActions.player2 = [{ ...shotAt(gameState, terrain, 'player2', 'player1'), lockedAt: 1000 }];
        gameState.lockedActions.player1 = [{ ...shotAt(gameState, terrain, 'player1', 'player2'), lockedAt: 2000 }];
        const events = resolveRound(gameState, terrain);
        const eliminated = events.findIndex(e => e.type === 'eliminated');
        assert.deepEqual(events[eliminated], { type: 'eliminated', playerKey: 'player1', killerKey: 'player2', points: KILL_POINTS });
        assert.equal(gameState.player2.kills, 1);
        assert.equal(gameState.player1.deaths, 1);
        const lastShot = events.findIndex(e => e.type === 'shot' && e.playerKey === 'player1');
        assert.ok(lastShot > eliminated, 'player1 fires after being destroyed');
        assert.ok(gameState.player2.health < 100, 'and the shot still hurts');
    });
    it('scores damage to others, more from further away, plus a bonus for a kill', () => {
        // player2 (slot 50) is 40 slots from player1 and 15 from player3 (slot 65)
        for (const [target, multiplier] of /** @type {const} */ ([['player1', 1.4], ['player3', 1]])) {
            const { gameState, terrain } = makeGame({ slots: [10, 50, 65] });
            startPlainRound(gameState);
            gameState.lockedActions.player2 = [{ ...shotAt(gameState, terrain, 'player2', target), lockedAt: 1000 }];
            gameState[target].health = 20;
            const events = resolveRound(gameState, terrain);
            const [hit] = events.filter(e => e.type === 'damage');
            assert.equal(hit.multiplier, multiplier);
            assert.equal(hit.points, Math.round(20 * multiplier), 'only the health there was to lose');
            assert.equal(gameState.player2.points, hit.points + KILL_POINTS);
        }
    });
    it('scores nothing for hurting yourself', () => {
        const { gameState, terrain } = makeGame();
        startPlainRound(gameState);
        gameState.player1.health = 1;
        gameState.lockedActions.player1 = [{ type: 'fire', angle: -Math.PI / 2, power: 0.2, lockedAt: 1000 }];
        const events = resolveRound(gameState, terrain);
        assert.ok(events.some(e => e.type === 'damage' && e.playerKey === 'player1' && e.points === 0));
        assert.deepEqual(events.at(-1), { type: 'eliminated', playerKey: 'player1', killerKey: null, points: 0 });
        assert.equal(gameState.player1.points, 0);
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
        const { gameState } = makeGame({ levels: [3, 3, 3], slots: [10, 40, 70, 90] });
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
    const damage = (playerKey, attackerKey, amount, multiplier = 1) => ({
        type: 'damage', playerKey, attackerKey, cause: 'blast', amount, health: 50,
        points: playerKey === attackerKey ? 0 : Math.round(amount * multiplier), multiplier
    });

    const nameOf4 = key => ({ player1: 'Pat', player2: 'Hal🤖', player3: 'Ava🤖', player4: 'Max🤖' })[key];

    it('names who destroyed whom first, without repeating their hits', () => {
        const events = [
            damage('player2', 'player3', 90),
            damage('player1', 'player1', 30),
            { type: 'eliminated', playerKey: 'player1', killerKey: null, points: 0 },
            damage('player3', 'player2', 20, 1.54),
            { type: 'eliminated', playerKey: 'player3', killerKey: 'player2', points: KILL_POINTS }
        ];
        assert.deepEqual(roundSummary(/** @type {any} */ (events), nameOf), 
            [`Hal🤖 destroyed Ava🤖 from distance: +${31 + KILL_POINTS} points`, 'Pat destroyed themself: no points', 'Ava🤖 hit Hal🤖: +90 points']);
    });
    it('then gives the points from hits, highest first, with none for self damage', () => {
        const events = [damage('player1', 'player2', 10), damage('player1', 'player2', 15), damage('player3', 'player1', 20, 1.5), damage('player2', 'player2', 40)];
        assert.deepEqual(roundSummary(/** @type {any} */ (events), nameOf), 
            ['Pat hit Ava🤖 from distance: +30 points', 'Hal🤖 hit Pat: +25 points', 'Hal🤖 hit themself: no points']);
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
            ['Hal🤖 hit Ava🤖: +50 points', 'Ava🤖 hit Max🤖: +40 points', 'Pat hit Hal🤖: +8 points']);
    });
    it('says when nobody was hit', () => {
        assert.deepEqual(roundSummary([], nameOf), ['No hits this round']);
    });
});
