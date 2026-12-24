// core/aim.js
// Turning a point the player drags to into an aim (angle and power), and back. Points are
// relative to the turret's pivot, in pixels, with y going down.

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
 * Keep an aim within the angles and powers a turret can fire.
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
 * turret give a flat shot to that side.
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
