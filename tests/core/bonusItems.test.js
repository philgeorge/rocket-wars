import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    applyBonus, BALLOON_MIN_Y, BALLOON_RADIUS, balloonsTouched, BONUS_HEALTH, BONUS_KINDS, BONUS_POINTS, BONUS_WEIGHTS, DRAIN_DAMAGE, SMALL_BONUS_POINTS, updateBalloons
} from '../../src/core/bonusItems.js';
import { generateLandscapePoints } from '../../src/core/landscape.js';
import { createSeededRandom } from '../../src/core/random.js';
import { CLUSTER_SPREAD, CLUSTER_STRENGTH } from '../../src/core/cluster.js';
import {
    finishPlanning, isLockedIn, lockInAction, resolveRound, roundSummary, shouldStartResolution, startRound, teleportLeaders
} from '../../src/core/rounds.js';
import { createTerrain, groundYAt, levelPad, turretPositionForSlot } from '../../src/core/terrain.js';
import { GROUND_Y, makeGame, WORLD_HEIGHT, WORLD_WIDTH } from './roundFixtures.js';

/** A game with balloons at the positions given, and CPU plans that do nothing. */
function gameWith(balloons, options) {
    const game = makeGame(options);
    game.gameState.balloons = balloons.map((balloon, i) => ({ id: i + 1, kind: 'points', ...balloon }));
    game.gameState.nextBalloonId = balloons.length + 1;
    game.gameState.phase = 'planning';
    game.gameState.planningStartTime = 0;
    return game;
}

const SHOT = { type: 'fire', angle: -Math.PI / 4, power: 0.6 };

/** Points on the path SHOT takes from player1's base, to put balloons on. */
function pathOf(options) {
    const { gameState, terrain } = gameWith([], options);
    lockInAction(gameState, 'player1', SHOT, 100);
    return resolveRound(gameState, terrain).find(event => event.type === 'shot').path;
}

describe('updateBalloons', () => {
    it('fills the sky up to the setting, and leaves it empty for 0', () => {
        for (const bonusItems of [0, 1, 5]) {
            const { gameState, terrain } = makeGame();
            gameState.bonusItems = bonusItems;
            updateBalloons(gameState, terrain, createSeededRandom(1));
            assert.equal(gameState.balloons.length, bonusItems);
            assert.equal(new Set(gameState.balloons.map(b => b.id)).size, bonusItems);
        }
    });

    it('puts balloons between the outermost bases, below the panels and clear of the ground and each other', () => {
        for (let seed = 1; seed <= 60; seed++) {
            const random = createSeededRandom(seed);
            const { gameState } = makeGame();
            const points = generateLandscapePoints({ width: WORLD_WIDTH, worldHeight: WORLD_HEIGHT, baseY: GROUND_Y, numPoints: 100, numSections: 7, random });
            const terrain = createTerrain(points, WORLD_WIDTH, WORLD_HEIGHT);
            gameState.bonusItems = 5;
            updateBalloons(gameState, terrain, random);
            const xs = ['player1', 'player2', 'player3'].map(key => gameState[key].turret.x);
            for (const { id, x, y } of gameState.balloons) {
                assert.ok(x >= Math.min(...xs) && x <= Math.max(...xs), `seed ${seed}: x=${x}`);
                assert.ok(y >= BALLOON_MIN_Y, `seed ${seed}: y=${y}`);
                assert.ok(groundYAt(terrain, x) - y >= 80, `seed ${seed}: too near the ground`);
                for (const other of gameState.balloons) {
                    if (other.id !== id) assert.ok(Math.hypot(other.x - x, other.y - y) >= 120, `seed ${seed}: too close together`);
                }
            }
        }
    });

    it('drifts with the wind, and replaces balloons that leave the world or meet a mountain', () => {
        const { gameState } = gameWith([{ x: 1000, y: 300 }, { x: WORLD_WIDTH - 10, y: 300 }, { x: 1960, y: 300 }]);
        const terrain = createTerrain(Array.from({ length: 101 }, (_, i) => ({ x: i * 40, y: i >= 50 && i <= 55 ? 250 : GROUND_Y })), WORLD_WIDTH, WORLD_HEIGHT);
        gameState.bonusItems = 3;
        gameState.wind.current = 20;
        const lost = updateBalloons(gameState, terrain, createSeededRandom(1));
        assert.equal(gameState.balloons.find(b => b.id === 1).x, 1080);
        assert.deepEqual(lost.map(b => b.id), [2, 3]);
        assert.deepEqual(gameState.balloons.map(b => b.id), [1, 4, 5]);
    });

    it('replaces a won or lost balloon with a different kind, well away from it', () => {
        for (let seed = 1; seed <= 100; seed++) {
            const random = createSeededRandom(seed);
            const { gameState, terrain } = gameWith([{ x: -10, y: 300, kind: 'heavy' }]);
            const won = { id: 9, kind: /** @type {const} */ ('drain'), x: 2000, y: 250 };
            gameState.wonBalloons = [won];
            gameState.bonusItems = 2;
            updateBalloons(gameState, terrain, random);
            const [first, second] = gameState.balloons;
            assert.notEqual(first.kind, 'drain');
            assert.notEqual(second.kind, 'heavy');
            for (const { x, y } of gameState.balloons) assert.ok(Math.hypot(x - won.x, y - won.y) >= 300, `seed ${seed}`);
            assert.deepEqual(gameState.wonBalloons, []);
        }
    });

    it('still finds a clear spot when the bases are too close together to keep away from a won balloon', () => {
        const { gameState, terrain } = gameWith([], { levels: [3], slots: [50, 53] });
        gameState.wonBalloons = [{ id: 9, kind: 'points', x: gameState.player1.turret.x + 50, y: 260 }];
        gameState.bonusItems = 1;
        updateBalloons(gameState, terrain, createSeededRandom(1));
        const [{ x, y }] = gameState.balloons;
        assert.ok(x >= gameState.player1.turret.x && x <= gameState.player2.turret.x);
        assert.ok(y >= BALLOON_MIN_Y && GROUND_Y - y >= 80);
    });

    it('changes heavy shots to a few points for the last round, and adds no more of them', () => {
        for (let seed = 1; seed <= 40; seed++) {
            const { gameState, terrain } = gameWith([{ x: 1000, y: 300, kind: 'heavy' }, { x: 2000, y: 300, kind: 'drain' }]);
            gameState.bonusItems = 5;
            gameState.currentRound = gameState.maxRounds - 1;
            updateBalloons(gameState, terrain, createSeededRandom(seed));
            assert.equal(gameState.balloons[0].kind, 'heavy');
            gameState.balloons.length = 2;
            gameState.currentRound++;
            updateBalloons(gameState, terrain, createSeededRandom(seed));
            assert.deepEqual(gameState.balloons.slice(0, 2).map(b => [b.id, b.kind]), [[1, 'smallPoints'], [2, 'drain']]);
            assert.ok(gameState.balloons.every(b => b.kind !== 'heavy'));
        }
    });

    it('drifts with the wind just played, not the new one', () => {
        const { gameState, terrain } = gameWith([{ x: 1000, y: 300 }]);
        gameState.wind = { current: 10, variation: 100 };
        startRound(gameState, 0, () => 0.99, terrain);
        assert.notEqual(gameState.wind.current, 10);
        assert.equal(gameState.balloons[0].x, 1040);
    });

    it('gives the same balloons for the same seed', () => {
        const run = () => {
            const { gameState, terrain } = makeGame();
            gameState.bonusItems = 5;
            updateBalloons(gameState, terrain, createSeededRandom(7));
            return gameState.balloons;
        };
        assert.deepEqual(run(), run());
    });
});

describe('balloonsTouched', () => {
    it('finds balloons within reach of the path, in the order it reaches them, even between steps', () => {
        const path = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }];
        const balloon = (id, x, y) => ({ id, kind: /** @type {const} */ ('points'), x, y });
        const touched = balloonsTouched(path, [balloon(1, 150, BALLOON_RADIUS), balloon(2, 50, -BALLOON_RADIUS), balloon(3, 50, BALLOON_RADIUS + 1)]);
        assert.deepEqual(touched.map(t => [t.balloon.id, t.step]), [[2, 1], [1, 2]]);
    });
});

describe('applyBonus', () => {
    it('repairs up to full health', () => {
        const { gameState } = makeGame();
        gameState.player1.health = 40;
        assert.equal(applyBonus(gameState, 'player1', 'health').amount, BONUS_HEALTH);
        assert.equal(gameState.player1.health, 40 + BONUS_HEALTH);
        gameState.player1.health = 95;
        assert.equal(applyBonus(gameState, 'player1', 'health').amount, 5);
        assert.equal(gameState.player1.health, 100);
    });

    it('gives a few points instead of health at full health', () => {
        const { gameState } = makeGame();
        assert.deepEqual(applyBonus(gameState, 'player1', 'health'), { kind: 'smallPoints', amount: SMALL_BONUS_POINTS, drained: [] });
        assert.deepEqual([gameState.player1.health, gameState.player1.points], [100, SMALL_BONUS_POINTS]);
    });

    it('drains every opponent without destroying them, scoring nothing', () => {
        const { gameState } = makeGame({ levels: [3, 3, 3, 3], slots: [10, 30, 50, 70, 90] });
        gameState.player3.health = 4;
        gameState.player4.health = 1;
        gameState.player5.health = 0;
        const { drained } = applyBonus(gameState, 'player1', 'drain');
        assert.deepEqual(drained, [{ playerKey: 'player2', amount: DRAIN_DAMAGE }, { playerKey: 'player3', amount: 3 }]);
        assert.deepEqual([1, 2, 3, 4, 5].map(i => gameState[`player${i}`].health), [100, 90, 1, 1, 0]);
        assert.deepEqual([gameState.player1.points, gameState.player1.kills], [0, 0]);
    });

    it('is too late for a destroyed player, apart from points and draining', () => {
        const { gameState } = makeGame();
        gameState.player1.health = 0;
        for (const kind of BONUS_KINDS) applyBonus(gameState, 'player1', kind);
        assert.deepEqual([gameState.player1.health, gameState.player1.specialShots, gameState.player1.twoShots, gameState.player1.freeTeleports, gameState.player1.points], [0, [], 0, 0, BONUS_POINTS]);
        assert.equal(gameState.player2.health, 100 - DRAIN_DAMAGE);
    });
});

describe('bonuses in a round', () => {
    it('gives a shot every balloon it touches, and flies the same path as without them', () => {
        const path = pathOf();
        const { gameState, terrain } = gameWith([path[150], path[60], { x: 100, y: 200 }]);
        lockInAction(gameState, 'player1', SHOT, 100);
        const events = resolveRound(gameState, terrain);
        const shot = events.find(event => event.type === 'shot');
        assert.deepEqual(shot.path, path);
        const bonuses = events.filter(event => event.type === 'bonus');
        assert.deepEqual(bonuses.map(event => event.balloonId), [2, 1]);
        assert.ok(bonuses[0].step <= 60 && bonuses[0].step > 40);
        assert.ok(events.indexOf(bonuses[1]) < events.findIndex(event => event.type === 'explosion'));
        assert.deepEqual(gameState.balloons.map(b => b.id), [3]);
        assert.deepEqual(gameState.wonBalloons.map(b => b.id), [2, 1]);
        assert.equal(gameState.player1.points, BONUS_POINTS * 2);
    });

    it('gives a contested balloon to whoever locked in first', () => {
        const path = pathOf();
        for (const [first, second] of [['player1', 'player2'], ['player2', 'player1']]) {
            // Both bases fire steeply enough to cross: give player2 player1's place in the sky
            const { gameState, terrain } = gameWith([path[80]]);
            gameState.player2.turret = { ...gameState.player1.turret };
            lockInAction(gameState, first, SHOT, 100);
            lockInAction(gameState, second, SHOT, 200);
            const events = resolveRound(gameState, terrain);
            const wins = events.filter(event => event.type === 'bonus');
            assert.deepEqual(wins.map(event => event.playerKey), [first]);
            const late = events.find(event => event.type === 'shot' && event.playerKey === second);
            assert.deepEqual(late.missedBalloons, [{ balloonId: 1, step: wins[0].step }]);
        }
    });

    it('uses a heavy shot once, on the shot after the one that won it', () => {
        const path = pathOf();
        const { gameState, terrain } = gameWith([{ ...path[80], kind: 'heavy' }]);
        const fire = () => {
            gameState.lockedActions = {};
            gameState.phase = 'planning';
            lockInAction(gameState, 'player1', SHOT, 100);
            const events = resolveRound(gameState, terrain);
            return { special: events.find(event => event.type === 'shot').special, radius: events.find(event => event.type === 'explosion').radius };
        };
        const winning = fire();
        assert.equal(winning.special, null);
        assert.deepEqual(gameState.player1.specialShots, ['heavy']);
        const heavy = fire();
        assert.equal(heavy.special, 'heavy');
        assert.ok(heavy.radius > winning.radius * 1.4);
        assert.equal(fire().special, null);
    });

    it('does 1.5 times the damage with a heavy shot', () => {
        const damage = specialShots => {
            const { gameState, terrain } = gameWith([], { slots: [10, 11, 90] });
            gameState.player1.specialShots = specialShots;
            lockInAction(gameState, 'player1', { type: 'fire', angle: 0, power: 1 }, 100);
            return resolveRound(gameState, terrain).find(event => event.type === 'damage' && event.cause === 'direct').amount;
        };
        assert.equal(damage(['heavy']), Math.round(damage([]) * 1.5));
    });

    it('describes bonuses in the summary, leaving out wasted ones', () => {
        const bonus = (playerKey, kind, amount, extra = {}) => /** @type {any} */ ({ type: 'bonus', playerKey, kind, amount, drained: [], ...extra });
        const nameOf = key => ({ player1: 'Pat', player2: 'Hal' }[key]);
        assert.deepEqual(roundSummary([bonus('player1', 'health', 20), bonus('player2', 'drain', 10), bonus('player2', 'heavy', 1)], nameOf),
            ['Pat won +20 health', 'Hal drained opponents: −10 health', 'Hal won a heavy shot']);
        assert.deepEqual(roundSummary([bonus('player1', 'points', 25)], nameOf), ['Pat won a bonus: +25 points']);
        const selfHit = /** @type {any} */ ({ type: 'damage', playerKey: 'player1', attackerKey: 'player1', cause: 'blast', amount: 5, points: 0, multiplier: 1 });
        assert.deepEqual(roundSummary([selfHit, bonus('player2', 'heavy', 1)], nameOf), ['Hal won a heavy shot', 'Pat hit themself: no points']);
        assert.deepEqual(roundSummary([bonus('player1', 'health', 0, { wasted: 'destroyed' })], nameOf), ['No hits this round']);
    });
});

/** Fire SHOT, or another shot, for player1 with bonuses loaded. */
function fireWith(loaded, { balloons = [], options, shot = SHOT, turrets = {} } = {}) {
    const { gameState, terrain } = gameWith(balloons, options);
    Object.assign(gameState.player1, loaded);
    for (const [key, health] of Object.entries(turrets)) gameState[key].health = health;
    lockInAction(gameState, 'player1', shot, 100);
    const events = resolveRound(gameState, terrain);
    return { gameState, terrain, events, shots: events.filter(event => event.type === 'shot') };
}

describe('how often each kind appears', () => {
    it('follows the weights', () => {
        const random = createSeededRandom(1);
        const counts = Object.fromEntries(BONUS_KINDS.map(kind => [kind, 0]));
        const games = 3000;
        for (let i = 0; i < games; i++) {
            const { gameState, terrain } = gameWith([]);
            gameState.bonusItems = 1;
            updateBalloons(gameState, terrain, random);
            counts[gameState.balloons[0].kind]++;
        }
        const total = Object.values(BONUS_WEIGHTS).reduce((sum, weight) => sum + weight, 0);
        for (const kind of BONUS_KINDS) {
            const expected = BONUS_WEIGHTS[kind] / total;
            assert.ok(Math.abs(counts[kind] / games - expected) < 0.03, `${kind}: ${counts[kind] / games}, expected ${expected}`);
        }
    });

    it('has nothing for a later round in the last one', () => {
        for (let seed = 1; seed <= 60; seed++) {
            const { gameState, terrain } = gameWith([{ x: 1000, y: 300, kind: 'cluster' }, { x: 1500, y: 300, kind: 'twoShots' }, { x: 2000, y: 300, kind: 'teleportLeader' }]);
            gameState.bonusItems = 5;
            gameState.currentRound = gameState.maxRounds;
            updateBalloons(gameState, terrain, createSeededRandom(seed));
            assert.deepEqual(gameState.balloons.slice(0, 3).map(b => b.kind), ['smallPoints', 'smallPoints', 'smallPoints']);
            for (const { kind } of gameState.balloons.slice(3)) assert.ok(['points', 'health', 'drain'].includes(kind), kind);
        }
    });
});

describe('cluster shots', () => {
    const CLUSTER = () => ({ specialShots: ['cluster'] });

    it('split in three at the top of the arc, with the main one flying as a normal shot does', () => {
        const { shots } = fireWith(CLUSTER());
        assert.deepEqual(shots.map(shot => shot.special), ['cluster', 'cluster', 'cluster']);
        const [main, left, right] = shots;
        assert.deepEqual(main.path, pathOf());
        assert.equal(main.splitStep, 0);
        const top = main.path.reduce((best, point, i) => (point.y < main.path[best].y ? i : best), 0);
        for (const side of [left, right]) {
            assert.ok(Math.abs(side.splitStep - top) <= 1);
            assert.deepEqual(side.path[0], main.path[side.splitStep]);
        }
        assert.ok(Math.abs(main.endX - left.endX - CLUSTER_SPREAD) < 8, `left lands ${main.endX - left.endX} away`);
        assert.ok(Math.abs(right.endX - main.endX - CLUSTER_SPREAD) < 8, `right lands ${right.endX - main.endX} away`);
    });

    it('split after half a second when fired level', () => {
        const { gameState, terrain } = gameWith([]);
        gameState.player1.specialShots = ['cluster'];
        gameState.player1.turret.y = 300;
        lockInAction(gameState, 'player1', { type: 'fire', angle: 0, power: 0.3 }, 100);
        const sides = resolveRound(gameState, terrain).filter(event => event.type === 'shot').slice(1);
        assert.equal(sides.length, 2);
        for (const { splitStep } of sides) assert.ok(Math.abs(splitStep - 60) <= 1);
    });

    it('stay as one full-strength missile when they land before they can split', () => {
        const options = { slots: [10, 11, 90] };
        const shot = { type: 'fire', angle: 0, power: 1 };
        const cluster = fireWith(CLUSTER(), { options, shot });
        const normal = fireWith({}, { options, shot });
        assert.equal(cluster.shots.length, 1);
        const direct = events => events.find(event => event.cause === 'direct').amount;
        assert.equal(direct(cluster.events), direct(normal.events));
    });

    it('make a smaller explosion for each missile, and a crater each', () => {
        const radius = events => events.filter(event => event.type === 'explosion').map(event => event.radius);
        const [normal] = radius(fireWith({}).events);
        const { events } = fireWith(CLUSTER());
        assert.equal(radius(events).length, 3);
        assert.ok(Math.abs(radius(events)[0] - normal * CLUSTER_STRENGTH) < 1);
        assert.equal(events.filter(event => event.type === 'terrain').length, 3);
    });

    it('can win a balloon with any of the three, and each balloon only once', () => {
        const { shots: [main, left] } = fireWith(CLUSTER());
        const near = left.path[left.path.length - 40];
        const both = main.path[40];
        const { events, gameState } = fireWith(CLUSTER(), { balloons: [near, both] });
        const wins = events.filter(event => event.type === 'bonus');
        assert.deepEqual(wins.map(event => event.balloonId).sort(), [1, 2]);
        assert.equal(gameState.player1.points >= BONUS_POINTS * 2, true);
        assert.deepEqual(events.filter(event => event.type === 'shot').flatMap(event => event.missedBalloons), []);
    });

    it('are used in the order special shots were won', () => {
        const { gameState, terrain } = gameWith([]);
        applyBonus(gameState, 'player1', 'heavy');
        applyBonus(gameState, 'player1', 'cluster');
        const used = [1, 2, 3].map(() => {
            gameState.lockedActions = {};
            gameState.phase = 'planning';
            lockInAction(gameState, 'player1', SHOT, 100);
            return resolveRound(gameState, terrain).find(event => event.type === 'shot').special;
        });
        assert.deepEqual(used, ['heavy', 'cluster', null]);
    });
});

/** A round where player1 holds these bonuses and does these things. */
function planRound(loaded, actions, options) {
    const { gameState, terrain } = gameWith([], options);
    Object.assign(gameState.player1, loaded);
    const accepted = actions.map((action, i) => lockInAction(gameState, 'player1', action, 100 * (i + 1)));
    return { gameState, terrain, accepted };
}
const FIRE = (angle = SHOT.angle) => ({ ...SHOT, angle });
const MOVE = { type: 'teleport', slot: 30 };

describe('two shots', () => {
    it('lets the player fire twice, but not a third time or teleport after the first', () => {
        const { gameState, terrain, accepted } = planRound({ twoShots: 1 }, [FIRE(), MOVE, FIRE(-1), FIRE()]);
        assert.deepEqual(accepted, [true, false, true, false]);
        assert.equal(shouldStartResolution(gameState, 500), 'human_locked');
        const shots = resolveRound(gameState, terrain).filter(event => event.type === 'shot');
        assert.deepEqual(shots.map(shot => shot.angle), [SHOT.angle, -1]);
        assert.equal(gameState.player1.twoShots, 0);
        assert.equal(isLockedIn(gameState, 'player1'), true, 'still shown as locked in during the replay');
    });

    it('goes on planning after the first, and losing the second uses the bonus up', () => {
        const { gameState, terrain } = planRound({ twoShots: 1 }, [FIRE()]);
        assert.equal(shouldStartResolution(gameState, 500), null);
        assert.equal(isLockedIn(gameState, 'player1'), false);
        resolveRound(gameState, terrain);
        assert.equal(gameState.player1.twoShots, 0);
    });

    it('is kept when the player teleports instead, or does nothing', () => {
        for (const actions of [[MOVE], []]) {
            const { gameState, terrain } = planRound({ twoShots: 1 }, actions);
            assert.equal(isLockedIn(gameState, 'player1'), actions.length > 0);
            resolveRound(gameState, terrain);
            assert.equal(gameState.player1.twoShots, 1);
        }
    });

    it('fires each in its place, with somebody else between them', () => {
        const { gameState, terrain } = planRound({ twoShots: 1 }, [FIRE(), FIRE()]);
        lockInAction(gameState, 'player2', SHOT, 150);
        const shots = resolveRound(gameState, terrain).filter(event => event.type === 'shot');
        assert.deepEqual(shots.map(shot => shot.playerKey), ['player1', 'player2', 'player1']);
    });

    it('uses the special shots loaded, but not one the first shot wins', () => {
        const specials = (loaded, balloons = []) => {
            const { gameState, terrain } = planRound({ twoShots: 1, ...loaded }, [FIRE(), FIRE()]);
            gameState.balloons = balloons;
            const shots = resolveRound(gameState, terrain).filter(event => event.type === 'shot' && !event.splitStep);
            return [shots.map(shot => shot.special), gameState.player1.specialShots];
        };
        assert.deepEqual(specials({ specialShots: ['heavy', 'cluster'] }), [['heavy', 'cluster'], []]);
        assert.deepEqual(specials({}, [{ id: 1, kind: 'heavy', ...pathOf()[80] }]), [[null, null], ['heavy']]);
    });

    it('is never used by a CPU player', () => {
        const { gameState, terrain } = gameWith([]);
        Object.assign(gameState.player2, { twoShots: 1, freeTeleports: 1 });
        assert.equal(lockInAction(gameState, 'player2', SHOT, 100), true);
        assert.equal(isLockedIn(gameState, 'player2'), true);
        assert.equal(lockInAction(gameState, 'player2', SHOT, 200), false);
        resolveRound(gameState, terrain);
        assert.deepEqual([gameState.player2.twoShots, gameState.player2.freeTeleports], [1, 1]);
    });
});

describe('free teleport', () => {
    it('moves, then fires from the new base', () => {
        const { gameState, terrain, accepted } = planRound({ freeTeleports: 1 }, [MOVE, FIRE(), FIRE()]);
        assert.deepEqual(accepted, [true, true, false]);
        const newBase = turretPositionForSlot(terrain, 30);
        const [move, shot] = resolveRound(gameState, terrain);
        assert.deepEqual([move.type, shot.type], ['teleport', 'shot']);
        assert.ok(Math.abs(shot.x - newBase.x) < 30);
        assert.equal(gameState.player1.freeTeleports, 0);
    });

    it('fires, then moves before any shot lands, with the shot leaving from the old base', () => {
        const { gameState, terrain, accepted } = planRound({ freeTeleports: 1 }, [FIRE(), MOVE]);
        assert.deepEqual(accepted, [true, true]);
        const [move, shot] = resolveRound(gameState, terrain);
        assert.equal(move.type, 'teleport');
        assert.deepEqual(shot.path, pathOf());
        assert.equal(gameState.player1.turret.slot, 30);
    });

    it('plays out the same if the ground at the new base was levelled when it was chosen', () => {
        const play = isLevelledEarly => {
            const { gameState, terrain } = planRound({ freeTeleports: 1 }, [MOVE, FIRE()]);
            terrain.heights = terrain.heights.map((y, i) => y - i * 0.7);
            if (isLevelledEarly) levelPad(terrain, MOVE.slot);
            const [move, ...rest] = resolveRound(gameState, terrain);
            assert.equal(move.ground === null, isLevelledEarly);
            return { rest, heights: terrain.heights, player: gameState.player1 };
        };
        assert.deepEqual(play(true), play(false));
    });

    it('measures a long shot from the base it was fired from', () => {
        const multiplier = actions => {
            const { gameState, terrain } = planRound({ freeTeleports: 1 }, actions, { slots: [10, 11, 90] });
            return resolveRound(gameState, terrain).find(event => event.cause === 'direct').multiplier;
        };
        const HIT = { type: 'fire', angle: 0, power: 1 };
        assert.equal(multiplier([HIT, { type: 'teleport', slot: 85 }]), multiplier([HIT]));
    });

    it('allows two shots as well, one from each base', () => {
        const { gameState, terrain, accepted } = planRound({ freeTeleports: 1, twoShots: 1 }, [FIRE(), MOVE, FIRE()]);
        assert.deepEqual(accepted, [true, true, true]);
        assert.equal(isLockedIn(gameState, 'player1'), true);
        const [first, second] = resolveRound(gameState, terrain).filter(event => event.type === 'shot');
        assert.ok(Math.abs(second.x - first.x - 20 * 40) < 1);
    });

    it('can be kept by finishing after firing, but not before doing anything', () => {
        const { gameState, terrain } = planRound({ freeTeleports: 1 }, []);
        assert.equal(finishPlanning(gameState, 'player1', 50), false);
        lockInAction(gameState, 'player1', SHOT, 100);
        assert.equal(shouldStartResolution(gameState, 150), null);
        assert.equal(finishPlanning(gameState, 'player1', 200), true);
        assert.equal(shouldStartResolution(gameState, 250), 'human_locked');
        assert.equal(lockInAction(gameState, 'player1', MOVE, 300), false);
        resolveRound(gameState, terrain);
        assert.equal(gameState.player1.freeTeleports, 1);
    });

    it('stays put, fires from there and keeps the bonus when the new base is blocked', () => {
        const { gameState, terrain } = planRound({ freeTeleports: 1 }, [{ type: 'teleport', slot: 50 }, FIRE()]);
        const [blocked, shot] = resolveRound(gameState, terrain);
        assert.equal(blocked.type, 'teleport-blocked');
        assert.deepEqual(shot.path, pathOf());
        assert.deepEqual([gameState.player1.turret.slot, gameState.player1.freeTeleports], [10, 1]);
    });
});

describe('teleportLeaders', () => {
    const won = (points, ...winners) => {
        const { gameState, terrain } = makeGame();
        points.forEach((score, i) => { gameState[`player${i + 1}`].points = score; });
        for (const winner of winners) applyBonus(gameState, winner, 'teleportLeader');
        return { gameState, terrain };
    };

    it('moves whoever has the most points, whether human or CPU, leaving out whoever won it', () => {
        for (const [points, winner, moved] of [[[50, 40, 30], 'player2', 'player1'], [[50, 40, 30], 'player1', 'player2'], [[0, 40, 90], 'player1', 'player3']]) {
            const { gameState, terrain } = won(points, winner);
            const slots = [1, 2, 3].map(i => gameState[`player${i}`].turret.slot);
            const events = teleportLeaders(gameState, terrain, createSeededRandom(1));
            assert.deepEqual(events.map(event => [event.playerKey, event.causedBy]), [[moved, winner]]);
            assert.ok(!slots.includes(events[0].slot));
            assert.equal(gameState[moved].turret.slot, events[0].slot);
            assert.equal(gameState[moved].health, 100);
            assert.deepEqual(gameState.leaderTeleports, []);
        }
    });

    it('moves them at least 15 slots, either way, from anywhere in the world', () => {
        for (const slot of [0, 7, 50, 92, 98]) {
            const directions = new Set();
            for (let seed = 1; seed <= 80; seed++) {
                const { gameState, terrain } = makeGame({ slots: [30, slot, 70] });
                gameState.player2.points = 50;
                applyBonus(gameState, 'player1', 'teleportLeader');
                const [event] = teleportLeaders(gameState, terrain, createSeededRandom(seed));
                assert.ok(Math.abs(event.slot - slot) >= 15, `from ${slot} to ${event.slot}`);
                directions.add(Math.sign(event.slot - slot));
            }
            assert.equal(directions.size, slot === 50 ? 2 : 1, `from ${slot}`);
        }
    });

    it('picks one at random when several are level', () => {
        const moved = new Set();
        for (let seed = 1; seed <= 30; seed++) {
            const { gameState, terrain } = won([0, 20, 20], 'player1');
            moved.add(teleportLeaders(gameState, terrain, createSeededRandom(seed))[0].playerKey);
        }
        assert.deepEqual([...moved].sort(), ['player2', 'player3']);
    });

    it('still works for a winner who has been destroyed, and never moves a player who has', () => {
        const { gameState, terrain } = won([90, 80, 10], 'player2');
        gameState.playersAlive = [3];
        assert.deepEqual(teleportLeaders(gameState, terrain, createSeededRandom(1)).map(event => event.playerKey), ['player3']);
    });

    it('makes a CPU that is moved find its range again', () => {
        const { gameState, terrain } = won([0, 90, 0], 'player1');
        const memory = { targetKey: 'player1', aimError: { miss: 100, hills: 0.1 } };
        gameState.cpuMemory = { player2: memory, player3: memory };
        teleportLeaders(gameState, terrain, createSeededRandom(1));
        assert.deepEqual(Object.keys(gameState.cpuMemory), ['player3']);
    });

    it('says who was teleported in the summary, instead of the bonus', () => {
        const { gameState, terrain } = won([0, 90, 0], 'player1');
        const nameOf = key => ({ player1: 'Pat', player2: 'Hal' }[key]);
        const bonus = /** @type {any} */ ({ type: 'bonus', playerKey: 'player1', kind: 'teleportLeader', amount: 1, drained: [] });
        const teleports = teleportLeaders(gameState, terrain, createSeededRandom(1));
        assert.deepEqual(roundSummary([bonus, ...teleports], nameOf), ['Pat teleported Hal']);
        assert.deepEqual(roundSummary([bonus], nameOf), ['Pat won teleport the leader']);
    });
});
