// replayPanel.js
// Buttons for watching the last game's rounds again (see src/roundReplay.js).

import { addPanelButton, createPanel } from './panelFactory.js';
import { bottomPanelPosition } from '../view.js';
import { keepPlaced } from './uiScene.js';

const COLORS = { fill: 0x333333, stroke: 0x777777, text: '#dddddd' };
const HOVER_COLORS = { fill: 0x555555, stroke: 0xaaaaaa, text: '#ffffff' };

/**
 * Create the replay panel, hidden while a round plays.
 * @param {UiScene} scene - The UI scene
 * @param {{ onPrevious: () => void, onReplay: () => void, onNext: () => void, onCopy: () => void, onExit: () => void }} callbacks
 * @returns {ReplayPanel}
 */
export function createReplayPanel(scene, { onPrevious, onReplay, onNext, onCopy, onExit }) {
    /** Sizes in pixels, to fit one row across a phone. */
    const PADDING = 6;
    const BUTTON_HEIGHT = 44;
    const GAP = 5;

    const panel = /** @type {ReplayPanel} */ (/** @type {any} */ (createPanel(scene)));
    let right = PADDING;
    const addButton = (/** @type {string} */ text, /** @type {number} */ width, /** @type {() => void} */ onClick) => {
        const button = addPanelButton(scene, panel, {
            x: right, y: PADDING, width, height: BUTTON_HEIGHT, text, fontSize: 14, colors: COLORS, hoverColors: HOVER_COLORS, onClick
        });
        right += width + GAP;
        return button;
    };
    const previous = addButton('◀', 44, () => previous.alpha === 1 && onPrevious());
    addButton('REPLAY', 76, onReplay);
    const next = addButton('▶', 44, () => next.alpha === 1 && onNext());
    addButton('COPY', 60, onCopy);
    addButton('EXIT', 60, onExit);

    const width = right - GAP + PADDING;
    const height = BUTTON_HEIGHT + PADDING * 2;
    panel.updateSize(width, height);

    panel.showPlace = (hasPrevious, hasNext) => {
        previous.setAlpha(hasPrevious ? 1 : 0.35);
        next.setAlpha(hasNext ? 1 : 0.35);
    };

    keepPlaced(scene, panel, (screenWidth, screenHeight) => {
        const { x, y } = bottomPanelPosition(screenWidth, screenHeight, width, height);
        panel.setPosition(x, y);
    });
    panel.setVisible(false);
    return panel;
}
