// aimPanel.js
// The aim while planning, with the button that fires it, at the bottom of the screen.

import { addPanelButton, createBasePanel } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';
import { elevationDegrees } from '../core/aim.js';

/**
 * Create the aim panel, hidden until the player can aim.
 * @param {Phaser.Scene} scene - The UI scene
 * @param {() => void} onFire - Called when the fire button is pressed
 * @returns {AimPanel}
 */
export function createAimPanel(scene, onFire) {
    /** Sizes in pixels. The button is big enough for a thumb. */
    const COLUMN_WIDTH = 66;
    const BUTTON_WIDTH = 84;
    const BUTTON_HEIGHT = 44;
    const PADDING = 8;

    const panel = /** @type {AimPanel} */ (/** @type {any} */ (createBasePanel(scene)));
    const width = PADDING * 2 + COLUMN_WIDTH * 2 + BUTTON_WIDTH;
    const height = PADDING * 2 + BUTTON_HEIGHT;
    panel.updateSize(width, height);

    /** A small label with its value under it. @param {string} label @param {number} column */
    const addValue = (label, column) => {
        const x = PADDING + COLUMN_WIDTH * (column + 0.5) - 4;
        const title = scene.add.text(x, PADDING + 2, label, { fontSize: '0.75rem', color: '#aaaaaa' }).setOrigin(0.5, 0);
        const value = scene.add.text(x, PADDING + BUTTON_HEIGHT, '', { fontSize: '1.3rem', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5, 1);
        panel.add([title, value]);
        return value;
    };
    const angleText = addValue('ANGLE', 0);
    const powerText = addValue('POWER', 1);

    panel.fireButton = addPanelButton(scene, panel, {
        x: PADDING + COLUMN_WIDTH * 2, y: PADDING, width: BUTTON_WIDTH, height: BUTTON_HEIGHT,
        text: 'FIRE', fontSize: 22, onClick: onFire
    });

    panel.updateDisplay = ({ angle, power }) => {
        angleText.setText(`${elevationDegrees(angle)}°`);
        powerText.setText(`${Math.round(power * 100)}%`);
    };

    keepPlaced(scene, panel, (screenWidth, screenHeight) => {
        panel.setPosition(Math.round((screenWidth - width) / 2), screenHeight - height - 20);
    });
    panel.setVisible(false);
    return panel;
}
