// baseSelectionPanel.js
// Phaser-based base selection panel to avoid DOM event conflicts

import { getTeamColorName, getTeamColorCSS } from '../constants.js';
import { info, trace } from '../logger.js';
import { createBasePanel, addPanelText } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';
import { shouldUseMobilePositioning } from '../deviceDetection.js';

/**
 * Create a Phaser-based base selection panel for a specific player
 * @param {Phaser.Scene} scene - The UI scene
 * @param {Object} currentPlayer - Current player data
 * @param {boolean} [isCpu=false] - Say the CPU is choosing, instead of showing the controls
 * @param {boolean} [isTeleportMode=false] - Choosing a teleport destination (positions lower on mobile)
 * @returns {Phaser.GameObjects.Container & {panelWidth?: number, panelHeight?: number}}
 */
export function createBaseSelectionPanel(scene, currentPlayer, isCpu = false, isTeleportMode = false) {
    info(`🎮 Creating base selection panel for ${currentPlayer.name}...`);
    
    // Get player-specific styling
    const playerColorName = getTeamColorName(currentPlayer.team);
    const playerColorCSS = getTeamColorCSS(currentPlayer.team);

    // Define text content for the panel
    const cpuTextItems = [
        {
            text: `${currentPlayer.name.toUpperCase()}`,
            style: { fontSize: '1rem', color: playerColorCSS, fontStyle: 'bold' }
        },
        {
            text: 'is choosing a base...',
            style: { fontSize: '1rem', color: playerColorCSS }
        }
    ];
    const humanTextItems = [
        {
            text: `${currentPlayer.name.toUpperCase()}`,
            style: {
                fontSize: '1rem',
                color: playerColorCSS,
                fontStyle: 'bold'
            }
        },
        {
            text: `Scroll then click, or`,
            touchText: `Scroll then tap`,
            style: { fontSize: '1rem', color: playerColorCSS }
        },
        {
            text: `use ←,→,A,D and Enter keys`,
            touchText: '',
            style: { fontSize: '1rem', color: playerColorCSS }
        },
        {
            text: `to position your base.`,
            style: { fontSize: '1rem', color: playerColorCSS }
        }
    ];
    
    // Create base panel
    const panel = createBasePanel(scene);
    
    // Add text content and auto-size panel
    addPanelText(scene, panel, isCpu ? cpuTextItems : humanTextItems, {
        minWidth: 280,
        maxWidth: 320,
        lineHeight: 22
    });
    
    keepPlaced(scene, panel, width => positionBaseSelectionPanel(panel, width, isTeleportMode));
    
    // Set panel depth and visibility
    panel.setDepth(1000);
    panel.setVisible(true);
    
    trace(`📝 Created panel for ${currentPlayer.name} (${playerColorName}) with color ${playerColorCSS}`);
    
    return /** @type {any} */ (panel);
}


/**
 * Position the base selection panel on screen
 * @param {Object} panel - The panel object
 * @param {number} screenWidth - Current screen width
 * @param {boolean} [isTeleportMode] - Whether this is teleport mode (positions lower on mobile)
 */
function positionBaseSelectionPanel(panel, screenWidth, isTeleportMode = false) {
    // Use the factory's positioning utility with custom positioning
    const panelWidth = /** @type {any} */ (panel).panelWidth || 280;
    const panelX = (screenWidth - panelWidth) / 2; // Center horizontally
    
    // Adjust Y position based on mode and screen size
    let panelY = 20; // Default: 20px from top
    
    if (isTeleportMode && shouldUseMobilePositioning()) {
        // On mobile devices during teleport, position lower to avoid overlap with environment panel
        panelY += 180; // Move down to avoid UI overlap
        trace(`📱 Positioning teleport panel lower for mobile (Y=${panelY})`);
    }
    
    panel.setPosition(panelX, panelY);
}

/**
 * Hide the base selection panel
 * @param {Object} panel - The panel object
 */
export function hideBaseSelectionPanel(panel) {
    if (panel && panel.scene) {
        panel.setVisible(false);
        trace('🙈 Base selection panel hidden');
    }
}

/**
 * Show the base selection panel
 * @param {Object} panel - The panel object
 */
export function showBaseSelectionPanel(panel) {
    if (panel && panel.scene) {
        panel.setVisible(true);
        trace('👁️ Base selection panel shown');
    }
}
