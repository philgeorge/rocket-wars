import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    BASE_SPREAD_SHARE, chooseBaseSlot, chooseCpuAction, chooseCpuPlayers, chooseShot, chooseTarget, cpuDisplayName, findIdealShot,
    levelCombinations, misjudgeHills, plannedLockInTime, targetWeights, updateAimError, CPU_SKILL, LOCK_IN_WINDOWS
} from '../../src/core/cpu.js';
import { CPU_NAMES } from '../../src/core/cpuNames.js';
import { MAX_CPUS } from '../../src/core/settings.js';
import { createSeededRandom } from '../../src/core/random.js';
import { gunTipPosition, roundWorld } from '../../src/core/players.js';
import { flightConditions, simulateShot } from '../../src/core/trajectory.js';
import { flatTerrain, makeGame } from './roundFixtures.js';

const sum = (values) => values.reduce((a, b) => a + b, 0);

describe('CPU names', () => {
    it('has at least 5 names at every level, so 5 CPUs at difficulty 1 or 5 always works', () => {
        for (const level of [1, 2, 3, 4, 5]) {
            assert.ok(CPU_NAMES.filter(entry => entry.level === level).length >= MAX_CPUS, `level ${level}`);
        }
    });
    it('has no repeated names', () => {
        const names = CPU_NAMES.map(entry => entry.name.toLowerCase());
        assert.equal(new Set(names).size, names.length);
    });
    it('shows the robot emoji straight after the name', () => {
        assert.equal(cpuDisplayName('Hal'), 'Hal🤖');
    });
});

describe('chooseCpuPlayers', () => {
    it('lists every level combination that averages the difficulty', () => {
        assert.deepEqual(levelCombinations(1, 4), [[4]]);
        const combos = levelCombinations(3, 3);
        assert.ok(combos.every(combo => sum(combo) === 9));
        assert.ok(combos.some(combo => combo.join() === '1,3,5'));
        assert.equal(levelCombinations(3, 5).length, 1);
    });
    it('chooses names whose levels average the game difficulty exactly, without repeats', () => {
        const random = createSeededRandom(1);
        for (let count = 1; count <= MAX_CPUS; count++) {
            for (let difficulty = 1; difficulty <= 5; difficulty++) {
                for (let game = 0; game < 20; game++) {
                    const cpus = chooseCpuPlayers(count, difficulty, random);
                    assert.equal(cpus.length, count);
                    assert.equal(sum(cpus.map(cpu => cpu.level)), count * difficulty);
                    assert.equal(new Set(cpus.map(cpu => cpu.name)).size, count);
                }
            }
        }
    });
    it('skips the human name, ignoring case', () => {
        const names = [
            { name: 'Hal', level: 3 }, { name: 'Ava', level: 3 }, { name: 'Roy', level: 3 }, { name: 'Ash', level: 3 }
        ];
        const random = createSeededRandom(2);
        for (let game = 0; game < 30; game++) {
            const cpus = chooseCpuPlayers(3, 3, random, 'hal', /** @type {any} */ (names));
            assert.ok(cpus.every(cpu => cpu.name !== 'Hal'));
        }
    });
    it('warns and uses the nearest mix when the names cannot average the difficulty', () => {
        const names = [{ name: 'Hal', level: 3 }, { name: 'Ava', level: 3 }, { name: 'Roy', level: 4 }];
        const warnings = [];
        const cpus = chooseCpuPlayers(2, 5, createSeededRandom(1), '', /** @type {any} */ (names), message => warnings.push(message));
        assert.deepEqual(cpus.map(cpu => cpu.level).sort(), [3, 4]);
        assert.equal(warnings.length, 1);
    });
    it('uses fewer CPUs when there are not enough names', () => {
        const names = [{ name: 'Hal', level: 3 }];
        const warnings = [];
        const cpus = chooseCpuPlayers(3, 3, createSeededRandom(1), '', /** @type {any} */ (names), message => warnings.push(message));
        assert.deepEqual(cpus.map(cpu => cpu.name), ['Hal']);
        assert.equal(warnings.length, 1);
    });
    it('does not warn when it matches exactly', () => {
        const warnings = [];
        chooseCpuPlayers(5, 5, createSeededRandom(1), '', undefined, message => warnings.push(message));
        assert.equal(warnings.length, 0);
    });
    it('gives every valid level mix a chance', () => {
        const random = createSeededRandom(3);
        const mixes = new Set();
        for (let game = 0; game < 400; game++) {
            mixes.add(chooseCpuPlayers(2, 3, random).map(cpu => cpu.level).join());
        }
        assert.deepEqual([...mixes].sort(), ['1,5', '2,4', '3,3', '4,2', '5,1']);
    });
});

describe('plannedLockInTime', () => {
    it('falls within the level window of the planning time', () => {
        const random = createSeededRandom(4);
        for (const level of [1, 2, 3, 4, 5]) {
            const [from, to] = LOCK_IN_WINDOWS[level];
            for (let i = 0; i < 50; i++) {
                const ms = plannedLockInTime(level, 30, random);
                assert.ok(ms >= from * 30000 && ms <= to * 30000, `level ${level}: ${ms}`);
            }
        }
        assert.equal(plannedLockInTime(5, 30, () => 0), 6000);
        assert.equal(plannedLockInTime(1, 30, () => 0.999999), 0.6 * 30000 + 0.35 * 30000 * 0.999999);
    });
});

describe('chooseBaseSlot', () => {
    it('chooses a free slot far from the other bases', () => {
        const terrain = flatTerrain();
        const random = createSeededRandom(5);
        for (let i = 0; i < 20; i++) {
            // The farthest free slot is 97 (edges kept clear), 87 slots from the base at 10
            const slot = chooseBaseSlot(terrain, [10], random);
            assert.ok(slot - 10 >= 87 * BASE_SPREAD_SHARE && slot <= 97, `chose ${slot}`);
        }
    });
    it('spreads many bases across the map, never bunched together', () => {
        for (let seed = 1; seed <= 10; seed++) {
            const random = createSeededRandom(seed);
            const terrain = flatTerrain(() => 700 - Math.round(random() * 200));
            const occupied = [30];
            for (let i = 1; i < 10; i++) occupied.push(chooseBaseSlot(terrain, occupied, random));
            const xs = occupied.map(i => i * 40).sort((a, b) => a - b);
            const closest = Math.min(...xs.slice(1).map((x, i) => x - xs[i]));
            assert.ok(closest >= 200, `seed ${seed}: bases ${closest}px apart`);
        }
    });
    it('prefers low ground when distance is equal', () => {
        // A deep valley in the middle and high ground everywhere else, with no other bases
        const terrain = flatTerrain(i => (i >= 48 && i <= 53 ? 750 : 300));
        assert.ok([48, 49, 50, 51, 52].includes(chooseBaseSlot(terrain, [], createSeededRandom(6), 3)));
    });
    it('returns -1 when nowhere is free', () => {
        const everySlot = Array.from({ length: 100 }, (_, i) => i);
        assert.equal(chooseBaseSlot(flatTerrain(), everySlot, Math.random), -1);
    });
});

describe('chooseTarget', () => {
    it('shares the weights among the choices that apply on the first round', () => {
        // player2 is in slot 50; player1 (slot 10) is weakest, player3 (slot 60) is nearest
        const { gameState } = makeGame({ levels: [3, 3, 3], slots: [10, 50, 60, 90] });
        gameState.player1.health = 40;
        const weights = targetWeights(gameState, 'player2');
        assert.ok(Math.abs(sum(Object.values(weights)) - 1) < 1e-9);
        assert.ok(Math.abs(weights.player3 - 0.25 / 0.5) < 1e-9); // nearest
        assert.ok(Math.abs(weights.player1 - 0.15 / 0.5) < 1e-9); // weakest
        assert.ok(Math.abs(weights.player4 - 0.10 / 0.5) < 1e-9); // any other
    });
    it('combines weights when one opponent fits several choices', () => {
        const { gameState } = makeGame({ levels: [3, 3], slots: [10, 50, 90] });
        gameState.player3.health = 50; // player3 is last round's target and the weakest
        gameState.cpuMemory.player2 = { targetKey: 'player3', aimError: { miss: 0, hills: 0 } };
        const weights = targetWeights(gameState, 'player2');
        assert.ok(weights.player3 > 0.65);
        assert.ok(Math.abs(sum(Object.values(weights)) - 1) < 1e-9);
    });
    it('mostly keeps shooting at last round\'s target', () => {
        const { gameState } = makeGame({ levels: [3, 3, 3], slots: [10, 50, 60, 90] });
        gameState.cpuMemory.player2 = { targetKey: 'player4', aimError: { miss: 0, hills: 0 } };
        const random = createSeededRandom(7);
        const counts = { player1: 0, player3: 0, player4: 0 };
        for (let i = 0; i < 2000; i++) counts[chooseTarget(gameState, 'player2', random)]++;
        // Everyone has full health, so the weakest choice falls through to anyone else (player1)
        assert.ok(counts.player4 > 900 && counts.player4 < 1100, JSON.stringify(counts));
        assert.ok(counts.player3 > 400 && counts.player3 < 600, JSON.stringify(counts));
        assert.ok(counts.player1 > 400 && counts.player1 < 600, JSON.stringify(counts));
    });
    it('gives the weakest choice to anyone else when no single opponent is weakest', () => {
        // player3 (slot 60) is nearest; player1 and player4 tie on the lowest health
        const { gameState } = makeGame({ levels: [3, 3, 3], slots: [10, 50, 60, 90] });
        gameState.player1.health = 40;
        gameState.player4.health = 40;
        const weights = targetWeights(gameState, 'player2');
        assert.ok(Math.abs(weights.player3 - 0.25 / 0.5) < 1e-9);
        assert.ok(Math.abs(weights.player1 - 0.25 / 0.5 / 2) < 1e-9);
        assert.ok(Math.abs(weights.player4 - 0.25 / 0.5 / 2) < 1e-9);
    });
    it('never targets itself or a destroyed player, and returns null with nobody left', () => {
        const { gameState } = makeGame({ levels: [3, 3] });
        gameState.player1.health = 0;
        const random = createSeededRandom(8);
        for (let i = 0; i < 50; i++) assert.equal(chooseTarget(gameState, 'player2', random), 'player3');
        gameState.player3.health = 0;
        assert.equal(chooseTarget(gameState, 'player2', random), null);
    });
});

describe('aiming', () => {
    it('finds a shot that lands on the target, with and without wind', () => {
        for (const wind of [0, 60, -60]) {
            const { gameState, terrain } = makeGame();
            gameState.wind.current = wind;
            const ideal = findIdealShot(gameState, 'player2', 'player1', terrain);
            assert.ok(ideal.miss < 25, `wind ${wind}: missed by ${ideal.miss}`);
            assert.ok(ideal.angle < -Math.PI / 2, 'aims left, towards the target');
        }
    });
    it('starts with a random aim error within the level\'s range, then shrinks it on the same target', () => {
        const { gameState } = makeGame({ levels: [1, 5] });
        const random = createSeededRandom(9);
        for (const key of ['player2', 'player3']) {
            const skill = CPU_SKILL[gameState.players[key].level];
            const first = updateAimError(gameState, key, 'player1', random);
            assert.ok(Math.abs(first.miss) >= skill.miss[0] && Math.abs(first.miss) <= skill.miss[1]);
            assert.ok(Math.abs(first.hills) <= skill.hills);
            const second = updateAimError(gameState, key, 'player1', random);
            assert.ok(Math.abs(second.miss - first.miss * (1 - skill.correction)) < 1e-9);
            assert.ok(Math.abs(second.hills - first.hills * (1 - skill.correction)) < 1e-9);
        }
    });
    it('starts a fresh aim error on a new target', () => {
        const { gameState } = makeGame();
        updateAimError(gameState, 'player2', 'player1', () => 0.999);
        const fresh = updateAimError(gameState, 'player2', 'player3', () => 0);
        assert.deepEqual(fresh, { miss: -CPU_SKILL[3].miss[0], hills: -CPU_SKILL[3].hills });
        assert.equal(gameState.cpuMemory.player2.targetKey, 'player3');
    });
    it('gets better at every level', () => {
        for (const level of [2, 3, 4, 5]) {
            const [weaker, stronger] = [CPU_SKILL[level - 1], CPU_SKILL[level]];
            assert.ok(stronger.miss[0] < weaker.miss[0] && stronger.miss[1] < weaker.miss[1], `level ${level} miss`);
            assert.ok(stronger.hills < weaker.hills && stronger.wobble < weaker.wobble, `level ${level} hills and wobble`);
            assert.ok(stronger.correction >= weaker.correction, `level ${level} correction`);
        }
    });
    it('aims to one side of the target by its aim error and wobble, near or far', () => {
        for (const slot of [16, 90]) {
            const { gameState, terrain } = makeGame({ levels: [1, 3], slots: [10, slot, 50] });
            const random = createSeededRandom(10);
            for (let round = 0; round < 5; round++) {
                const { spot } = chooseShot(gameState, 'player2', 'player1', terrain, random);
                const strayed = spot.x - gameState.player1.turret.x - gameState.cpuMemory.player2.aimError.miss;
                assert.ok(Math.abs(strayed) <= CPU_SKILL[1].wobble + 1e-9, `slot ${slot}: ${strayed}`);
            }
        }
    });
    it('misses on the side with room when the target is by the edge of the world', () => {
        const { gameState, terrain } = makeGame({ levels: [1, 3], slots: [1, 50, 90] });
        chooseShot(gameState, 'player2', 'player1', terrain, () => 0);
        assert.equal(gameState.cpuMemory.player2.aimError.miss, CPU_SKILL[1].miss[0]);
    });
    it('misjudges only the hills between it and where it aims', () => {
        // Hills 200px high around slots 30 and 70, on ground at 700
        const terrain = flatTerrain(i => (i === 30 || i === 70 ? 500 : 700));
        const from = { x: 400, y: 679 };
        const to = { x: 2000, y: 679 };
        const heightAt = (/** @type {number} */ error, /** @type {number} */ x) => misjudgeHills(terrain, from, to, error).heights[x / terrain.spacing];
        assert.equal(heightAt(0.5, 1200), 400);
        assert.equal(heightAt(-0.5, 1200), 600);
        assert.equal(heightAt(0.5, 2800), 500);
        assert.equal(heightAt(0.5, 800), 700);
        assert.equal(terrain.heights[1200 / terrain.spacing], 500, 'the real ground is unchanged');
    });
    it('hits a hill it thinks is lower, and clears one it thinks is higher', () => {
        const { gameState } = makeGame();
        // A tall hill close to the CPU, which only a steep shot clears
        const terrain = flatTerrain(i => (i === 44 || i === 45 ? 400 : 700));
        const target = gameState.player1.turret;
        const { world } = roundWorld(gameState, terrain);
        const outcomeFor = (/** @type {number} */ error) => {
            const seen = misjudgeHills(terrain, gameState.player2.turret, target, error);
            const { angle, power } = findIdealShot(gameState, 'player2', 'player1', seen);
            return simulateShot({ ...gunTipPosition(gameState.player2.turret, angle), angle, power }, flightConditions(gameState.gravity, 0), world);
        };
        const low = outcomeFor(-0.8);
        assert.ok(low.type === 'terrain' && low.x > 1700 && low.x < 1860, `stopped at ${low.x}`);
        assert.ok(Math.abs(outcomeFor(0.2).x - target.x) < 50);
    });
    it('a strong CPU closes in on its target over a few rounds', () => {
        const { gameState, terrain } = makeGame({ levels: [5, 5] });
        const random = createSeededRandom(11);
        const conditions = flightConditions(gameState.gravity, 0);
        const world = { terrain, turrets: [], width: terrain.width, height: terrain.height };
        const misses = [];
        for (let round = 0; round < 6; round++) {
            const { angle, power } = chooseShot(gameState, 'player2', 'player1', terrain, random);
            const outcome = simulateShot({ ...gunTipPosition(gameState.player2.turret, angle), angle, power }, conditions, world);
            misses.push(Math.abs(outcome.x - gameState.player1.turret.x));
        }
        assert.ok(misses[5] < 150, `misses: ${misses.map(m => m.toFixed(0)).join(', ')}`);
    });
    it('chooses a fire action at a living opponent', () => {
        const { gameState, terrain } = makeGame();
        const action = chooseCpuAction(gameState, 'player2', terrain, createSeededRandom(12));
        assert.equal(action.type, 'fire');
        assert.ok(['player1', 'player3'].includes(action.targetKey));
        assert.ok(action.power >= 0.1 && action.power <= 1);
        assert.ok(action.angle <= 0 && action.angle >= -Math.PI);
    });
});
