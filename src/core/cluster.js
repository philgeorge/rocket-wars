// core/cluster.js
// Cluster shots: a missile that splits into three at the top of its arc. The middle one carries on
// exactly as a normal shot would, and the others land either side of it. Plain JavaScript with no
// Phaser or browser dependencies.

import { AIR_RESISTANCE_PER_SECOND, checkFlight, finishFlight, launch, STEP_SECONDS, stepFlight } from './trajectory.js';

/** How much each of the three does compared with a normal shot: damage, explosion and crater. */
export const CLUSTER_STRENGTH = 0.8;

/** How far either side of the middle one the others land on level ground, in pixels. */
export const CLUSTER_SPREAD = 70;

/** A shot that is never climbing splits this long after launch, in seconds. */
const LEVEL_SPLIT_SECONDS = 0.5;

/**
 * One missile from a cluster shot.
 * @typedef {Object} ClusterPiece
 * @property {number} splitStep - Steps after launch that its path starts, 0 for the middle one
 * @property {Array<{x: number, y: number}>} path - Its position at every step
 * @property {import('./trajectory.js').FlightOutcome} outcome
 * @property {(world: import('./trajectory.js').FlightWorld) => ClusterPiece} refly - The same missile
 *   again in a world that has changed since, such as by another's crater
 */

/**
 * Fly a cluster shot.
 * @param {{x: number, y: number, angle: number, power: number}} shot
 * @param {import('./trajectory.js').FlightConditions} conditions
 * @param {import('./trajectory.js').FlightWorld} world
 * @returns {ClusterPiece[]} The middle one first, and only that if it lands before it can split
 */
export function simulateCluster(shot, conditions, world) {
    const flight = launch(shot.x, shot.y, shot.angle, shot.power);
    const isClimbing = flight.vy < 0;
    const hasReachedSplit = () => (isClimbing ? flight.vy >= 0 : flight.time >= LEVEL_SPLIT_SECONDS);

    const path = [{ x: flight.x, y: flight.y }];
    while (!hasReachedSplit()) {
        stepFlight(flight, conditions);
        path.push({ x: flight.x, y: flight.y });
        if (checkFlight(flight, world)) {
            return [piece(launch(shot.x, shot.y, shot.angle, shot.power), [{ x: shot.x, y: shot.y }], 0, conditions, world)];
        }
    }

    const splitStep = path.length - 1;
    const middle = piece(flight, path, 0, conditions, world);
    // The sideways push that puts the others the spread away by the time the middle one lands. Air
    // resistance slows it on the way.
    const fallSeconds = middle.outcome.time - flight.time;
    const secondsOfPush = (1 - AIR_RESISTANCE_PER_SECOND ** fallSeconds) / -Math.log(AIR_RESISTANCE_PER_SECOND);
    const push = CLUSTER_SPREAD / Math.max(secondsOfPush, STEP_SECONDS * 30);
    return [middle, ...[-push, push].map(change =>
        piece({ ...flight, vx: flight.vx + change }, [{ x: flight.x, y: flight.y }], splitStep, conditions, world))];
}

/**
 * Fly one missile on from where it is.
 * @param {import('./trajectory.js').Flight} flight
 * @param {Array<{x: number, y: number}>} path - Where it has been so far
 * @param {number} splitStep
 * @param {import('./trajectory.js').FlightConditions} conditions
 * @param {import('./trajectory.js').FlightWorld} world
 * @returns {ClusterPiece}
 */
function piece(flight, path, splitStep, conditions, world) {
    const flown = [...path];
    const outcome = finishFlight({ ...flight }, conditions, world, flown);
    return { splitStep, path: flown, outcome, refly: changedWorld => piece(flight, path, splitStep, conditions, changedWorld) };
}
