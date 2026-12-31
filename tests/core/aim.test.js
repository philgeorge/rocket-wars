import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { aimToPoint, clampAim, continueAimMove, distanceToLine, elevationDegrees, pointToAim, startAimMove } from '../../src/core/aim.js';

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

    it('fire flat to the side of points below the base', () => {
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

describe('dragging the aim', () => {
    const START = { angle: -Math.PI / 4, power: 0.5 };
    /** Drag by steps given as pixels along the line, outwards, and across it, clockwise. */
    const drag = (steps, { sensitivity = 1, aim = START } = {}) => {
        const move = startAimMove({ x: 300, y: 300 }, aim, sensitivity);
        const [cos, sin] = [Math.cos(aim.angle), Math.sin(aim.angle)];
        const aims = steps.map(([along, across]) => ({
            ...continueAimMove(move, { x: 300 + along * cos - across * sin, y: 300 + along * sin + across * cos }, REACH), changing: move.changing
        }));
        return { ...aims[aims.length - 1], aims };
    };

    it('does nothing until it has moved far enough, and then starts without a jump', () => {
        assert.deepEqual(drag([[7, 0]]), { ...START, changing: null, aims: [{ ...START, changing: null }] });
        const { angle, power, changing } = drag([[9, 0]]);
        assert.deepEqual({ angle, power, changing }, { ...START, changing: 'power' });
    });

    it('holds the angle while dragging along the line, even with a wobble', () => {
        const { angle, power, changing } = drag([[10, 2], [30, -8], [50, 9]]);
        assert.equal(changing, 'power');
        assert.equal(angle, START.angle);
        near(power, 0.5 + 0.9 * 40 / 140);
    });

    it('holds the power while dragging across the line, even with a wobble', () => {
        const { angle, power, changing } = drag([[2, 10], [-8, 30], [9, 50]]);
        assert.equal(changing, 'angle');
        assert.equal(power, 0.5);
        assert.ok(angle > START.angle + 0.2);
    });

    it('changes both when dragged diagonally', () => {
        const { angle, power, changing } = drag([[8, 8], [40, 40]]);
        assert.equal(changing, 'both');
        assert.ok(angle > START.angle && power > 0.5);
    });

    it('lets go of what it was holding when it goes well off course, without a jump', () => {
        for (const [name, steps] of /** @type {[string, number[][]][]} */ ([
            ['power', [[10, 0], [20, 0], [20, 20], [20, 26], [20, 60]]],
            ['angle', [[0, 10], [0, 20], [20, 20], [34, 20], [70, 20]]]
        ])) {
            const { aims } = drag(steps);
            assert.deepEqual(aims.map(({ changing }) => changing), [name, name, name, 'both', 'both']);
            const held = name === 'power' ? 'angle' : 'power';
            assert.equal(aims[3][held], START[held]);
            assert.notEqual(aims[4][held], START[held]);
        }
    });

    it('can turn the line right over in one curved drag, holding the power', () => {
        const length = Math.hypot(aimToPoint(START, REACH).x, aimToPoint(START, REACH).y);
        const move = startAimMove(aimToPoint(START, REACH), START, 1);
        let aim = START;
        for (let turn = 0; turn <= 90; turn += 2) {
            const angle = START.angle - turn * Math.PI / 180;
            aim = continueAimMove(move, { x: Math.cos(angle) * length, y: Math.sin(angle) * length }, REACH);
        }
        assert.equal(move.changing, 'angle');
        assert.equal(aim.power, 0.5);
        assert.ok(aim.angle < -2);
    });

    it('moves the aim less for a finger', () => {
        const mouse = drag([[10, 0], [50, 0]]).power - 0.5;
        const finger = drag([[10, 0], [50, 0]], { sensitivity: 0.5 }).power - 0.5;
        near(finger, mouse / 2);
    });

    it('stops at the least power, even when dragged past the base', () => {
        const { angle, power } = drag([[-10, 0], [-60, 0], [-400, 0]]);
        assert.equal(angle, START.angle);
        assert.equal(power, 0.1);
    });
});
