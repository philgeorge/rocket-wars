// replayPlan.js
// Decides how a round's replay runs: when each shot launches, which one the camera follows and when
// to slow down. resolutionPlayback.js draws it. No Phaser here, so it can be unit tested in Node.
//
// All times are in milliseconds of playback time, which runs slower than real time in slow motion.

import { STEP_SECONDS } from './core/trajectory.js';

/** The camera moves to the human's shot this long before it reaches a balloon, and stays this long after. */
const PICKUP_LEAD_MS = 1200;
const PICKUP_TAIL_MS = 900;

/** The camera moves to a hit the human scores or takes from this long before it lands: time to get there from anywhere. */
const HIT_LEAD_MS = 800;

/** The camera stays on each impact this long before following the next shot. */
export const IMPACT_HOLD_MS = 700;

/**
 * One missile in the replay: a shot, or one of the three from a cluster shot.
 * @typedef {Object} Flight
 * @property {any} shot - The shot event
 * @property {any[]} effects - What follows from it, up to the next shot
 * @property {Flight[]} pieces - Every missile from the same shot, this one included, the main one first
 * @property {number} launchAt
 * @property {number} duration
 * @property {number[]} pickups - When it reaches each balloon it wins
 * @property {any} [projectile] - Drawn while in flight
 * @property {'waiting'|'flying'|'landed'} state
 * @property {number} [landedAt]
 * @property {number} [whistleVolume] - How loud its whistle is, which lags behind how loud it should be
 */

/**
 * A time the camera has to be on something. isOnBase: it waits at the human's base for a hit on them,
 * which can start before the shot has launched, rather than following the shot.
 * @typedef {{ from: number, to: number, isOnBase: boolean }} Showing
 */

/**
 * A time when the camera should be on a particular shot, as it wins a balloon or somebody is hit.
 * isHumans: it matters to the human, so it always counts.
 * @typedef {Showing & { flight: Flight, isHumans: boolean }} Moment
 */

/** @param {Flight} flight */
const landsAt = flight => flight.launchAt + flight.duration;

/**
 * What a missile scores for hits, for whoever fired it.
 * @param {Flight} flight
 * @returns {number}
 */
const pointsOf = ({ effects }) => effects
    .reduce((sum, event) => sum + (event.type === 'damage' || event.type === 'eliminated' ? event.points ?? 0 : 0), 0);

/**
 * The health a missile costs the human.
 * @param {Flight} flight
 * @param {string|null} humanKey
 * @returns {number}
 */
const harmTo = ({ effects }, humanKey) => effects
    .reduce((sum, event) => sum + (event.type === 'damage' && event.playerKey === humanKey ? event.amount : 0), 0);

/**
 * The times the camera has to be on a shot: as one of the human's wins each balloon or lands and scores, and
 * as anybody's hits the human. For a cluster shot, that is the missile that does most, as they land close together.
 * @param {Flight} flight
 * @param {number[]} pickups - When it wins each balloon, on the replay's clock
 * @param {string|null} humanKey
 * @returns {Showing[]}
 */
function mustShow(flight, pickups, humanKey) {
    const isMost = (/** @type {(piece: Flight) => number} */ amountOf) => amountOf(flight) > 0
        && flight === flight.pieces.reduce((a, b) => (amountOf(b) > amountOf(a) ? b : a));
    const landing = { from: landsAt(flight) - HIT_LEAD_MS, to: landsAt(flight) + IMPACT_HOLD_MS };

    /** @type {Showing[]} */
    const times = [];
    if (flight.shot.playerKey === humanKey) {
        times.push(...pickups.map(at => ({ from: at - PICKUP_LEAD_MS, to: at + PICKUP_TAIL_MS, isOnBase: false })));
        // If it hurts the human as well, they are close enough to the impact to be seen with it
        if (isMost(pointsOf)) return [...times, { ...landing, isOnBase: false }];
    }
    if (isMost(piece => harmTo(piece, humanKey))) times.push({ ...landing, isOnBase: true });
    return times;
}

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
 * else lands around the time the human wins a balloon, scores a hit or is hit, so the camera is free to show it.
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
    let nextLaunch = 0;
    for (let i = 0; i < shots.length;) {
        // A cluster shot's missiles come one after another, the main one first
        const count = 1 + shots.slice(i + 1).findIndex(({ shot }) => !shot.splitStep);
        const group = shots.slice(i, count > 0 ? i + count : shots.length);
        i += group.length;

        /** @type {Flight[]} */
        const pieces = [];
        for (const { shot, effects } of group) {
            pieces.push({
                shot, effects, pieces, state: 'waiting',
                launchAt: (shot.splitStep ?? 0) * STEP_SECONDS * 1000,
                duration: (shot.path.length - 1) * STEP_SECONDS * 1000,
                pickups: effects.filter(event => event.type === 'bonus').map(event => event.step * STEP_SECONDS * 1000)
            });
        }
        const delayAll = (/** @type {number} */ ms) => {
            for (const piece of pieces) piece.launchAt += ms;
        };
        delayAll(Math.max(nextLaunch, ...pieces.map(piece => launchAfterBalloons(piece.shot, flights) - piece.launchAt)));
        // Each delay can cause another clash, but they only ever get later, so this always ends
        const clash = () => Math.max(...pieces.map(piece => clashDelay(piece, flights, humanKey)));
        for (let delay = clash(); delay > 0; delay = clash()) delayAll(delay);
        for (const piece of pieces) piece.pickups = piece.pickups.map(time => time + piece.launchAt);
        flights.push(...pieces);
        nextLaunch = pieces[0].launchAt + Math.max(MIN_LAUNCH_GAP_MS, pieces[0].duration * LAUNCH_OVERLAP);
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
 * How much later a shot has to launch so that it doesn't land while the camera has to be somewhere else, or
 * need the camera itself while something else lands or needs it.
 * @param {Flight} flight - The next shot, with its pickups still measured from its launch
 * @param {Flight[]} earlier
 * @param {string|null} humanKey
 * @returns {number} 0 if it's fine where it is
 */
function clashDelay(flight, earlier, humanKey) {
    const showings = mustShow(flight, flight.pickups.map(time => time + flight.launchAt), humanKey);
    // A hit on the human soon after the replay starts still leaves time to get to their base
    let delay = Math.max(0, ...showings.filter(({ isOnBase }) => isOnBase).map(({ from }) => -from));
    for (const other of earlier) {
        for (const { from, to } of mustShow(other, other.pickups, humanKey)) {
            if (landsAt(flight) > from - IMPACT_HOLD_MS && landsAt(flight) < to) delay = Math.max(delay, to - landsAt(flight));
            for (const showing of showings) {
                if (showing.from < to && showing.to > from) delay = Math.max(delay, to - showing.from);
            }
        }
        for (const { from, to } of showings) {
            const clear = landsAt(other) + IMPACT_HOLD_MS;
            if (clear > from && landsAt(other) < to) delay = Math.max(delay, clear - from);
        }
    }
    // Ignore a rounding error, which would otherwise repeat for ever
    return delay > 0.001 ? delay : 0;
}

/**
 * When the camera should be on a shot winning a balloon, or on a hit the human scores or takes. The human's
 * always count. Other players' balloons only do when nothing else is happening, and the camera is near enough to look and get back in time.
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
    for (const flight of flights) {
        for (const showing of mustShow(flight, flight.pickups, humanKey)) moments.push({ flight, ...showing, isHumans: true });
    }
    for (const flight of flights.filter(({ shot }) => shot.playerKey !== humanKey)) {
        for (const pickup of flight.pickups) {
            const from = Math.max(pickup - OTHER_LEAD_MS, flight.launchAt);
            const to = pickup + OTHER_TAIL_MS;
            const isBusy = moments.some(other => other.from < to && other.to > from)
                || flights.some(other => landsAt(other) > from - IMPACT_HOLD_MS && landsAt(other) < to);
            if (isBusy) continue;
            const following = soonestToLand(flights.filter(other => other.launchAt <= from && landsAt(other) > from));
            if (following && flight.pieces.includes(following)) continue; // Already on it
            const distance = Math.max(...[from, to].map(time => Math.abs(positionAt(following, time).x - positionAt(flight, pickup).x)));
            if (distance <= MAX_DETOUR) moments.push({ flight, from, to, isOnBase: false, isHumans: false });
        }
    }
    return moments;
}

/**
 * The next shot to land. For a cluster shot that is the main missile, as the others land close to it.
 * @param {Flight[]} flights
 * @returns {Flight|null}
 */
function soonestToLand(flights) {
    return flights.filter(({ shot }) => !shot.splitStep).reduce((/** @type {Flight|null} */ best, flight) => (!best || landsAt(flight) < landsAt(best) ? flight : best), null);
}

/**
 * Which shot the camera is on.
 * @typedef {{ flight: Flight|null, moment: Moment|null }} Followed
 */

/**
 * Choose which shot the camera follows: the human winning a balloon, scoring a hit or being hit first, then the shot it is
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
        .filter(({ flight, from, to, isOnBase }) => clock >= from && clock <= to && (isOnBase || flight.state === 'flying'))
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
    for (const piece of flight.pieces) {
        const isBigHit = piece.shot.outcome === 'base' || piece.effects.some(event => event.type === 'eliminated');
        if (isBigHit) windows.push({ at: landsAt(piece), ...IMPACT_SLOW });
    }
    // How far the time is outside the nearest window
    const outside = Math.min(...windows.map(({ at, before, after }) => Math.max(0, at - before - clock, clock - at - after)));
    return SLOWEST + (1 - SLOWEST) * Math.min(1, outside / EASE_MS);
}

/** How long a missile whistles for before it lands, in seconds, or for its whole flight if that is shorter. */
export const WHISTLE_SECONDS = 2;

/**
 * What a missile's whistle should be doing: how far through it is, and how high the missile is. It is a little
 * ahead of a missile that lands higher than it was when the whistle started, so that the rise is heard in
 * full before the explosion.
 * @param {Array<{x: number, y: number}>} path
 * @param {number} secondsLeft - Until it lands
 * @returns {{ progress: number, height: number, seconds: number }|null} progress: 0 as it starts, 1 at the end;
 *   height: above where it lands or where the whistle started, whichever is lower, in pixels; seconds: how long
 *   it lasts. Null if it hasn't started.
 */
export function whistleState(path, secondsLeft) {
    /** How much of the whistle a rise takes. It holds its last note for the rest. */
    const RISE_SHARE = 0.85;

    const last = path.length - 1;
    const seconds = Math.min(WHISTLE_SECONDS, last * STEP_SECONDS);
    if (seconds <= 0 || secondsLeft > seconds) return null;
    const heightOf = (/** @type {number} */ left) => -path[Math.max(0, last - Math.round(left / STEP_SECONDS))].y;
    const [start, end] = [heightOf(seconds), heightOf(0)];
    const progress = Math.min(1, (1 - secondsLeft / seconds) / (end > start ? RISE_SHARE : 1));
    return { progress, height: heightOf((1 - progress) * seconds) - Math.min(start, end), seconds };
}

/**
 * How long until a missile lands, as the player sees it, with any slow motion on the way.
 * @param {Flight} flight
 * @param {number} clock
 * @param {Flight|null} following - The shot the camera is on now
 * @param {Moment[]} moments
 * @returns {number} In real milliseconds
 */
export function realTimeToLanding(flight, clock, following, moments) {
    const SLICE_MS = 10;

    // The camera's shot is where the slow motion comes from. It stays on one until it has landed, and
    // is then most likely to come to this one.
    const followedAt = (/** @type {number} */ time) =>
        moments.find(({ isHumans, from, to }) => isHumans && time >= from && time <= to)?.flight
        ?? (following && time < landsAt(following) + IMPACT_HOLD_MS ? following : flight);
    let total = 0;
    for (let time = clock; time < landsAt(flight); time += SLICE_MS) {
        total += Math.min(SLICE_MS, landsAt(flight) - time) / replaySpeed(followedAt(time), time);
    }
    return total;
}
