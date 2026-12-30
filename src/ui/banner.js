// banner.js
// A short message centred across the screen, such as the skip hint or a round summary.

import { createPanel } from './panelFactory.js';
import { bottomPanelPosition } from '../view.js';
import { keepPlaced } from './uiScene.js';

/** How long a timed banner takes to fade out, in milliseconds. */
export const BANNER_FADE_MS = 400;

/**
 * Show a banner of one or more short lines, fixed on screen. The text shrinks a little on narrow
 * screens to keep each line whole, and wraps only if that isn't enough.
 * @param {Phaser.Scene} scene - The UI scene
 * @param {string} message
 * @param {'top'|'bottom'} position - Upper third of the screen, or near the bottom (see bottomPanelPosition)
 * @param {number} [durationMs] - Fade out and remove after this long; otherwise the caller destroys it
 * @returns {Phaser.GameObjects.Container}
 */
export function showBanner(scene, message, position, durationMs = undefined) {
    const panel = createPanel(scene);
    const padding = 10;
    /** Font sizes to try, in rem, largest first. */
    const fontSizes = position === 'top' ? [1.1, 1, 0.9, 0.8] : [0.9, 0.8];
    const maxTextWidth = Math.min(560, scene.cameras.main.width - 60);
    const text = scene.add.text(padding, padding - 2, message, {
        fontSize: `${fontSizes[0]}rem`,
        fontStyle: 'bold',
        color: position === 'top' ? '#ffffff' : '#aaaaaa',
        align: 'center'
    });
    for (const size of fontSizes.slice(1)) {
        if (text.width <= maxTextWidth) break;
        text.setFontSize(`${size}rem`);
    }
    text.setWordWrapWidth(maxTextWidth);
    panel.add(text);
    const width = text.width + padding * 2;
    const height = text.height + padding * 2 - 4;
    /** @type {any} */ (panel).updateSize(width, height);

    keepPlaced(scene, panel, (screenWidth, screenHeight) => {
        const { x, y } = position === 'top'
            ? { x: (screenWidth - width) / 2, y: screenHeight * 0.28 }
            : bottomPanelPosition(screenWidth, screenHeight, width, height);
        panel.setPosition(x, y);
    });
    panel.setDepth(2000);

    if (durationMs !== undefined) {
        scene.tweens.add({
            targets: panel,
            alpha: 0,
            delay: durationMs,
            duration: BANNER_FADE_MS,
            onComplete: () => panel.destroy()
        });
    }
    return panel;
}
