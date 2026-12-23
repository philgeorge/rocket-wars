// core/scoring.js
// Points: players score for the damage they do to others, more from further away, plus a bonus
// for each kill and for the health they have left if they survive the game. Plain JavaScript
// with no Phaser or browser dependencies.

/** Points for destroying an opponent, on top of the points for the damage. */
export const KILL_POINTS = 25;

/** Hits up to this many slots away score 1 point for each point of damage. */
export const LONG_SHOT_FROM_SLOTS = 20;

/**
 * Hits this many slots away or more score the most. It is about as far as a full-power shot
 * reaches at default gravity with no wind.
 */
export const LONG_SHOT_FULL_SLOTS = 70;

/** The most a long shot multiplies points by. */
export const MAX_LONG_SHOT_MULTIPLIER = 2;

/**
 * How much a hit's points are multiplied by for its distance: 1 up to LONG_SHOT_FROM_SLOTS, then
 * rising by 0.02 a slot to MAX_LONG_SHOT_MULTIPLIER at LONG_SHOT_FULL_SLOTS.
 * @param {number} slotsAway - Distance between the shooter's base and the victim's
 * @returns {number}
 */
export function longShotMultiplier(slotsAway) {
    const share = (slotsAway - LONG_SHOT_FROM_SLOTS) / (LONG_SHOT_FULL_SLOTS - LONG_SHOT_FROM_SLOTS);
    return 1 + (MAX_LONG_SHOT_MULTIPLIER - 1) * Math.max(0, Math.min(1, share));
}

/**
 * Whether a hit counts as a long shot in messages: from 25 slots away, as smaller multipliers
 * make little difference.
 * @param {number} multiplier - From longShotMultiplier
 * @returns {boolean}
 */
export function isLongShot(multiplier) {
    return multiplier >= 1.1;
}

/**
 * Bonus for surviving to the end of the game: a quarter of the health left. Small enough
 * that hits matter more than hiding, even in a short game.
 * @param {number} health
 * @returns {number}
 */
export function survivalPoints(health) {
    return Math.round(Math.max(0, health) / 4);
}
