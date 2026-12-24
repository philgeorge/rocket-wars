import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { aimToPoint, clampAim, distanceToLine, elevationDegrees, pointToAim } from '../../src/core/aim.js';

const REACH = { min: 60, max: 200 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

describe('aimToPoint and pointToAim', () => {
    it('undo each other', () => {
        for (const angle of [-0.1, -Math.PI / 4, -Math.PI / 2, -3]) {
            for (const power of [0.1, 0.52, 1]) {
                const aim = pointToAim(aimToPoint({ angle, power }, REACH), REACH);
                near(aim.angle, angle);
                near(aim.power, power);
            }
        }
    });

    it('put the least and most power at the ends of the reach', () => {
        near(aimToPoint({ angle: 0, power: 0.1 }, REACH).x, 60);
        near(aimToPoint({ angle: 0, power: 1 }, REACH).x, 200);
    });

    it('hold the power at its limits for points too near or far', () => {
        assert.equal(pointToAim({ x: 5, y: -5 }, REACH).power, 0.1);
        assert.equal(pointToAim({ x: 500, y: -500 }, REACH).power, 1);
    });

    it('fire flat to the side of points below the turret', () => {
        assert.equal(pointToAim({ x: 80, y: 40 }, REACH).angle, 0);
        assert.equal(pointToAim({ x: -80, y: 40 }, REACH).angle, -Math.PI);
        assert.equal(pointToAim({ x: -80, y: 0 }, REACH).angle, -Math.PI);
    });
});

describe('clampAim', () => {
    it('keeps the angle and power in range', () => {
        assert.deepEqual(clampAim({ angle: 1, power: 2 }), { angle: 0, power: 1 });
        assert.deepEqual(clampAim({ angle: -4, power: 0 }), { angle: -Math.PI, power: 0.1 });
    });
});

describe('elevationDegrees', () => {
    it('measures up from the horizontal on both sides', () => {
        assert.deepEqual([0, -Math.PI / 4, -Math.PI / 2, -3 * Math.PI / 4, -Math.PI].map(elevationDegrees), [0, 45, 90, 45, 0]);
    });
});

describe('distanceToLine', () => {
    it('measures to the nearest part of the line', () => {
        const from = { x: 0, y: 0 };
        const to = { x: 10, y: 0 };
        assert.equal(distanceToLine({ x: 5, y: 3 }, from, to), 3);
        assert.equal(distanceToLine({ x: 13, y: 4 }, from, to), 5);
        assert.equal(distanceToLine({ x: 3, y: 4 }, from, from), 5);
    });
});
