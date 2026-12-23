import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    circleHitsTerrain, copyTerrain, createTerrain, digCrater, fallDamage, findGroundHit, groundChange, groundYAt,
    isSlotFree, levelPad, listFreeSlots, slotAtX, slotCount, slotGroundY, turretPositionForSlot,
    BEDROCK_HEIGHT, MAX_FALL_DAMAGE, TURRET_HEIGHT_ABOVE_GROUND
} from '../../src/core/terrain.js';
import { createSeededRandom } from '../../src/core/random.js';

const HEIGHT = 800;

/** Ground 400px wide (10 slots, 51 points), flat unless given a height for each x. */
function makeTerrain(yAt = () => 700) {
    const points = Array.from({ length: 51 }, (_, i) => ({ x: i * 8, y: yAt(i * 8) }));
    return createTerrain(points, 400, HEIGHT);
}

const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ''} ${actual} should be ${expected}`);

describe('createTerrain', () => {
    it('fills in points along straight lines between the landscape points', () => {
        const terrain = createTerrain([{ x: 0, y: 700 }, { x: 40, y: 600 }, { x: 80, y: 600 }], 80, HEIGHT);
        assert.deepEqual(terrain.heights, [700, 680, 660, 640, 620, 600, 600, 600, 600, 600, 600]);
    });
    it('keeps the ground above bedrock', () => {
        assert.equal(makeTerrain(() => 799).heights[0], HEIGHT - BEDROCK_HEIGHT);
    });
    it('copies without sharing heights', () => {
        const terrain = makeTerrain();
        copyTerrain(terrain).heights[0] = 1;
        assert.equal(terrain.heights[0], 700);
    });
});

describe('groundYAt', () => {
    const terrain = makeTerrain(x => 700 - x);
    it('follows the straight line between points', () => {
        assert.equal(groundYAt(terrain, 8), 692);
        assert.equal(groundYAt(terrain, 11), 689);
    });
    it('covers both edges and carries on level beyond them', () => {
        assert.equal(groundYAt(terrain, 0), 700);
        assert.equal(groundYAt(terrain, 400), 300);
        assert.equal(groundYAt(terrain, -50), 700);
        assert.equal(groundYAt(terrain, 450), 300);
    });
});

describe('circleHitsTerrain', () => {
    it('touches flat ground at its radius, and is inside anywhere below', () => {
        const terrain = makeTerrain();
        assert.equal(circleHitsTerrain(terrain, 200, 696.9, 3), false);
        assert.equal(circleHitsTerrain(terrain, 200, 697, 3), true);
        assert.equal(circleHitsTerrain(terrain, 200, 790, 3), true);
    });
    it('touches a slope sideways as well as from above', () => {
        const terrain = makeTerrain(x => 700 - x); // 45 degrees: 3px away is 4.24px above
        assert.equal(circleHitsTerrain(terrain, 100, 600 - 4.2, 3), true);
        assert.equal(circleHitsTerrain(terrain, 100, 600 - 4.3, 3), false);
    });
    it('touches the side of a cliff', () => {
        const terrain = makeTerrain(x => (x < 200 ? 700 : 400));
        assert.equal(circleHitsTerrain(terrain, 188, 410, 3), false);
        assert.equal(circleHitsTerrain(terrain, 198, 410, 3), true);
    });
    it('misses outside the world', () => {
        assert.equal(circleHitsTerrain(makeTerrain(), -10, 750, 3), false);
        assert.equal(circleHitsTerrain(makeTerrain(), 410, 750, 3), false);
    });
});

describe('findGroundHit', () => {
    it('finds where a fast move first touches a one-point ridge', () => {
        const terrain = makeTerrain(x => (x === 200 ? 400 : 700));
        const hit = findGroundHit(terrain, { x: 190, y: 450 }, { x: 210, y: 450 }, 3);
        assert.ok(hit && hit.x > 190 && hit.x <= 202, `hit at ${hit?.x}`);
        assert.equal(findGroundHit(terrain, { x: 190, y: 390 }, { x: 210, y: 390 }, 3), null);
    });
    it('agrees with checking every point along the way on rough ground', () => {
        const random = createSeededRandom(99);
        const terrain = makeTerrain(() => 500 + random() * 200);
        for (let i = 0; i < 5000; i++) {
            const from = { x: random() * 400, y: 450 + random() * 200 };
            const to = { x: from.x + random() * 30 - 15, y: from.y + random() * 30 - 15 };
            const checks = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4));
            let slow = false;
            for (let c = 1; c <= checks && !slow; c++) {
                slow = circleHitsTerrain(terrain, from.x + (to.x - from.x) * c / checks, from.y + (to.y - from.y) * c / checks, 3);
            }
            assert.equal(findGroundHit(terrain, from, to, 3) !== null, slow);
        }
    });
});

describe('digCrater', () => {
    it('leaves a round bowl in flat ground', () => {
        const terrain = makeTerrain();
        digCrater(terrain, 200, 700, 40);
        assert.equal(groundYAt(terrain, 200), 740);
        close(groundYAt(terrain, 176), 732); // 3-4-5 triangle: 24 across, 32 deep
        close(groundYAt(terrain, 224), 732);
        assert.equal(groundYAt(terrain, 160), 700);
        assert.equal(groundYAt(terrain, 152), 700);
    });
    it('drops land above a hole in a cliff side by the height of the hole', () => {
        const terrain = makeTerrain(() => 300);
        digCrater(terrain, 200, 600, 40);
        assert.equal(groundYAt(terrain, 200), 380);
        close(groundYAt(terrain, 176), 364);
    });
    it('digs only where the circle reaches the ground', () => {
        const terrain = makeTerrain();
        digCrater(terrain, 200, 650, 40);
        assert.deepEqual(terrain.heights, makeTerrain().heights);
    });
    it('never digs into bedrock, or raises the ground', () => {
        const terrain = makeTerrain();
        const random = createSeededRandom(7);
        for (let i = 0; i < 100; i++) {
            const before = [...terrain.heights];
            const x = random() * 440 - 20;
            digCrater(terrain, x, groundYAt(terrain, x), 30 + random() * 30);
            terrain.heights.forEach((y, p) => assert.ok(y >= before[p] && y <= HEIGHT - BEDROCK_HEIGHT));
        }
        assert.ok(terrain.heights.some(y => y === HEIGHT - BEDROCK_HEIGHT));
    });
});

describe('groundChange', () => {
    it('gives how far each point moved, from the first to the last that did', () => {
        assert.deepEqual(groundChange([1, 2, 3, 4, 5], [1, 4, 3, 3, 5]), { first: 1, drops: [2, 0, -1] });
    });
    it('is null when nothing moved', () => {
        assert.equal(groundChange([1, 2], [1, 2]), null);
    });
    it('adds up to the same ground in any order', () => {
        const terrain = makeTerrain(x => 600 + (x % 50));
        const original = [...terrain.heights];
        const changes = [180, 200, 230].map(x => {
            const before = [...terrain.heights];
            digCrater(terrain, x, groundYAt(terrain, x), 40);
            return groundChange(before, terrain.heights);
        });
        for (const { first, drops } of changes.reverse()) drops.forEach((drop, i) => { original[first + i] += drop; });
        original.forEach((y, i) => close(y, terrain.heights[i]));
    });
});

describe('base slots', () => {
    it('finds the slot at a position, or -1 outside the world', () => {
        const terrain = makeTerrain();
        assert.equal(slotCount(terrain), 10);
        assert.deepEqual([0, 39.9, 40, 399, 400].map(x => slotAtX(terrain, x)), [0, 0, 1, 9, 9]);
        assert.deepEqual([-1, 401].map(x => slotAtX(terrain, x)), [-1, -1]);
    });
    it('leaves out occupied slots and the ones right beside them', () => {
        const terrain = makeTerrain();
        assert.equal(listFreeSlots(terrain).length, 10);
        assert.deepEqual(listFreeSlots(terrain, [0, 5]), [2, 3, 7, 8, 9]);
        assert.equal(isSlotFree(terrain, 10, []), false);
        assert.equal(isSlotFree(terrain, -1, []), false);
    });
});

describe('levelPad', () => {
    it('levels a slope at its average height, only across the slot', () => {
        const terrain = makeTerrain(x => 700 - x);
        const before = [...terrain.heights];
        const expected = turretPositionForSlot(terrain, 3);
        levelPad(terrain, 3); // Points 15 to 20: x from 120 to 160
        assert.deepEqual(terrain.heights.slice(15, 21), Array(6).fill(560));
        assert.deepEqual(terrain.heights.slice(0, 15), before.slice(0, 15));
        assert.deepEqual(terrain.heights.slice(21), before.slice(21));
        assert.deepEqual(expected, { x: 140, y: 560 - TURRET_HEIGHT_ABOVE_GROUND }, 'where the turret was shown beforehand');
    });
    it('changes nothing when already level', () => {
        const terrain = makeTerrain(() => 700.1);
        levelPad(terrain, 3);
        assert.equal(terrain.heights[15], 700.1);
    });
    it('always settles lower after digging away one side', () => {
        const terrain = makeTerrain();
        digCrater(terrain, 160, 700, 30);
        levelPad(terrain, 3);
        assert.ok(slotGroundY(terrain, 3) > 700);
    });
});

describe('fallDamage', () => {
    it('grows with the drop, up to a limit', () => {
        assert.deepEqual([-10, 0, 20, 40, 400].map(fallDamage), [0, 0, 5, MAX_FALL_DAMAGE, MAX_FALL_DAMAGE]);
    });
});
