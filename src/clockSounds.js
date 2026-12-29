// clockSounds.js
// What the planning clock sounds like as it runs low. No Phaser or browser code, so it can be tested.

/**
 * The sound the clock makes as the time left passes from one moment to the next: a tick each second
 * from 12 seconds left, with a tock half way between from 8, and both at double speed from 4.
 * @param {number} before - Seconds left at the last check
 * @param {number} now - Seconds left now
 * @returns {'tick'|'tock'|null}
 */
export function clockSound(before, now) {
    // Sounds are only ever on a quarter of a second
    const quarter = Math.ceil(now * 4);
    if (quarter >= before * 4 || quarter < 1 || quarter > 48) return null;
    /** Quarters between one tick and the next. */
    const beat = quarter > 16 ? 4 : 2;
    if (quarter % beat === 0) return 'tick';
    return quarter <= 32 && quarter % beat === beat / 2 ? 'tock' : null;
}
