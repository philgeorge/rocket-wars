// core/aim.js
// Turning a point the player drags to into an aim (angle and power), and back. Points are
// relative to the base's pivot, in pixels, with y going down.

/** Shot power range: 10% at the shortest aiming line, 100% at the longest. */
export const MIN_POWER = 0.1;
export const MAX_POWER = 1;

/**
 * An angle in radians (0 = right, -π/2 = straight up, -π = left) and a power from 0.1 to 1.
 * @typedef {{ angle: number, power: number }} Aim
 */

/**
 * How far from the pivot the end of the aiming line is, at the least and most power.
 * @typedef {{ min: number, max: number }} AimReach
 */

/** The aim before a player has fired: 45 degrees to the right at half power. */
export const DEFAULT_AIM = Object.freeze({ angle: -Math.PI / 4, power: 0.5 });

/**
 * Keep an aim within the angles and powers a base can fire.
 * @param {Aim} aim
 * @returns {Aim}
 */
export function clampAim({ angle, power }) {
    return {
        angle: Math.max(-Math.PI, Math.min(0, angle)),
        power: Math.max(MIN_POWER, Math.min(MAX_POWER, power))
    };
}

/**
 * Where the end of the aiming line is for an aim.
 * @param {Aim} aim
 * @param {AimReach} reach
 * @returns {{ x: number, y: number }}
 */
export function aimToPoint({ angle, power }, { min, max }) {
    const distance = min + (max - min) * (power - MIN_POWER) / (MAX_POWER - MIN_POWER);
    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
}

/**
 * The aim that puts the end of the aiming line at a point, or as near as it can. Points below the
 * base give a flat shot to that side.
 * @param {{ x: number, y: number }} point
 * @param {AimReach} reach
 * @returns {Aim}
 */
export function pointToAim({ x, y }, { min, max }) {
    const flat = x > 0 ? 0 : -Math.PI;
    return clampAim({
        angle: y >= 0 ? flat : Math.atan2(y, x),
        power: MIN_POWER + (MAX_POWER - MIN_POWER) * (Math.hypot(x, y) - min) / (max - min)
    });
}

/** How far the pointer moves before a press becomes a drag, and it is clear which way it is going, in pixels. */
const DRAG_THRESHOLD = 8;

/** Drags within this angle of straight along the aiming line change only the power; of straight across it, only the angle. */
const HOLD_WITHIN = Math.PI / 6;

/** How far off course a drag has to go to change both after all: this many pixels, and this share of how far it has gone. */
const LET_GO_DISTANCE = 24;
const LET_GO_SHARE = 0.6;

/**
 * What a drag changes. The other one holds still, so that a wobble doesn't spoil it.
 * @typedef {'power'|'angle'|'both'} AimPart
 */

/**
 * A drag of the end of the aiming line.
 * @typedef {Object} AimMove
 * @property {number} x - Where the pointer was at the start, in pixels
 * @property {number} y
 * @property {Aim} aim - The aim then
 * @property {number} sensitivity - How far the end of the line moves for each pixel the pointer does
 * @property {AimPart|null} changing - Null until it has moved far enough to be a drag
 */

/**
 * Start a drag.
 * @param {{ x: number, y: number }} pointer
 * @param {Aim} aim
 * @param {number} sensitivity
 * @returns {AimMove}
 */
export function startAimMove({ x, y }, aim, sensitivity) {
    return { x, y, aim: { ...aim }, sensitivity, changing: null };
}

/**
 * Carry on a drag. The end of the line moves with the pointer, wherever the drag started. If the drag sets off
 * along the line, only the power changes, and if across it, only the angle, until it goes well off that course.
 * It carries on from the aim at that moment, both then and as the drag starts, so that the aim never jumps.
 * @param {AimMove} move - Changed to keep track of the drag
 * @param {{ x: number, y: number }} pointer
 * @param {AimReach} reach
 * @returns {Aim}
 */
export function continueAimMove(move, pointer, reach) {
    const dx = pointer.x - move.x;
    const dy = pointer.y - move.y;
    const { angle, power } = move.aim;
    const along = dx * Math.cos(angle) + dy * Math.sin(angle);
    const across = dy * Math.cos(angle) - dx * Math.sin(angle);
    const restart = (/** @type {AimPart} */ changing, /** @type {Aim} */ aim) => {
        Object.assign(move, { x: pointer.x, y: pointer.y, aim: { ...aim }, changing });
        return move.aim;
    };

    if (!move.changing) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return move.aim;
        const direction = Math.atan2(Math.abs(across), Math.abs(along));
        return restart(direction <= HOLD_WITHIN ? 'power' : direction >= Math.PI / 2 - HOLD_WITHIN ? 'angle' : 'both', move.aim);
    }

    const { sensitivity } = move;
    const from = aimToPoint(move.aim, reach);
    const to = { x: from.x + dx * sensitivity, y: from.y + dy * sensitivity };
    const aim = pointToAim(to, reach);
    const isOffCourse = (/** @type {number} */ off, /** @type {number} */ gone) => Math.abs(off) > Math.max(LET_GO_DISTANCE, Math.abs(gone) * LET_GO_SHARE);
    if (move.changing === 'power') {
        const length = Math.max(0, Math.hypot(from.x, from.y) + along * sensitivity);
        const held = { angle, power: pointToAim({ x: length, y: 0 }, reach).power };
        return isOffCourse(across, along) ? restart('both', held) : held;
    }
    if (move.changing === 'angle') {
        const held = { angle: aim.angle, power };
        // Turning the line follows a curve, so on course is staying as far from the base
        const length = Math.hypot(from.x, from.y);
        const further = (Math.hypot(to.x, to.y) - length) / sensitivity;
        return isOffCourse(further, (aim.angle - angle) * length / sensitivity) ? restart('both', held) : held;
    }
    return aim;
}

/**
 * An angle as players see it: whole degrees above the horizontal, 0 to 90, on either side.
 * @param {number} angle - In radians
 * @returns {number}
 */
export function elevationDegrees(angle) {
    const degrees = Math.abs(angle) * 180 / Math.PI;
    return Math.round(degrees > 90 ? 180 - degrees : degrees);
}

/**
 * Distance from a point to the line between two others.
 * @param {{ x: number, y: number }} point
 * @param {{ x: number, y: number }} from
 * @param {{ x: number, y: number }} to
 * @returns {number}
 */
export function distanceToLine(point, from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    const along = lengthSquared > 0
        ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared))
        : 0;
    return Math.hypot(point.x - from.x - dx * along, point.y - from.y - dy * along);
}
