import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    advanceChunkDamage, circleHitsTerrain, createChunks, findChunkIndexAtX, findImpactChunkIndex,
    getTurretPositionForChunk, isChunkSelectable, listSelectableChunkIndices, resolveTurretSupport,
    startChunkDamage, CHUNK_DAMAGE_DURATION_MS, COLLAPSE_DAMAGE, MAX_FALL_DAMAGE
} from '../../src/core/terrain.js';
import { createSeededRandom } from '../../src/core/random.js';

const WORLD_HEIGHT = 800;

/** Three 40px chunks with their tops at the given heights. */
function makeChunks(...tops) {
    const points = tops.map((y, i) => ({ x: i * 40, y }));
    return createChunks(points, tops.length * 40, WORLD_HEIGHT, 40);
}

describe('createChunks', () => {
    it('makes one chunk per point, reaching down to the bottom of the world', () => {
        const chunks = makeChunks(700, 600, 650);
        assert.equal(chunks.length, 3);
        assert.deepEqual(chunks.map(c => [c.x, c.y, c.width, c.height]), [[0, 700, 40, 100], [40, 600, 40, 200], [80, 650, 40, 150]]);
        assert.ok(chunks.every(c => !c.destroyed && !c.animating));
    });
    it('stretches the chunk width so the chunks fill the world exactly', () => {
        const points = Array.from({ length: 10 }, (_, i) => ({ x: i * 40, y: 700 }));
        const chunks = createChunks(points, 410, WORLD_HEIGHT, 40);
        assert.equal(chunks.length, 10);
        assert.equal(chunks[0].width, 41);
        assert.equal(chunks.at(-1).x + chunks.at(-1).width, 410);
    });
});

describe('findChunkIndexAtX', () => {
    const chunks = makeChunks(700, 700, 700);
    it('finds the chunk containing a position, left edge included', () => {
        assert.equal(findChunkIndexAtX(chunks, 0), 0);
        assert.equal(findChunkIndexAtX(chunks, 39.9), 0);
        assert.equal(findChunkIndexAtX(chunks, 40), 1);
    });
    it('counts the right edge of the last chunk as inside it', () => {
        assert.equal(findChunkIndexAtX(chunks, 120), 2);
    });
    it('returns -1 outside the terrain', () => {
        assert.equal(findChunkIndexAtX(chunks, -1), -1);
        assert.equal(findChunkIndexAtX(chunks, 121), -1);
    });
});

describe('base placement', () => {
    it('places a turret centred above its chunk', () => {
        assert.deepEqual(getTurretPositionForChunk({ x: 40, y: 600, width: 40 }), { x: 60, y: 575 });
    });
    it('only allows standing chunks that are tall enough', () => {
        assert.equal(isChunkSelectable({ destroyed: false, height: 16 }), true);
        assert.equal(isChunkSelectable({ destroyed: false, height: 15 }), false);
        assert.equal(isChunkSelectable({ destroyed: true, height: 200 }), false);
        assert.equal(isChunkSelectable(undefined), false);
    });
    it('lists selectable chunks, leaving out occupied ones', () => {
        const chunks = makeChunks(700, 700, 700, 790);
        chunks[1].destroyed = true;
        assert.deepEqual(listSelectableChunkIndices(chunks), [0, 2]);
        assert.deepEqual(listSelectableChunkIndices(chunks, [0]), [2]);
    });
});

describe('circleHitsTerrain', () => {
    const chunks = makeChunks(700, 600, 700);
    it('detects a projectile touching the surface or inside a chunk', () => {
        assert.equal(circleHitsTerrain(chunks, 60, 598, 3), true);
        assert.equal(circleHitsTerrain(chunks, 60, 650, 3), true);
    });
    it('detects touching the side of a taller chunk', () => {
        assert.equal(circleHitsTerrain(chunks, 38, 650, 3), true);
    });
    it('misses when clear of the terrain', () => {
        assert.equal(circleHitsTerrain(chunks, 60, 590, 3), false);
        assert.equal(circleHitsTerrain(chunks, 20, 650, 3), false);
    });
    it('passes through destroyed chunks', () => {
        const holed = makeChunks(700, 600, 700);
        holed[1].destroyed = true;
        assert.equal(circleHitsTerrain(holed, 60, 650, 3), false);
    });
});

describe('findImpactChunkIndex', () => {
    it('picks the chunk under the impact', () => {
        assert.equal(findImpactChunkIndex(makeChunks(700, 700, 700), 60, 700), 1);
    });
    it('prefers the nearer chunk when an impact is near an edge', () => {
        // Hitting the side of the tall middle chunk, just inside the first chunk's edge tolerance
        assert.equal(findImpactChunkIndex(makeChunks(700, 600, 700), 42, 650), 1);
    });
    it('skips destroyed chunks and returns -1 when nothing is in line', () => {
        const chunks = makeChunks(700, 700, 700);
        chunks[1].destroyed = true;
        assert.equal(findImpactChunkIndex(chunks, 60, 700), -1);
    });
});

describe('chunk damage', () => {
    it('removes a block as tall as the chunk is wide', () => {
        const [chunk] = makeChunks(700);
        assert.deepEqual(startChunkDamage(chunk, 1000), { targetY: 740, targetHeight: 60, willBeDestroyed: false });
        assert.equal(chunk.animating, true);
    });
    it('sinks gradually, easing out, then stops at the target', () => {
        const [chunk] = makeChunks(700);
        startChunkDamage(chunk, 1000);
        advanceChunkDamage(chunk, 1000 + CHUNK_DAMAGE_DURATION_MS / 2);
        assert.equal(chunk.y, 700 + 40 * 0.875); // eased: 1 - 0.5^3
        assert.equal(chunk.animating, true);
        assert.equal(advanceChunkDamage(chunk, 1000 + CHUNK_DAMAGE_DURATION_MS), true);
        assert.equal(chunk.y, 740);
        assert.equal(chunk.height, 60);
        assert.equal(chunk.animating, false);
        assert.equal(advanceChunkDamage(chunk, 5000), false);
    });
    it('destroys a chunk worn down too far', () => {
        const [chunk] = makeChunks(750);
        assert.equal(startChunkDamage(chunk, 0).willBeDestroyed, true);
        advanceChunkDamage(chunk, CHUNK_DAMAGE_DURATION_MS);
        assert.equal(chunk.destroyed, true);
        assert.equal(chunk.height, 10);
    });
});

describe('resolveTurretSupport', () => {
    it('is steady when standing on its chunk', () => {
        const chunks = makeChunks(700, 700, 700);
        const turret = { x: 60, y: 675 };
        assert.deepEqual(resolveTurretSupport(turret, chunks), { kind: 'steady', chunkIndex: 1, damage: 0 });
        assert.equal(turret.chunkIndex, 1);
    });
    it('falls to the new top of a lowered chunk, with damage for the drop', () => {
        const chunks = makeChunks(700, 720, 700);
        assert.deepEqual(resolveTurretSupport({ x: 60, y: 675 }, chunks), { kind: 'fall', chunkIndex: 1, damage: 5, targetY: 695 });
    });
    it(`caps fall damage at ${MAX_FALL_DAMAGE}`, () => {
        const chunks = makeChunks(700, 780, 700);
        assert.equal(resolveTurretSupport({ x: 60, y: 675 }, chunks).damage, MAX_FALL_DAMAGE);
    });
    it('charges collapse damage once when its chunk is destroyed', () => {
        const chunks = makeChunks(700, 790, 700);
        chunks[1].destroyed = true;
        const turret = { x: 60, y: 675 };
        assert.deepEqual(resolveTurretSupport(turret, chunks), { kind: 'collapse', chunkIndex: 1, damage: COLLAPSE_DAMAGE });
        assert.deepEqual(resolveTurretSupport(turret, chunks), { kind: 'steady', chunkIndex: 1, damage: 0 });
    });
    it('can collapse again after standing on intact ground', () => {
        const chunks = makeChunks(700, 790, 700);
        chunks[1].destroyed = true;
        const turret = { x: 60, y: 675 };
        resolveTurretSupport(turret, chunks);
        turret.x = 100; turret.y = 675; // teleported onto the third chunk
        resolveTurretSupport(turret, chunks);
        turret.x = 60;
        assert.equal(resolveTurretSupport(turret, chunks).kind, 'collapse');
    });
    it('reports a turret off the edge of the terrain as unsupported', () => {
        assert.deepEqual(resolveTurretSupport({ x: 500, y: 675 }, makeChunks(700)), { kind: 'unsupported', chunkIndex: -1, damage: 0 });
    });
});

describe('fast lookups agree with checking every chunk', () => {
    // 112 chunks of about 40.18px (a world width that doesn't divide evenly), with uneven
    // heights and some destroyed chunks
    const random = createSeededRandom(99);
    const points = Array.from({ length: 112 }, (_, i) => ({ x: i * 40, y: 500 + Math.floor(random() * 250) }));
    const chunks = createChunks(points, 4500, WORLD_HEIGHT, 40);
    chunks.forEach((chunk, i) => { if (i % 9 === 4) chunk.destroyed = true; });

    function slowHitsTerrain(x, y, radius) {
        return chunks.some(c => !c.destroyed && Math.hypot(x - Math.max(c.x, Math.min(x, c.x + c.width)), y - Math.max(c.y, Math.min(y, c.y + c.height))) <= radius);
    }
    function slowChunkIndexAtX(x) {
        return chunks.findIndex((c, i) => x >= c.x && (x < c.x + c.width || (i === chunks.length - 1 && x <= c.x + c.width + 0.5)));
    }

    it('circleHitsTerrain', () => {
        for (let i = 0; i < 20000; i++) {
            const x = random() * 4600 - 50;
            const y = 450 + random() * 350;
            const radius = [3, 10, 60][i % 3];
            assert.equal(circleHitsTerrain(chunks, x, y, radius), slowHitsTerrain(x, y, radius), `x=${x} y=${y} r=${radius}`);
        }
    });

    it('findChunkIndexAtX, away from exact chunk edges', () => {
        for (let i = 0; i < 20000; i++) {
            const x = random() * 4600 - 50;
            const nearEdge = chunks.some(c => Math.abs(x - c.x) < 1e-6);
            if (!nearEdge) assert.equal(findChunkIndexAtX(chunks, x), slowChunkIndexAtX(x), `x=${x}`);
        }
        assert.equal(findChunkIndexAtX([], 10), -1);
        assert.equal(circleHitsTerrain([], 10, 10, 3), false);
    });
});
