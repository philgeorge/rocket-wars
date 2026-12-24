import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    applyBonus, BALLOON_MIN_Y, BALLOON_RADIUS, balloonsTouched, BONUS_HEALTH, BONUS_KINDS, BONUS_POINTS, DRAIN_DAMAGE, SMALL_BONUS_POINTS, updateBalloons
} from '../../src/core/bonusItems.js';
import { generateLandscapePoints } from '../../src/core/landscape.js';
import { createSeededRandom } from '../../src/core/random.js';
import { lockInAction, resolveRound, roundSummary, startRound } from '../../src/core/rounds.js';
import { createTerrain, groundYAt } from '../../src/core/terrain.js';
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
        assert.deepEqual([gameState.player1.health, gameState.player1.heavyShots, gameState.player1.points], [0, 0, BONUS_POINTS]);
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
            return { heavy: events.find(event => event.type === 'shot').heavy, radius: events.find(event => event.type === 'explosion').radius };
        };
        const winning = fire();
        assert.equal(winning.heavy, false);
        assert.equal(gameState.player1.heavyShots, 1);
        const heavy = fire();
        assert.equal(heavy.heavy, true);
        assert.ok(heavy.radius > winning.radius * 1.4);
        assert.equal(fire().heavy, false);
    });

    it('does 1.5 times the damage with a heavy shot', () => {
        const damage = heavyShots => {
            const { gameState, terrain } = gameWith([], { slots: [10, 11, 90] });
            gameState.player1.heavyShots = heavyShots;
            lockInAction(gameState, 'player1', { type: 'fire', angle: 0, power: 1 }, 100);
            return resolveRound(gameState, terrain).find(event => event.type === 'damage' && event.cause === 'direct').amount;
        };
        assert.equal(damage(1), Math.round(damage(0) * 1.5));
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
