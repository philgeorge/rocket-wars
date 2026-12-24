// core/rounds.js
// Plan-then-resolve rounds: everyone locks in one action (a shot or a teleport) during
// planning, then the actions play out in order. resolveRound works out the whole round in
// advance and returns a timeline of events for the scene to play back (or a server to send).
// Plain JavaScript with no Phaser or browser dependencies. Times are clock milliseconds passed
// in as `now`, so there are no timers here.

import { applyDamage, blastDamage, craterRadius, directHitDamage, explosionRadius, velocityFactor } from './damage.js';
import { updateWind } from './gameState.js';
import { flightConditions, simulateShot } from './trajectory.js';
import { digCrater, fallDamage, groundChange, groundYAt, isSlotFree, levelPad, turretPositionForSlot } from './terrain.js';
import { isLongShot, KILL_POINTS, longShotMultiplier } from './scoring.js';
import { applyBonus, balloonsTouched, HEAVY_STRENGTH, updateBalloons } from './bonusItems.js';
import { chooseCpuAction, plannedLockInTime } from './cpu.js';
import { alivePlayerKeys, gunTipPosition, humanPlayerKey, isCpuPlayer, placeTurret, playerKeyOf, roundWorld } from './players.js';

/**
 * An action as chosen during planning, before it is locked in.
 * @typedef {{ type: 'fire', angle: number, power: number, targetKey?: string } | { type: 'teleport', slot: number }} PlannedAction
 *   angle: radians, 0 = right, -π/2 = straight up; power: 0.1 to 1; targetKey: who a CPU is aiming at
 */

/**
 * A locked-in action. lockedAt is milliseconds after planning started: when the human locked
 * in, or a CPU's planned lock-in time (even if planning ended before then).
 * @typedef {PlannedAction & { lockedAt: number }} LockedAction
 */

/**
 * When a CPU will lock in during planning, and what it will do (null until it has terrain to
 * aim at).
 * @typedef {{ lockAt: number, action: PlannedAction|null }} CpuPlan
 */

/**
 * One thing that happens during a round's resolution, in the order it happens.
 * @typedef {{ type: 'teleport', playerKey: string, slot: number, fromX: number, fromY: number, toX: number, toY: number,
 *       ground: import('./terrain.js').GroundChange|null }
 *   | { type: 'teleport-blocked', playerKey: string, slot: number }
 *   | { type: 'shot', playerKey: string, angle: number, power: number, x: number, y: number, outcome: string,
 *       endX: number, endY: number, speed: number, duration: number, hitPlayerKey: string|null, path: Array<{x: number, y: number}>,
 *       heavy: boolean, missedBalloons: Array<{balloonId: number, step: number}> }
 *   | { type: 'bonus', playerKey: string, balloonId: number, kind: import('./bonusItems.js').BonusKind, x: number, y: number,
 *       step: number } & import('./bonusItems.js').BonusResult
 *   | { type: 'explosion', playerKey: string, kind: 'terrain'|'turret', x: number, y: number, radius: number }
 *   | { type: 'terrain' } & import('./terrain.js').GroundChange
 *   | { type: 'damage', playerKey: string, attackerKey: string|null, cause: 'direct'|'blast'|'fall', amount: number, health: number,
 *       points: number, multiplier: number }
 *   | { type: 'fall', playerKey: string, fromY: number, toY: number }
 *   | { type: 'eliminated', playerKey: string, killerKey: string|null, points: number }} RoundEvent
 *   points: what the attacker or killer scores for it; multiplier: the long shot multiplier in those points;
 *   step: index along the shot's path where it touched the balloon; missedBalloons: balloons it passed through that an
 *   earlier shot had already won
 */

/**
 * Start a round's planning phase: drift and replace the bonus item balloons, change the wind,
 * clear last round's actions and give each CPU its planned lock-in time. With terrain, each CPU also chooses its action now (aiming at
 * the terrain as it is at the start of planning).
 * @param {Record<string, any>} gameState
 * @param {number} now - Clock time in milliseconds
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @param {import('./terrain.js').Terrain} [terrain] - Needed for CPUs to choose their actions, and for balloons
 * @returns {{ lostBalloons: import('./bonusItems.js').Balloon[] }} Balloons that drifted away, where they went
 */
export function startRound(gameState, now, random = Math.random, terrain = undefined) {
    // Before the wind changes, so they drift with the wind just played
    const lostBalloons = terrain ? updateBalloons(gameState, terrain, random) : [];
    updateWind(/** @type {any} */ (gameState), random);
    startPlanningClock(gameState, now);
    gameState.lockedActions = {};
    gameState.cpuPlans = {};

    for (const key of alivePlayerKeys(gameState)) {
        if (!isCpuPlayer(gameState, key) || gameState[key].health <= 0) continue;
        const level = gameState.players[key].level ?? 3;
        gameState.cpuPlans[key] = {
            lockAt: plannedLockInTime(level, gameState.planningTimeLimit, random),
            action: terrain ? chooseCpuAction(gameState, key, terrain, random) : null
        };
    }
    return { lostBalloons };
}

/**
 * Restart the planning clock, for a round whose planning is only shown to the player later.
 * @param {Record<string, any>} gameState
 * @param {number} now - Clock time in milliseconds
 */
export function startPlanningClock(gameState, now) {
    gameState.phase = 'planning';
    gameState.planningStartTime = now;
}

/**
 * Milliseconds since planning started.
 * @param {Record<string, any>} gameState
 * @param {number} now
 * @returns {number}
 */
function planningElapsed(gameState, now) {
    return now - (gameState.planningStartTime ?? now);
}

/**
 * Seconds of planning left, never below 0.
 * @param {Record<string, any>} gameState
 * @param {number} now - Clock time in milliseconds
 * @returns {number}
 */
export function planningTimeRemaining(gameState, now) {
    const limit = gameState.planningTimeLimit;
    if (gameState.planningStartTime === null || gameState.planningStartTime === undefined) return limit;
    return Math.max(0, limit - planningElapsed(gameState, now) / 1000);
}

/**
 * Whether a player may lock in an action: planning is on, the player is alive and hasn't
 * locked in yet, and (when `now` is given) time hasn't run out.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @param {number} [now]
 * @returns {boolean}
 */
export function canPlayerAct(gameState, playerKey, now = undefined) {
    if (gameState.phase !== 'planning') return false;
    if (!alivePlayerKeys(gameState).includes(playerKey)) return false;
    if (!(gameState[playerKey]?.health > 0)) return false;
    if (gameState.lockedActions?.[playerKey]) return false;
    if (now !== undefined && planningTimeRemaining(gameState, now) <= 0) return false;
    return true;
}

/**
 * Lock in a player's action for this round.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @param {PlannedAction} action
 * @param {number} now - Clock time in milliseconds
 * @returns {boolean} False if the player can't act (see canPlayerAct)
 */
export function lockInAction(gameState, playerKey, action, now) {
    if (!canPlayerAct(gameState, playerKey, now)) return false;
    gameState.lockedActions[playerKey] = { ...action, lockedAt: planningElapsed(gameState, now) };
    return true;
}

/**
 * Lock in a CPU's planned action, with its planned time as lockedAt.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @returns {boolean} True if it was locked in now
 */
function lockInCpu(gameState, playerKey) {
    const plan = gameState.cpuPlans?.[playerKey];
    if (!plan || !plan.action || gameState.lockedActions[playerKey]) return false;
    if (!(gameState[playerKey]?.health > 0)) return false;
    gameState.lockedActions[playerKey] = { ...plan.action, lockedAt: plan.lockAt };
    return true;
}

/**
 * Lock in every CPU whose planned lock-in time has arrived, so the scene can show them as
 * Locked in.
 * @param {Record<string, any>} gameState
 * @param {number} now - Clock time in milliseconds
 * @returns {string[]} Keys of the CPUs locked in by this call
 */
export function lockInDueCpus(gameState, now) {
    const elapsed = planningElapsed(gameState, now);
    return Object.keys(gameState.cpuPlans || {})
        .filter(key => gameState.cpuPlans[key].lockAt <= elapsed && lockInCpu(gameState, key));
}

/**
 * Whether planning is over: the human has locked in, or time has run out.
 * @param {Record<string, any>} gameState
 * @param {number} now - Clock time in milliseconds
 * @returns {'human_locked'|'timeout'|null} Why planning is over, or null while it goes on
 */
export function shouldStartResolution(gameState, now) {
    if (gameState.phase !== 'planning') return null;
    const human = humanPlayerKey(gameState);
    if (human && gameState.lockedActions?.[human]) return 'human_locked';
    if (planningTimeRemaining(gameState, now) <= 0) return 'timeout';
    return null;
}

/**
 * Work out a whole round: CPUs still thinking lock in (keeping their planned times), then
 * every teleport happens, then every shot flies one at a time in lock-in order (ties in player
 * order), each against the terrain as earlier shots left it. Shots from players destroyed
 * earlier in the round still fire.
 *
 * Players score points for damage to others, including from falls their shots cause (see
 * scoring.js).
 *
 * Changes gameState (health, points, kills, deaths, turret positions) and the terrain to how they
 * are after the round. Pass copies if the scene still needs the state from before the round
 * to play back the timeline. Destroyed players stay in playersAlive: endRound removes them.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @returns {RoundEvent[]}
 */
export function resolveRound(gameState, terrain) {
    for (const key of Object.keys(gameState.cpuPlans || {})) lockInCpu(gameState, key);
    gameState.phase = 'resolving';

    /** @type {RoundEvent[]} */
    const events = [];
    const playerOrder = alivePlayerKeys(gameState);
    const actions = playerOrder
        .filter(key => gameState.lockedActions?.[key])
        .map(key => ({ key, action: /** @type {LockedAction} */ (gameState.lockedActions[key]) }))
        .sort((a, b) => a.action.lockedAt - b.action.lockedAt || playerOrder.indexOf(a.key) - playerOrder.indexOf(b.key));

    const eliminated = new Set(playerOrder.filter(key => !(gameState[key].health > 0)));

    // Teleports first, so a teleport dodges shots aimed at the old position
    for (const { key, action } of actions) {
        if (action.type !== 'teleport') continue;
        const turret = gameState[key].turret;
        const occupied = playerOrder.filter(other => other !== key && gameState[other].turret).map(other => gameState[other].turret.slot);
        if (!turret || !isSlotFree(terrain, action.slot, occupied)) {
            events.push({ type: 'teleport-blocked', playerKey: key, slot: action.slot });
            continue;
        }
        const from = { x: turret.x, y: turret.y };
        const before = [...terrain.heights];
        const moved = placeTurret(gameState, key, terrain, action.slot);
        const ground = groundChange(before, terrain.heights);
        events.push({ type: 'teleport', playerKey: key, slot: action.slot, fromX: from.x, fromY: from.y, toX: moved.x, toY: moved.y, ground });
    }

    const conditions = flightConditions(gameState.gravity, gameState.wind.current);
    const balloons = [...gameState.balloons];
    for (const { key, action } of actions) {
        if (action.type !== 'fire') continue;
        const shooter = gameState[key].turret;
        if (!shooter) continue;
        const { world, turrets, keyOfTurret } = roundWorld(gameState, terrain);
        const start = gunTipPosition(shooter, action.angle);
        const outcome = simulateShot({ ...start, angle: action.angle, power: action.power }, conditions, world, { recordPath: true });
        const hitPlayerKey = outcome.type === 'turret' ? keyOfTurret.get(outcome.turret) ?? null : null;
        // Used up before this shot wins anything, so it can't use a heavy shot it wins itself
        const heavy = gameState[key].heavyShots > 0;
        if (heavy) gameState[key].heavyShots--;
        const strength = heavy ? HEAVY_STRENGTH : 1;
        const touched = balloonsTouched(outcome.path, balloons);
        const isLeft = ({ balloon }) => gameState.balloons.includes(balloon);
        events.push({
            type: 'shot', playerKey: key, angle: action.angle, power: action.power, x: start.x, y: start.y,
            outcome: outcome.type, endX: outcome.x, endY: outcome.y, speed: outcome.speed, duration: outcome.time,
            hitPlayerKey, path: outcome.path, heavy,
            missedBalloons: touched.filter(touch => !isLeft(touch)).map(({ balloon, step }) => ({ balloonId: balloon.id, step }))
        });
        for (const { balloon, step } of touched.filter(isLeft)) {
            gameState.balloons = gameState.balloons.filter(other => other !== balloon);
            gameState.wonBalloons.push(balloon);
            const { id: balloonId, kind, x, y } = balloon;
            events.push({ type: 'bonus', playerKey: key, balloonId, kind, x, y, step, ...applyBonus(gameState, key, kind) });
        }
        if (outcome.type !== 'terrain' && outcome.type !== 'turret') continue;

        const kind = outcome.type;
        const radius = explosionRadius(kind, velocityFactor(outcome.speed), strength);
        events.push({ type: 'explosion', playerKey: key, kind, x: outcome.x, y: outcome.y, radius });

        /** @type {Record<string, string|null>} */
        const fatalBy = {};
        const hurt = (victimKey, amount, cause) => {
            const victim = gameState[victimKey];
            if (!(victim.health > 0)) return;
            const before = victim.health;
            // The bigger crater already makes falls longer, so they aren't multiplied
            applyDamage(gameState, victimKey, cause === 'fall' ? amount : Math.round(amount * strength), key);
            const done = before - victim.health;
            const multiplier = longShotMultiplier(Math.abs(victim.turret.slot - shooter.slot));
            const points = victimKey === key ? 0 : Math.round(done * multiplier);
            gameState[key].points += points;
            events.push({ type: 'damage', playerKey: victimKey, attackerKey: key, cause, amount: done, health: victim.health, points, multiplier });
            if (victim.health <= 0) fatalBy[victimKey] = victimKey === key ? null : key;
        };

        if (kind === 'turret' && hitPlayerKey) {
            hurt(hitPlayerKey, directHitDamage(outcome.distance ?? 0, velocityFactor(outcome.speed)), 'direct');
        }
        const others = turrets.filter(t => t !== outcome.turret);
        for (const { turret, damage } of blastDamage(outcome.x, outcome.y, radius, others)) {
            hurt(keyOfTurret.get(turret), damage, 'blast');
        }

        // Dig the crater. A direct hit lands above the ground, so its crater goes in the ground below
        const before = [...terrain.heights];
        const craterY = kind === 'turret' ? groundYAt(terrain, outcome.x) : outcome.y;
        digCrater(terrain, outcome.x, craterY, craterRadius(kind, velocityFactor(outcome.speed), strength));
        // Pads the crater reached settle level again, and their turrets drop with them
        for (const turret of turrets) levelPad(terrain, turret.slot);
        const ground = groundChange(before, terrain.heights);
        if (ground) events.push({ type: 'terrain', ...ground });

        for (const turret of turrets) {
            const victimKey = keyOfTurret.get(turret);
            const { y } = turretPositionForSlot(terrain, turret.slot);
            if (y === turret.y) continue;
            // A turret hit directly has already taken its damage: it drops without any more
            const damage = turret === outcome.turret ? 0 : fallDamage(y - turret.y);
            events.push({ type: 'fall', playerKey: victimKey, fromY: turret.y, toY: y });
            turret.y = y;
            if (damage > 0) hurt(victimKey, damage, 'fall');
        }

        for (const victimKey of playerOrder) {
            if (eliminated.has(victimKey) || gameState[victimKey].health > 0) continue;
            eliminated.add(victimKey);
            const killerKey = fatalBy[victimKey] ?? null;
            const points = killerKey ? KILL_POINTS : 0;
            if (killerKey) gameState[killerKey].points += points;
            events.push({ type: 'eliminated', playerKey: victimKey, killerKey, points });
        }
    }

    return events;
}

/**
 * Finish a round: remove destroyed players from playersAlive and move on to the next round
 * number. Check shouldGameEnd afterwards.
 * @param {Record<string, any>} gameState
 * @returns {string[]} Keys of the players removed
 */
export function endRound(gameState) {
    const removed = alivePlayerKeys(gameState).filter(key => !(gameState[key].health > 0));
    gameState.playersAlive = gameState.playersAlive.filter(num => gameState[playerKeyOf(num)].health > 0);
    for (const key of removed) {
        gameState[key].turret = null;
        gameState[key].slot = null;
    }
    gameState.lockedActions = {};
    gameState.cpuPlans = {};
    gameState.phase = null;
    gameState.planningStartTime = null;
    gameState.currentRound++;
    return removed;
}

/**
 * What a bonus did, for the round summary.
 * @param {Extract<RoundEvent, {type: 'bonus'}>} event
 * @returns {string}
 */
function bonusText({ kind, amount }) {
    switch (kind) {
        case 'health': return `won +${amount} health`;
        case 'points': return `won a bonus: +${amount} points`;
        case 'drain': return `drained opponents: −${amount} health`;
        case 'heavy': return 'won a heavy shot';
    }
}

/** The most lines a round summary has. */
export const SUMMARY_LINES = 3;

/**
 * A short summary of a resolved round, one line per thing that happened: who destroyed whom
 * first, then other hits, each with the points earned and in order of points, and saying which
 * were long shots, then the bonuses won, and last those who only hit themselves. Lines about the human player are always kept (up to the
 * limit), so their own hits show even when others hit harder.
 * @param {RoundEvent[]} events
 * @param {(playerKey: string) => string} nameOf - Display name of a player
 * @param {string|null} [humanKey] - The human player, whose lines are always kept
 * @returns {string[]} For example ["Hal🤖 destroyed Ava🤖: +56 points", "Pat hit Hal🤖 from distance: +18 points"],
 *   or ["No hits this round"]
 */
export function roundSummary(events, nameOf, humanKey = null) {
    // What each player did to each other player over the round. Hits and kills are always
    // credited to the player whose shot it was, so a player with no killer destroyed themself.
    /** @type {Map<string, {attackerKey: string, victimKey: string, points: number, destroyed: boolean, longShot: boolean}>} */
    const totals = new Map();
    for (const event of events) {
        if (event.type !== 'damage' && event.type !== 'eliminated') continue;
        const victimKey = event.playerKey;
        const attackerKey = (event.type === 'damage' ? event.attackerKey : event.killerKey) ?? victimKey;
        const pair = `${attackerKey}>${victimKey}`;
        const total = totals.get(pair) ?? { attackerKey, victimKey, points: 0, destroyed: false, longShot: false };
        total.points += event.points;
        if (event.type === 'eliminated') total.destroyed = true;
        else if (isLongShot(event.multiplier)) total.longShot = true;
        totals.set(pair, total);
    }

    const lines = [...totals.values()]
        .sort((a, b) => Number(b.destroyed) - Number(a.destroyed) || b.points - a.points)
        .map(({ attackerKey, victimKey, points, destroyed, longShot }) => {
            const target = attackerKey === victimKey ? 'themself' : nameOf(victimKey);
            const earned = points === 0 ? 'no points' : points === 1 ? '+1 point' : `+${points} points`;
            return {
                text: `${nameOf(attackerKey)} ${destroyed ? 'destroyed' : 'hit'} ${target}${longShot ? ' from distance' : ''}: ${earned}`,
                involves: [attackerKey, victimKey],
                last: attackerKey === victimKey && !destroyed
            };
        });
    for (const event of events) {
        if (event.type === 'bonus' && !event.wasted) lines.push({ text: `${nameOf(event.playerKey)} ${bonusText(event)}`, involves: [event.playerKey], last: false });
    }
    lines.sort((a, b) => Number(a.last) - Number(b.last));
    if (lines.length === 0) return ['No hits this round'];

    // Keep the human's lines first, then fill up with the rest, and show them in order
    const isHumans = (/** @type {{involves: string[]}} */ line) => humanKey !== null && line.involves.includes(humanKey);
    const kept = new Set([...lines.filter(isHumans), ...lines.filter(line => !isHumans(line))].slice(0, SUMMARY_LINES));
    return lines.filter(line => kept.has(line)).map(line => line.text);
}
