// openingSweep.js
// The look around before round 1: the camera sweeps the whole landscape from the end furthest from
// the human back towards them, so they can see every base, with its player's name, and every balloon.
// A key press or tap skips it.

import { getTeamColorCSS } from './constants.js';
import { isTouchDevice } from './deviceDetection.js';
import { humanBase } from './humanPlayer.js';
import { REPLAY_ZOOM } from './resolutionPlayback.js';
import { showBanner } from './ui/banner.js';
import { info } from './logger.js';

/**
 * Sweep the camera across the landscape, ending on the human's base.
 * @param {Scene} scene
 * @returns {Promise<void>} Resolves when it has finished or been skipped
 */
export async function playOpeningSweep(scene) {
    /** Getting to the far end while zooming out, the sweep itself, and going back to the human's base. */
    const START_MS = 1200;
    const SWEEP_MS = 5000;
    const RETURN_MS = 1000;

    const camera = scene.cameras.main;
    const { width: worldWidth, height: worldHeight } = camera.getBounds();
    const home = humanBase(scene) ?? { x: worldWidth / 2, y: worldHeight / 2 };
    const names = addNames(scene);
    // The panels would hide the highest balloons, and the names show who is who. The sound button goes with them
    const panels = [scene.ui.environmentPanel, scene.ui.playerStatsPanel, scene.ui.soundButton];
    for (const panel of panels) panel?.setVisible(false);
    const hint = showBanner(scene.ui, isTouchDevice() ? 'Tap to skip' : 'Click or press any key to skip', 'bottom');

    let skipped = false;
    /** @type {(() => void)|null} Ends the camera move in progress */
    let endMove = null;
    const skip = () => {
        skipped = true;
        endMove?.();
    };
    const onKey = (/** @type {KeyboardEvent} */ event) => {
        if (!event.repeat) skip();
    };
    scene.input.on('pointerdown', skip);
    scene.input.keyboard?.on('keydown', onKey);
    if (scene.cameraControls) scene.cameraControls.followingProjectile = true;

    /**
     * Move the camera's centre and zoom.
     * @param {{x: number, y: number, zoom: number}} to
     * @param {number} duration
     * @param {string} ease
     * @returns {Promise<void>}
     */
    const move = (to, duration, ease) => new Promise(resolve => {
        if (skipped) return resolve();
        const view = { x: camera.midPoint.x, y: camera.midPoint.y, zoom: camera.zoom };
        const finish = () => {
            tween.stop();
            endMove = null;
            resolve();
        };
        const tween = scene.tweens.add({
            targets: view, ...to, duration, ease,
            onUpdate: () => camera.setZoom(view.zoom).centerOn(view.x, view.y),
            onComplete: finish
        });
        endMove = finish;
    });

    camera.panEffect.reset();
    // As far as the camera's centre can go each way before it would show past the end of the world
    const halfView = Math.min(worldWidth, camera.width / REPLAY_ZOOM) / 2;
    const ends = [halfView, worldWidth - halfView];
    if (home.x < worldWidth / 2) ends.reverse();
    const middle = { y: worldHeight / 2, zoom: REPLAY_ZOOM };
    info('🔭 Sweeping the landscape before round 1');
    await move({ x: ends[0], ...middle }, START_MS, 'Sine.easeInOut');
    await move({ x: ends[1], ...middle }, SWEEP_MS, 'Linear');
    await move({ x: home.x, y: home.y, zoom: 1 }, RETURN_MS, 'Sine.easeInOut');

    scene.input.off('pointerdown', skip);
    scene.input.keyboard?.off('keydown', onKey);
    if (scene.cameraControls) scene.cameraControls.followingProjectile = false;
    camera.setZoom(1);
    if (skipped) camera.centerOn(home.x, home.y);
    hint.destroy();
    for (const panel of panels) panel?.setVisible(true);
    scene.tweens.add({ targets: names, alpha: 0, duration: 800, onComplete: () => names.forEach(name => name.destroy()) });
}

/**
 * Show each player's name over their base, in their colour. Names that would overlap go above each other.
 * @param {Scene} scene
 * @returns {Phaser.GameObjects.Text[]}
 */
function addNames(scene) {
    /** Space from the base's centre up to its name, in pixels. */
    const ABOVE_BASE = 40;

    /** @type {Phaser.GameObjects.Text[]} */
    const names = [];
    for (const base of [...scene.bases].sort((a, b) => a.x - b.x)) {
        const name = scene.gameState.players[base.team]?.name ?? base.team;
        const text = scene.add.text(base.x, base.y - ABOVE_BASE, name, {
            fontSize: '1.1rem', fontStyle: 'bold', color: getTeamColorCSS(base.team), stroke: '#000000', strokeThickness: 4
        }).setOrigin(0.5, 1).setDepth(1000).setScale(1 / REPLAY_ZOOM); // Full size once zoomed out
        // The nearest base to the left is the only one that can be in the way, or a name stacked on it
        for (const other of names) {
            if (Phaser.Geom.Rectangle.Overlaps(text.getBounds(), other.getBounds())) text.y = other.getBounds().top;
        }
        names.push(text);
    }
    return names;
}
