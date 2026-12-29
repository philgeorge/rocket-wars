import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clockSound } from '../src/clockSounds.js';

/** Every sound as the clock runs from one time to another, by how many seconds were left. */
function run(from, to, frame = 1 / 60) {
    const heard = { tick: [], tock: [] };
    for (let i = 1, before = from; before > to; i++) {
        const now = Math.max(0, from - i * frame);
        const sound = clockSound(before, now);
        if (sound) heard[sound].push(Math.ceil(now * 4) / 4);
        before = now;
    }
    return heard;
}

describe('clockSound', () => {
    it('ticks each second from 12 seconds left', () => {
        assert.deepEqual(run(20.01, 8.1), { tick: [12, 11, 10, 9], tock: [] });
    });
    it('adds a tock on the half second from 8', () => {
        assert.deepEqual(run(8.1, 4.1), { tick: [8, 7, 6, 5], tock: [7.5, 6.5, 5.5, 4.5] });
    });
    it('goes at double speed from 4, and leaves the end to the bell', () => {
        assert.deepEqual(run(4.1, 0), { tick: [4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5], tock: [3.75, 3.25, 2.75, 2.25, 1.75, 1.25, 0.75, 0.25] });
    });
    it('is the same at other frame rates', () => {
        for (const frame of [1 / 144, 1 / 30, 1 / 10]) assert.deepEqual(run(12.05, 0, frame), run(12.05, 0));
    });
    it('is silent while the clock is paused, or starts again', () => {
        assert.equal(clockSound(8, 8), null);
        assert.equal(clockSound(0.5, 30), null);
    });
});
