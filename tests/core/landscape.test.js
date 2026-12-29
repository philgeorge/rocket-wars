import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateLandscapePoints } from '../../src/core/landscape.js';
import { createSeededRandom } from '../../src/core/random.js';

const WORLD_HEIGHT = 800;
const options = (overrides = {}) => ({
    width: 1600, worldHeight: WORLD_HEIGHT, groundY: 700, numPoints: 40, numSections: 4,
    random: createSeededRandom(123), ...overrides
});

describe('generateLandscapePoints', () => {
    it('gives the same landscape for the same seed', () => {
        assert.deepEqual(generateLandscapePoints(options()), generateLandscapePoints(options()));
        assert.notDeepEqual(
            generateLandscapePoints(options()),
            generateLandscapePoints(options({ random: createSeededRandom(124) }))
        );
    });

    it('spans the world from left to right, one point per requested step', () => {
        const points = generateLandscapePoints(options());
        assert.equal(points.length, 40);
        assert.equal(points[0].x, 0);
        assert.equal(points.at(-1).x, 1600);
        for (let i = 1; i < points.length; i++) {
            assert.ok(points[i].x > points[i - 1].x);
        }
    });

    it('keeps flat sections near the base height (away from the blended edges)', () => {
        // 4 sections of 10 points: sections 0 and 2 are flat
        const points = generateLandscapePoints(options());
        for (const i of [1, 5, 8, 22, 25, 28]) {
            assert.ok(Math.abs(points[i].y - 700) <= 25, `point ${i} at y=${points[i].y}`);
        }
    });

    it('raises mountains in the odd sections, no higher than 70% of the world', () => {
        for (let seed = 1; seed <= 20; seed++) {
            const points = generateLandscapePoints(options({ random: createSeededRandom(seed) }));
            const peak = Math.min(...points.slice(10, 20).map(p => p.y));
            assert.ok(peak < 700 - 50, `seed ${seed}: mountain peak at y=${peak} is too low`);
            assert.ok(peak >= WORLD_HEIGHT * 0.3 - 10, `seed ${seed}: peak at y=${peak} is too high`);
        }
    });

    it('gives each mountain its own height, from low hills to tall peaks', () => {
        const peaks = [];
        for (let seed = 1; seed <= 40; seed++) {
            const points = generateLandscapePoints(options({ random: createSeededRandom(seed) }));
            peaks.push(Math.min(...points.slice(10, 20).map(p => p.y)));
        }
        // Peaks between 35% and 70% of the world height: y from 520 up to 240
        assert.ok(Math.max(...peaks) > 430, `lowest peak at y=${Math.max(...peaks)}`);
        assert.ok(Math.min(...peaks) < 330, `highest peak at y=${Math.min(...peaks)}`);
    });

    it('makes the number of sections asked for', () => {
        const points = generateLandscapePoints(options({ numSections: 8, numPoints: 80, width: 3200 }));
        // 8 sections of 10 points: section 7 (points 70-79) is a mountain
        const peak = Math.min(...points.slice(70, 80).map(p => p.y));
        assert.ok(peak < 650);
    });

    it('ends with flat ground when the number of sections is odd, whatever the points', () => {
        for (const numPoints of [61, 67, 69]) {
            const points = generateLandscapePoints(options({ numSections: 5, numPoints, width: numPoints * 40 }));
            assert.ok(Math.abs(points.at(-2).y - 700) <= 25, `${numPoints} points: ends at y=${points.at(-2).y}`);
        }
    });
});
