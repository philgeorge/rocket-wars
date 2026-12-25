// core/rounds.js
// Plan-then-resolve rounds: everyone locks in an action (a shot or a teleport, or more with a bonus)
// during planning, then the actions play out in order. resolveRound works out the whole round in
// advance and returns a timeline of events for the scene to play back (or a server to send).
// Plain JavaScript with no Phaser or browser dependencies. Times are clock milliseconds passed
// in as `now`, so there are no timers here.

import { applyDamage, blastDamage, craterRadius, directHitDamage, explosionRadius, velocityFactor } from './damage.js';
import { updateWind } from './gameState.js';
import { finishFlight, flightConditions, launch } from './trajectory.js';
import { digCrater, fallDamage, groundChange, groundYAt, isSlotFree, listFreeSlots, levelPad, turretPositionForSlot } from './terrain.js';
import { isLongShot, KILL_POINTS, longShotMultiplier } from './scoring.js';
import { applyBonus, balloonsTouched, HEAVY_STRENGTH, updateBalloons } from './bonusItems.js';
import { CLUSTER_STRENGTH, simulateCluster } from './cluster.js';
import { chooseCpuAction, plannedLockInTime } from './cpu.js';
import { pickOne } from './random.js';
import { alivePlayerKeys, gunTipPosition, humanPlayerKey, isCpuPlayer, placeTurret, playerKeyOf, roundWorld } from './players.js';

/**
 * An action as chosen during planning, before it is locked in.
 * @typedef {{ type: 'fire', angle: number, power: number, targetKey?: string } | { type: 'teleport', slot: number }} PlannedAction
 *   angle: radians, 0 = right, -π/2 = straight up; power: 0.1 to 1; targetKey: who a CPU is aiming at
 */

/**
 * A locked-in action. lockedAt is milliseconds after planning started: when the human locked
 * in, or a CPU's planned lock-in time (even if planning ended before then). fromSlot: for the human's
 * shots, the base it was aimed from, which they may have left by the time it flies.
 * @typedef {PlannedAction & { lockedAt: number, fromSlot?: number }} LockedAction
 */

/**
 * What a player can still do this round. shots: how many; shotNumber: which one is next, of
 * shotCount; canTeleport and isTeleportFree: a free one leaves them their shots.
 * @typedef {{ shots: number, shotNumber: number, shotCount: number, canTeleport: boolean, isTeleportFree: boolean }} ActionsLeft
 */

/**
 * When a CPU will lock in during planning, and what it will do (null until it has terrain to
 * aim at).
 * @typedef {{ lockAt: number, action: PlannedAction|null }} CpuPlan
 */

/**
 * One thing that happens during a round's resolution, in the order it happens.
 * @typedef {{ type: 'teleport', playerKey: string, slot: number, fromX: number, fromY: number, toX: number, toY: number,
 *       ground: import('./terrain.js').GroundChange|null, causedBy: string|null }
 *   | { type: 'teleport-blocked', playerKey: string, slot: number }
 *   | { type: 'shot', playerKey: string, angle: number, power: number, x: number, y: number, outcome: string,
 *       endX: number, endY: number, speed: number, duration: number, hitPlayerKey: string|null, path: Array<{x: number, y: number}>,
 *       special: import('./bonusItems.js').SpecialShot|null, splitStep: number, missedBalloons: Array<{balloonId: number, step: number}> }
 *   | { type: 'bonus', playerKey: string, balloonId: number, x: number, y: number,
 *       step: number } & import('./bonusItems.js').BonusResult
 *   | { type: 'explosion', playerKey: string, kind: 'terrain'|'turret', x: number, y: number, radius: number }
 *   | { type: 'terrain' } & import('./terrain.js').GroundChange
 *   | { type: 'damage', playerKey: string, attackerKey: string|null, cause: 'direct'|'blast'|'fall', amount: number, health: number,
 *       points: number, multiplier: number }
 *   | { type: 'fall', playerKey: string, fromY: number, toY: number }
 *   | { type: 'eliminated', playerKey: string, killerKey: string|null, points: number }} RoundEvent
 *   points: what the attacker or killer scores for it; multiplier: the long shot multiplier in those points;
 *   step: index along the shot's path where it touched the balloon; missedBalloons: balloons it passed through that an
 *   earlier shot had already won; splitStep: 0, or for the extra missiles of a cluster shot, how many steps after launch
 *   its path starts, each following the main one's event and effects; causedBy: who won the bonus that teleported the
 *   leader, or null for a teleport the player chose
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
    gameState.finishedPlanning = [];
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
 * The bonuses that give a player more to do this round. CPU players can win them, but never use them.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @returns {{ hasTwoShots: boolean, hasFreeTeleport: boolean }}
 */
function extraActions(gameState, playerKey) {
    const { twoShots, freeTeleports } = gameState[playerKey];
    const canUse = !isCpuPlayer(gameState, playerKey);
    return { hasTwoShots: canUse && twoShots > 0, hasFreeTeleport: canUse && freeTeleports > 0 };
}

/**
 * What a player can still do this round, going by what they have locked in and the bonuses they hold:
 * one shot or a teleport, two shots with that bonus, and with a free teleport, a move as well as
 * their shots, in either order.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @returns {ActionsLeft}
 */
export function actionsLeft(gameState, playerKey) {
    const { hasTwoShots, hasFreeTeleport } = extraActions(gameState, playerKey);
    const locked = gameState.lockedActions?.[playerKey] ?? [];
    const fired = locked.filter(({ type }) => type === 'fire').length;
    const hasMoved = fired < locked.length;
    const shotCount = hasTwoShots ? 2 : 1;
    return {
        // Never below 0, as the bonus has gone once the round is worked out
        shots: hasMoved && !hasFreeTeleport ? 0 : Math.max(0, shotCount - fired),
        shotNumber: fired + 1,
        shotCount,
        canTeleport: !hasMoved && (hasFreeTeleport || fired === 0),
        isTeleportFree: hasFreeTeleport
    };
}

/**
 * The base slot a player will be in when the shots start: where they have chosen to teleport, or where they are.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @returns {number|undefined}
 */
function plannedSlot(gameState, playerKey) {
    const move = gameState.lockedActions?.[playerKey]?.find(({ type }) => type === 'teleport');
    return move?.slot ?? gameState[playerKey].turret?.slot;
}

/**
 * Whether a player has finished planning: they have locked something in and have nothing left to do.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @returns {boolean}
 */
export function isLockedIn(gameState, playerKey) {
    if (!gameState.lockedActions?.[playerKey]?.length) return false;
    const { shots, canTeleport } = actionsLeft(gameState, playerKey);
    return gameState.finishedPlanning.includes(playerKey) || (shots === 0 && !canTeleport);
}

/**
 * Finish planning without using everything, such as keeping a free teleport for another round.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @param {number} now - Clock time in milliseconds
 * @returns {boolean} False if they haven't locked anything in, or can't act
 */
export function finishPlanning(gameState, playerKey, now) {
    if (!canPlayerAct(gameState, playerKey, now) || !gameState.lockedActions[playerKey]?.length) return false;
    gameState.finishedPlanning.push(playerKey);
    return true;
}

/**
 * Whether a player may lock in an action: planning is on, the player is alive and has something
 * left to do, and (when `now` is given) time hasn't run out.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @param {number} [now]
 * @returns {boolean}
 */
export function canPlayerAct(gameState, playerKey, now = undefined) {
    if (gameState.phase !== 'planning') return false;
    if (!alivePlayerKeys(gameState).includes(playerKey)) return false;
    if (!(gameState[playerKey]?.health > 0)) return false;
    if (isLockedIn(gameState, playerKey)) return false;
    if (now !== undefined && planningTimeRemaining(gameState, now) <= 0) return false;
    return true;
}

/**
 * Lock in a player's action for this round.
 * @param {Record<string, any>} gameState
 * @param {string} playerKey
 * @param {PlannedAction} action
 * @param {number} now - Clock time in milliseconds
 * @returns {boolean} False if the player can't act (see canPlayerAct), or can't do this
 */
export function lockInAction(gameState, playerKey, action, now) {
    if (!canPlayerAct(gameState, playerKey, now)) return false;
    const { shots, canTeleport } = actionsLeft(gameState, playerKey);
    if (action.type === 'fire' ? shots === 0 : !canTeleport) return false;
    const lockedAt = planningElapsed(gameState, now);
    const locked = action.type === 'fire' ? { ...action, fromSlot: plannedSlot(gameState, playerKey), lockedAt } : { ...action, lockedAt };
    (gameState.lockedActions[playerKey] ??= []).push(locked);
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
    gameState.lockedActions[playerKey] = [{ ...plan.action, lockedAt: plan.lockAt }];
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
 * Whether planning is over: the human has nothing left to do, or time has run out.
 * @param {Record<string, any>} gameState
 * @param {number} now - Clock time in milliseconds
 * @returns {'human_locked'|'timeout'|null} Why planning is over, or null while it goes on
 */
export function shouldStartResolution(gameState, now) {
    if (gameState.phase !== 'planning') return null;
    const human = humanPlayerKey(gameState);
    if (human && isLockedIn(gameState, human)) return 'human_locked';
    if (planningTimeRemaining(gameState, now) <= 0) return 'timeout';
    return null;
}

/**
 * Work out a whole round: CPUs still thinking lock in (keeping their planned times), then
 * every teleport happens, then every shot flies one at a time in lock-in order (ties in player
 * order), each against the terrain as earlier shots left it. Shots from players destroyed
 * earlier in the round still fire, and shots leave from the base they were aimed from.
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
        .flatMap(key => (gameState.lockedActions?.[key] ?? []).map((/** @type {LockedAction} */ action) => ({ key, action })))
        .sort((a, b) => a.action.lockedAt - b.action.lockedAt || playerOrder.indexOf(a.key) - playerOrder.indexOf(b.key));

    const eliminated = new Set(playerOrder.filter(key => !(gameState[key].health > 0)));
    const balloonsAtStart = [...gameState.balloons];

    // Two shots are used up by firing the first, even if the second never was
    for (const key of new Set(actions.filter(({ action }) => action.type === 'fire').map(({ key }) => key))) {
        if (extraActions(gameState, key).hasTwoShots) gameState[key].twoShots--;
    }

    // Teleports first, so a teleport dodges shots aimed at the old position
    /** @type {Record<string, number>} Where players expected to be, but couldn't go */
    const blocked = {};
    for (const { key, action } of actions) {
        if (action.type !== 'teleport') continue;
        const turret = gameState[key].turret;
        const occupied = playerOrder.filter(other => other !== key && gameState[other].turret).map(other => gameState[other].turret.slot);
        if (!turret || !isSlotFree(terrain, action.slot, occupied)) {
            events.push({ type: 'teleport-blocked', playerKey: key, slot: action.slot });
            blocked[key] = action.slot;
            continue;
        }
        if (extraActions(gameState, key).hasFreeTeleport) gameState[key].freeTeleports--;
        events.push(teleport(gameState, terrain, key, action.slot, null));
    }

    // Special shots are handed out before any fly, so that a second shot can't use what the first wins
    const shots = actions.flatMap(({ key, action }) => (action.type === 'fire'
        ? [{ key, action, special: gameState[key].specialShots.shift() ?? null }] : []));
    for (const { key, action, special } of shots) {
        const { turret } = gameState[key];
        if (!turret) continue;
        const { fromSlot = turret.slot } = action;
        const hasLeft = fromSlot !== turret.slot && fromSlot !== blocked[key];
        const shooter = hasLeft ? { ...turretPositionForSlot(terrain, fromSlot), slot: fromSlot } : turret;
        resolveShot(gameState, terrain, { key, action, shooter, special, events, eliminated, balloonsAtStart });
    }

    return events;
}

/**
 * Work out one player's shot, adding what happens to the round's events. A cluster shot is up to three
 * missiles, each with its own shot event followed by its effects.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @param {{ key: string, action: Extract<LockedAction, {type: 'fire'}>, shooter: import('./players.js').TurretState,
 *   special: import('./bonusItems.js').SpecialShot|null, events: RoundEvent[], eliminated: Set<string>,
 *   balloonsAtStart: import('./bonusItems.js').Balloon[] }} round - shooter: where it is fired from;
 *   eliminated: players destroyed so far, added to here
 */
function resolveShot(gameState, terrain, { key, action, shooter, special, events, eliminated, balloonsAtStart }) {
    const conditions = flightConditions(gameState.gravity, gameState.wind.current);
    const start = gunTipPosition(shooter, action.angle);
    const launched = { ...start, angle: action.angle, power: action.power };
    const { world } = roundWorld(gameState, terrain);
    /** @type {Array<{ splitStep: number, path: Array<{x: number, y: number}>, outcome: import('./trajectory.js').FlightOutcome,
     *   refly?: Function, events: RoundEvent[], touched: ReturnType<typeof balloonsTouched> }>} */
    let missiles;
    if (special === 'cluster') {
        missiles = simulateCluster(launched, conditions, world).map(missile => ({ ...missile, events: [], touched: [] }));
    } else {
        const path = [start];
        const outcome = finishFlight(launch(start.x, start.y, action.angle, action.power), conditions, world, path);
        missiles = [{ splitStep: 0, path, outcome, events: [], touched: [] }];
    }
    const strength = special === 'heavy' ? HEAVY_STRENGTH : missiles.length > 1 ? CLUSTER_STRENGTH : 1;

    // Bonuses, in the order the missiles reach the balloons
    for (const missile of missiles) missile.touched = balloonsTouched(missile.path, balloonsAtStart);
    const wins = missiles
        .flatMap(missile => missile.touched.map(({ balloon, step }) => ({ missile, balloon, step })))
        .sort((a, b) => a.missile.splitStep + a.step - b.missile.splitStep - b.step);
    /** @type {Set<import('./bonusItems.js').Balloon>} */
    const wonHere = new Set();
    for (const { missile, balloon, step } of wins) {
        if (!gameState.balloons.includes(balloon)) continue;
        gameState.balloons = gameState.balloons.filter(other => other !== balloon);
        gameState.wonBalloons.push(balloon);
        wonHere.add(balloon);
        const { id: balloonId, x, y } = balloon;
        missile.events.push({ type: 'bonus', playerKey: key, balloonId, x, y, step, ...applyBonus(gameState, key, balloon.kind) });
    }

    // Impacts, in the order they land. Each changes the world for the missiles still flying.
    const landed = [];
    const flying = [...missiles];
    const landsAt = (/** @type {typeof missiles[0]} */ { splitStep, path }) => splitStep + path.length;
    while (flying.length > 0) {
        flying.sort((a, b) => landsAt(a) - landsAt(b));
        const missile = /** @type {typeof missiles[0]} */ (flying.shift());
        const { outcome, path, splitStep } = missile;
        missile.events.unshift({
            type: 'shot', playerKey: key, angle: action.angle, power: action.power, x: path[0].x, y: path[0].y,
            outcome: outcome.type, endX: outcome.x, endY: outcome.y, speed: outcome.speed, duration: outcome.time,
            hitPlayerKey: outcome.type === 'turret' ? roundWorld(gameState, terrain).keyOfTurret.get(outcome.turret) ?? null : null, path, special, splitStep,
            missedBalloons: missile.touched.filter(({ balloon }) => !wonHere.has(balloon) && !gameState.balloons.includes(balloon))
                .map(({ balloon, step }) => ({ balloonId: balloon.id, step }))
        });
        landed.push(missile);
        if (outcome.type === 'terrain' || outcome.type === 'turret') {
            resolveImpact(gameState, terrain, {
                key, slot: shooter.slot, outcome, strength, events: missile.events, eliminated
            });
            for (const other of flying) {
                if (other.refly) Object.assign(other, other.refly(roundWorld(gameState, terrain).world));
            }
        }
    }
    // The main missile first, whichever landed first
    for (const missile of missiles) events.push(...missile.events);
}

/**
 * Work out what a missile does where it lands: damage, its crater, anyone who falls into it and anyone
 * destroyed.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @param {{ key: string, slot: number, outcome: import('./trajectory.js').FlightOutcome, strength: number,
 *   events: RoundEvent[], eliminated: Set<string> }} impact -
 *   key and slot: the shooter, and the base they fired from
 */
function resolveImpact(gameState, terrain, { key, slot, outcome, strength, events, eliminated }) {
    const kind = /** @type {'terrain'|'turret'} */ (outcome.type);
    const { turrets, keyOfTurret } = roundWorld(gameState, terrain);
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
        const multiplier = longShotMultiplier(Math.abs(victim.turret.slot - slot));
        const points = victimKey === key ? 0 : Math.round(done * multiplier);
        gameState[key].points += points;
        events.push({ type: 'damage', playerKey: victimKey, attackerKey: key, cause, amount: done, health: victim.health, points, multiplier });
        if (victim.health <= 0) fatalBy[victimKey] = victimKey === key ? null : key;
    };

    if (kind === 'turret') {
        hurt(keyOfTurret.get(outcome.turret), directHitDamage(outcome.distance ?? 0, velocityFactor(outcome.speed)), 'direct');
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

    for (const victimKey of alivePlayerKeys(gameState)) {
        if (eliminated.has(victimKey) || gameState[victimKey].health > 0) continue;
        eliminated.add(victimKey);
        const killerKey = fatalBy[victimKey] ?? null;
        const points = killerKey ? KILL_POINTS : 0;
        gameState[key].points += points;
        events.push({ type: 'eliminated', playerKey: victimKey, killerKey, points });
    }
}

/**
 * After a round, when destroyed players have gone: teleport the leader once for each bonus won that
 * does that. The leader is whoever has the most points, leaving out whoever won the bonus; if several
 * are level, one of them at random. They go to a free base at random, far enough
 * away that everyone has to aim again, and landing does no damage.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @param {import('./random.js').RandomSource} [random=Math.random]
 * @returns {Array<Extract<RoundEvent, {type: 'teleport'}>>}
 */
export function teleportLeaders(gameState, terrain, random = Math.random) {
    /** The least they move, in base slots of 40px: about one and a half phone screens. */
    const MIN_SLOTS = 15;

    const events = [];
    for (const causedBy of gameState.leaderTeleports.splice(0)) {
        const others = alivePlayerKeys(gameState).filter(key => key !== causedBy);
        const most = Math.max(...others.map(key => gameState[key].points));
        const playerKey = pickOne(others.filter(key => gameState[key].points === most), random);
        if (playerKey === undefined) continue;
        const from = gameState[playerKey].turret.slot;
        const free = listFreeSlots(terrain, alivePlayerKeys(gameState).map(key => gameState[key].turret.slot));
        const slot = pickOne(free.filter(other => Math.abs(other - from) >= MIN_SLOTS), random);
        if (slot === undefined) continue;
        // A CPU has to find its range again from a new base
        if (gameState.cpuMemory) delete gameState.cpuMemory[playerKey];
        events.push(teleport(gameState, terrain, playerKey, slot, causedBy));
    }
    return events;
}

/**
 * Move a player's base.
 * @param {Record<string, any>} gameState
 * @param {import('./terrain.js').Terrain} terrain
 * @param {string} playerKey
 * @param {number} slot
 * @param {string|null} causedBy - Who won the bonus that did it, or null if the player chose to
 * @returns {Extract<RoundEvent, {type: 'teleport'}>}
 */
function teleport(gameState, terrain, playerKey, slot, causedBy) {
    const { x: fromX, y: fromY } = gameState[playerKey].turret;
    const before = [...terrain.heights];
    const { x: toX, y: toY } = placeTurret(gameState, playerKey, terrain, slot);
    return { type: 'teleport', playerKey, slot, fromX, fromY, toX, toY, ground: groundChange(before, terrain.heights), causedBy };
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
    gameState.finishedPlanning = [];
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
        case 'points':
        case 'smallPoints': return `won a bonus: +${amount} points`;
        case 'drain': return `drained opponents: −${amount} health`;
        case 'heavy': return 'won a heavy shot';
        case 'cluster': return 'won a cluster shot';
        case 'twoShots': return 'won two shots';
        case 'freeTeleport': return 'won a free teleport';
        case 'teleportLeader': return 'won teleport the leader';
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
    const teleported = events.filter(event => event.type === 'teleport' && event.causedBy);
    for (const event of events) {
        if (event.type === 'teleport' && event.causedBy) {
            lines.push({ text: `${nameOf(event.causedBy)} teleported ${nameOf(event.playerKey)}`, involves: [event.causedBy, event.playerKey], last: false });
        }
        // Who was teleported says more than the bonus that did it
        if (event.type === 'bonus' && event.kind === 'teleportLeader' && teleported.length > 0) continue;
        if (event.type === 'bonus' && !event.wasted) lines.push({ text: `${nameOf(event.playerKey)} ${bonusText(event)}`, involves: [event.playerKey], last: false });
    }
    lines.sort((a, b) => Number(a.last) - Number(b.last));
    if (lines.length === 0) return ['No hits this round'];

    // Keep the human's lines first, then fill up with the rest, and show them in order
    const isHumans = (/** @type {{involves: string[]}} */ line) => humanKey !== null && line.involves.includes(humanKey);
    const kept = new Set([...lines.filter(isHumans), ...lines.filter(line => !isHumans(line))].slice(0, SUMMARY_LINES));
    return lines.filter(line => kept.has(line)).map(line => line.text);
}
