// playerStatsPanel.js
// Player statistics panel: one row per player with their name on a health bar, and their points

import { createBasePanel, positionPanel } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';
import { getTeamColorHex } from '../constants.js';

/**
 * Create a floating player stats panel: one row per player, with their name on a health bar in
 * the team colour, then their points. The points turn bright green once they have locked in.
 * @param {Phaser.Scene} scene - The UI scene
 * @param {Object} gameState - Game state object containing player data
 * @param {Array} [playerData] - Optional player data with names
 * @param {Phaser.GameObjects.Container} [environmentPanel] - The top-left panel to keep clear of
 * @returns {Phaser.GameObjects.Container & {updateDisplay: Function, playerElements: Array}}
 */
export function createPlayerStatsPanel(scene, gameState, playerData = null, environmentPanel = undefined) {
    /** Height of each player's row, and of the health bar in it, in pixels. */
    const ROW_HEIGHT = 22;
    const BAR_HEIGHT = 19;
    /** Space between the panel edge and its contents, in pixels. */
    const PADDING = 8;
    /** Space between a health bar's ends and the longest name, in pixels. */
    const NAME_MARGIN = 6;
    /** Space between the health bar and the points, in pixels. */
    const GAP = 8;

    const panel = createBasePanel(scene);
    const panelAny = /** @type {any} */ (panel);

    const numPlayers = gameState.numPlayers || 2;

    // Names first, so every bar can be as wide as the longest one needs
    const playerElements = [];
    for (let i = 1; i <= numPlayers; i++) {
        const y = PADDING + (i - 1) * ROW_HEIGHT;
        const bar = scene.add.graphics();
        const title = scene.add.text(PADDING + NAME_MARGIN, y + BAR_HEIGHT / 2, playerData?.[i - 1]?.name || `Player ${i}`, {
            fontSize: '0.9rem',
            color: '#ffffff',
            fontStyle: 'bold',
            // A dark outline keeps the name readable on every team colour and on the empty bar
            stroke: '#000000',
            strokeThickness: 3
        }).setOrigin(0, 0.5);
        const points = scene.add.text(0, title.y, '000', { fontSize: '1rem', color: '#ffffff', fontStyle: 'bold' }).setOrigin(1, 0.5);
        playerElements.push({ playerKey: `player${i}`, title, bar, points, y });
        panel.add([bar, title, points]);
    }

    const barWidth = Math.ceil(Math.max(...playerElements.map(element => element.title.width))) + NAME_MARGIN * 2;
    const pointsRight = PADDING + barWidth + GAP + Math.ceil(playerElements[0].points.width);
    playerElements.forEach(element => element.points.setX(pointsRight));
    panelAny.updateSize(pointsRight + PADDING, numPlayers * ROW_HEIGHT + PADDING * 2 - (ROW_HEIGHT - BAR_HEIGHT));
    panelAny.playerElements = playerElements;

    /**
     * Draw a player's health bar: a dark track, filled in the team colour up to their health.
     * @param {{playerKey: string, bar: Phaser.GameObjects.Graphics, y: number}} element
     * @param {number} health - 0 to 100
     */
    function drawHealthBar({ playerKey, bar, y }, health) {
        const fill = Math.round((Math.max(0, Math.min(100, health)) / 100) * barWidth);
        const color = getTeamColorHex(playerKey);
        bar.clear();
        bar.fillStyle(0x333333, 1);
        bar.fillRect(PADDING, y, barWidth, BAR_HEIGHT);
        if (fill > 0) {
            bar.fillStyle(color, 1);
            bar.fillRect(PADDING, y, fill, BAR_HEIGHT);
        }
        bar.lineStyle(1, color, 0.8);
        bar.strokeRect(PADDING, y, barWidth, BAR_HEIGHT);
    }

    /**
     * Update the rows from the game state.
     * @param {any} gameState
     * @param {Record<string, number>|null} [shownHealth] - Health to show instead of the game
     *   state's, while a round plays back
     * @param {Record<string, number>|null} [shownPoints] - Points to show, in the same way
     */
    panelAny.updateDisplay = function(gameState, shownHealth = null, shownPoints = null) {
        /** Points colours: still planning, locked in for this round, and between rounds. */
        const COLOR_PLANNING = '#888888';
        const COLOR_LOCKED_IN = '#00ff00';
        const COLOR_IDLE = '#ffffff';

        const self = /** @type {any} */ (this);
        self.playerElements.forEach(element => {
            const player = gameState[element.playerKey];
            if (!player) return;
            const health = shownHealth?.[element.playerKey] ?? player.health;
            drawHealthBar(element, health);
            const locked = !!gameState.lockedActions?.[element.playerKey];
            element.points.setText(String(shownPoints?.[element.playerKey] ?? player.points));
            element.points.setColor(health <= 0 ? COLOR_IDLE : locked ? COLOR_LOCKED_IN : gameState.phase === 'planning' ? COLOR_PLANNING : COLOR_IDLE);
            // Destroyed players are dimmed
            const alpha = health <= 0 ? 0.35 : 1.0;
            for (const part of [element.title, element.bar, element.points]) part.setAlpha(alpha);
        });
    };

    keepPlaced(scene, panel, (width, height) => positionPlayerStatsPanel(panel, width, height, environmentPanel));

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
function positionPlayerStatsPanel(panel, viewportWidth, viewportHeight, environmentPanel = undefined) {
    positionPanel(panel, 'top-right', viewportWidth, viewportHeight, 10);
    const environment = /** @type {any} */ (environmentPanel);
    if (environment && panel.x < environment.x + (environment.panelWidth || 0) + 10) {
        panel.y = environment.y + (environment.panelHeight || 0) + 10;
    }
}
