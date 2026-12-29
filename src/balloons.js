// balloons.js
// Draws the bonus item balloons: drifting to their new places between rounds, and popping when a
// shot wins one. Where they are and what they do is decided in core/bonusItems.js.

import { BALLOON_COLOUR, drawBonusIcon } from './bonusIcons.js';

/**
 * Bring the balloons on screen up to date for a new round: they drift to their new places, new ones
 * rise into view, lost ones fade out as they go, and any with something new inside change over. They all lean with the new round's wind.
 * @param {Scene} scene
 * @param {import('./core/bonusItems.js').Balloon[]} lost - Where the lost ones drifted to
 */
export function updateBalloonSprites(scene, lost) {
    const DRIFT_MS = 1500;
    /** How far below its place a new balloon starts, in pixels. */
    const RISE = 60;

    scene.balloonSprites ??= new Map();
    const sprites = scene.balloonSprites;
    const angle = windLean(scene.gameState.wind.current);
    const move = (/** @type {any} */ config) => scene.tweens.add({ duration: DRIFT_MS, angle, ease: 'Sine.easeInOut', ...config });

    for (const { id, x } of lost) {
        const sprite = sprites.get(id);
        if (!sprite) continue;
        sprites.delete(id);
        move({ targets: sprite, x, alpha: 0, onComplete: () => sprite.destroy() });
    }
    for (const { id, kind, x, y } of scene.gameState.balloons) {
        const sprite = sprites.get(id);
        if (sprite?.name === kind) {
            move({ targets: sprite, x });
            continue;
        }
        if (sprite) {
            // Something else inside: fade from one to the other on the way
            const changed = createBalloon(scene, kind, sprite.x, y).setAlpha(0).setAngle(sprite.angle);
            sprites.set(id, changed);
            move({ targets: changed, x, alpha: 1 });
            move({ targets: sprite, x, alpha: 0, onComplete: () => sprite.destroy() });
            continue;
        }
        const added = createBalloon(scene, kind, x, y + RISE).setAlpha(0).setAngle(angle);
        sprites.set(id, added);
        move({ targets: added, y, alpha: 1 });
    }
}

/**
 * How far balloons lean in a wind. Rising quickly at first makes light winds, the usual ones, easy
 * to tell apart.
 * @param {number} wind - -100 to 100, positive blowing right
 * @returns {number} Degrees, positive leaning right with the crate trailing to the left
 */
function windLean(wind) {
    const MAX_LEAN = 38;
    return Math.sign(wind) * MAX_LEAN * Math.sqrt(Math.min(1, Math.abs(wind) / 100));
}

/**
 * Take away a balloon that has been won, with a pop.
 * @param {Scene} scene
 * @param {number} id
 * @param {boolean} animate - False to just remove it
 */
export function popBalloon(scene, id, animate) {
    const POP_MS = 350;
    const SPOKES = 9;

    const sprite = scene.balloonSprites?.get(id);
    if (!sprite) return;
    scene.balloonSprites.delete(id);
    const { x, y } = sprite;
    scene.tweens.killTweensOf(sprite);
    sprite.destroy();
    if (!animate) return;

    const burst = scene.add.graphics({ x, y });
    burst.lineStyle(3, 0xffff99, 1);
    burst.fillStyle(BALLOON_COLOUR, 1);
    for (let i = 0; i < SPOKES; i++) {
        const angle = (i / SPOKES) * Math.PI * 2;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        burst.lineBetween(cos * 18, sin * 18, cos * 32, sin * 32);
        // Scraps of balloon between the lines
        const scrap = angle + Math.PI / SPOKES;
        burst.fillCircle(Math.cos(scrap) * 20, Math.sin(scrap) * 20, 3);
    }
    scene.tweens.add({ targets: burst, scale: { from: 0.7, to: 1.7 }, alpha: 0, duration: POP_MS, ease: 'Quad.easeOut', onComplete: () => burst.destroy() });
}

/**
 * Draw a balloon carrying a crate, with its bonus's icon on it. It bobs and sways a little, just
 * for show. It leans about its centre, where shots are checked, so the lean never moves the target.
 * @param {Scene} scene
 * @param {import('./core/bonusItems.js').BonusKind} kind
 * @param {number} x - Centre of the balloon
 * @param {number} y
 * @returns {Phaser.GameObjects.Container}
 */
function createBalloon(scene, kind, x, y) {
    const BOB = 3;
    /** Sway either side of the lean, in degrees. */
    const SWAY = 2;

    const graphics = scene.add.graphics();
    drawBalloon(graphics, kind);

    const swing = { targets: graphics, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 };
    const idle = [
        scene.tweens.add({ ...swing, y: { from: -BOB, to: BOB }, duration: 1600 + Math.random() * 600 }),
        scene.tweens.add({ ...swing, angle: { from: -SWAY, to: SWAY }, duration: 1100 + Math.random() * 500 })
    ];
    graphics.once('destroy', () => idle.forEach(tween => tween.remove()));
    // Behind the aiming line and missiles
    return scene.add.container(x, y, [graphics]).setDepth(-1).setName(kind);
}

/**
 * Draw a balloon carrying a crate, with its bonus's icon on it, centred on the graphics' origin.
 * @param {Phaser.GameObjects.Graphics} graphics
 * @param {import('./core/bonusItems.js').BonusKind} kind
 */
export function drawBalloon(graphics, kind) {
    const OUTLINE = 0xb9ac8b;

    // Strings and crate
    graphics.lineStyle(1, 0xbbbbbb, 1);
    graphics.lineBetween(-5, 20, -6, 30);
    graphics.lineBetween(5, 20, 6, 30);
    graphics.fillStyle(0xa8743a, 1);
    graphics.fillRect(-8, 29, 16, 12);
    graphics.lineStyle(1.5, 0x6b4720, 1);
    graphics.strokeRect(-8, 29, 16, 12);
    graphics.lineBetween(-8, 35, 8, 35);

    // The balloon: the right side as two curves, mirrored for the left
    const point = (/** @type {number} */ px, /** @type {number} */ py) => new Phaser.Math.Vector2(px, py);
    const right = [
        ...new Phaser.Curves.CubicBezier(point(0, -32), point(17, -32), point(26, -20), point(26, -7)).getPoints(12),
        ...new Phaser.Curves.CubicBezier(point(26, -7), point(26, 8), point(11, 16), point(5, 22)).getPoints(12)
    ];
    const outline = [...right, ...right.map(({ x: px, y: py }) => point(-px, py)).reverse()];
    graphics.fillStyle(BALLOON_COLOUR, 1);
    graphics.fillPoints(outline, true);
    graphics.lineStyle(1.5, OUTLINE, 1);
    graphics.strokePoints(outline, true);
    drawBonusIcon(graphics, kind, 0, -7, 1.2);
}
