// actionPanel.js
// What the player can do while planning, at the bottom of the screen (or its right-hand corner, in two
// rows, on a short, wide one): teleport, or fire the aim it
// shows. While they choose where to teleport to, it offers to cancel instead, and once they have
// fired with a free teleport still to use, to finish without it.

import { addPanelButton, createPanel } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';
import { elevationDegrees } from '../core/aim.js';
import { bottomPanelPosition, hasSidePanels, SIDE_ACTION_PANEL } from '../view.js';

/** Firing is the main action, so it stands out: the same red as the timer bar's "FIRING!". */
export const FIRE_COLORS = { fill: 0xcc0000, stroke: 0xff6666, text: '#ffffff' };
const FIRE_HOVER_COLORS = { fill: 0xee2222, stroke: 0xff9999, text: '#ffffff' };
export const QUIET_COLORS = { fill: 0x333333, stroke: 0x777777, text: '#dddddd' };
export const QUIET_HOVER_COLORS = { fill: 0x555555, stroke: 0xaaaaaa, text: '#ffffff' };

/**
 * Create the action panel, hidden until the player can act.
 * @param {Phaser.Scene} scene - The UI scene
 * @param {{ onFire: () => void, onTeleport: () => void }} callbacks - Called when a button is
 *   pressed. onFire is for both FIRE and DONE, and onTeleport for both TELEPORT and CANCEL.
 * @returns {ActionPanel}
 */
export function createActionPanel(scene, { onFire, onTeleport }) {
    /** Sizes in pixels. The buttons are big enough for a thumb, and it all fits across a phone. */
    const PADDING = 8;
    const BUTTON_WIDTH = 84;
    const BUTTON_HEIGHT = 44;
    const COLUMN_WIDTH = 64;

    const panel = /** @type {ActionPanel} */ (/** @type {any} */ (createPanel(scene)));
    const middle = PADDING + BUTTON_WIDTH;
    const fireX = middle + COLUMN_WIDTH * 2;
    /** All in one row, or with the aim above the buttons. */
    const oneRow = { width: fireX + BUTTON_WIDTH + PADDING, height: PADDING * 2 + BUTTON_HEIGHT };
    const twoRows = SIDE_ACTION_PANEL;
    let isTwoRows = false;

    // Clicks on the panel stop there, so a near miss doesn't choose the base behind it
    const backdrop = scene.add.zone(0, 0, oneRow.width, oneRow.height).setOrigin(0).setInteractive();
    backdrop.on('pointerdown', () => scene.input.stopPropagation());
    panel.add(backdrop);

    /** A small label with its value under it. @param {string} label @param {number} column */
    const addValue = (label, column) => {
        const title = scene.add.text(0, PADDING + 2, label, { fontSize: '0.75rem', color: '#aaaaaa' }).setOrigin(0.5, 0);
        const value = scene.add.text(0, PADDING + BUTTON_HEIGHT, '', { fontSize: '1.3rem', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5, 1);
        panel.add([title, value]);
        const place = () => {
            const x = isTwoRows ? twoRows.width * (column + 0.5) / 2 : middle + COLUMN_WIDTH * (column + 0.5);
            title.setX(x);
            value.setX(x);
        };
        return { title, value, place };
    };
    const angleText = addValue('ANGLE', 0);
    const powerText = addValue('POWER', 1);

    const buttonSize = { y: PADDING, width: BUTTON_WIDTH, height: BUTTON_HEIGHT };
    const quiet = { ...buttonSize, x: PADDING, fontSize: 14, colors: QUIET_COLORS, hoverColors: QUIET_HOVER_COLORS, onClick: onTeleport };
    const teleportButton = addPanelButton(scene, panel, { ...quiet, text: '' });
    const fireButton = addPanelButton(scene, panel, {
        ...buttonSize, x: fireX, fontSize: 22, text: '', colors: FIRE_COLORS, hoverColors: FIRE_HOVER_COLORS, onClick: onFire
    });
    const doneButton = addPanelButton(scene, panel, { ...quiet, x: fireX, fontSize: 18, text: 'DONE', onClick: onFire });
    // Two shots to fire
    const twoShotsBadge = scene.add.container(fireX + BUTTON_WIDTH - 2, PADDING - 4, [
        scene.add.circle(0, 0, 14, 0xf4ead2).setStrokeStyle(2, 0x23803a),
        scene.add.text(0, 0, '×2', { fontSize: '15px', color: '#23803a', fontStyle: 'bold' }).setOrigin(0.5)
    ]);
    panel.add(twoShotsBadge);
    /** Instead of the aim, when there is nothing to aim. */
    const message = scene.add.text(0, PADDING + BUTTON_HEIGHT / 2, '', { fontSize: '1rem', color: '#ffffff' }).setOrigin(0.5);
    panel.add(message);

    let isChoosing = false;
    const placeMessage = () => {
        if (isTwoRows) message.setX(twoRows.width / 2);
        else message.setX(isChoosing ? (middle + oneRow.width) / 2 : (middle + fireX) / 2);
    };

    panel.showActions = ({ choosing, special, left }) => {
        const { shots, shotNumber, shotCount, canTeleport, isTeleportFree } = left;
        if (choosing) teleportButton.setLabel('CANCEL', 14);
        else if (isTeleportFree) teleportButton.setLabel('FREE\nTELEPORT', 14);
        else teleportButton.setLabel('TELEPORT', 14);
        // Faded while they can't, as after the first of two shots
        teleportButton.setAlpha(choosing || canTeleport ? 1 : 0.35);

        const canAim = !choosing && shots > 0;
        // Named after the special shot it will fire, when one is loaded
        const name = special ? special.toUpperCase() : 'FIRE';
        if (shotCount > 1) fireButton.setLabel(`${name}\n${shotNumber} OF ${shotCount}`, 16);
        else fireButton.setLabel(name, name.length > 5 ? 17 : 22);
        fireButton.setVisible(canAim);
        twoShotsBadge.setVisible(canAim && shotCount > 1 && shotNumber === 1);
        doneButton.setVisible(!choosing && !canAim);

        message.setVisible(!canAim).setText(choosing ? 'Choose a new base' : 'Shot fired');
        isChoosing = choosing;
        placeMessage();
        for (const part of [angleText.title, angleText.value, powerText.title, powerText.value]) part.setVisible(canAim);
    };

    panel.updateDisplay = ({ angle, power }) => {
        angleText.value.setText(`${elevationDegrees(angle)}°`);
        powerText.value.setText(`${Math.round(power * 100)}%`);
    };

    keepPlaced(scene, panel, (screenWidth, screenHeight) => {
        isTwoRows = hasSidePanels(screenWidth, screenHeight);
        const { width, height } = isTwoRows ? twoRows : oneRow;
        panel.updateSize(width, height);
        backdrop.setSize(width, height);
        const buttonY = height - PADDING - BUTTON_HEIGHT;
        const rightX = width - PADDING - BUTTON_WIDTH;
        teleportButton.setY(buttonY);
        fireButton.setPosition(rightX, buttonY);
        doneButton.setPosition(rightX, buttonY);
        twoShotsBadge.setPosition(rightX + BUTTON_WIDTH - 2, buttonY - 4);
        angleText.place();
        powerText.place();
        placeMessage();
        const { x, y } = bottomPanelPosition(screenWidth, screenHeight, width, height);
        panel.setPosition(x, y);
    });
    panel.setVisible(false);
    return panel;
}
