import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeededRandom } from '../../src/core/random.js';
import { buildGameConfig, normaliseSettings, DEFAULT_SETTINGS, GRAVITY, MAX_PLAYERS, WIND_VARIATION } from '../../src/core/settings.js';
import { TEAM_COLORS } from '../../src/constants.js';

describe('normaliseSettings', () => {
    it('uses the defaults when nothing is saved', () => {
        assert.deepEqual(normaliseSettings(null), DEFAULT_SETTINGS);
        assert.deepEqual(normaliseSettings({}), DEFAULT_SETTINGS);
    });
    it('keeps valid saved settings', () => {
        const saved = { numCpus: 3, rounds: 8, planningTime: 45, bonusItems: 0, playerName: 'Pat', difficulty: 5, sound: true };
        assert.deepEqual(normaliseSettings(saved), saved);
    });
    it('drops the wind and gravity saved by older versions', () => {
        const settings = normaliseSettings({ windVariation: 70, gravity: 40 });
        assert.deepEqual(settings, DEFAULT_SETTINGS);
    });
    it('keeps values within their ranges', () => {
        const settings = normaliseSettings({ numCpus: 9, rounds: 1, planningTime: 'x', bonusItems: 20, difficulty: 0, playerName: '  A very long name  ' });
        assert.equal(settings.numCpus, 5);
        assert.equal(settings.rounds, 2);
        assert.equal(settings.planningTime, DEFAULT_SETTINGS.planningTime);
        assert.equal(settings.bonusItems, 8);
        assert.equal(settings.difficulty, 1);
        assert.equal(normaliseSettings({ planningTime: 10 }).planningTime, 20);
        assert.equal(settings.playerName, 'A very lon');
    });
    it('has sound off unless it was turned on', () => {
        assert.equal(normaliseSettings({}).sound, false);
        assert.equal(normaliseSettings({ sound: 'yes' }).sound, false);
        assert.equal(normaliseSettings({ sound: true }).sound, true);
    });
});

describe('player limits', () => {
    it('has a team colour for every player', () => {
        for (let number = 1; number <= MAX_PLAYERS; number++) {
            assert.ok(TEAM_COLORS[`player${number}`], `player${number}`);
        }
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
        assert.equal(config.windVariation, WIND_VARIATION);
        assert.equal(config.gravity, GRAVITY);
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
