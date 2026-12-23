import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    applyDamage, blastDamage, craterRadius, directHitDamage, explosionRadius, findDirectHit, velocityFactor,
    BLAST_MAX_DAMAGE, BLAST_MIN_DAMAGE, DIRECT_HIT_MAX_DAMAGE, DIRECT_HIT_MIN_DAMAGE, TURRET_HIT_RADIUS
} from '../../src/core/damage.js';

function players(...healths) {
    const state = {};
    healths.forEach((health, i) => { state[`player${i + 1}`] = { health, kills: 0, deaths: 0 }; });
    return state;
}

describe('velocityFactor', () => {
    it('scales speed to a 0 to 1 factor', () => {
        assert.equal(velocityFactor(0), 0);
        assert.equal(velocityFactor(750), 0.5);
        assert.equal(velocityFactor(1500), 1);
    });
    it('caps at 1 and treats missing or negative speed as 0', () => {
        assert.equal(velocityFactor(3000), 1);
        assert.equal(velocityFactor(-10), 0);
        assert.equal(velocityFactor(NaN), 0);
    });
});

describe('explosionRadius', () => {
    it('grows with speed, bigger for turret hits', () => {
        assert.equal(explosionRadius('terrain', 0), 75);
        assert.equal(explosionRadius('terrain', 1), 150);
        assert.equal(explosionRadius('turret', 0), 90);
        assert.equal(explosionRadius('turret', 0.5), 135);
    });
});

describe('craterRadius', () => {
    it('grows with speed, and is much smaller for a direct hit', () => {
        assert.equal(craterRadius('terrain', 0), 30);
        assert.equal(craterRadius('terrain', 1), 60);
        assert.ok(Math.abs(craterRadius('turret', 1) - 33) < 1e-9);
    });
});

describe('directHitDamage', () => {
    it('gives full damage for a dead-centre hit at full speed', () => {
        assert.equal(directHitDamage(0, 1), DIRECT_HIT_MAX_DAMAGE);
    });
    it('gives minimum damage at the edge of the turret when barely moving', () => {
        assert.equal(directHitDamage(TURRET_HIT_RADIUS, 0), DIRECT_HIT_MIN_DAMAGE);
    });
    it('weights accuracy at 60% and speed at 40%', () => {
        assert.equal(directHitDamage(0, 0), 38); // 20 + 30 * 0.6
        assert.equal(directHitDamage(TURRET_HIT_RADIUS, 1), 32); // 20 + 30 * 0.4
    });
    it('falls off gently for near misses', () => {
        // Three quarters of the way out still keeps half the accuracy (square root curve)
        assert.equal(directHitDamage(TURRET_HIT_RADIUS * 0.75, 0), 29);
    });
});

describe('findDirectHit', () => {
    const turrets = [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 140, y: 100 }];
    it('returns nothing when no turret is close enough', () => {
        assert.equal(findDirectHit(300, 100, turrets), null);
        assert.equal(findDirectHit(100, 100 + TURRET_HIT_RADIUS, turrets), null);
    });
    it('returns the turret and the distance to its centre', () => {
        const hit = findDirectHit(103, 104, turrets);
        assert.equal(hit.turret.id, 'a');
        assert.equal(hit.distance, 5);
    });
    it('picks the nearer turret when the projectile is within range of two', () => {
        assert.equal(findDirectHit(118, 100, turrets).turret.id, 'a');
        assert.equal(findDirectHit(122, 100, turrets).turret.id, 'b');
    });
});

describe('blastDamage', () => {
    const turrets = [{ id: 'centre', x: 0, y: 0 }, { id: 'half', x: 50, y: 0 }, { id: 'edge', x: 0, y: 100 }, { id: 'outside', x: 101, y: 0 }];
    const byId = Object.fromEntries(blastDamage(0, 0, 100, turrets).map(r => [r.turret.id, r]));
    it('hurts most at the centre and least at the edge', () => {
        assert.equal(byId.centre.damage, BLAST_MAX_DAMAGE);
        assert.equal(byId.half.damage, 9);
        assert.equal(byId.edge.damage, BLAST_MIN_DAMAGE);
    });
    it('leaves turrets outside the radius alone', () => {
        assert.equal(byId.outside, undefined);
    });
    it('reports the distance', () => {
        assert.equal(byId.half.distance, 50);
    });
});

describe('applyDamage', () => {
    it('reduces health without going below zero', () => {
        const state = players(100, 30);
        applyDamage(state, 'player1', 25);
        applyDamage(state, 'player2', 50);
        assert.equal(state.player1.health, 75);
        assert.equal(state.player2.health, 0);
    });
    it('credits the kill to the attacker and the death to the victim', () => {
        const state = players(100, 100, 10);
        applyDamage(state, 'player3', 20, 'player2');
        assert.deepEqual(state.player2, { health: 100, kills: 1, deaths: 0 });
        assert.deepEqual(state.player3, { health: 0, kills: 0, deaths: 1 });
        assert.equal(state.player1.kills, 0);
    });
    it('credits no kill for self-destruction or fall damage', () => {
        const state = players(10, 10);
        applyDamage(state, 'player1', 20, 'player1');
        applyDamage(state, 'player2', 20);
        assert.equal(state.player1.kills, 0);
        assert.equal(state.player1.deaths, 1);
        assert.equal(state.player2.deaths, 1);
    });
    it('does not count a destroyed player again', () => {
        const state = players(100, 10);
        applyDamage(state, 'player2', 20, 'player1');
        applyDamage(state, 'player2', 20, 'player1');
        assert.equal(state.player2.deaths, 1);
        assert.equal(state.player1.kills, 1);
    });
    it('ignores unknown players', () => {
        const state = players(100);
        assert.doesNotThrow(() => applyDamage(state, 'player4', 50, 'player9'));
    });
});
