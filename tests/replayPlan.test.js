import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chooseFollowed, planFlights, planMoments, whistleState } from '../src/replayPlan.js';

/** A shot flying right in a straight line: 1 step is 1/120 second. */
function shot(playerKey, { from = 0, speed = 5, steps = 240, wins = [], missed = [], outcome = 'terrain', effects = [] } = {}) {
    return {
        shot: {
            type: 'shot', playerKey, outcome, path: Array.from({ length: steps + 1 }, (_, i) => ({ x: from + i * speed, y: 300 })),
            missedBalloons: missed.map(([balloonId, step]) => ({ balloonId, step }))
        },
        effects: [...wins.map(([balloonId, step]) => ({ type: 'bonus', balloonId, step })), ...effects]
    };
}
const landing = flight => flight.launchAt + flight.duration;

describe('planFlights', () => {
    it('launches each shot half way through the one before, or 0.7 seconds after a short one', () => {
        const flights = planFlights([shot('player2'), shot('player3', { steps: 60 }), shot('player4')], 'player1');
        assert.deepEqual(flights.map(f => Math.round(f.launchAt)), [0, 1000, 1700]);
    });

    it('lands nothing else from 1.2 seconds before the human wins a balloon to 0.9 after', () => {
        for (const order of [[0, 1, 2], [1, 0, 2], [2, 1, 0]]) {
            for (const step of [30, 120, 230]) {
                const shots = [shot('player1', { wins: [[1, step]] }), shot('player2', { steps: 150 }), shot('player3', { steps: 200 })];
                const flights = planFlights(order.map(i => shots[i]), 'player1');
                const [pickup] = flights.find(f => f.shot.playerKey === 'player1').pickups;
                for (const other of flights.filter(f => f.shot.playerKey !== 'player1')) {
                    const gap = landing(other) - pickup;
                    assert.ok(gap <= -1899 || gap >= 899, `order ${order}, step ${step}: lands ${gap}ms from the pickup`);
                }
            }
        }
    });

    it('leaves the timing alone for balloons other players win', () => {
        const plain = planFlights([shot('player2'), shot('player3')], 'player1');
        const winning = planFlights([shot('player2', { wins: [[1, 200]] }), shot('player3')], 'player1');
        assert.deepEqual(winning.map(f => f.launchAt), plain.map(f => f.launchAt));
    });

    it('has a shot reach a balloon after the earlier shot that won it', () => {
        const flights = planFlights([shot('player2', { wins: [[1, 230]] }), shot('player3', { missed: [[1, 10]] })], 'player1');
        assert.ok(flights[1].launchAt + 10 / 120 * 1000 > flights[0].pickups[0]);
    });
});

describe("the human's scoring hits", () => {
    const HIT = { effects: [{ type: 'damage', points: 30 }] };

    it('land with nothing else from 1.5 seconds before to 0.7 after, whatever the order', () => {
        for (const order of [[0, 1, 2], [1, 0, 2], [2, 1, 0]]) {
            const shots = [shot('player1', HIT), shot('player2', { steps: 150 }), shot('player3', { steps: 200 })];
            const flights = planFlights(order.map(i => shots[i]), 'player1');
            const mine = landing(flights.find(f => f.shot.playerKey === 'player1'));
            for (const other of flights.filter(f => f.shot.playerKey !== 'player1')) {
                const gap = landing(other) - mine;
                assert.ok(gap <= -1499 || gap >= 699, `order ${order}: lands ${gap}ms from the hit`);
            }
        }
    });

    it('are both shown when two shots score', () => {
        const flights = planFlights([shot('player1', HIT), shot('player1', HIT)], 'player1');
        assert.ok(landing(flights[1]) - landing(flights[0]) >= 1499);
        assert.deepEqual(planMoments(flights, 'player1').map(m => m.flight), flights);
    });

    it('take the camera from a shot that lands later', () => {
        const flights = planFlights([shot('player2', { steps: 900 }), shot('player1', HIT)], 'player1');
        for (const flight of flights) flight.state = 'flying';
        const followed = { flight: flights[0], moment: null };
        assert.equal(chooseFollowed(flights, planMoments(flights, 'player1'), landing(flights[1]) - 100, followed).flight, flights[1]);
    });

    it("leave the timing alone for other players' hits", () => {
        const plain = planFlights([shot('player2'), shot('player3')], 'player1');
        const hit = planFlights([shot('player2', HIT), shot('player3')], 'player1');
        assert.deepEqual(hit.map(f => f.launchAt), plain.map(f => f.launchAt));
        assert.deepEqual(planMoments(hit, 'player1'), []);
    });
});

describe("the human's misses", () => {
    it('are shown as they land, whatever the order, but not close up', () => {
        for (const outcome of ['terrain', 'out-of-bounds']) {
            for (const order of [[0, 1, 2], [1, 0, 2], [2, 1, 0]]) {
                const shots = [shot('player1', { outcome }), shot('player2', { steps: 150 }), shot('player3', { steps: 200 })];
                const flights = planFlights(order.map(i => shots[i]), 'player1');
                const mine = flights.find(f => f.shot.playerKey === 'player1');
                const moments = planMoments(flights, 'player1');
                assert.deepEqual(moments.map(({ flight, isMiss, isOnBase }) => [flight, isMiss, isOnBase]), [[mine, true, false]]);
                for (const flight of flights) flight.state = 'flying';
                assert.equal(chooseFollowed(flights, moments, landing(mine) - 50, { flight: null, moment: null }).flight, mine);
                for (const other of flights.filter(f => f !== mine)) {
                    const gap = landing(other) - landing(mine);
                    assert.ok(gap <= -1499 || gap >= 699, `order ${order}: lands ${gap}ms from the miss`);
                }
            }
        }
    });

    it('are shown once for a cluster shot, by its main missile', () => {
        const side = shot('player1', { from: 600, steps: 120 });
        side.shot.splitStep = 120;
        const flights = planFlights([shot('player1'), side, side], 'player1');
        assert.deepEqual(planMoments(flights, 'player1').map(({ flight }) => flight), [flights[0]]);
    });
});

describe('hits the human takes', () => {
    const OUCH = { effects: [{ type: 'damage', playerKey: 'player1', amount: 40, points: 40 }] };
    const HIT = { effects: [{ type: 'damage', playerKey: 'player2', amount: 30, points: 30 }] };
    const none = { flight: null, moment: null };

    it("have the camera at the human's base before a very short shot launches, even the first", () => {
        for (const shots of [[shot('player2', { steps: 18, ...OUCH })], [shot('player3'), shot('player2', { steps: 18, ...OUCH })]]) {
            const flights = planFlights(shots, 'player1');
            const hit = flights.at(-1);
            const [moment] = planMoments(flights, 'player1');
            assert.deepEqual([moment.flight, moment.isOnBase, moment.isHumans], [hit, true, true]);
            assert.ok(moment.from >= 0 && moment.from <= hit.launchAt - 600);
            assert.equal(hit.state, 'waiting');
            assert.equal(chooseFollowed(flights, [moment], moment.from + 10, none).moment, moment);
        }
    });

    it('land well apart from hits the human scores, whichever comes first', () => {
        for (const isScoringFirst of [true, false]) {
            const shots = [shot('player1', HIT), shot('player2', OUCH)];
            const flights = planFlights(isScoringFirst ? shots : shots.reverse(), 'player1');
            assert.ok(landing(flights[1]) - landing(flights[0]) >= 1499);
            const [first, second] = planMoments(flights, 'player1').sort((a, b) => a.from - b.from);
            assert.ok(second.from >= first.to - 0.01);
        }
    });

    it('are kept apart from a balloon the human wins', () => {
        const flights = planFlights([shot('player1', { wins: [[1, 200]] }), shot('player2', OUCH)], 'player1');
        const moments = planMoments(flights, 'player1');
        const hit = moments.find(({ isOnBase }) => isOnBase);
        const mine = moments.filter(moment => moment !== hit);
        assert.deepEqual(mine.map(({ isMiss }) => !!isMiss), [false, true]);
        for (const { from, to } of mine) assert.ok(hit.from >= to - 0.01 || hit.to <= from + 0.01);
    });

    it('follow the shot itself when the human hits themselves while scoring', () => {
        const flights = planFlights([shot('player1', { effects: [...OUCH.effects.map(event => ({ ...event, points: 0 })), ...HIT.effects] })], 'player1');
        assert.deepEqual(planMoments(flights, 'player1').map(({ isOnBase }) => isOnBase), [false]);
    });
});

describe('planMoments', () => {
    /** player2 flies on camera while player3 wins a balloon this far from it, long before anything lands. */
    const other = (distance, extra = {}) => planFlights([
        shot('player2', { steps: 480, speed: 0 }), shot('player3', { from: distance, speed: 0, steps: 600, wins: [[1, 120]], ...extra })
    ], 'player1');

    it("shows another player's pickup when it is near and nothing else is going on", () => {
        const flights = other(400);
        const moments = planMoments(flights, 'player1');
        assert.equal(moments.length, 1);
        assert.deepEqual([moments[0].flight, moments[0].isHumans], [flights[1], false]);
    });

    it('leaves it out when it is far away, or something lands around then', () => {
        assert.equal(planMoments(other(1500), 'player1').length, 0);
        assert.equal(planMoments(other(400, { wins: [[1, 230]] }), 'player1').length, 0);
    });

    it("always has the human's, wherever they are", () => {
        const moments = planMoments(planFlights([shot('player2'), shot('player1', { from: 3000, wins: [[1, 100]] })], 'player1'), 'player1');
        // The balloon, then where the shot lands
        assert.deepEqual(moments.map(m => [m.isHumans, !!m.isMiss]), [[true, false], [true, true]]);
    });
});

describe('chooseFollowed', () => {
    /** Set each flight's state for a time, then ask who to follow. */
    const at = (flights, moments, clock, followed) => {
        for (const flight of flights) {
            flight.state = clock < flight.launchAt ? 'waiting' : clock < landing(flight) ? 'flying' : 'landed';
            if (flight.state === 'landed') flight.landedAt = landing(flight);
        }
        return chooseFollowed(flights, moments, clock, followed);
    };
    const nobody = { flight: null, moment: null };

    it("leaves another shot for the human's pickup, then stays with the human's shot", () => {
        const flights = planFlights([shot('player2', { steps: 900 }), shot('player1', { steps: 700, wins: [[1, 200]] })], 'player1');
        const moments = planMoments(flights, 'player1');
        const [pickup] = flights[1].pickups;
        let followed = at(flights, moments, 100, nobody);
        assert.equal(followed.flight, flights[0]);
        followed = at(flights, moments, pickup, followed);
        assert.equal(followed.flight, flights[1]);
        followed = at(flights, moments, pickup + 1000, followed);
        assert.equal(followed.flight, flights[1]);
    });

    it("goes back to the shot landing next after another player's pickup", () => {
        const flights = planFlights([shot('player2', { steps: 480, speed: 0 }), shot('player3', { from: 300, speed: 0, steps: 600, wins: [[1, 120]] })], 'player1');
        const moments = planMoments(flights, 'player1');
        const [pickup] = flights[1].pickups;
        const during = at(flights, moments, pickup, { flight: flights[0], moment: null });
        assert.equal(during.flight, flights[1]);
        assert.equal(at(flights, moments, pickup + 500, during).flight, flights[0]);
    });

    it('holds on an impact before moving on', () => {
        const flights = planFlights([shot('player2'), shot('player3', { steps: 600 })], 'player1');
        const followed = { flight: flights[0], moment: null };
        assert.equal(at(flights, [], landing(flights[0]) + 600, followed).flight, flights[0]);
        assert.equal(at(flights, [], landing(flights[0]) + 800, followed).flight, flights[1]);
    });
});

describe('a hit the human scores', () => {
    it('stays on camera for long enough to read the damage, however small, even as another shot flies', () => {
        const flights = planFlights([shot('player1', { effects: [{ type: 'damage', playerKey: 'player2', amount: 3, points: 3 }] }), shot('player3', { steps: 600 })], 'player1');
        const moments = planMoments(flights, 'player1');
        flights[0].state = 'landed';
        flights[0].landedAt = landing(flights[0]);
        flights[1].state = 'flying';
        const followed = { flight: flights[0], moment: null };
        assert.equal(chooseFollowed(flights, moments, landing(flights[0]) + 1200, followed).flight, flights[0]);
        assert.equal(chooseFollowed(flights, moments, landing(flights[0]) + 1400, followed).flight, flights[1]);
    });
});

describe('cluster shots in the replay', () => {
    /** A cluster shot: the main missile, then two that leave it half way. */
    function cluster(playerKey, { wins = [], outcome = 'terrain' } = {}) {
        const side = options => {
            const piece = shot(playerKey, { from: 600, steps: 120, ...options });
            return { ...piece, shot: { ...piece.shot, splitStep: 120 } };
        };
        return [shot(playerKey), side({ wins, outcome }), side({})];
    }

    it('launches the extra missiles as the main one reaches the split, and the next shot after it as usual', () => {
        const flights = planFlights([shot('player2'), ...cluster('player3'), shot('player4')], 'player1');
        assert.deepEqual(flights.map(f => Math.round(f.launchAt)), [0, 1000, 2000, 2000, 2000]);
        assert.equal(flights[1].pieces.length, 3);
        assert.equal(flights[2].pieces, flights[1].pieces);
    });

    it('keeps the missiles together when they have to wait for a balloon the human wins', () => {
        const flights = planFlights([shot('player1', { wins: [[1, 230]] }), ...cluster('player2')], 'player1');
        const [pickup] = flights[0].pickups;
        for (const piece of flights.slice(1)) assert.ok(landing(piece) >= pickup + 899 || landing(piece) <= pickup - 1199);
        assert.equal(Math.round(flights[2].launchAt - flights[1].launchAt), 1000);
    });

    it('follows the main missile, except while another wins the human a balloon', () => {
        const flights = planFlights(cluster('player1', { wins: [[1, 60]] }), 'player1');
        for (const flight of flights) flight.state = 'flying';
        const moments = planMoments(flights, 'player1');
        const none = { flight: null, moment: null };
        assert.equal(chooseFollowed(flights, moments, 100, none).flight, flights[0]);
        assert.equal(chooseFollowed(flights, moments, flights[1].pickups[0], none).flight, flights[1]);
    });
});

describe('whistleState', () => {
    /** A path of so many seconds, from a function of the time giving the height. */
    const pathOf = (seconds, heightAt) => Array.from({ length: seconds * 120 + 1 }, (_, i) => ({ x: i, y: 500 - heightAt(i / 120) }));
    const heights = (path, times) => times.map(left => Math.round(whistleState(path, left).height));

    it('lasts 2 seconds, going by the height above where a falling missile lands', () => {
        const path = pathOf(3, t => 300 - 100 * t);
        assert.equal(whistleState(path, 2.1), null);
        assert.deepEqual(heights(path, [2, 1, 0]), [200, 100, 0]);
        assert.equal(whistleState(path, 1).progress, 0.5);
    });
    it('lasts the whole of a shorter flight', () => {
        const path = pathOf(1, t => 100 - 100 * t);
        assert.equal(whistleState(path, 1.1), null);
        assert.equal(whistleState(path, 1).progress, 0);
        assert.equal(whistleState(path, 1).seconds, 1);
    });
    it('rises with a missile that only climbs, and gets to the top before it lands', () => {
        const path = pathOf(1, t => 200 * t);
        const [start, middle, nearly, end] = heights(path, [1, 0.5, 0.1, 0]);
        assert.equal(start, 0);
        assert.ok(middle > 100 && middle < 200);
        assert.deepEqual([nearly, end], [200, 200]);
    });
    it('is never below the lowest note, for one that goes over the top onto higher ground', () => {
        const path = pathOf(2, t => 300 - 300 * (t - 1.2) ** 2);
        for (let left = 2; left >= 0; left -= 0.1) assert.ok(whistleState(path, left).height >= 0);
    });
});
