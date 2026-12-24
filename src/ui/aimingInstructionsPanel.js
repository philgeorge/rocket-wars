// aimingInstructionsPanel.js
// Panel for displaying aiming instructions at the start of each game

import { createBasePanel, addPanelText, positionPanel, setupPanelInputDismissal } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';
import { info, trace } from '../logger.js';

/**
 * Create an aiming instructions panel for players at the start of each game
 * @param {Phaser.Scene} scene - The UI scene
 * @param {boolean} hasBalloons - Whether the game has bonus items to mention
 * @returns {Phaser.GameObjects.Container & {panelWidth?: number, panelHeight?: number}}
 */
export function createAimingInstructionsPanel(scene, hasBalloons) {
    info('🎯 Creating aiming instructions panel...');
    
    // Define text content for the panel
    const textItems = [
        {
            text: 'AIMING CONTROLS',
            style: {
                fontSize: '1.2rem',
                color: '#ffffff',
                fontStyle: 'bold'
            }
        },
        {
            text: 'Drag your turret aim line,',
            style: {
                fontSize: '1rem',
                color: '#cccccc'
            }
        },
        {
            text: 'then click FIRE.',
            style: {
                fontSize: '1rem',
                color: '#cccccc'
            }
        },
        {
            text: 'Click turret to repeat last aim.',
            style: {
                fontSize: '1rem',
                color: '#cccccc'
            }
        },
        {
            text: 'Keyboard: Enter to start aiming,',
            touchText: '',
            style: {
                fontSize: '1rem',
                color: '#cccccc'
            }
        },
        {
            text: '↑,↓,←,→ to adjust, Enter to fire.',
            touchText: '',
            style: {
                fontSize: '1rem',
                color: '#cccccc'
            }
        },
        {
            text: 'ESC to scroll with keys again.',
            touchText: '',
            style: {
                fontSize: '1rem',
                color: '#cccccc'
            }
        },
        {
            text: ''
        },
        {
            text: 'Or TELEPORT to a new base instead',
            style: {
                fontSize: '0.9rem',
                color: '#00ff00'
            }
        },
        {
            text: 'of firing. The T key also works.',
            touchText: 'of firing.',
            style: {
                fontSize: '0.9rem',
                color: '#00ff00'
            }
        },
        ...(hasBalloons ? [{
            text: 'Shoot through balloons for bonuses.',
            style: {
                fontSize: '0.9rem',
                color: '#f4ead2'
            }
        }] : []),
        {
            text: ''
        },
        {
            text: 'Click or press any key to continue.',
            touchText: 'Tap to continue.',
            style: {
                fontSize: '0.9rem',
                color: '#888888',
                fontStyle: 'italic'
            }
        }
    ];
    
    // Create base panel
    const panel = createBasePanel(scene);
    
    // Add text content and auto-size panel
    addPanelText(scene, panel, textItems, {
        minWidth: 300,
        maxWidth: 400,
        lineHeight: 24
    });
    
    keepPlaced(scene, panel, (width, height) => positionPanel(panel, 'center', width, height));
    
    // Set panel depth and initially hidden
    panel.setDepth(1000);
    panel.setVisible(false);
    
    trace('📝 Created aiming instructions panel');
    
    return /** @type {any} */ (panel);
}

/**
 * Hide the aiming instructions panel
 * @param {Object} panel - The panel object
 */
export function hideAimingInstructionsPanel(panel) {
    if (panel && panel.scene) {
        panel.setVisible(false);
        trace('🙈 Aiming instructions panel hidden');
    }
}

/**
 * Show the aiming instructions panel
 * @param {Object} panel - The panel object
 */
export function showAimingInstructionsPanel(panel) {
    if (panel && panel.scene) {
        panel.setVisible(true);
        trace('👁️ Aiming instructions panel shown');
    }
}

/**
 * Show aiming instructions panel at the start of each game
 * @param {UiScene} scene - The UI scene
 * @param {Function} [onDismiss] - Optional callback when panel is dismissed
 */
export function showAimingInstructionsIfNeeded(scene, onDismiss = null) {
    // Always show instructions at the start of each game
    if (scene.aimingInstructionsPanel) {
        info('📋 Showing aiming instructions for this game');
        scene.aimingInstructionsPanel.setVisible(true);
        
        // Use the reusable utility function for input handling
        setupPanelInputDismissal(scene, () => {
            hideAimingInstructionsPanel(scene.aimingInstructionsPanel);
            info('📋 Aiming instructions dismissed');
            if (onDismiss) {
                onDismiss();
            }
        }, {
            includeKeyboard: true,
            once: true, // Use 'once' for pointer, but 'on' for keyboard as in original
            autoHideDelay: 20000 // 20 second auto-hide
        });
        
        return true; // Panel was shown
    }
    
    return false; // Panel was not shown (no panel available)
}
