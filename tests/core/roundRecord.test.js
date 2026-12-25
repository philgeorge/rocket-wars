import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeededRandom } from '../../src/core/random.js';
import { hasSameOutcome, resolveAndRecord, restoreRound, roundStart } from '../../src/core/roundRecord.js';
import { endRound, lockInAction, resolveRound, startRound } from '../../src/core/rounds.js';
import { listFreeSlots } from '../../src/core/terrain.js';
import { makeGame } from './roundFixtures.js';

/** A game with bonuses in use, part way through planning its first round. */
function planned() {
    const { gameState, terrain } = makeGame({ levels: [3, 5] });
    const random = createSeededRandom(4);
    gameState.bonusItems = 3;
    startRound(gameState, 1000, random, terrain);
    Object.assign(gameState.player1, { twoShots: 1, freeTeleports: 1, specialShots: ['cluster', 'heavy'] });
    const taken = [1, 2, 3].map(n => gameState[`player${n}`].turret.slot);
    lockInAction(gameState, 'player1', { type: 'fire', angle: -0.9, power: 0.7 }, 3000);
    lockInAction(gameState, 'player1', { type: 'teleport', slot: listFreeSlots(terrain, taken)[5] }, 4000);
    lockInAction(gameState, 'player1', { type: 'fire', angle: -1.1, power: 0.8 }, 5000);
    return { gameState, terrain, random };
}

describe('a recorded round', () => {
    it('plays out exactly the same after being saved as text, round after round', () => {
        const { gameState, terrain, random } = planned();
        for (let round = 1; round <= 3; round++) {
            const { events, record } = resolveAndRecord(gameState, terrain);
            const loaded = JSON.parse(JSON.stringify(record));
            const again = restoreRound(loaded);
            assert.deepEqual(resolveRound(again.gameState, again.terrain), events);
            assert.deepEqual(again.terrain, terrain);
            assert.equal(hasSameOutcome(loaded, again.gameState), true);
            endRound(gameState);
            startRound(gameState, 1000, random, terrain);
        }
    });

    it('has what everyone did, including CPUs that were still thinking', () => {
        const { gameState, terrain } = planned();
        const { record } = resolveAndRecord(gameState, terrain);
        assert.deepEqual(record.actions.player1.map(({ type }) => type), ['fire', 'teleport', 'fire']);
        assert.deepEqual(Object.keys(record.actions).sort(), ['player1', 'player2', 'player3']);
    });

    it('can be played again more than once', () => {
        const { gameState, terrain } = planned();
        const { record } = resolveAndRecord(gameState, terrain);
        const before = JSON.stringify(record);
        const { gameState: again, terrain: ground } = restoreRound(record);
        resolveRound(again, ground);
        assert.equal(JSON.stringify(record), before);
    });

    it('shows when it comes out differently', () => {
        const { gameState, terrain } = planned();
        const { record } = resolveAndRecord(gameState, terrain);
        gameState.player2.points++;
        assert.equal(hasSameOutcome(record, gameState), false);
    });
});

describe('roundStart', () => {
    it('gives away nothing about what anyone has chosen, or how CPUs think', () => {
        const { gameState, terrain } = planned();
        gameState.cpuMemory.player2 = { targetKey: 'player1' };
        const { state } = roundStart(gameState, terrain);
        for (const secret of ['lockedActions', 'finishedPlanning', 'cpuPlans', 'cpuMemory']) assert.equal(secret in state, false, secret);
        assert.equal(JSON.stringify(state).includes('angle'), false);
    });
});
