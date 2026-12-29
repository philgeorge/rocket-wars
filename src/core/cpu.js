// core/cpu.js
// CPU player decisions: which CPUs play, where they put their bases, when they lock in, who
// they shoot at and how well they aim. Every function takes a random source, so the
// behaviour can be tested with a seeded one. Starting values are to tune in play-testing.
// Plain JavaScript with no Phaser or browser dependencies.

import { CPU_NAMES } from './cpuNames.js';
import { distanceBetween } from './damage.js';
import { pickOne } from './random.js';
import { alivePlayerKeys, gunTipPosition, roundWorld } from './players.js';
import { flightConditions, simulateShot } from './trajectory.js';
import { listFreeSlots, slotAtX, slotGroundY, TURRET_HEIGHT_ABOVE_GROUND } from './terrain.js';

/** @typedef {1 | 2 | 3 | 4 | 5} Level */

/**
 * What a CPU has got wrong about a target.
 * miss: how far to one side of the target it aims, in pixels (negative is left).
 * hills: how wrongly it judges the height of the hills in between, as a share of their height:
 * -0.5 sees them half as high as they are, 0.5 half as high again.
 * @typedef {{ miss: number, hills: number }} AimError
 */

/** What a CPU remembers between rounds. @typedef {{ targetKey: string|null, aimError: AimError }} CpuMemory */

/**
 * When each level locks in, as fractions of the planning time: stronger CPUs decide sooner.
 * @type {Record<Level, [number, number]>}
 */
export const LOCK_IN_WINDOWS = {
    1: [0.60, 0.95],
    2: [0.50, 0.85],
    3: [0.40, 0.75],
    4: [0.30, 0.60],
    5: [0.20, 0.50]
};

/**
 * How well each level aims. Errors are distances on the ground rather than angles and powers, so
 * a CPU is no more accurate up close than far away.
 * miss: the least and most it aims to one side of a new target, in pixels.
 * hills: the most it misjudges the height of the hills in between, as a share of their height. Too
 * low and the shot can hit the hillside, too high and it goes well over.
 * correction: share of both errors removed when shooting at the same target again.
 * wobble: the most each shot strays from where it was aimed, in pixels, however well it knows the
 * target.
 * @type {Record<Level, { miss: [number, number], hills: number, correction: number, wobble: number }>}
 */
export const CPU_SKILL = {
    1: { miss: [150, 410], hills: 0.8, correction: 0.2, wobble: 90 },
    2: { miss: [135, 385], hills: 0.6, correction: 0.3, wobble: 80 },
    3: { miss: [110, 340], hills: 0.4, correction: 0.4, wobble: 65 },
    4: { miss: [80, 270], hills: 0.25, correction: 0.5, wobble: 50 },
    5: { miss: [53, 200], hills: 0.1, correction: 0.5, wobble: 43 }
};

/** Power range for a shot. */
const MIN_POWER = 0.1;
const MAX_POWER = 1;

const DEG = Math.PI / 180;

/**
 * Random number from -max to max.
 * @param {import('./random.js').RandomSource} random
 * @param {number} max
 * @returns {number}
 */
function spread(random, max) {
    return (random() * 2 - 1) * max;
}

/**
 * Display name for a CPU, e.g. "Hal🤖".
 * @param {string} name
 * @returns {string}
 */
export function cpuDisplayName(name) {
    /** Shown straight after every CPU name, e.g. "Hal🤖". */
    const CPU_EMOJI = '🤖';

    return `${name}${CPU_EMOJI}`;
}

/**
 * Every way to give `count` CPUs a level each (in order) so the levels average `difficulty`,
 * or every way at all without a difficulty.
 * @param {number} count
 * @param {number} [difficulty]
 * @returns {Level[][]}
 */
export function levelCombinations(count, difficulty = undefined) {
    /** @type {Level[][]} */
    let combos = [[]];
    for (let i = 0; i < count; i++) {
        combos = combos.flatMap(combo => [1, 2, 3, 4, 5].map(level => [...combo, /** @type {Level} */ (level)]));
    }
    if (difficulty === undefined) return combos;
    return combos.filter(combo => combo.reduce((sum, level) => sum + level, 0) === count * difficulty);
}

/**
 * Choose the CPU players for a game: their levels average the game difficulty exactly, no
 * two share a name, and none has the human's name. If the names can't do that (say the list
 * has been cut down), it warns and uses the nearest it can: the average closest to the
 * difficulty, and fewer CPUs only if there aren't enough names.
 * @param {number} count - How many CPUs
 * @param {number} difficulty - Game difficulty, 1 to 5
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @param {string} [humanName=''] - Left out of the names (case ignored)
 * @param {import('./cpuNames.js').CpuName[]} [names=CPU_NAMES]
 * @param {(message: string) => void} [warn] - Told when it can't match exactly
 * @returns {import('./cpuNames.js').CpuName[]} In player order
 */
export function chooseCpuPlayers(count, difficulty, random = Math.random, humanName = '', names = CPU_NAMES, warn = () => {}) {
    const human = humanName.trim().toLowerCase();
    const available = names.filter(entry => entry.name.toLowerCase() !== human);
    const countAt = level => available.filter(entry => entry.level === level).length;
    const possible = (/** @type {Level[]} */ combo) => combo.every(level => combo.filter(l => l === level).length <= countAt(level));

    let combos = levelCombinations(count, difficulty).filter(possible);
    if (combos.length === 0) {
        const cpus = Math.min(count, available.length);
        const all = levelCombinations(cpus).filter(possible);
        const gap = (/** @type {Level[]} */ combo) => Math.abs(combo.reduce((sum, level) => sum + level, 0) - cpus * difficulty);
        const nearest = Math.min(...all.map(gap));
        combos = all.filter(combo => gap(combo) === nearest);
        warn(`No CPU names for ${count} CPUs averaging level ${difficulty}: using ${cpus} CPUs as close to it as the names allow`);
    }
    if (combos.length === 0) return [];

    const chosen = [];
    for (const level of pickOne(combos, random)) {
        const unused = available.filter(entry => entry.level === level && !chosen.includes(entry));
        chosen.push(pickOne(unused, random));
    }
    return chosen;
}

/**
 * When a CPU will lock in, a random point in its level's window.
 * @param {number} level - 1 to 5
 * @param {number} planningTimeLimit - Seconds
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {number} Milliseconds after planning starts
 */
export function plannedLockInTime(level, planningTimeLimit, random = Math.random) {
    const [from, to] = LOCK_IN_WINDOWS[/** @type {Level} */ (level)] ?? LOCK_IN_WINDOWS[3];
    return (from + (to - from) * random()) * planningTimeLimit * 1000;
}

/** A CPU only considers base spots at least this share as far from other bases as the farthest spot. */
export const BASE_SPREAD_SHARE = 0.75;

/**
 * Choose where a CPU puts its base. Bases spread across the map first: only slots at least
 * BASE_SPREAD_SHARE as far from the nearest other base as the farthest free slot are
 * considered. Among those it prefers low slots with neighbours of a similar height, and
 * picks at random among the best few.
 * @param {import('./terrain.js').Terrain} terrain
 * @param {number[]} occupied - Slots with a base in already
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @param {number} [bestFew=4] - How many of the best slots to choose among
 * @returns {number} Slot, or -1 if none is free
 */
export function chooseBaseSlot(terrain, occupied, random = Math.random, bestFew = 4) {
    const slots = listFreeSlots(terrain);
    let candidates = listFreeSlots(terrain, occupied);
    // Keep away from the very edges when there is room, so shots have somewhere to land
    const inland = candidates.filter(slot => slot >= 2 && slot < slots.length - 2);
    if (inland.length > 0) candidates = inland;
    if (candidates.length === 0) return -1;

    const nearestBase = slot => (occupied.length === 0 ? Infinity
        : Math.min(...occupied.map(other => Math.abs(slot - other))));
    const farthest = Math.max(...candidates.map(nearestBase));
    const spreadOut = candidates.filter(slot => nearestBase(slot) >= farthest * BASE_SPREAD_SHARE);

    const groundY = slots.map(slot => slotGroundY(terrain, slot));
    const ys = spreadOut.map(slot => groundY[slot]);
    const highest = Math.min(...ys);
    const lowest = Math.max(...ys);
    const scored = spreadOut.map(slot => {
        const low = lowest > highest ? (groundY[slot] - highest) / (lowest - highest) : 1;
        const neighbours = [groundY[slot - 1], groundY[slot + 1]].filter(y => y !== undefined);
        const bump = Math.max(0, ...neighbours.map(y => Math.abs(y - groundY[slot])));
        const flat = 1 / (1 + bump / 10);
        return { slot, score: low + flat };
    });
    scored.sort((a, b) => b.score - a.score);
    return pickOne(scored.slice(0, bestFew), random).slot;
}

/**
 * Choose who a CPU shoots at this round, weighted towards last round's target, then the
 * nearest, then the weakest, then anyone else. An opponent that fits several choices gets
 * their combined weight. With no single weakest opponent, the weakest choice's weight goes to
 * "anyone else"; other choices that don't apply share their weight among the rest.
 * @param {Record<string, any>} gameState
 * @param {string} cpuKey
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {string|null} Target's key, or null if there are no opponents left
 */
export function chooseTarget(gameState, cpuKey, random = Math.random) {
    const weights = targetWeights(gameState, cpuKey);
    const keys = Object.keys(weights);
    if (keys.length === 0) return null;
    let roll = random() * keys.reduce((sum, key) => sum + weights[key], 0);
    for (const key of keys) {
        roll -= weights[key];
        if (roll < 0) return key;
    }
    return keys[keys.length - 1];
}

/**
 * Chance of a CPU choosing each living opponent as its target (see chooseTarget).
 * @param {Record<string, any>} gameState
 * @param {string} cpuKey
 * @returns {Record<string, number>} Opponent key to chance, adding up to 1
 */
export function targetWeights(gameState, cpuKey) {
    /** Starting target weights, shared among the choices that apply. */
    const TARGET_WEIGHTS = { lastTarget: 0.50, nearest: 0.25, weakest: 0.15, other: 0.10 };

    const self = gameState[cpuKey].turret;
    const opponents = alivePlayerKeys(gameState).filter(key => key !== cpuKey && gameState[key].health > 0);
    if (opponents.length === 0) return {};

    const distance = key => {
        const turret = gameState[key].turret;
        return self && turret ? distanceBetween(self.x, self.y, turret.x, turret.y) : Infinity;
    };
    const nearest = opponents.reduce((best, key) => (distance(key) < distance(best) ? key : best));
    // Only a single opponent with the lowest health counts as the weakest
    const lowestHealth = Math.min(...opponents.map(key => gameState[key].health));
    const lowest = opponents.filter(key => gameState[key].health === lowestHealth);
    const weakest = lowest.length === 1 ? lowest : [];
    const lastTarget = gameState.cpuMemory?.[cpuKey]?.targetKey;
    const others = opponents.filter(key => key !== nearest && !weakest.includes(key) && key !== lastTarget);

    /** @type {Array<{ weight: number, members: string[] }>} */
    const choices = [
        { weight: TARGET_WEIGHTS.lastTarget, members: opponents.includes(lastTarget) ? [lastTarget] : [] },
        { weight: TARGET_WEIGHTS.nearest, members: [nearest] },
        { weight: TARGET_WEIGHTS.weakest, members: weakest },
        // With no single weakest opponent, its weight falls through to anyone else
        { weight: TARGET_WEIGHTS.other + (weakest.length === 0 ? TARGET_WEIGHTS.weakest : 0), members: others }
    ].filter(choice => choice.members.length > 0);
    const total = choices.reduce((sum, choice) => sum + choice.weight, 0);

    /** @type {Record<string, number>} */
    const result = Object.fromEntries(opponents.map(key => [key, 0]));
    for (const choice of choices) {
        for (const key of choice.members) result[key] += choice.weight / total / choice.members.length;
    }
    return result;
}

/**
 * Find the shot that lands closest to a target, by simulating candidate angles and powers
 * against the current terrain and wind: a coarse search, then a finer one around the best.
 * @param {Record<string, any>} gameState
 * @param {string} cpuKey
 * @param {string} targetKey
 * @param {import('./terrain.js').Terrain} terrain
 * @returns {{ angle: number, power: number, miss: number }} Angle in radians; miss is how far from the target it lands, in pixels
 */
export function findIdealShot(gameState, cpuKey, targetKey, terrain) {
    /** Launch angles to consider, in degrees above the horizontal: flat shots to high lobs. */
    const MIN_STEEP = 20;
    const MAX_STEEP = 80;

    const self = gameState[cpuKey].turret;
    const target = gameState[targetKey].turret;
    const { world } = roundWorld(gameState, terrain);
    const conditions = flightConditions(gameState.gravity, gameState.wind.current);

    const score = (angleDeg, power) => {
        /** A CPU avoids shots landing this close to itself, in pixels. */
        const SELF_SAFE_DISTANCE = 150;

        const angle = angleDeg * DEG;
        const outcome = simulateShot({ ...gunTipPosition(self, angle), angle, power }, conditions, world);
        const miss = outcome.type === 'turret' && outcome.turret === target
            ? 0
            : distanceBetween(outcome.x, outcome.y, target.x, target.y);
        const tooClose = distanceBetween(outcome.x, outcome.y, self.x, self.y) < SELF_SAFE_DISTANCE;
        return { angleDeg, power, miss, rank: miss + (tooClose ? 10000 : 0) };
    };

    // Aim up and towards the target's side
    const facing = target.x >= self.x ? 1 : -1;
    const toAngle = steep => (facing > 0 ? -steep : -180 + steep);
    let best = null;
    for (let steep = MIN_STEEP; steep <= MAX_STEEP; steep += 5) {
        for (let power = 0.2; power <= 1.0001; power += 0.1) {
            const candidate = score(toAngle(steep), power);
            if (!best || candidate.rank < best.rank) best = candidate;
        }
    }
    const coarse = best;
    for (let dAngle = -6; dAngle <= 6; dAngle += 2) {
        for (let dPower = -0.06; dPower <= 0.0601; dPower += 0.02) {
            const angleDeg = Math.max(-180, Math.min(0, coarse.angleDeg + dAngle));
            const power = Math.max(MIN_POWER, Math.min(MAX_POWER, coarse.power + dPower));
            const candidate = score(angleDeg, power);
            if (candidate.rank < best.rank) best = candidate;
        }
    }
    return { angle: best.angleDeg * DEG, power: best.power, miss: best.miss };
}

/**
 * Update a CPU's aim error for a shot at a target: a new target starts with random errors within
 * the level's limits, always at least a little to one side; the same target as last round keeps
 * them, shrunk by the level's correction rate. Stores the result in gameState.cpuMemory.
 * @param {Record<string, any>} gameState
 * @param {string} cpuKey
 * @param {string} targetKey
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {AimError}
 */
export function updateAimError(gameState, cpuKey, targetKey, random = Math.random) {
    const skill = skillOf(gameState, cpuKey);
    gameState.cpuMemory = gameState.cpuMemory || {};
    /** @type {CpuMemory|undefined} */
    const memory = gameState.cpuMemory[cpuKey];
    /** @type {AimError} */
    let aimError;
    if (memory && memory.targetKey === targetKey) {
        const kept = 1 - skill.correction;
        aimError = { miss: memory.aimError.miss * kept, hills: memory.aimError.hills * kept };
    } else {
        const [least, most] = skill.miss;
        const side = random() < 0.5 ? -1 : 1;
        aimError = { miss: side * (least + random() * (most - least)), hills: spread(random, skill.hills) };
    }
    gameState.cpuMemory[cpuKey] = { targetKey, aimError };
    return aimError;
}

/**
 * How well a CPU aims, from its level.
 * @param {Record<string, any>} gameState
 * @param {string} cpuKey
 */
function skillOf(gameState, cpuKey) {
    return CPU_SKILL[/** @type {Level} */ (gameState.players?.[cpuKey]?.level)] ?? CPU_SKILL[3];
}

/**
 * The ground as a CPU sees it: any hills between it and where it is aiming are higher or lower than
 * they really are. A hill is whatever rises above a straight line between the two.
 * @param {import('./terrain.js').Terrain} terrain - Not changed
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} hillError - See AimError
 * @returns {import('./terrain.js').Terrain}
 */
export function misjudgeHills(terrain, from, to, hillError) {
    const left = Math.min(from.x, to.x);
    const right = Math.max(from.x, to.x);
    const heights = terrain.heights.map((y, i) => {
        const x = i * terrain.spacing;
        if (x <= left || x >= right) return y;
        const lineY = TURRET_HEIGHT_ABOVE_GROUND + from.y + (to.y - from.y) * (x - from.x) / (to.x - from.x);
        return y < lineY ? lineY - (lineY - y) * (1 + hillError) : y;
    });
    return { ...terrain, heights };
}

/**
 * Choose a CPU's shot at a target, like a person who knows roughly where it is: pick a spot to
 * one side of it by the CPU's aim error, plus a little wobble on every shot, then find the shot
 * that would land there if the hills were as high as the CPU thinks.
 * @param {Record<string, any>} gameState
 * @param {string} cpuKey
 * @param {string} targetKey
 * @param {import('./terrain.js').Terrain} terrain
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {{ angle: number, power: number, spot: { x: number, y: number } }} Angle in radians; spot is where it aimed
 */
export function chooseShot(gameState, cpuKey, targetKey, terrain, random = Math.random) {
    /** Closest to the edge of the world a CPU aims, in pixels. */
    const EDGE = 20;

    const target = gameState[targetKey].turret;
    const aimError = updateAimError(gameState, cpuKey, targetKey, random);
    const isInside = (/** @type {number} */ x) => x >= EDGE && x <= terrain.width - EDGE;
    // Near the edge of the world, miss on the side that has room
    if (!isInside(target.x + aimError.miss) && isInside(target.x - aimError.miss)) aimError.miss *= -1;
    const aimX = target.x + aimError.miss + spread(random, skillOf(gameState, cpuKey).wobble);
    const x = Math.max(EDGE, Math.min(terrain.width - EDGE, aimX));
    const slot = slotAtX(terrain, x);
    const spot = { x, y: slotGroundY(terrain, slot) - TURRET_HEIGHT_ABOVE_GROUND, slot };

    // Plan as if the target were at the spot, over the hills as the CPU sees them
    const imagined = { ...gameState, [targetKey]: { ...gameState[targetKey], turret: spot } };
    const seen = misjudgeHills(terrain, gameState[cpuKey].turret, spot, aimError.hills);
    const { angle, power } = findIdealShot(imagined, cpuKey, targetKey, seen);
    return { angle, power, spot };
}

/**
 * Choose a CPU's action for this round. v1 CPUs always fire.
 * @param {Record<string, any>} gameState
 * @param {string} cpuKey
 * @param {import('./terrain.js').Terrain} terrain
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {{ type: 'fire', angle: number, power: number, targetKey: string } | null} Null if there is nobody to shoot at
 */
export function chooseCpuAction(gameState, cpuKey, terrain, random = Math.random) {
    if (!gameState[cpuKey]?.turret) return null;
    const targetKey = chooseTarget(gameState, cpuKey, random);
    if (!targetKey || !gameState[targetKey].turret) return null;
    const { angle, power } = chooseShot(gameState, cpuKey, targetKey, terrain, random);
    return { type: 'fire', angle, power, targetKey };
}
