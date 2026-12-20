// core/rounds.js
// Plan-then-resolve rounds: everyone locks in one action (a shot or a teleport) during
// planning, then the actions play out in order. resolveRound works out the whole round in
// advance and returns a timeline of events for the scene to play back (or a server to send).
// Plain JavaScript with no Phaser or browser dependencies. Times are clock milliseconds passed
// in as `now`, so there are no timers here.

import { applyDamage, blastDamage, directHitDamage, explosionRadius, velocityFactor } from './damage.js';
import { updateWind } from './gameState.js';
import { flightConditions, simulateShot } from './trajectory.js';
import {
    advanceChunkDamage, findImpactChunkIndex, isChunkSelectable, resolveTurretSupport, startChunkDamage,
    CHUNK_DAMAGE_DURATION_MS
} from './terrain.js';
import { chooseCpuAction, plannedLockInTime } from './cpu.js';
import { alivePlayerKeys, gunTipPosition, humanPlayerKey, isCpuPlayer, placeTurret, playerKeyOf, roundWorld } from './players.js';

/**
 * An action as chosen during planning, before it is locked in.
 * @typedef {{ type: 'fire', angle: number, power: number } | { type: 'teleport', chunkIndex: number }} PlannedAction
 *   angle: radians, 0 = right, -π/2 = straight up; power: 0.1 to 1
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
 * @typedef {{ type: 'teleport', playerKey: string, chunkIndex: number, fromX: number, fromY: number, toX: number, toY: number }
 *   | { type: 'teleport-blocked', playerKey: string, chunkIndex: number }
 *   | { type: 'shot', playerKey: string, angle: number, power: number, x: number, y: number, outcome: string,
 *       endX: number, endY: number, speed: number, duration: number, hitPlayerKey: string|null, path: Array<{x: number, y: number}> }
 *   | { type: 'explosion', playerKey: string, kind: 'terrain'|'turret', x: number, y: number, radius: number }
 *   | { type: 'terrain', chunkIndex: number, fromY: number, toY: number, destroyed: boolean }
 *   | { type: 'damage', playerKey: string, attackerKey: string|null, cause: 'direct'|'blast'|'fall'|'collapse', amount: number, health: number }
 *   | { type: 'fall', playerKey: string, fromY: number, toY: number }
 *   | { type: 'eliminated', playerKey: string, killerKey: string|null }} RoundEvent
 */

/**
 * Start a round's planning phase: change the wind, clear last round's actions and give each
 * CPU its planned lock-in time. With terrain, each CPU also chooses its action now (aiming at
 * the terrain as it is at the start of planning).
 * @param {Record<string, any>} gameState
 * @param {number} now - Clock time in milliseconds
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @param {import('./players.js').RoundTerrain} [terrain] - Needed for CPUs to choose their actions
 */
export function startRound(gameState, now, random = Math.random, terrain = undefined) {
    updateWind(/** @type {any} */ (gameState), random);
    gameState.phase = 'planning';
    gameState.planningStartTime = now;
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
 * Sink a chunk to its damaged height straight away, using the same rules as the animated
 * version.
 * @param {import('./terrain.js').TerrainChunk} chunk
 */
function damageChunkNow(chunk) {
    startChunkDamage(chunk, 0);
    advanceChunkDamage(chunk, CHUNK_DAMAGE_DURATION_MS);
}

/**
 * Work out a whole round: CPUs still thinking lock in (keeping their planned times), then
 * every teleport happens, then every shot flies one at a time in lock-in order (ties in player
 * order), each against the terrain as earlier shots left it. Shots from players destroyed
 * earlier in the round still fire.
 *
 * Changes gameState (health, kills, deaths, turret positions) and terrain.chunks to how they
 * are after the round. Pass copies if the scene still needs the state from before the round
 * to play back the timeline. Destroyed players stay in playersAlive: endRound removes them.
 * @param {Record<string, any>} gameState
 * @param {import('./players.js').RoundTerrain} terrain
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
        const occupied = playerOrder.some(other => other !== key && gameState[other].turret?.chunkIndex === action.chunkIndex);
        if (!turret || occupied || !isChunkSelectable(terrain.chunks[action.chunkIndex])) {
            events.push({ type: 'teleport-blocked', playerKey: key, chunkIndex: action.chunkIndex });
            continue;
        }
        const from = { x: turret.x, y: turret.y };
        const moved = placeTurret(gameState, key, terrain.chunks, action.chunkIndex);
        events.push({ type: 'teleport', playerKey: key, chunkIndex: action.chunkIndex, fromX: from.x, fromY: from.y, toX: moved.x, toY: moved.y });
    }

    const conditions = flightConditions(gameState.gravity, gameState.wind.current);
    for (const { key, action } of actions) {
        if (action.type !== 'fire') continue;
        const shooter = gameState[key].turret;
        if (!shooter) continue;
        const { world, turrets, keyOfTurret } = roundWorld(gameState, terrain);
        const start = gunTipPosition(shooter, action.angle);
        const outcome = simulateShot({ ...start, angle: action.angle, power: action.power }, conditions, world, { recordPath: true });
        const hitPlayerKey = outcome.type === 'turret' ? keyOfTurret.get(outcome.turret) ?? null : null;
        events.push({
            type: 'shot', playerKey: key, angle: action.angle, power: action.power, x: start.x, y: start.y,
            outcome: outcome.type, endX: outcome.x, endY: outcome.y, speed: outcome.speed, duration: outcome.time,
            hitPlayerKey, path: outcome.path
        });
        if (outcome.type !== 'terrain' && outcome.type !== 'turret') continue;

        const kind = outcome.type;
        const radius = explosionRadius(kind, velocityFactor(outcome.speed));
        events.push({ type: 'explosion', playerKey: key, kind, x: outcome.x, y: outcome.y, radius });

        /** @type {Record<string, string|null>} */
        const fatalBy = {};
        const hurt = (victimKey, amount, cause, attackerKey) => {
            const victim = gameState[victimKey];
            if (!(victim.health > 0)) return;
            const before = victim.health;
            applyDamage(gameState, victimKey, amount, attackerKey);
            events.push({ type: 'damage', playerKey: victimKey, attackerKey, cause, amount: before - victim.health, health: victim.health });
            if (victim.health <= 0) fatalBy[victimKey] = attackerKey && attackerKey !== victimKey ? attackerKey : null;
        };

        if (kind === 'turret' && hitPlayerKey) {
            hurt(hitPlayerKey, directHitDamage(outcome.distance ?? 0, velocityFactor(outcome.speed)), 'direct', key);
        }
        const others = turrets.filter(t => t !== outcome.turret);
        for (const { turret, damage } of blastDamage(outcome.x, outcome.y, radius, others)) {
            hurt(keyOfTurret.get(turret), damage, 'blast', key);
        }

        if (kind === 'terrain') {
            const chunkIndex = findImpactChunkIndex(terrain.chunks, outcome.x, outcome.y);
            if (chunkIndex !== -1) {
                const chunk = terrain.chunks[chunkIndex];
                const fromY = chunk.y;
                damageChunkNow(chunk);
                events.push({ type: 'terrain', chunkIndex, fromY, toY: chunk.y, destroyed: chunk.destroyed });

                for (const turret of turrets) {
                    const victimKey = keyOfTurret.get(turret);
                    const support = resolveTurretSupport(turret, terrain.chunks);
                    if (support.kind === 'fall') {
                        events.push({ type: 'fall', playerKey: victimKey, fromY: turret.y, toY: support.targetY });
                        turret.y = support.targetY;
                    }
                    if (support.damage > 0) hurt(victimKey, support.damage, support.kind === 'collapse' ? 'collapse' : 'fall', null);
                }
            }
        }

        for (const victimKey of playerOrder) {
            if (eliminated.has(victimKey) || gameState[victimKey].health > 0) continue;
            eliminated.add(victimKey);
            events.push({ type: 'eliminated', playerKey: victimKey, killerKey: fatalBy[victimKey] ?? null });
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
        gameState[key].chunkIndex = null;
    }
    gameState.lockedActions = {};
    gameState.cpuPlans = {};
    gameState.phase = null;
    gameState.planningStartTime = null;
    gameState.currentRound++;
    return removed;
}

/** The most lines a round summary has. */
export const SUMMARY_LINES = 3;

/**
 * A short summary of a resolved round, one line per thing that happened: who destroyed whom
 * first, then the biggest total hits. Lines about the human player are always kept (up to the
 * limit), so their own hits show even when others hit harder.
 * @param {RoundEvent[]} events
 * @param {(playerKey: string) => string} nameOf - Display name of a player
 * @param {string|null} [humanKey] - The human player, whose lines are always kept
 * @returns {string[]} For example ["Hal🤖 destroyed Ava🤖", "Pat hit Hal🤖 for 12"], or
 *   ["No hits this round"]
 */
export function roundSummary(events, nameOf, humanKey = null) {
    /** @type {Array<{text: string, involves: string[]}>} In order of importance */
    const lines = [];
    const destroyedBy = new Map();
    for (const event of events) {
        if (event.type !== 'eliminated') continue;
        destroyedBy.set(event.playerKey, event.killerKey);
        lines.push(event.killerKey
            ? { text: `${nameOf(event.killerKey)} destroyed ${nameOf(event.playerKey)}`, involves: [event.killerKey, event.playerKey] }
            : { text: `${nameOf(event.playerKey)} was destroyed`, involves: [event.playerKey] });
    }

    // Total damage from each attacker to each player, biggest first. A hit by whoever then
    // destroyed that player is already told by the destroyed line.
    /** @type {Map<string, {attackerKey: string, victimKey: string, amount: number}>} */
    const totals = new Map();
    for (const event of events) {
        if (event.type !== 'damage' || !event.attackerKey) continue;
        if (destroyedBy.get(event.playerKey) === event.attackerKey) continue;
        const pair = `${event.attackerKey}>${event.playerKey}`;
        const total = totals.get(pair) ?? { attackerKey: event.attackerKey, victimKey: event.playerKey, amount: 0 };
        total.amount += event.amount;
        totals.set(pair, total);
    }
    for (const { attackerKey, victimKey, amount } of [...totals.values()].sort((a, b) => b.amount - a.amount)) {
        const target = attackerKey === victimKey ? 'themself' : nameOf(victimKey);
        lines.push({ text: `${nameOf(attackerKey)} hit ${target} for ${Math.round(amount)}`, involves: [attackerKey, victimKey] });
    }
    if (lines.length === 0) return ['No hits this round'];

    // Keep the human's lines first, then fill up with the rest, and show them in order
    const isHumans = (/** @type {{involves: string[]}} */ line) => humanKey !== null && line.involves.includes(humanKey);
    const kept = new Set([...lines.filter(isHumans), ...lines.filter(line => !isHumans(line))].slice(0, SUMMARY_LINES));
    return lines.filter(line => kept.has(line)).map(line => line.text);
}
