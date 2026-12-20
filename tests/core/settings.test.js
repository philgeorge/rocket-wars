import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeededRandom } from '../../src/core/random.js';
import { buildGameConfig, normaliseSettings, DEFAULT_SETTINGS } from '../../src/core/settings.js';

describe('normaliseSettings', () => {
    it('uses the defaults when nothing is saved', () => {
        assert.deepEqual(normaliseSettings(null), DEFAULT_SETTINGS);
        assert.deepEqual(normaliseSettings({}), DEFAULT_SETTINGS);
    });
    it('keeps valid saved settings', () => {
        const saved = { numCpus: 3, rounds: 8, planningTime: 45, windVariation: 70, gravity: 40, playerName: 'Pat', difficulty: 5 };
        assert.deepEqual(normaliseSettings(saved), saved);
    });
    it('keeps values within their ranges', () => {
        const settings = normaliseSettings({ numCpus: 9, rounds: 1, planningTime: 'x', difficulty: 0, playerName: '  A very long name  ' });
        assert.equal(settings.numCpus, 5);
        assert.equal(settings.rounds, 2);
        assert.equal(settings.planningTime, DEFAULT_SETTINGS.planningTime);
        assert.equal(settings.difficulty, 1);
        assert.equal(settings.playerName, 'A very lon');
    });
    it('reads older saved settings with several player names', () => {
        const legacy = {
            numPlayers: 4, rounds: 6, turnTime: 20, windVariation: 40, gravity: 80,
            playerNames: { player1: 'Sam', player2: 'Alex', player3: '', player4: '' }
        };
        assert.deepEqual(normaliseSettings(legacy), {
            numCpus: 3, rounds: 6, planningTime: 20, windVariation: 40, gravity: 80, playerName: 'Sam', difficulty: 3
        });
    });
    it('treats an old default name as no name', () => {
        assert.equal(normaliseSettings({ playerNames: { player1: 'Player 1' } }).playerName, '');
    });
});

describe('buildGameConfig', () => {
    it('supports up to 5 CPU opponents', () => {
        const config = buildGameConfig({ ...DEFAULT_SETTINGS, numCpus: 5, difficulty: 5 }, createSeededRandom(3));
        assert.equal(config.numPlayers, 6);
        assert.ok(config.players.slice(1).every(cpu => cpu.level === 5));
        assert.equal(new Set(config.players.map(player => player.name)).size, 6);
    });
    it('adds the human and CPU players, plus the fields the scene still reads', () => {
        const config = buildGameConfig({ ...DEFAULT_SETTINGS, numCpus: 3, planningTime: 25, playerName: 'Pat', difficulty: 2 }, createSeededRandom(1));
        assert.equal(config.numPlayers, 4);
        assert.equal(config.planningTime, 25);
        assert.deepEqual(config.players[0], { kind: 'human', name: 'Pat' });
        const cpus = config.players.slice(1);
        assert.ok(cpus.every(cpu => cpu.kind === 'cpu' && cpu.name.endsWith('🤖')));
        assert.equal(cpus.reduce((sum, cpu) => sum + cpu.level, 0), 6);
        assert.deepEqual(Object.keys(config.playerNames), ['player1', 'player2', 'player3', 'player4']);
        assert.equal(config.playerNames.player2, cpus[0].name);
    });
    it('names the human "Player" when no name was entered', () => {
        const config = buildGameConfig({ ...DEFAULT_SETTINGS }, createSeededRandom(2));
        assert.equal(config.players[0].name, 'Player');
    });
});
