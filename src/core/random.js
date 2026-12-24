// core/random.js
// Random number helpers. Game rules take a random source as a parameter so tests (and,
// later, a server and its clients) can replay the same game from the same seed.

/**
 * A random source: a function returning a number from 0 (inclusive) to 1 (exclusive),
 * like Math.random.
 * @typedef {() => number} RandomSource
 */

/**
 * Create a seeded random source (mulberry32). The same seed always gives the same sequence.
 * @param {number} seed - Any integer
 * @returns {RandomSource}
 */
export function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function next() {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Random whole number from min to max, both included.
 * @param {RandomSource} random
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function randomInt(random, min, max) {
    return min + Math.floor(random() * (max - min + 1));
}

/**
 * Pick an item at random.
 * @template T
 * @param {T[]} items
 * @param {RandomSource} random
 * @returns {T}
 */
export function pickOne(items, random) {
    return items[Math.floor(random() * items.length)];
}
