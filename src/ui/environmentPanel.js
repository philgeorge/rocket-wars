// environmentPanel.js
// Environment panel showing round, wind, gravity, and timer

import { createBasePanel, addPanelText, addPanelButton, positionPanel } from './panelFactory.js';
import { info } from '../logger.js';
import { planningTimeRemaining } from '../core/rounds.js';
import { canHumanAct } from '../humanPlayer.js';

/**
 * Create a floating environment panel showing wind and gravity
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {Object} gameState - Game state object containing wind and gravity data
 * @returns {Phaser.GameObjects.Container & {updateDisplay: Function, updateTimer: Function, textElements: Object, teleportButton: Object, updateTeleportButton: Function}}
 */
export function createEnvironmentPanel(scene, gameState) {
    // Create base panel
    const panel = createBasePanel(scene);
    
    // Define text content
    const textItems = [
        {
            key: 'title',
            text: `ROUND ${gameState.currentRound}/${gameState.maxRounds}`,
            style: {
                fontSize: '1rem',
                color: '#00ff00',
                fontStyle: 'bold'
            }
        },
        {
            key: 'wind',
            text: 'Wind: → 0',
            style: {
                fontSize: '1rem',
                color: '#ffffff'
            }
        },
        {
            key: 'gravity',
            text: `Gravity: ${gameState.gravity}`,
            style: {
                fontSize: '1rem',
                color: '#ffffff'
            }
        },
        {
            key: 'timer',
            text: 'Time: --',
            style: {
                fontSize: '1rem',
                fontStyle: 'bold',
                color: '#ffff00'
            }
            // Removed custom Y position - let auto-layout handle it
        }
    ];
    
    // Add text elements and auto-size panel
    const textElements = addPanelText(scene, panel, textItems, {
        minWidth: 150,
        maxWidth: 210
    });
    
    // Create teleport button using the reusable button factory
    const buttonSize = 24;
    const buttonX = /** @type {any} */ (panel).panelWidth - buttonSize - 8; // 8px from right edge
    const buttonY = 8; // 8px from top edge
    
    const teleportButton = addPanelButton(scene, panel, {
        x: buttonX,
        y: buttonY,
        width: buttonSize,
        height: buttonSize,
        text: 'T',
        onClick: () => {
            // Toggle teleport mode
            if (/** @type {any} */ (scene).isTeleportMode && /** @type {any} */ (scene).isTeleportMode()) {
                // Currently in teleport mode - exit it
                if (/** @type {any} */ (scene).exitTeleportMode) {
                    const success = /** @type {any} */ (scene).exitTeleportMode();
                    if (success) {
                        info(`↩️ Player exited teleport mode via button`);
                    }
                }
            } else {
                // Not in teleport mode - enter it
                if (/** @type {any} */ (scene).enterTeleportMode) {
                    const success = /** @type {any} */ (scene).enterTeleportMode();
                    if (success) {
                        info('✅ Entered teleport mode via button');
                    }
                }
            }
        }
    });
    
    // Store button reference
    /** @type {any} */ (panel).teleportButton = teleportButton;
    
    // Store text elements reference
    /** @type {any} */ (panel).textElements = textElements;
    
    // Store last known values to avoid unnecessary updates
    /** @type {any} */ (panel).lastValues = {
        round: null,
        maxRounds: null,
        windCurrent: null,
        gravity: null,
        lastTimerValue: null
    };
    
    /**
     * Update the display from the game state, changing only what has changed.
     * @param {any} gameState
     * @param {number} [now] - Phaser clock time in milliseconds
     * @param {number|null} [shownRound] - Round to show instead of the current one, between rounds
     */
    /** @type {any} */ (panel).updateDisplay = function(gameState, now = undefined, shownRound = null) {
        const self = /** @type {any} */ (this);
        const elements = self.textElements;
        const lastValues = self.lastValues;
        const round = Math.min(shownRound ?? gameState.currentRound, gameState.maxRounds);

        // Only update round if it changed
        if (lastValues.round !== round || lastValues.maxRounds !== gameState.maxRounds) {
            // The round number moves past the last round when the game ends
            elements.title.setText(`ROUND ${round}/${gameState.maxRounds}`);
            lastValues.round = round;
            lastValues.maxRounds = gameState.maxRounds;
        }
        
        // Only update wind if it changed
        if (lastValues.windCurrent !== gameState.wind.current) {
            const windDirection = gameState.wind.current >= 0 ? '→' : '←';
            const windSpeed = Math.abs(gameState.wind.current);
            elements.wind.setText(`Wind: ${windDirection} ${windSpeed}`);
            lastValues.windCurrent = gameState.wind.current;
        }
        
        // Only update gravity if it changed
        if (lastValues.gravity !== gameState.gravity) {
            elements.gravity.setText(`Gravity: ${gameState.gravity}`);
            lastValues.gravity = gameState.gravity;
        }
        
        self.updateTimer(gameState, now);
    };

    /**
     * Show the planning countdown: green, then yellow, then red as time runs out. While the
     * round plays back it shows "Firing!", and dashes otherwise.
     * @param {any} gameState
     * @param {number} [now] - Phaser clock time in milliseconds
     */
    /** @type {any} */ (panel).updateTimer = function(gameState, now) {
        const self = /** @type {any} */ (this);
        const timer = self.textElements.timer;
        if (gameState.phase !== 'planning' || now === undefined) {
            const [text, colour] = gameState.phase === 'resolving' ? ['Firing!', '#ff5555'] : ['Time: --', '#888888'];
            if (timer.text !== text) {
                timer.setText(text);
                timer.setColor(colour);
            }
            self.lastValues.lastTimerValue = null;
            return;
        }
        const remaining = Math.ceil(planningTimeRemaining(gameState, now));
        if (self.lastValues.lastTimerValue === remaining) return;
        timer.setText(`Time: ${remaining}s`);
        timer.setColor(remaining <= 5 ? '#ff0000' : remaining <= 10 ? '#ffff00' : '#00ff00');
        self.lastValues.lastTimerValue = remaining;
    };

    // Method to update teleport button state
    /** @type {any} */ (panel).updateTeleportButton = function(gameState, scene) {
        const self = /** @type {any} */ (this);
        const button = self.teleportButton;
        
        // Determine if button should be disabled (but not when in teleport mode - that's when it's a toggle)
        // Only while the human can still lock in an action, and isn't aiming
        const shouldDisable = !gameState || !scene.turrets || !!scene.currentPlayerTurret || !canHumanAct(scene);
        
        const teleportMode = gameState.teleportMode || false;
        
        button.setDisabled(shouldDisable);
        button.draw(false, shouldDisable, teleportMode);
    };
    
    return /** @type {any} */ (panel);
}

/**
 * Position environment panel at top-left of viewport
 * @param {Phaser.GameObjects.Container} panel - The environment panel
 * @param {number} viewportWidth - Viewport width
 * @param {number} viewportHeight - Viewport height
 */
export function positionEnvironmentPanel(panel, viewportWidth = 800, viewportHeight = 600) {
    positionPanel(panel, 'top-left', viewportWidth, viewportHeight, 20);
}
