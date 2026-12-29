import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { distantVolume } from '../src/soundEffects.js';

/** How much quieter than normal a volume is. */
const decibels = volume => 20 * Math.log10(volume);

describe('distantVolume', () => {
    it('sounds half as loud beside the camera, which is 10 decibels less', () => {
        assert.ok(Math.abs(decibels(distantVolume(0)) + 10) < 0.01);
    });
    it('gets quieter all the way out, but never silent', () => {
        const volumes = [0, 500, 1000, 1500, 2000].map(distantVolume);
        for (let i = 1; i < volumes.length; i++) assert.ok(volumes[i] < volumes[i - 1]);
        assert.ok(decibels(volumes[4]) > -25);
        assert.equal(distantVolume(4000), volumes[4]);
    });
});
