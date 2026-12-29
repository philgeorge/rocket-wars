// core/trajectory.js
// Projectile flight: launch, gravity, wind, air resistance and what a shot hits. Steps at a
// fixed rate so a shot always lands in the same place, whatever the frame rate, and can be
// simulated in advance (CPU aiming, round resolution, a future server).
// Plain JavaScript with no Phaser or browser dependencies.

import { findDirectHit, TURRET_HIT_RADIUS } from './damage.js';
import { distanceToLine, findGroundHit } from './terrain.js';

/** Launch speed at the lowest and highest power, in pixels per second. */
export const MIN_LAUNCH_SPEED = 100;
export const MAX_LAUNCH_SPEED = 2000;

/** Gravity in pixels per second² for each unit of the gravity setting (20-100). */
export const GRAVITY_SCALE = 5;

/** Sideways acceleration from the strongest wind (setting 100), in pixels per second². */
export const MAX_WIND_ACCELERATION = 220;

/** Fraction of speed kept after one second of air resistance (0.99 per 60fps frame). */
export const AIR_RESISTANCE_PER_SECOND = Math.pow(0.99, 60);

/** Length of one simulation step, in seconds. */
export const STEP_SECONDS = 1 / 120;

/** A shot still flying after this long is abandoned, in seconds. */
export const MAX_FLIGHT_SECONDS = 10;

/** Projectile radius in pixels, for terrain collisions. */
export const PROJECTILE_RADIUS = 3;

const AIR_RESISTANCE_PER_STEP = Math.pow(AIR_RESISTANCE_PER_SECOND, STEP_SECONDS);

/**
 * A projectile in flight. Positions are in world pixels (y grows downwards).
 * @typedef {Object} Flight
 * @property {number} x
 * @property {number} y
 * @property {number} vx - Pixels per second
 * @property {number} vy
 * @property {number} prevX - Position before the latest step, for smooth drawing between steps
 * @property {number} prevY
 * @property {number} time - Seconds since launch
 * @property {number} pendingSeconds - Elapsed time not yet simulated (less than one step)
 */

/**
 * Forces acting on every projectile this round.
 * @typedef {Object} FlightConditions
 * @property {number} gravity - Downward acceleration, pixels per second²
 * @property {number} windAcceleration - Sideways acceleration, pixels per second² (negative = left)
 */

/**
 * What a projectile can hit.
 * @typedef {Object} FlightWorld
 * @property {import('./terrain.js').Terrain|null} terrain - Null for none
 * @property {Array<{x: number, y: number}>} turrets
 * @property {number} width - World width; leaving either side ends the flight
 * @property {number} height - World height; falling below it ends the flight (flying above the top is allowed)
 */

/**
 * How a flight ended.
 * @typedef {Object} FlightOutcome
 * @property {'terrain'|'turret'|'out-of-bounds'|'timeout'} type
 * @property {number} x - Where it ended
 * @property {number} y
 * @property {number} speed - Speed at the end, pixels per second
 * @property {number} time - Seconds since launch
 * @property {any} [turret] - The turret hit, for type 'turret'
 * @property {number} [distance] - How close it would have passed to the turret's centre, for type 'turret'
 */

/**
 * Launch speed for a power setting.
 * @param {number} power - 0.1 to 1
 * @returns {number} Pixels per second
 */
export function launchSpeed(power) {
    return MIN_LAUNCH_SPEED + (MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED) * power;
}

/**
 * Forces for a round, from the game's gravity and wind settings.
 * @param {number} gravitySetting - 20 to 100
 * @param {number} windSetting - -100 to 100, negative blows left
 * @returns {FlightConditions}
 */
export function flightConditions(gravitySetting, windSetting) {
    return {
        gravity: gravitySetting * GRAVITY_SCALE,
        windAcceleration: (windSetting / 100) * MAX_WIND_ACCELERATION
    };
}

/**
 * Start a flight.
 * @param {number} x - Launch position (the gun tip)
 * @param {number} y
 * @param {number} angle - Radians, 0 = right, -π/2 = straight up
 * @param {number} power - 0.1 to 1
 * @returns {Flight}
 */
export function launch(x, y, angle, power) {
    const speed = launchSpeed(power);
    return {
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        prevX: x,
        prevY: y,
        time: 0,
        pendingSeconds: 0
    };
}

/**
 * Move a flight forward by one fixed step: forces change the velocity, then the projectile
 * moves, then air resistance slows it.
 * @param {Flight} flight
 * @param {FlightConditions} conditions
 */
export function stepFlight(flight, conditions) {
    flight.prevX = flight.x;
    flight.prevY = flight.y;
    flight.vx += conditions.windAcceleration * STEP_SECONDS;
    flight.vy += conditions.gravity * STEP_SECONDS;
    flight.x += flight.vx * STEP_SECONDS;
    flight.y += flight.vy * STEP_SECONDS;
    flight.vx *= AIR_RESISTANCE_PER_STEP;
    flight.vy *= AIR_RESISTANCE_PER_STEP;
    flight.time += STEP_SECONDS;
}

/**
 * How close a flight that has just reached a turret would pass to its centre, going straight on. Where it is now
 * says little about its aim: a slow shot is always caught at the turret's edge, even on course for the middle.
 * @param {Flight} flight
 * @param {{x: number, y: number}} turret
 * @returns {number}
 */
function passingDistance({ x, y, vx, vy, prevX, prevY }, turret) {
    const beyondSeconds = 2 * TURRET_HIT_RADIUS / Math.hypot(vx, vy);
    return distanceToLine(turret.x, turret.y, prevX, prevY, x + vx * beyondSeconds, y + vy * beyondSeconds);
}

/**
 * Check whether a flight has ended during its latest step. Checked in this order: leaving the
 * world, hitting terrain (anywhere along the step), hitting a turret, running out of time.
 * @param {Flight} flight
 * @param {FlightWorld} world
 * @returns {FlightOutcome|null} Null while still flying
 */
export function checkFlight(flight, world) {
    const end = { x: flight.x, y: flight.y, speed: Math.hypot(flight.vx, flight.vy), time: flight.time };
    if (flight.x < 0 || flight.x > world.width || flight.y > world.height) {
        return { type: 'out-of-bounds', ...end };
    }
    const impact = world.terrain && findGroundHit(world.terrain, { x: flight.prevX, y: flight.prevY }, flight, PROJECTILE_RADIUS);
    if (impact) {
        return { type: 'terrain', ...end, ...impact };
    }
    const hit = findDirectHit(flight.x, flight.y, world.turrets);
    if (hit) {
        return { type: 'turret', ...end, turret: hit.turret, distance: passingDistance(flight, hit.turret) };
    }
    if (flight.time >= MAX_FLIGHT_SECONDS) {
        return { type: 'timeout', ...end };
    }
    return null;
}

/**
 * Advance a live flight by real elapsed time, in whole fixed steps. Time left over (less than
 * a step) is kept for next time, so the result doesn't depend on the frame rate.
 * @param {Flight} flight
 * @param {FlightConditions} conditions
 * @param {FlightWorld} world
 * @param {number} elapsedSeconds - Time since the last call
 * @returns {FlightOutcome|null} How the flight ended during this time, or null if still flying
 */
export function advanceFlight(flight, conditions, world, elapsedSeconds) {
    flight.pendingSeconds += elapsedSeconds;
    while (flight.pendingSeconds >= STEP_SECONDS) {
        flight.pendingSeconds -= STEP_SECONDS;
        stepFlight(flight, conditions);
        const outcome = checkFlight(flight, world);
        if (outcome) {
            flight.pendingSeconds = 0;
            return outcome;
        }
    }
    return null;
}

/**
 * Where a flight should be drawn between steps: part way from the previous step to the
 * latest one, so motion looks smooth at any frame rate.
 * @param {Flight} flight
 * @returns {{x: number, y: number}}
 */
export function flightDrawPosition(flight) {
    const t = Math.min(1, flight.pendingSeconds / STEP_SECONDS);
    return {
        x: flight.prevX + (flight.x - flight.prevX) * t,
        y: flight.prevY + (flight.y - flight.prevY) * t
    };
}

/**
 * Simulate a whole shot in advance and report how it ends.
 * @param {{x: number, y: number, angle: number, power: number}} shot - Launch position, angle (radians) and power
 * @param {FlightConditions} conditions
 * @param {FlightWorld} world
 * @param {{recordPath?: boolean}} [options] - recordPath: also return every step's position
 * @returns {FlightOutcome & {path?: Array<{x: number, y: number}>}}
 */
export function simulateShot(shot, conditions, world, options = {}) {
    const flight = launch(shot.x, shot.y, shot.angle, shot.power);
    if (!options.recordPath) return finishFlight(flight, conditions, world);
    const path = [{ x: flight.x, y: flight.y }];
    return { ...finishFlight(flight, conditions, world, path), path };
}

/**
 * Fly a flight on until it ends.
 * @param {Flight} flight - Moved to where it ends
 * @param {FlightConditions} conditions
 * @param {FlightWorld} world
 * @param {Array<{x: number, y: number}>|null} [path] - Every step's position is added to this
 * @returns {FlightOutcome}
 */
export function finishFlight(flight, conditions, world, path = null) {
    const MAX_STEPS = Math.ceil(MAX_FLIGHT_SECONDS / STEP_SECONDS);

    for (let i = 0; i < MAX_STEPS; i++) {
        stepFlight(flight, conditions);
        if (path) path.push({ x: flight.x, y: flight.y });
        const outcome = checkFlight(flight, world);
        // The path ends where the shot landed, which can be part way through the last step
        if (outcome && path) path[path.length - 1] = { x: outcome.x, y: outcome.y };
        if (outcome) return outcome;
    }
    // Floating-point time can fall just short of the limit after MAX_STEPS steps
    return { type: 'timeout', x: flight.x, y: flight.y, speed: Math.hypot(flight.vx, flight.vy), time: flight.time };
}
