// banner.js
// A one-line message centred across the screen, such as the skip hint or a round summary.

import { createBasePanel } from './panelFactory.js';

/**
 * Show a one-line banner, fixed on screen.
 * @param {Phaser.Scene} scene
 * @param {string} message
 * @param {'top'|'bottom'} position - Upper third of the screen, or near the bottom
 * @param {number} [durationMs] - Fade out and remove after this long; otherwise the caller destroys it
 * @returns {Phaser.GameObjects.Container}
 */
export function showBanner(scene, message, position, durationMs = undefined) {
    const panel = createBasePanel(scene);
    const padding = 10;
    const text = scene.add.text(padding, padding - 2, message, {
        fontSize: position === 'top' ? '1.1rem' : '0.9rem',
        fontStyle: 'bold',
        color: position === 'top' ? '#ffffff' : '#aaaaaa',
        align: 'center',
        wordWrap: { width: Math.min(560, scene.cameras.main.width - 60) }
    });
    panel.add(text);
    const width = text.width + padding * 2;
    const height = text.height + padding * 2 - 4;
    /** @type {any} */ (panel).updateSize(width, height);

    const camera = scene.cameras.main;
    panel.x = (camera.width - width) / 2;
    panel.y = position === 'top' ? camera.height * 0.28 : camera.height - height - 20;
    panel.setDepth(2000);

    if (durationMs !== undefined) {
        scene.tweens.add({
            targets: panel,
            alpha: 0,
            delay: durationMs,
            duration: 400,
            onComplete: () => panel.destroy()
        });
    }
    return panel;
}
