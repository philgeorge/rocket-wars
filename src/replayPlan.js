// replayPlan.js
// Decides how a round's replay runs: when each shot launches, which one the camera follows and when
// to slow down. resolutionPlayback.js draws it. No Phaser here, so it can be unit tested in Node.
//
// All times are in milliseconds of playback time, which runs slower than real time in slow motion.

import { STEP_SECONDS } from './core/trajectory.js';

/** The camera moves to the human's shot this long before it reaches a balloon, and stays this long after. */
const PICKUP_LEAD_MS = 1200;
const PICKUP_TAIL_MS = 900;

/** The camera stays on each impact this long before following the next shot. */
export const IMPACT_HOLD_MS = 700;

/**
 * One shot in the replay.
 * @typedef {Object} Flight
 * @property {any} shot - The shot event
 * @property {any[]} effects - What follows from it, up to the next shot
 * @property {number} launchAt
 * @property {number} duration
 * @property {number[]} pickups - When it reaches each balloon it wins
 * @property {any} [projectile] - Drawn while in flight
 * @property {'waiting'|'flying'|'landed'} state
 * @property {number} [landedAt]
 */

/**
 * A time when the camera should be on a particular shot, as it wins a balloon.
 * @typedef {{ flight: Flight, from: number, to: number, isHumans: boolean }} Moment
 */

/** @param {Flight} flight */
const landsAt = flight => flight.launchAt + flight.duration;

/**
 * Where a shot is at a time.
 * @param {Flight} flight
 * @param {number} clock
 * @returns {{x: number, y: number}}
 */
function positionAt({ shot, launchAt }, clock) {
    const step = Math.floor((clock - launchAt) / 1000 / STEP_SECONDS);
    return shot.path[Math.max(0, Math.min(shot.path.length - 1, step))];
}

/**
 * Work out when each shot launches. They overlap, to keep the replay moving, except that nothing
 * else lands around the time the human wins a balloon, so the camera is free to show it.
 * @param {Array<{shot: any, effects: any[]}>} shots - In the order they were worked out
 * @param {string|null} humanKey
 * @returns {Flight[]}
 */
export function planFlights(shots, humanKey) {
    /** Each shot launches when the one before is this far through its flight... */
    const LAUNCH_OVERLAP = 0.5;
    /** ...but never sooner than this after it. */
    const MIN_LAUNCH_GAP_MS = 700;

    /** @type {Flight[]} */
    const flights = [];
    let launchAt = 0;
    for (const { shot, effects } of shots) {
        /** @type {Flight} */
        const flight = {
            shot, effects, launchAt, state: 'waiting',
            duration: (shot.path.length - 1) * STEP_SECONDS * 1000,
            pickups: effects.filter(event => event.type === 'bonus').map(event => event.step * STEP_SECONDS * 1000)
        };
        flight.launchAt = Math.max(launchAt, launchAfterBalloons(shot, flights));
        // Each delay can cause another clash, but they only ever get later, so this always ends
        for (let delay = clashDelay(flight, flights, humanKey); delay > 0; delay = clashDelay(flight, flights, humanKey)) {
            flight.launchAt += delay;
        }
        flight.pickups = flight.pickups.map(time => time + flight.launchAt);
        flights.push(flight);
        launchAt = flight.launchAt + Math.max(MIN_LAUNCH_GAP_MS, flight.duration * LAUNCH_OVERLAP);
    }
    return flights;
}

/**
 * The earliest a shot can launch so that it doesn't reach a balloon before the earlier shot that
 * wins it: by the time it gets there, the balloon should have gone.
 * @param {any} shot
 * @param {Flight[]} earlier - The shots before it
 * @returns {number}
 */
function launchAfterBalloons(shot, earlier) {
    /** Time for the balloon to have gone. */
    const POP_MS = 150;

    let launchAt = 0;
    for (const { balloonId, step } of shot.missedBalloons) {
        for (const flight of earlier) {
            const win = flight.effects.find(event => event.type === 'bonus' && event.balloonId === balloonId);
            if (win) launchAt = Math.max(launchAt, flight.launchAt + (win.step - step) * STEP_SECONDS * 1000 + POP_MS);
        }
    }
    return launchAt;
}

/**
 * How much later a shot has to launch so that it doesn't land while the human wins a balloon, or
 * win the human one while something else lands.
 * @param {Flight} flight - The next shot, with its pickups still measured from its launch
 * @param {Flight[]} earlier
 * @param {string|null} humanKey
 * @returns {number} 0 if it's fine where it is
 */
function clashDelay(flight, earlier, humanKey) {
    let delay = 0;
    for (const other of earlier) {
        if (other.shot.playerKey === humanKey) {
            for (const pickup of other.pickups) {
                const clear = pickup + PICKUP_TAIL_MS;
                if (landsAt(flight) > pickup - PICKUP_LEAD_MS && landsAt(flight) < clear) delay = Math.max(delay, clear - landsAt(flight));
            }
        }
        if (flight.shot.playerKey === humanKey) {
            for (const pickup of flight.pickups.map(time => time + flight.launchAt)) {
                const clear = landsAt(other) + IMPACT_HOLD_MS;
                if (clear > pickup - PICKUP_LEAD_MS && landsAt(other) < pickup + PICKUP_TAIL_MS) delay = Math.max(delay, clear - (pickup - PICKUP_LEAD_MS));
            }
        }
    }
    // Ignore a rounding error, which would otherwise repeat for ever
    return delay > 0.001 ? delay : 0;
}

/**
 * When the camera should be on a shot winning a balloon. The human's always count. Others only do
 * when nothing else is happening, and the camera is near enough to look and get back in time.
 * @param {Flight[]} flights
 * @param {string|null} humanKey
 * @returns {Moment[]}
 */
export function planMoments(flights, humanKey) {
    /** How long the camera spends on somebody else's pickup, before and after. */
    const OTHER_LEAD_MS = 700;
    const OTHER_TAIL_MS = 400;
    /** The furthest it goes from the shot it was following, in pixels. */
    const MAX_DETOUR = 700;

    /** @type {Moment[]} */
    const moments = [];
    for (const flight of flights.filter(({ shot }) => shot.playerKey === humanKey)) {
        for (const pickup of flight.pickups) {
            moments.push({ flight, from: pickup - PICKUP_LEAD_MS, to: pickup + PICKUP_TAIL_MS, isHumans: true });
        }
    }
    for (const flight of flights.filter(({ shot }) => shot.playerKey !== humanKey)) {
        for (const pickup of flight.pickups) {
            const from = Math.max(pickup - OTHER_LEAD_MS, flight.launchAt);
            const to = pickup + OTHER_TAIL_MS;
            const isBusy = moments.some(other => other.from < to && other.to > from)
                || flights.some(other => landsAt(other) > from - IMPACT_HOLD_MS && landsAt(other) < to);
            if (isBusy) continue;
            const following = soonestToLand(flights.filter(other => other.launchAt <= from && landsAt(other) > from));
            if (following === flight) continue; // Already on it
            const distance = Math.max(...[from, to].map(time => Math.abs(positionAt(following, time).x - positionAt(flight, pickup).x)));
            if (distance <= MAX_DETOUR) moments.push({ flight, from, to, isHumans: false });
        }
    }
    return moments;
}

/**
 * @param {Flight[]} flights
 * @returns {Flight|null}
 */
function soonestToLand(flights) {
    return flights.reduce((/** @type {Flight|null} */ best, flight) => (!best || landsAt(flight) < landsAt(best) ? flight : best), null);
}

/**
 * Which shot the camera is on.
 * @typedef {{ flight: Flight|null, moment: Moment|null }} Followed
 */

/**
 * Choose which shot the camera follows: the human winning a balloon first, then the shot it is
 * already on until that lands and its impact has been seen, then the one that lands next. Staying
 * with one shot until it lands keeps the camera from swinging about as others launch.
 * @param {Flight[]} flights
 * @param {Moment[]} moments
 * @param {number} clock
 * @param {Followed} followed - Who it was following
 * @returns {Followed}
 */
export function chooseFollowed(flights, moments, clock, followed) {
    const moment = moments
        .filter(({ flight, from, to }) => clock >= from && clock <= to && flight.state === 'flying')
        .sort((a, b) => Number(b.isHumans) - Number(a.isHumans) || a.from - b.from)[0];
    if (moment) return { flight: moment.flight, moment };

    const { flight } = followed;
    const isBackFromDetour = !!followed.moment && !followed.moment.isHumans;
    if (flight && !isBackFromDetour) {
        if (flight.state === 'flying') return { flight, moment: null };
        if (flight.state === 'landed' && clock < (flight.landedAt ?? 0) + IMPACT_HOLD_MS) return { flight, moment: null };
    }
    return { flight: soonestToLand(flights.filter(({ state }) => state === 'flying')), moment: null };
}

/**
 * How fast the replay runs: slower around anything notable the shot on camera does, which is winning
 * a balloon, hitting a base directly or destroying one.
 * @param {Flight|null} flight - The shot the camera is following
 * @param {number} clock
 * @returns {number} 1 is normal speed
 */
export function replaySpeed(flight, clock) {
    const SLOWEST = 0.35;
    /** Slow from this long before to this long after a pickup, and just before an impact. */
    const PICKUP_SLOW = { before: 200, after: 250 };
    const IMPACT_SLOW = { before: 250, after: 0 };
    /** Time taken to slow down and speed up again. */
    const EASE_MS = 120;

    if (!flight) return 1;
    const windows = flight.pickups.map(at => ({ at, ...PICKUP_SLOW }));
    const isBigHit = flight.shot.outcome === 'turret' || flight.effects.some(event => event.type === 'eliminated');
    if (isBigHit) windows.push({ at: landsAt(flight), ...IMPACT_SLOW });
    // How far the time is outside the nearest window
    const outside = Math.min(...windows.map(({ at, before, after }) => Math.max(0, at - before - clock, clock - at - after)));
    return SLOWEST + (1 - SLOWEST) * Math.min(1, outside / EASE_MS);
}
