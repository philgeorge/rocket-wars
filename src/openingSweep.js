// openingSweep.js
// The look around before round 1: the camera sweeps the whole landscape from the end furthest from
// the human back towards them, so they can see every base, with its player's name, and every balloon.
// A key press or tap skips it.

import { resetZoom } from './camera.js';
import { getTeamColorCSS } from './constants.js';
import { isTouchDevice } from './deviceDetection.js';
import { humanBase } from './humanPlayer.js';
import { showBanner } from './ui/banner.js';
import { info } from './logger.js';
import { farZoom, fittedZoom } from './view.js';

/**
 * Sweep the camera across the landscape, ending on the human's base. It moves at the same speed whatever the
 * screen, and only as far as it takes to show everything.
 * @param {Scene} scene
 * @returns {Promise<void>} Resolves when it has finished or been skipped
 */
export async function playOpeningSweep(scene) {
    /** Getting to the far end while zooming out, and going back to the human's base. */
    const START_MS = 1200;
    /** How fast the sweep moves, in world pixels per second. */
    const SWEEP_SPEED = 450;
    /** The least time to take it all in, for a screen that shows most of the world at once. */
    const MIN_SWEEP_MS = 1500;
    const RETURN_MS = 1000;

    const camera = scene.cameras.main;
    const { width: worldWidth, height: worldHeight } = scene.terrain;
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
     * @param {() => {x: number, y: number, zoom: number}} getTarget - Checked as it goes, in case the screen is rotated
     * @param {number} duration
     * @param {string} ease
     * @returns {Promise<void>}
     */
    const move = (getTarget, duration, ease) => new Promise(resolve => {
        if (skipped) return resolve();
        const from = { x: camera.midPoint.x, y: camera.midPoint.y, zoom: camera.zoom };
        const { Linear } = Phaser.Math;
        const finish = () => {
            tween.stop();
            endMove = null;
            resolve();
        };
        const tween = scene.tweens.addCounter({
            from: 0, to: 1, duration, ease,
            onUpdate: () => {
                const to = getTarget();
                const done = tween.getValue() ?? 0;
                camera.setZoom(Linear(from.zoom, to.zoom, done)).centerOn(Linear(from.x, to.x, done), Linear(from.y, to.y, done));
            },
            onComplete: finish
        });
        endMove = finish;
    });

    camera.panEffect.reset();
    // As far as the camera's centre can go each way before it would show past the end of the world
    const halfView = () => Math.min(worldWidth, camera.width / farZoom(camera.height)) / 2;
    const isHomeOnLeft = home.x < worldWidth / 2;
    /** @param {boolean} isLeft */
    const end = isLeft => {
        const zoom = farZoom(camera.height);
        // Clear of a phone's camera
        const { left, right } = scene.safeArea;
        return { x: isLeft ? halfView() - left / zoom : worldWidth - halfView() + right / zoom, y: worldHeight / 2, zoom };
    };
    info('🔭 Sweeping the landscape before round 1');
    await move(() => end(!isHomeOnLeft), START_MS, 'Sine.easeInOut');
    const sweepMs = Math.max(MIN_SWEEP_MS, Math.abs(end(true).x - end(false).x) / SWEEP_SPEED * 1000);
    await move(() => end(isHomeOnLeft), sweepMs, 'Linear');
    await move(() => ({ x: home.x, y: home.y, zoom: fittedZoom(camera.height) }), RETURN_MS, 'Sine.easeInOut');

    scene.input.off('pointerdown', skip);
    scene.input.keyboard?.off('keydown', onKey);
    if (scene.cameraControls) scene.cameraControls.followingProjectile = false;
    resetZoom(camera);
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
        }).setOrigin(0.5, 1).setDepth(1000).setScale(1 / farZoom(scene.cameras.main.height)); // Full size once zoomed out
        // The nearest base to the left is the only one that can be in the way, or a name stacked on it
        for (const other of names) {
            if (Phaser.Geom.Rectangle.Overlaps(text.getBounds(), other.getBounds())) text.y = other.getBounds().top;
        }
        names.push(text);
    }
    return names;
}
