// baseSelectionPanel.js
// Phaser-based base selection panel to avoid DOM event conflicts

import { getTeamColorName, getTeamColorCSS } from '../constants.js';
import { info, trace } from '../logger.js';
import { createPanel, addPanelText } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';
import { isTouchMainInput, shouldUseMobilePositioning } from '../deviceDetection.js';
import { hasSidePanels, rotateTip } from '../view.js';

/**
 * Create a Phaser-based base selection panel for a specific player
 * @param {Phaser.Scene} scene - The UI scene
 * @param {Object} currentPlayer - Current player data
 * @param {boolean} [isTeleportMode=false] - Choosing a teleport destination (positions lower on mobile)
 * @returns {Phaser.GameObjects.Container & {panelWidth?: number, panelHeight?: number}}
 */
export function createBaseSelectionPanel(scene, currentPlayer, isTeleportMode = false) {
    /** Space from each line of text to the next, in pixels. */
    const LINE_HEIGHT = 22;

    info(`🎮 Creating base selection panel for ${currentPlayer.name}...`);
    
    // Get player-specific styling
    const playerColorName = getTeamColorName(currentPlayer.team);
    const playerColorCSS = getTeamColorCSS(currentPlayer.team);

    // Define text content for the panel
    /** @type {Array<{key?: string, text: string, touchText?: string, style: Object}>} */
    const textItems = [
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
    
    // Only before the game, as there is a clock running when choosing where to teleport
    const { width: startWidth, height: startHeight } = scene.cameras.main;
    const tip = !isTeleportMode && isTouchMainInput() ? rotateTip(startWidth, startHeight) : null;
    if (tip) textItems.push({ key: 'tip', text: tip, style: { fontSize: '1rem', color: '#ffffff' } });

    // Create base panel
    const panel = createPanel(scene);
    
    // Add text content and auto-size panel
    const texts = /** @type {Record<string, Phaser.GameObjects.Text>} */ (addPanelText(scene, panel, textItems, {
        minWidth: 280,
        maxWidth: 320,
        lineHeight: LINE_HEIGHT
    }));
    
    keepPlaced(scene, panel, (width, height) => {
        // They have rotated it, so they know
        if (texts.tip?.visible && (width > height) !== (startWidth > startHeight)) {
            texts.tip.setVisible(false);
            panel.updateSize(panel.panelWidth, panel.panelHeight - LINE_HEIGHT);
        }
        positionBaseSelectionPanel(panel, width, height, isTeleportMode);
    });
    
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
 * @param {number} screenHeight
 * @param {boolean} [isTeleportMode] - Whether this is teleport mode (positions lower on mobile)
 */
function positionBaseSelectionPanel(panel, screenWidth, screenHeight, isTeleportMode = false) {
    // Use the factory's positioning utility with custom positioning
    const panelWidth = /** @type {any} */ (panel).panelWidth || 280;
    const panelX = (screenWidth - panelWidth) / 2; // Center horizontally
    
    // Adjust Y position based on mode and screen size
    let panelY = 20; // Default: 20px from top
    
    if (isTeleportMode && shouldUseMobilePositioning() && !hasSidePanels(screenWidth, screenHeight)) {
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
