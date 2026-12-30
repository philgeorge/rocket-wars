// lastShotPath.js
// The human's last shot (or two), left on screen as a dotted line in their colour while they plan the
// next one, so they can see where it went whatever the camera showed during the playback. It
// stays through rounds they don't fire in, until their base moves (a teleport or a fall).

import { getTeamColorHex } from './constants.js';
import { fittedZoom } from './view.js';

/**
 * Draw the paths of shots as dotted lines, replacing any shown before.
 * @param {Scene} scene
 * @param {Array<{playerKey: string, path: Array<{x: number, y: number}>}>} shots - All by one player
 * @param {{x: number, y: number}} base - The shooter's base, to tell later if it has moved
 */
export function showLastShotPaths(scene, shots, base) {
    /** How faded the dots are. */
    const DOT_ALPHA = 0.6;

    clearLastShotPath(scene);
    const graphics = scene.add.graphics();
    graphics.fillStyle(getTeamColorHex(shots[0].playerKey), DOT_ALPHA);
    for (const { path } of shots) drawDots(graphics, path, fittedZoom(scene.cameras.main.height));
    scene.lastShotPath = graphics;
    scene.lastShots = shots;
    scene.lastShotFrom = { x: base.x, y: base.y };
}

/**
 * Draw the path shown again, to suit a new zoom.
 * @param {Scene} scene
 */
export function redrawLastShotPath(scene) {
    if (scene.lastShotPath) showLastShotPaths(scene, scene.lastShots, scene.lastShotFrom);
}

/**
 * Draw a dotted line along a path.
 * @param {Phaser.GameObjects.Graphics} graphics
 * @param {Array<{x: number, y: number}>} path
 * @param {number} zoom - The camera's, so that the dots look the same at any zoom
 */
function drawDots(graphics, path, zoom) {
    /** Distance between dots along the path: 10 pixels on screen. */
    const DOT_SPACING = 10 / zoom;
    /** Dot radius: 1.5 pixels on screen. */
    const DOT_RADIUS = 1.5 / zoom;

    // A dot every DOT_SPACING pixels along the path, however far apart its points are
    let untilNextDot = 0;
    for (let i = 1; i < path.length; i++) {
        const from = path[i - 1];
        const to = path[i];
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        let along = untilNextDot;
        while (along <= length) {
            const t = length > 0 ? along / length : 0;
            graphics.fillCircle(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, DOT_RADIUS);
            along += DOT_SPACING;
        }
        untilNextDot = along - length;
    }
}

/**
 * Remove the last shot's path if the base it was fired from has gone or moved, since it no
 * longer shows where a shot from there would go.
 * @param {Scene} scene
 * @param {{x: number, y: number}|null} base - The shooter's base, if it is still there
 */
export function clearLastShotPathIfMoved(scene, base) {
    const from = scene.lastShotFrom;
    if (!base || !from || Math.hypot(base.x - from.x, base.y - from.y) > 1) clearLastShotPath(scene);
}

/**
 * Remove the last shot's path, if one is shown.
 * @param {Scene} scene
 */
export function clearLastShotPath(scene) {
    scene.lastShotPath?.destroy();
    scene.lastShotPath = null;
    scene.lastShotFrom = null;
    scene.lastShots = null;
}
