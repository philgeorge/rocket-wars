// actionPanel.js
// What the player can do while planning, at the bottom of the screen: teleport, or fire the aim it
// shows. While they choose where to teleport to, it offers to cancel instead.

import { addPanelButton, createBasePanel } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';
import { elevationDegrees } from '../core/aim.js';

/** Firing is the main action, so it stands out: the same red as the timer bar's "FIRING!". */
const FIRE_COLORS = { fill: 0xcc0000, stroke: 0xff6666, text: '#ffffff' };
const FIRE_HOVER_COLORS = { fill: 0xee2222, stroke: 0xff9999, text: '#ffffff' };
const QUIET_COLORS = { fill: 0x333333, stroke: 0x777777, text: '#dddddd' };
const QUIET_HOVER_COLORS = { fill: 0x555555, stroke: 0xaaaaaa, text: '#ffffff' };

/**
 * Create the action panel, hidden until the player can act.
 * @param {Phaser.Scene} scene - The UI scene
 * @param {{ onFire: () => void, onTeleport: () => void }} callbacks - Called when a button is
 *   pressed. onTeleport is for both TELEPORT and CANCEL.
 * @returns {ActionPanel}
 */
export function createActionPanel(scene, { onFire, onTeleport }) {
    /** Sizes in pixels. The buttons are big enough for a thumb, and it all fits across a phone. */
    const PADDING = 8;
    const BUTTON_WIDTH = 84;
    const BUTTON_HEIGHT = 44;
    const COLUMN_WIDTH = 64;

    const panel = /** @type {ActionPanel} */ (/** @type {any} */ (createBasePanel(scene)));
    const middle = PADDING + BUTTON_WIDTH;
    const fireX = middle + COLUMN_WIDTH * 2;
    const width = fireX + BUTTON_WIDTH + PADDING;
    const height = PADDING * 2 + BUTTON_HEIGHT;
    panel.updateSize(width, height);

    // Clicks on the panel stop there, so a near miss doesn't choose the base behind it
    const backdrop = scene.add.zone(width / 2, height / 2, width, height).setInteractive();
    backdrop.on('pointerdown', () => scene.input.stopPropagation());
    panel.add(backdrop);

    /** A small label with its value under it. @param {string} label @param {number} column */
    const addValue = (label, column) => {
        const x = middle + COLUMN_WIDTH * (column + 0.5);
        const title = scene.add.text(x, PADDING + 2, label, { fontSize: '0.75rem', color: '#aaaaaa' }).setOrigin(0.5, 0);
        const value = scene.add.text(x, PADDING + BUTTON_HEIGHT, '', { fontSize: '1.3rem', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5, 1);
        panel.add([title, value]);
        return { title, value };
    };
    const angleText = addValue('ANGLE', 0);
    const powerText = addValue('POWER', 1);

    const buttonSize = { y: PADDING, width: BUTTON_WIDTH, height: BUTTON_HEIGHT };
    const quiet = { ...buttonSize, x: PADDING, fontSize: 14, colors: QUIET_COLORS, hoverColors: QUIET_HOVER_COLORS, onClick: onTeleport };
    const teleportButton = addPanelButton(scene, panel, { ...quiet, text: 'TELEPORT' });
    const cancelButton = addPanelButton(scene, panel, { ...quiet, text: 'CANCEL' });
    const fire = { ...buttonSize, x: fireX, fontSize: 22, text: 'FIRE', colors: FIRE_COLORS, hoverColors: FIRE_HOVER_COLORS, onClick: onFire };
    const fireButton = addPanelButton(scene, panel, fire);
    // Named after the special shot it will fire, when one is loaded
    const specialButtons = {
        heavy: addPanelButton(scene, panel, { ...fire, text: 'HEAVY' }),
        cluster: addPanelButton(scene, panel, { ...fire, text: 'CLUSTER', fontSize: 17 })
    };
    const doubleBadge = scene.add.container(fireX + BUTTON_WIDTH - 2, PADDING - 4, [
        scene.add.circle(0, 0, 14, 0xf4ead2).setStrokeStyle(2, 0x23803a),
        scene.add.text(0, 0, '×2', { fontSize: '15px', color: '#23803a', fontStyle: 'bold' }).setOrigin(0.5)
    ]);
    panel.add(doubleBadge);
    const choosingText = scene.add.text((middle + width) / 2, height / 2, 'Choose a new base', { fontSize: '1rem', color: '#ffffff' }).setOrigin(0.5);
    panel.add(choosingText);

    panel.showActions = ({ choosing, special, doublePoints }) => {
        for (const part of [cancelButton, choosingText]) part.setVisible(choosing);
        fireButton.setVisible(!choosing && !special);
        for (const [kind, button] of Object.entries(specialButtons)) button.setVisible(!choosing && kind === special);
        doubleBadge.setVisible(!choosing && doublePoints);
        for (const part of [teleportButton, angleText.title, angleText.value, powerText.title, powerText.value]) part.setVisible(!choosing);
    };
    panel.showActions({ choosing: false, special: null, doublePoints: false });

    panel.updateDisplay = ({ angle, power }) => {
        angleText.value.setText(`${elevationDegrees(angle)}°`);
        powerText.value.setText(`${Math.round(power * 100)}%`);
    };

    keepPlaced(scene, panel, (screenWidth, screenHeight) => {
        panel.setPosition(Math.round((screenWidth - width) / 2), screenHeight - height - 20);
    });
    panel.setVisible(false);
    return panel;
}
