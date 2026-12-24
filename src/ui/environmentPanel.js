// environmentPanel.js
// Environment panel showing round, wind, gravity and a planning timer bar

import { createBasePanel, addPanelText, positionPanel } from './panelFactory.js';
import { planningTimeRemaining } from '../core/rounds.js';
import { keepPlaced } from './uiScene.js';

/**
 * Create a floating environment panel showing wind and gravity
 * @param {Phaser.Scene} scene - The UI scene
 * @param {Object} gameState - Game state object containing wind and gravity data
 * @returns {EnvironmentPanel}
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
        }
    ];

    /** Space between the panel edge and its contents, in pixels. */
    const PADDING = 8;
    /** Spacing between text lines, in pixels. */
    const LINE_HEIGHT = 18;
    /** Space above the timer bar, and its height, in pixels. */
    const TIMER_BAR_GAP = 3;
    const TIMER_BAR_HEIGHT = 19;

    // Add text elements, then size the panel ourselves to fit the timer row underneath
    const textElements = addPanelText(scene, panel, textItems, {
        startX: PADDING,
        startY: PADDING,
        lineHeight: LINE_HEIGHT,
        minWidth: 0
    });
    const contentWidth = Math.max(...Object.values(textElements).map(text => text.width));
    const timerBarWidth = textElements.gravity.width;
    const timerBarY = PADDING + textItems.length * LINE_HEIGHT + TIMER_BAR_GAP;
    const timerBar = scene.add.graphics();
    const timerLabel = scene.add.text(PADDING + timerBarWidth / 2, timerBarY + TIMER_BAR_HEIGHT / 2, '', {
        fontSize: '13px',
        color: '#ffffff',
        fontStyle: 'bold',
        // A dark outline keeps the label readable on the green, yellow, red and grey bar
        stroke: '#000000',
        strokeThickness: 3
    }).setOrigin(0.5, 0.5);
    panel.add([timerBar, timerLabel]);
    /** @type {any} */ (panel).updateSize(contentWidth + PADDING * 2, timerBarY + TIMER_BAR_HEIGHT + PADDING);

    /**
     * Draw the timer bar: a dark track filled from the left in the given colour.
     * @param {number} fraction - 0 to 1
     * @param {number} colour
     * @param {string} [label='TIME']
     */
    function drawTimerBar(fraction, colour, label = 'TIME') {
        const fill = Math.round(Math.max(0, Math.min(1, fraction)) * timerBarWidth);
        timerBar.clear();
        timerBar.fillStyle(0x333333, 1);
        timerBar.fillRect(PADDING, timerBarY, timerBarWidth, TIMER_BAR_HEIGHT);
        if (fill > 0) {
            timerBar.fillStyle(colour, 1);
            timerBar.fillRect(PADDING, timerBarY, fill, TIMER_BAR_HEIGHT);
        }
        timerBar.lineStyle(1, 0x888888, 0.8);
        timerBar.strokeRect(PADDING, timerBarY, timerBarWidth, TIMER_BAR_HEIGHT);
        if (timerLabel.text !== label) timerLabel.setText(label);
    }
    drawTimerBar(0, 0x888888);

    // Store text elements reference
    /** @type {any} */ (panel).textElements = textElements;
    
    // Store last known values to avoid unnecessary updates
    /** @type {any} */ (panel).lastValues = {
        round: null,
        maxRounds: null,
        windCurrent: null,
        gravity: null,
        timerState: null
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
     * Show the planning countdown as a bar that empties: green, then yellow, then red as time
     * runs out, labelled "TIME". While the round plays back it is full red with "FIRING!", and
     * empty otherwise.
     * @param {any} gameState
     * @param {number} [now] - Phaser clock time in milliseconds
     */
    /** @type {any} */ (panel).updateTimer = function(gameState, now) {
        const self = /** @type {any} */ (this);
        let state;
        if (gameState.phase === 'planning' && now !== undefined) {
            const remaining = planningTimeRemaining(gameState, now);
            const colour = remaining <= 5 ? 0xff0000 : remaining <= 10 ? 0xffff00 : 0x00ff00;
            const fraction = gameState.planningTimeLimit > 0 ? remaining / gameState.planningTimeLimit : 0;
            // Redraw only when the bar moves by a whole pixel or changes colour
            state = `${Math.round(fraction * timerBarWidth)}:${colour}`;
            if (self.lastValues.timerState !== state) drawTimerBar(fraction, colour);
        } else {
            state = gameState.phase;
            if (self.lastValues.timerState !== state) {
                if (gameState.phase === 'resolving') drawTimerBar(1, 0xcc0000, 'FIRING!');
                else drawTimerBar(0, 0x888888);
            }
        }
        self.lastValues.timerState = state;
    };

    keepPlaced(scene, panel, (width, height) => positionPanel(panel, 'top-left', width, height, 10));
    return /** @type {any} */ (panel);
}
