import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    advanceFlight, checkFlight, flightConditions, flightDrawPosition, launch, launchSpeed, simulateShot,
    MAX_FLIGHT_SECONDS, STEP_SECONDS
} from '../../src/core/trajectory.js';
import { createTerrain } from '../../src/core/terrain.js';

const WORLD_WIDTH = 4000;
const WORLD_HEIGHT = 800;
const deg = (d) => (d * Math.PI) / 180;

/** Flat ground with its surface at y=700 across the whole world. */
function flatWorld(turrets = []) {
    const terrain = createTerrain([{ x: 0, y: 700 }, { x: WORLD_WIDTH, y: 700 }], WORLD_WIDTH, WORLD_HEIGHT);
    return { terrain, turrets, width: WORLD_WIDTH, height: WORLD_HEIGHT };
}

/** A world with nothing to hit except its edges. */
const emptyWorld = { terrain: null, turrets: [], width: 1e9, height: 1e9 };

/**
 * How shots flew before this module, with Phaser Arcade physics at 60fps: each frame Arcade
 * adds gravity and the wind acceleration set the frame before, then moves the projectile,
 * then the game applies air resistance and sets the wind acceleration.
 */
function arcadeLandingX(x, y, angle, power, gravitySetting, windSetting) {
    const dt = 1 / 60;
    const speed = 100 + 1900 * power;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;
    let ax = 0;
    for (let frame = 0; frame < 600; frame++) {
        vx += ax * dt;
        vy += gravitySetting * 5 * dt;
        x += vx * dt;
        y += vy * dt;
        if (y >= 697) return x; // touching the ground (surface 700, radius 3)
        vx *= 0.99;
        vy *= 0.99;
        ax = (windSetting / 100) * 220;
    }
    return null;
}

describe('launch', () => {
    it('scales launch speed with power', () => {
        assert.equal(launchSpeed(0), 100);
        assert.equal(launchSpeed(0.5), 1050);
        assert.equal(launchSpeed(1), 2000);
    });
    it('points the velocity along the launch angle', () => {
        const flight = launch(10, 20, deg(-90), 0.5);
        assert.ok(Math.abs(flight.vx) < 1e-9);
        assert.equal(flight.vy, -1050);
        assert.deepEqual([flight.x, flight.y, flight.time], [10, 20, 0]);
    });
});

describe('flightConditions', () => {
    it('converts the game settings to accelerations', () => {
        assert.deepEqual(flightConditions(60, 0), { gravity: 300, windAcceleration: 0 });
        assert.deepEqual(flightConditions(20, -100), { gravity: 100, windAcceleration: -220 });
        assert.equal(flightConditions(60, 50).windAcceleration, 110);
    });
});

describe('simulateShot physics', () => {
    const shot = { x: 1000, y: 690, angle: deg(-45), power: 0.4 };

    it('lands on the ground', () => {
        const outcome = simulateShot(shot, flightConditions(60, 0), flatWorld());
        assert.equal(outcome.type, 'terrain');
        assert.ok(outcome.x > shot.x);
        assert.ok(outcome.y >= 697 && outcome.y < 720);
    });

    it('flies the same distance left as right with no wind', () => {
        const conditions = flightConditions(60, 0);
        const right = simulateShot(shot, conditions, flatWorld());
        const left = simulateShot({ ...shot, angle: deg(-135) }, conditions, flatWorld());
        assert.ok(Math.abs((right.x - shot.x) - (shot.x - left.x)) < 0.001);
    });

    it('is carried further by a tailwind and held back by a headwind', () => {
        const calm = simulateShot(shot, flightConditions(60, 0), flatWorld()).x;
        const tailwind = simulateShot(shot, flightConditions(60, 50), flatWorld()).x;
        const headwind = simulateShot(shot, flightConditions(60, -50), flatWorld()).x;
        assert.ok(tailwind > calm + 20);
        assert.ok(headwind < calm - 20);
    });

    it('flies less far in stronger gravity', () => {
        const light = simulateShot(shot, flightConditions(30, 0), flatWorld()).x;
        const heavy = simulateShot(shot, flightConditions(90, 0), flatWorld()).x;
        assert.ok(heavy < light);
    });

    it('stops short of the airless range because of air resistance', () => {
        const conditions = flightConditions(60, 0);
        const v = launchSpeed(shot.power);
        const airlessRange = (v * v) / conditions.gravity; // 45° launch, landing at the launch height
        const outcome = simulateShot({ ...shot, y: 0 }, conditions, { ...emptyWorld, height: 0.0001 });
        const range = outcome.x - shot.x;
        assert.ok(range < airlessRange * 0.95, `range ${range.toFixed(0)} vs airless ${airlessRange.toFixed(0)}`);
        assert.ok(range > airlessRange * 0.2); // it keeps 55% of its speed each second
    });

    it('reports the speed on impact', () => {
        const outcome = simulateShot(shot, flightConditions(60, 0), flatWorld());
        assert.ok(outcome.speed > 100 && outcome.speed < launchSpeed(shot.power));
    });

    it('can record the flight path', () => {
        const outcome = simulateShot(shot, flightConditions(60, 0), flatWorld(), { recordPath: true });
        assert.deepEqual(outcome.path[0], { x: shot.x, y: shot.y });
        assert.deepEqual(outcome.path.at(-1), { x: outcome.x, y: outcome.y });
        assert.equal(outcome.path.length, Math.round(outcome.time / STEP_SECONDS) + 1);
    });
});

describe('what a shot hits', () => {
    it('reports how close a hit would pass to the centre, whatever its speed', () => {
        const turret = { x: 500, y: 300 };
        const world = { terrain: null, turrets: [turret], width: 1000, height: 800 };
        for (const speed of [200, 700, 1900]) {
            for (const miss of [0, 10, 20]) {
                // Diagonally down through a point this far from the centre
                const along = speed * Math.SQRT1_2;
                const from = { x: turret.x - 60 + miss * Math.SQRT1_2, y: turret.y - 60 - miss * Math.SQRT1_2 };
                const flight = { ...from, vx: along, vy: along, prevX: from.x, prevY: from.y, time: 0, pendingSeconds: 0 };
                const outcome = advanceFlight(flight, { gravity: 0, windAcceleration: 0 }, world, 1);
                assert.equal(outcome.type, 'turret');
                assert.ok(Math.abs(outcome.distance - miss) < 0.01, `speed ${speed}, ${miss}px off: ${outcome.distance}`);
            }
        }
    });

    it('hits a turret in its path, reporting the distance from its centre', () => {
        const target = { team: 'player2', x: 1300, y: 675 };
        const world = flatWorld([target]);
        // Find a power that lands near the target, then check the hit is reported as a turret
        let outcome = null;
        for (let p = 0.1; p <= 0.7 && outcome?.type !== 'turret'; p += 0.002) {
            outcome = simulateShot({ x: 1000, y: 690, angle: deg(-45), power: p }, flightConditions(60, 0), world);
        }
        assert.equal(outcome.type, 'turret');
        assert.equal(outcome.turret, target);
        assert.ok(outcome.distance < 25);
    });

    it('ends when leaving either side or falling below the world', () => {
        const conditions = flightConditions(60, 0);
        assert.equal(simulateShot({ x: 3990, y: 100, angle: 0, power: 1 }, conditions, flatWorld()).type, 'out-of-bounds');
        assert.equal(simulateShot({ x: 10, y: 100, angle: deg(180), power: 1 }, conditions, flatWorld()).type, 'out-of-bounds');
    });

    it('may fly above the top of the world and come back down', () => {
        const outcome = simulateShot({ x: 1000, y: 690, angle: deg(-80), power: 0.9 }, flightConditions(60, 0), flatWorld(), { recordPath: true });
        assert.equal(outcome.type, 'terrain');
        assert.ok(Math.min(...outcome.path.map(p => p.y)) < 0);
    });

    it('never passes through a thin ridge, even at full power', () => {
        const world = flatWorld();
        world.terrain.heights[200] = 300; // One point at x=1600: 8px either side at the bottom
        const conditions = flightConditions(60, 0);
        for (let x = 1000; x < 1020; x++) {
            const outcome = simulateShot({ x, y: 420, angle: deg(-5), power: 1 }, conditions, world, { recordPath: true });
            assert.equal(outcome.type, 'terrain');
            assert.ok(Math.abs(outcome.x - 1600) < 12, `from ${x} it landed at ${outcome.x}`);
            assert.deepEqual(outcome.path.at(-1), { x: outcome.x, y: outcome.y });
        }
    });

    it('checks terrain before turrets', () => {
        const flight = launch(1000, 700, 0, 0.5); // already inside the ground, next to a turret
        assert.equal(checkFlight(flight, flatWorld([{ x: 1010, y: 700 }])).type, 'terrain');
    });

    it(`gives up after ${MAX_FLIGHT_SECONDS} seconds`, () => {
        const outcome = simulateShot({ x: 0, y: 0, angle: deg(-90), power: 1 }, { gravity: 0, windAcceleration: 0 }, emptyWorld);
        assert.equal(outcome.type, 'timeout');
        assert.ok(Math.abs(outcome.time - MAX_FLIGHT_SECONDS) < 0.01);
    });
});

describe('frame rate independence', () => {
    const shot = { x: 1000, y: 690, angle: deg(-60), power: 0.55 };
    const conditions = flightConditions(60, 35);

    function liveLanding(frameSeconds) {
        const world = flatWorld();
        const flight = launch(shot.x, shot.y, shot.angle, shot.power);
        for (let i = 0; i < 10000; i++) {
            const outcome = advanceFlight(flight, conditions, world, frameSeconds(i));
            if (outcome) return outcome;
        }
        return null;
    }

    it('lands in exactly the same place at any frame rate, and matches the simulation', () => {
        const simulated = simulateShot(shot, conditions, flatWorld());
        for (const frame of [() => 1 / 30, () => 1 / 60, () => 1 / 144, (i) => (i % 3 === 0 ? 0.03 : 0.007)]) {
            const live = liveLanding(frame);
            assert.equal(live.type, simulated.type);
            assert.equal(live.x, simulated.x);
            assert.equal(live.y, simulated.y);
        }
    });

    it('draws part way between steps', () => {
        const flight = launch(0, 0, 0, 0.5);
        advanceFlight(flight, { gravity: 0, windAcceleration: 0 }, emptyWorld, STEP_SECONDS * 1.5);
        const drawn = flightDrawPosition(flight);
        assert.ok(drawn.x > flight.prevX && drawn.x < flight.x);
    });
});

describe('matches how shots flew with Arcade physics', () => {
    // The old physics ran at the screen's frame rate; at 60fps this is how far shots went
    const cases = [
        { angle: -45, power: 0.3, gravity: 60, wind: 0 },
        { angle: -45, power: 0.6, gravity: 60, wind: 0 },
        { angle: -30, power: 0.8, gravity: 40, wind: 30 },
        { angle: -70, power: 0.5, gravity: 80, wind: -60 },
        { angle: -135, power: 0.45, gravity: 60, wind: 20 },
        { angle: -60, power: 0.8, gravity: 40, wind: 100 }
    ];
    for (const c of cases) {
        it(`${c.angle}° at ${c.power * 100}% power, gravity ${c.gravity}, wind ${c.wind}`, () => {
            const start = { x: 2000, y: 690 };
            const old = arcadeLandingX(start.x, start.y, deg(c.angle), c.power, c.gravity, c.wind);
            const now = simulateShot({ ...start, angle: deg(c.angle), power: c.power }, flightConditions(c.gravity, c.wind), { ...emptyWorld, height: 697 }).x;
            const range = Math.abs(old - start.x);
            const difference = Math.abs(now - old);
            // Within 3% of the shot's range, or 10px for short shots
            assert.ok(difference <= Math.max(10, range * 0.03), `old ${old.toFixed(1)}, new ${now.toFixed(1)}, range ${range.toFixed(0)}`);
        });
    }
});
