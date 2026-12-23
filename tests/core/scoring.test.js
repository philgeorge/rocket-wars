import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isLongShot, longShotMultiplier, survivalPoints } from '../../src/core/scoring.js';

describe('longShotMultiplier', () => {
    it('is 1 up to 20 slots, then rises evenly to 2 at 70 slots and no further', () => {
        assert.deepEqual([0, 20, 45, 70, 100].map(longShotMultiplier), [1, 1, 1.5, 2, 2]);
        assert.ok(Math.abs(longShotMultiplier(21) - 1.02) < 1e-9);
    });
});

describe('isLongShot', () => {
    it('is true from 25 slots away', () => {
        assert.deepEqual([20, 24, 25, 70].map(slots => isLongShot(longShotMultiplier(slots))), [false, false, true, true]);
    });
});

describe('survivalPoints', () => {
    it('is a quarter of the health left', () => {
        assert.deepEqual([100, 41, 0, -5].map(survivalPoints), [25, 10, 0, 0]);
    });
});
