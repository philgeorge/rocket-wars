// lastShotPath.js
// The human's last shot (or two), left on screen as a dotted line in their colour while they plan the
// next one, so they can see where it went whatever the camera showed during the playback. It
// stays through rounds they don't fire in, until their base moves (a teleport or a fall).

import { getTeamColorHex } from './constants.js';

/**
 * Draw the paths of shots as dotted lines, replacing any shown before.
 * @param {Scene} scene
 * @param {Array<{playerKey: string, path: Array<{x: number, y: number}>}>} shots - All by one player
 * @param {{x: number, y: number}} turret - The shooter's turret, to tell later if it has moved
 */
export function showLastShotPaths(scene, shots, turret) {
    /** How faded the dots are. */
    const DOT_ALPHA = 0.6;

    clearLastShotPath(scene);
    const graphics = scene.add.graphics();
    graphics.fillStyle(getTeamColorHex(shots[0].playerKey), DOT_ALPHA);
    for (const { path } of shots) drawDots(graphics, path);
    scene.lastShotPath = graphics;
    scene.lastShotFrom = { x: turret.x, y: turret.y };
}

/**
 * Draw a dotted line along a path.
 * @param {Phaser.GameObjects.Graphics} graphics
 * @param {Array<{x: number, y: number}>} path
 */
function drawDots(graphics, path) {
    /** Distance between dots along the path, in pixels. */
    const DOT_SPACING = 10;
    /** Dot radius, in pixels. */
    const DOT_RADIUS = 1.5;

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
 * Remove the last shot's path if the turret it was fired from has gone or moved, since it no
 * longer shows where a shot from there would go.
 * @param {Scene} scene
 * @param {{x: number, y: number}|null} turret - The shooter's turret, if it is still there
 */
export function clearLastShotPathIfMoved(scene, turret) {
    const from = scene.lastShotFrom;
    if (!turret || !from || Math.hypot(turret.x - from.x, turret.y - from.y) > 1) clearLastShotPath(scene);
}

/**
 * Remove the last shot's path, if one is shown.
 * @param {Scene} scene
 */
export function clearLastShotPath(scene) {
    scene.lastShotPath?.destroy();
    scene.lastShotPath = null;
    scene.lastShotFrom = null;
}
