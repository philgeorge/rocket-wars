// testPanel.js
// Buttons for test mode (see src/testMode.js): one for each bonus, with the icon its balloon has,
// and one to pause the planning clock.

import { BALLOON_COLOUR, drawBonusIcon } from '../bonusIcons.js';
import { BONUS_KINDS } from '../core/bonusItems.js';
import { addPanelButton, createPanel } from './panelFactory.js';
import { soundButtonBottom } from './soundButton.js';
import { hasSidePanels } from '../view.js';
import { keepPlaced, topPanelsBottom } from './uiScene.js';

const BONUS_COLORS = { fill: BALLOON_COLOUR, stroke: 0x777777, text: '#000000' };
const BONUS_HOVER_COLORS = { fill: 0xffffff, stroke: 0xffffff, text: '#000000' };
const PAUSE_COLORS = { fill: 0x333333, stroke: 0x777777, text: '#dddddd' };
const PAUSE_HOVER_COLORS = { fill: 0x555555, stroke: 0xaaaaaa, text: '#ffffff' };

/**
 * Create the test panel, hidden until the player can act.
 * @param {UiScene} scene - The UI scene
 * @param {{ onBonus: (kind: import('../core/bonusItems.js').BonusKind) => void, onPause: () => void }} callbacks
 * @returns {TestPanel}
 */
export function createTestPanel(scene, { onBonus, onPause }) {
    /** Sizes in pixels, to fit one row across a phone. On a short, wide screen it's a grid at the left. */
    const PADDING = 4;
    const BUTTON_SIZE = 36;
    const GAP = 3;
    /** Space between the panels at the top and this one. */
    const MARGIN = 8;

    const panel = /** @type {TestPanel} */ (/** @type {any} */ (createPanel(scene)));
    const step = BUTTON_SIZE + GAP;
    const GRID_COLUMNS = 3;
    /** @type {Phaser.GameObjects.Container[]} */
    const buttons = [];

    // Clicks on the panel stop there
    const backdrop = scene.add.zone(0, 0, 1, 1).setOrigin(0).setInteractive();
    backdrop.on('pointerdown', () => scene.input.stopPropagation());
    panel.add(backdrop);

    /** A button with a picture on it. @param {any} config */
    const addButton = config => {
        const button = addPanelButton(scene, panel, {
            x: 0, y: 0, width: BUTTON_SIZE, height: BUTTON_SIZE, text: '', fontSize: 14, ...config
        });
        const picture = scene.add.graphics();
        button.add(picture);
        buttons.push(button);
        return picture;
    };
    const middle = BUTTON_SIZE / 2;
    BONUS_KINDS.forEach(kind => {
        const picture = addButton({ colors: BONUS_COLORS, hoverColors: BONUS_HOVER_COLORS, onClick: () => onBonus(kind) });
        drawBonusIcon(picture, kind, middle, middle);
    });
    const pausePicture = addButton({ colors: PAUSE_COLORS, hoverColors: PAUSE_HOVER_COLORS, onClick: onPause });

    panel.showPaused = isPaused => {
        pausePicture.clear();
        pausePicture.fillStyle(isPaused ? 0x5fe08a : 0xdddddd, 1);
        if (isPaused) {
            pausePicture.fillTriangle(middle - 6, middle - 9, middle - 6, middle + 9, middle + 9, middle);
        } else {
            pausePicture.fillRect(middle - 7, middle - 8, 5, 16);
            pausePicture.fillRect(middle + 2, middle - 8, 5, 16);
        }
    };
    panel.showPaused(false);

    keepPlaced(scene, panel, (screenWidth, screenHeight) => {
        const isAtSide = hasSidePanels(screenWidth, screenHeight);
        const columns = isAtSide ? GRID_COLUMNS : buttons.length;
        buttons.forEach((button, i) => button.setPosition(PADDING + step * (i % columns), PADDING + step * Math.floor(i / columns)));
        const width = PADDING * 2 + step * columns - GAP;
        const height = PADDING * 2 + step * Math.ceil(buttons.length / columns) - GAP;
        panel.updateSize(width, height);
        backdrop.setSize(width, height);
        // Worked out here, as the top panels have just been placed too
        if (isAtSide) panel.setPosition(scene.environmentPanel.x, soundButtonBottom(scene) + MARGIN);
        else panel.setPosition(Math.round((screenWidth - width) / 2), Math.max(topPanelsBottom(scene), soundButtonBottom(scene)) + MARGIN);
    });
    panel.setVisible(false);
    return panel;
}
