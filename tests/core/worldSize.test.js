import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK_WIDTH } from '../../src/core/terrain.js';
import { landscapeSectionCount, shotReach, worldWidthFor } from '../../src/core/worldSize.js';

describe('shotReach', () => {
    it('reaches further in lower gravity', () => {
        const reaches = [20, 60, 100].map(shotReach);
        assert.ok(reaches[0] > reaches[1] && reaches[1] > reaches[2], reaches.join(', '));
    });
    it('is about 2,800 pixels at the default gravity', () => {
        const reach = shotReach(60);
        assert.ok(reach > 2600 && reach < 3000, `${reach}`);
    });
});

describe('worldWidthFor', () => {
    it('is one shot\'s reach wide for 2 players, so they are always in range', () => {
        assert.ok(Math.abs(worldWidthFor(2, 60) - shotReach(60)) <= CHUNK_WIDTH / 2);
    });
    it('grows to two reaches wide for 10 players, so a shot covers about half the world', () => {
        assert.ok(Math.abs(worldWidthFor(10, 60) - 2 * shotReach(60)) <= CHUNK_WIDTH / 2);
        assert.ok(worldWidthFor(6, 60) > worldWidthFor(4, 60));
    });
    it('is never more than two reaches wide, so a player in the middle can reach both edges', () => {
        for (const gravity of [20, 60, 100]) {
            assert.ok(worldWidthFor(20, gravity) <= 2 * shotReach(gravity) + CHUNK_WIDTH / 2);
        }
    });
    it('is a whole number of chunks wide', () => {
        for (let players = 2; players <= 10; players++) {
            assert.equal(worldWidthFor(players, 45) % CHUNK_WIDTH, 0);
        }
    });
});

describe('landscapeSectionCount', () => {
    it('is odd, so the world starts and ends flat, with sections about 550 pixels wide', () => {
        for (const width of [1600, 2800, 3500, 4200, 5600]) {
            const count = landscapeSectionCount(width);
            assert.equal(count % 2, 1);
            assert.ok(width / count > 450 && width / count < 650, `${width}: ${count}`);
        }
    });
});
