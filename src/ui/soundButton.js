// soundButton.js
// A small speaker under the round and wind panel, which turns sound on and off.

import { QUIET_COLORS, QUIET_HOVER_COLORS } from './actionPanel.js';
import { addPanelButton } from './panelFactory.js';
import { keepPlaced } from './uiScene.js';

/** Width and height, in pixels: big enough for a thumb. */
const SIZE = 44;

/**
 * Create the sound button. The environment panel has to exist first.
 * @param {UiScene} scene - The UI scene
 * @param {{ isOn: () => boolean, onToggle: () => void }} sound
 * @returns {Phaser.GameObjects.Container}
 */
export function createSoundButton(scene, { isOn, onToggle }) {
    /** Space between the environment panel and this. */
    const MARGIN = 8;

    const holder = scene.add.container(0, 0);
    const button = addPanelButton(scene, holder, {
        x: 0, y: 0, width: SIZE, height: SIZE, text: '', fontSize: 14, colors: QUIET_COLORS, hoverColors: QUIET_HOVER_COLORS,
        onClick: () => {
            onToggle();
            drawSpeaker(picture, isOn());
        }
    });
    const picture = scene.add.graphics();
    button.add(picture);
    drawSpeaker(picture, isOn());

    keepPlaced(scene, holder, () => holder.setPosition(scene.environmentPanel.x, scene.environmentPanel.y + scene.environmentPanel.panelHeight + MARGIN));
    return holder;
}

/**
 * How far down the screen the sound button reaches, or 0 if there isn't one.
 * @param {UiScene} scene
 * @returns {number}
 */
export function soundButtonBottom({ soundButton }) {
    return soundButton ? soundButton.y + SIZE : 0;
}

/**
 * Draw a speaker, with sound coming out of it or a cross beside it.
 * @param {Phaser.GameObjects.Graphics} graphics
 * @param {boolean} isOn
 */
function drawSpeaker(graphics, isOn) {
    const middle = SIZE / 2;
    const color = isOn ? 0x5fe08a : 0xaaaaaa;

    graphics.clear();
    graphics.fillStyle(color, 1);
    graphics.fillRect(middle - 14, middle - 5, 7, 10);
    graphics.fillPoints([[-8, -5], [0, -12], [0, 12], [-8, 5]].map(([x, y]) => new Phaser.Math.Vector2(middle + x, middle + y)), true);
    graphics.lineStyle(2.5, color, 1);
    if (isOn) {
        for (const radius of [7, 13]) {
            graphics.beginPath();
            graphics.arc(middle + 2, middle, radius, -0.8, 0.8);
            graphics.strokePath();
        }
    } else {
        graphics.lineBetween(middle + 5, middle - 5, middle + 15, middle + 5);
        graphics.lineBetween(middle + 5, middle + 5, middle + 15, middle - 5);
    }
}
