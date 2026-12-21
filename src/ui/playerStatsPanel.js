// playerStatsPanel.js
// Player statistics panel: one row per player with a health bar

import { createBasePanel, positionPanel } from './panelFactory.js';
import { getTeamColorCSS, getTeamColorHex } from '../constants.js';

/**
 * Create a floating player stats panel: one row per player, with the name in the team colour,
 * a health bar, and a mark for whether they're still planning (…) or have locked in (✓).
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {Object} gameState - Game state object containing player data
 * @param {Array} [playerData] - Optional player data with names
 * @returns {Phaser.GameObjects.Container & {updateDisplay: Function, playerElements: Array}}
 */
export function createPlayerStatsPanel(scene, gameState, playerData = null) {
    /** Health bar width in each row, in pixels: 60px shows health to within about 2%. */
    const HEALTH_BAR_WIDTH = 60;
    /** Height of each player's row, in pixels. */
    const ROW_HEIGHT = 22;
    /** Room after the health bar for the planning status mark, in pixels. */
    const STATUS_WIDTH = 16;

    const panel = createBasePanel(scene);
    const panelAny = /** @type {any} */ (panel);

    const numPlayers = gameState.numPlayers || 2;
    const padding = 10;
    const gap = 8;

    // Names first, so the bars can line up after the longest one
    const playerElements = [];
    for (let i = 1; i <= numPlayers; i++) {
        const playerKey = `player${i}`;
        const name = playerData?.[i - 1]?.name ? playerData[i - 1].name.toUpperCase() : `PLAYER ${i}`;
        const title = scene.add.text(padding, padding + (i - 1) * ROW_HEIGHT, name, {
            fontSize: '1rem',
            color: getTeamColorCSS(playerKey),
            fontStyle: 'bold'
        });
        const bar = scene.add.graphics();
        const status = scene.add.text(0, title.y, '', { fontSize: '1rem', color: '#ffffff', fontStyle: 'bold' });
        playerElements.push({ playerKey, title, bar, status });
        panel.add([title, bar, status]);
    }

    const barX = padding + Math.max(...playerElements.map(element => element.title.width)) + gap;
    playerElements.forEach(element => element.status.setX(barX + HEALTH_BAR_WIDTH + 4));
    panelAny.updateSize(barX + HEALTH_BAR_WIDTH + STATUS_WIDTH + padding, numPlayers * ROW_HEIGHT + padding * 2 - 4);
    panelAny.playerElements = playerElements;

    /**
     * Draw a player's health bar: a dark track, filled in the team colour up to their health.
     * @param {{playerKey: string, title: Phaser.GameObjects.Text, bar: Phaser.GameObjects.Graphics}} element
     * @param {number} health - 0 to 100
     */
    function drawHealthBar(element, health) {
        /** Health bar height, in pixels. */
        const HEALTH_BAR_HEIGHT = 10;

        const y = element.title.y + (element.title.height - HEALTH_BAR_HEIGHT) / 2;
        const fill = Math.round((Math.max(0, Math.min(100, health)) / 100) * HEALTH_BAR_WIDTH);
        const color = getTeamColorHex(element.playerKey);
        element.bar.clear();
        element.bar.fillStyle(0x333333, 1);
        element.bar.fillRect(barX, y, HEALTH_BAR_WIDTH, HEALTH_BAR_HEIGHT);
        if (fill > 0) {
            element.bar.fillStyle(color, 1);
            element.bar.fillRect(barX, y, fill, HEALTH_BAR_HEIGHT);
        }
        element.bar.lineStyle(1, color, 0.8);
        element.bar.strokeRect(barX, y, HEALTH_BAR_WIDTH, HEALTH_BAR_HEIGHT);
    }

    /**
     * Update the rows from the game state.
     * @param {any} gameState
     * @param {Record<string, number>|null} [shownHealth] - Health to show instead of the game
     *   state's, while a round plays back
     */
    panelAny.updateDisplay = function(gameState, shownHealth = null) {
        const self = /** @type {any} */ (this);

        self.playerElements.forEach(element => {
            /** Status marks: still planning, or locked in for this round. */
            const STATUS_PLANNING = '…';
            const STATUS_LOCKED_IN = '✓';

            const player = gameState[element.playerKey];
            if (!player) return;
            const health = shownHealth?.[element.playerKey] ?? player.health;
            drawHealthBar(element, health);
            const locked = !!gameState.lockedActions?.[element.playerKey];
            const status = health <= 0 ? '' : locked ? STATUS_LOCKED_IN : gameState.phase === 'planning' ? STATUS_PLANNING : '';
            element.status.setText(status);
            element.status.setColor(locked ? '#00ff00' : '#aaaaaa');
            // Destroyed players are dimmed
            const alpha = health <= 0 ? 0.35 : 1.0;
            element.title.setAlpha(alpha);
            element.bar.setAlpha(alpha);
        });
    };

    return panelAny;
}

/**
 * Position player stats panel at top-right of viewport, or just below the environment panel
 * when the screen is too narrow for both side by side (phones in portrait).
 * @param {Phaser.GameObjects.Container} panel - The player stats panel
 * @param {number} viewportWidth - Viewport width
 * @param {number} viewportHeight - Viewport height
 * @param {Phaser.GameObjects.Container} [environmentPanel] - The top-left panel to keep clear of
 */
export function positionPlayerStatsPanel(panel, viewportWidth, viewportHeight = 600, environmentPanel = undefined) {
    positionPanel(panel, 'top-right', viewportWidth, viewportHeight, 20);
    const environment = /** @type {any} */ (environmentPanel);
    if (environment && panel.x < environment.x + (environment.panelWidth || 0) + 10) {
        panel.y = environment.y + (environment.panelHeight || 0) + 10;
    }
}
