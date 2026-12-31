// aimReadout.js
// The angle and power in large numbers near the top of the screen while the player drags their aim. The
// action panel shows them too, but it is at the bottom, where a hand dragging on a touch screen covers it.

import { elevationDegrees } from '../core/aim.js';
import { createPanel } from './panelFactory.js';
import { keepPlaced, topPanelsBottom } from './uiScene.js';

/**
 * Create the aim readout, hidden until the player drags their aim.
 * @param {UiScene} scene - The UI scene
 * @returns {AimReadout}
 */
export function createAimReadout(scene) {
    /** Sizes in pixels. Wide enough for the longest numbers, so that it stays still as they change. */
    const COLUMN_WIDTH = 100;
    const PADDING = 8;
    const HEIGHT = 66;
    /** Space around it. */
    const MARGIN = 8;

    const panel = /** @type {AimReadout} */ (/** @type {any} */ (createPanel(scene)));
    const width = COLUMN_WIDTH * 2 + PADDING * 2;
    panel.updateSize(width, HEIGHT);

    /** A small label with its value under it. @param {string} label @param {number} column */
    const addValue = (label, column) => {
        const x = PADDING + COLUMN_WIDTH * (column + 0.5);
        const title = scene.add.text(x, PADDING, label, { fontSize: '0.75rem', color: '#aaaaaa' }).setOrigin(0.5, 0);
        const value = scene.add.text(x, HEIGHT - PADDING + 3, '', { fontSize: '2rem', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5, 1);
        panel.add([title, value]);
        return value;
    };
    const angleText = addValue('ANGLE', 0);
    const powerText = addValue('POWER', 1);

    panel.updateDisplay = ({ angle, power }) => {
        angleText.setText(`${elevationDegrees(angle)}°`);
        powerText.setText(`${Math.round(power * 100)}%`);
    };

    /** Dim whichever is holding still. @param {import('../core/aim.js').AimPart} changing */
    panel.showChanging = changing => {
        const HELD_ALPHA = 0.4;
        angleText.setAlpha(changing === 'power' ? HELD_ALPHA : 1);
        powerText.setAlpha(changing === 'angle' ? HELD_ALPHA : 1);
    };

    keepPlaced(scene, panel, screenWidth => {
        const x = Math.round((screenWidth - width) / 2);
        // Between the top panels on a wide screen, or below them on a phone
        const { environmentPanel: left, playerStatsPanel: right } = /** @type {any} */ (scene);
        const fitsBetween = left.x + left.panelWidth + MARGIN <= x && x + width + MARGIN <= right.x;
        panel.setPosition(x, fitsBetween ? left.y : topPanelsBottom(scene) + MARGIN);
    });
    panel.setVisible(false);
    return panel;
}
