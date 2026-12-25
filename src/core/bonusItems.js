// core/bonusItems.js
// Bonus items: crates under balloons in the sky. A shot that touches one on its way past wins the
// bonus and flies on. This has the rules for where balloons go, how they drift and what each bonus
// does; rounds.js applies them. Plain JavaScript with no Phaser or browser dependencies.

import { distanceToLine } from './aim.js';
import { alivePlayerKeys } from './players.js';
import { groundYAt } from './terrain.js';

/** How close a missile has to pass to a balloon's centre to win it, in pixels. */
export const BALLOON_RADIUS = 30;

/** The closest to the top of the world a balloon goes, in pixels, to stay clear of the panels. */
export const BALLOON_MIN_Y = 160;

/**
 * What a crate can hold. smallPoints is what one holds, or gives, instead of something that would be
 * no use.
 * @typedef {'heavy'|'points'|'health'|'drain'|'cluster'|'freeTeleport'|'twoShots'|'teleportLeader'|'smallPoints'} BonusKind
 */

/**
 * A shot that does something different, loaded by winning it.
 * @typedef {'heavy'|'cluster'} SpecialShot
 */

/**
 * The kinds a new balloon can be, and how often each comes up compared with the others.
 * @type {Partial<Record<BonusKind, number>>}
 */
export const BONUS_WEIGHTS = {
    heavy: 4,
    points: 4,
    health: 2,
    drain: 2,
    cluster: 2,
    freeTeleport: 2,
    twoShots: 1,
    teleportLeader: 1
};
export const BONUS_KINDS = /** @type {BonusKind[]} */ (Object.keys(BONUS_WEIGHTS));

/** Kinds that do nothing until a later shot or round, so are no use in the last round. @type {BonusKind[]} */
const NEXT_ROUND_KINDS = ['heavy', 'cluster', 'freeTeleport', 'twoShots', 'teleportLeader'];

/** Health repaired, points scored, and health taken from each opponent. */
export const BONUS_HEALTH = 25;
export const BONUS_POINTS = 25;
export const SMALL_BONUS_POINTS = 10;
export const DRAIN_DAMAGE = 10;

/** How much more a heavy shot does than a normal one: damage, explosion and crater. */
export const HEAVY_STRENGTH = 1.5;

/**
 * @typedef {{ id: number, kind: BonusKind, x: number, y: number }} Balloon
 *   x and y: the centre of the balloon, in world pixels
 */

/**
 * What winning a bonus did.
 * @typedef {Object} BonusResult
 * @property {BonusKind} kind - What it gave, which is smallPoints for health won at full health
 * @property {number} amount - Health repaired, points scored, most taken from an opponent, or 1 for anything used later
 * @property {Array<{playerKey: string, amount: number}>} drained - Health taken from each opponent
 * @property {'destroyed'} [wasted] - Why it did nothing, if it didn't
 */

/**
 * Between rounds: drift the balloons with the wind the last round was played in, take away those
 * that are lost, and add new ones up to the number the game has. A replacement is a different kind
 * from the balloon it replaces, so it can't look as if that one never went. For the last round,
 * balloons with something for a later round change to a few points. Call it before the wind changes.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {Balloon[]} The balloons lost, where they drifted to
 */
export function updateBalloons(gameState, terrain, random = Math.random) {
    /** How far balloons drift for each unit of wind, in pixels. */
    const DRIFT_PER_WIND = 4;
    /** A balloon this close to the ground is lost, in pixels. */
    const CRASH_DISTANCE = 40;

    const drifted = gameState.balloons.map(balloon => ({ ...balloon, x: balloon.x + gameState.wind.current * DRIFT_PER_WIND }));
    const isLost = (/** @type {Balloon} */ { x, y }) => x < 0 || x > terrain.width || groundYAt(terrain, x) - y < CRASH_DISTANCE;
    gameState.balloons = drifted.filter(balloon => !isLost(balloon));
    const lost = drifted.filter(isLost);
    const isLastRound = gameState.currentRound >= gameState.maxRounds;
    if (isLastRound) {
        gameState.balloons = gameState.balloons.map(balloon => (NEXT_ROUND_KINDS.includes(balloon.kind) ? { ...balloon, kind: 'smallPoints' } : balloon));
    }
    const gone = [...gameState.wonBalloons, ...lost];
    gameState.wonBalloons = [];
    for (let i = 0; gameState.balloons.length < gameState.bonusItems; i++) {
        const kinds = BONUS_KINDS.filter(kind => kind !== gone[i]?.kind && !(isLastRound && NEXT_ROUND_KINDS.includes(kind)));
        gameState.balloons.push({
            id: gameState.nextBalloonId++,
            kind: pickKind(kinds, random),
            ...balloonPosition(gameState, terrain, gone, random)
        });
    }
    return lost;
}

/**
 * Pick a kind of bonus at random, allowing for how often each should come up.
 * @param {BonusKind[]} kinds
 * @param {import('./random.js').RandomSource} random
 * @returns {BonusKind}
 */
function pickKind(kinds, random) {
    let roll = random() * kinds.reduce((sum, kind) => sum + (BONUS_WEIGHTS[kind] ?? 0), 0);
    for (const kind of kinds) {
        roll -= BONUS_WEIGHTS[kind] ?? 0;
        if (roll < 0) return kind;
    }
    return kinds[kinds.length - 1];
}

/**
 * Where to put a new balloon: at a random height above the peaks, or lower between mountains when
 * they are tall, somewhere between the outermost bases so a genuine shot can reach it. It goes away
 * from the balloons that have just gone, if there is room between the bases.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @param {Balloon[]} gone - Balloons won or lost since the last round started
 * @param {import('./random.js').RandomSource} random
 * @returns {{x: number, y: number}}
 */
function balloonPosition(gameState, terrain, gone, random) {
    /** Balloons go at least this far above the highest peak... */
    const PEAK_CLEARANCE = 60;
    /** ...but can always go down to here, so tall peaks still leave a good depth of sky. */
    const ALWAYS_ALLOWED_Y = 360;
    /** Room left above the ground below, and between balloons, in pixels. */
    const GROUND_CLEARANCE = 80;
    const SPACING = 120;
    /** Distance to keep from balloons that have just gone, in pixels. */
    const GONE_DISTANCE = 300;
    const TRIES = 50;

    const bases = alivePlayerKeys(gameState).map(key => gameState[key].turret?.x).filter(x => x !== undefined);
    const left = bases.length > 0 ? Math.min(...bases) : 0;
    const right = bases.length > 0 ? Math.max(...bases) : terrain.width;
    const lowest = Math.max(Math.min(...terrain.heights) - PEAK_CLEARANCE, ALWAYS_ALLOWED_Y);

    let best = { x: (left + right) / 2, y: BALLOON_MIN_Y };
    let bestRoom = -Infinity;
    for (let i = 0; i < TRIES; i++) {
        const x = left + random() * (right - left);
        const y = BALLOON_MIN_Y + random() * (lowest - BALLOON_MIN_Y);
        const nearest = (/** @type {Balloon[]} */ others) => Math.min(...others.map(other => Math.hypot(other.x - x, other.y - y)));
        // 1 is enough room all round; only then does being away from the ones that have gone count
        const clear = Math.min(1, (groundYAt(terrain, x) - y) / GROUND_CLEARANCE, nearest(gameState.balloons) / SPACING);
        const room = clear < 1 ? clear : 1 + Math.min(1, nearest(gone) / GONE_DISTANCE);
        if (room >= 2) return { x, y };
        if (room > bestRoom) {
            best = { x, y };
            bestRoom = room;
        }
    }
    return best;
}

/**
 * The balloons a shot's path touches, in the order it reaches them.
 * @param {Array<{x: number, y: number}>} path - Its position at every step
 * @param {Balloon[]} balloons
 * @returns {Array<{balloon: Balloon, step: number}>} step: index along the path where it touches
 */
export function balloonsTouched(path, balloons) {
    return balloons
        .map(balloon => ({ balloon, step: path.findIndex((to, i) => i > 0 && distanceToLine(balloon, path[i - 1], to) <= BALLOON_RADIUS) }))
        .filter(({ step }) => step > 0)
        .sort((a, b) => a.step - b.step);
}

/**
 * Give a player a bonus. A player destroyed earlier in the round can still score points, drain
 * opponents and have the leader teleported, but anything for their own base or next shot is too late.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey - Who won it
 * @param {BonusKind} kind
 * @returns {BonusResult}
 */
export function applyBonus(gameState, playerKey, kind) {
    const player = gameState[playerKey];
    const destroyed = !(player.health > 0);
    if (kind === 'points' || kind === 'smallPoints') {
        const amount = kind === 'points' ? BONUS_POINTS : SMALL_BONUS_POINTS;
        player.points += amount;
        return { kind, amount, drained: [] };
    }
    if (kind === 'drain') {
        // Nobody can avoid this, so it never destroys anyone
        const drained = alivePlayerKeys(gameState)
            .filter(key => key !== playerKey && gameState[key].health > 1)
            .map(key => ({ playerKey: key, amount: Math.min(DRAIN_DAMAGE, gameState[key].health - 1) }));
        for (const { playerKey: key, amount } of drained) gameState[key].health -= amount;
        return { kind, amount: Math.max(0, ...drained.map(({ amount }) => amount)), drained };
    }
    if (kind === 'teleportLeader') {
        gameState.leaderTeleports.push(playerKey);
        return { kind, amount: 1, drained: [] };
    }
    if (destroyed) return { kind, amount: 0, drained: [], wasted: 'destroyed' };
    if (kind === 'heavy' || kind === 'cluster') {
        player.specialShots.push(kind);
        return { kind, amount: 1, drained: [] };
    }
    if (kind === 'twoShots' || kind === 'freeTeleport') {
        player[kind === 'twoShots' ? 'twoShots' : 'freeTeleports']++;
        return { kind, amount: 1, drained: [] };
    }
    if (player.health >= 100) return applyBonus(gameState, playerKey, 'smallPoints');
    const amount = Math.min(BONUS_HEALTH, 100 - player.health);
    player.health += amount;
    return { kind, amount, drained: [] };
}
