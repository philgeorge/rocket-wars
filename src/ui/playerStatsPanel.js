// playerStatsPanel.js
// Player statistics panel: one row per player with a health bar, highlighting the active player

import { createBasePanel, positionPanel } from './panelFactory.js';
import { getTeamColorCSS, getTeamColorHex } from '../constants.js';

/** Health bar size in each row, in pixels: 60px wide shows health to within about 2%. */
const HEALTH_BAR_WIDTH = 60;
const HEALTH_BAR_HEIGHT = 10;

/** Height of each player's row, in pixels. */
const ROW_HEIGHT = 22;

/**
 * Create a floating player stats panel: one row per player, with the name in the team colour
 * and a health bar beside it.
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {Object} gameState - Game state object containing player data
 * @param {Array} [playerData] - Optional player data with names
 * @returns {Phaser.GameObjects.Container & {updateDisplay: Function, playerElements: Array}}
 */
export function createPlayerStatsPanel(scene, gameState, playerData = null) {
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
        playerElements.push({ playerKey, title, bar });
        panel.add([title, bar]);
    }

    const barX = padding + Math.max(...playerElements.map(element => element.title.width)) + gap;
    panelAny.updateSize(barX + HEALTH_BAR_WIDTH + padding, numPlayers * ROW_HEIGHT + padding * 2 - 4);
    panelAny.playerElements = playerElements;

    /**
     * Draw a player's health bar: a dark track, filled in the team colour up to their health.
     * @param {{playerKey: string, title: Phaser.GameObjects.Text, bar: Phaser.GameObjects.Graphics}} element
     * @param {number} health - 0 to 100
     */
    function drawHealthBar(element, health) {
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

    // Method to update the display with current game state
    panelAny.updateDisplay = function(gameState) {
        const self = /** @type {any} */ (this);

        // Get the current active player number (for turn-based highlighting)
        let currentActivePlayer = null;
        if (gameState.playersAlive && gameState.currentPlayerIndex !== undefined) {
            currentActivePlayer = gameState.playersAlive[gameState.currentPlayerIndex];
        }

        self.playerElements.forEach(element => {
            const player = gameState[element.playerKey];
            if (!player) return;
            const playerNum = parseInt(element.playerKey.replace('player', ''));
            const isActivePlayer = currentActivePlayer === playerNum;

            drawHealthBar(element, player.health);
            element.title.setFontStyle(isActivePlayer ? 'bold' : 'normal');
            // Dim inactive players, and destroyed players more
            const alpha = player.health <= 0 ? 0.35 : isActivePlayer ? 1.0 : 0.6;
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
