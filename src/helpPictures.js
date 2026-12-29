// helpPictures.js
// The pictures on the How to Play pages. Bases, balloons and missiles are drawn by the game's own
// code, so they always match it. The scenes around them are drawn here.

import { powerColour } from './aiming.js';
import { drawBalloon } from './balloons.js';
import { drawBarrel, drawBase } from './base.js';
import { canvasGraphics, cssColour } from './canvasGraphics.js';
import { getTeamColorHex } from './constants.js';
import { aimToPoint, elevationDegrees } from './core/aim.js';
import { BONUS_POINTS } from './core/bonusItems.js';
import { GUN_BARREL_LENGTH, GUN_PIVOT_OFFSET_Y } from './core/players.js';
import { GROUND_COLOUR } from './landscape.js';
import { drawMissile } from './projectile.js';
import { SKY_COLOURS } from './sky.js';
import { FIRE_COLORS, QUIET_COLORS } from './ui/actionPanel.js';

/** @typedef {{ x: number, y: number }} Point */

/**
 * A picture, drawn in its own units and scaled to fit the page.
 * @typedef {Object} HelpPicture
 * @property {number} width
 * @property {number} height
 * @property {boolean} moves
 * @property {(ctx: CanvasRenderingContext2D, seconds: number|null, isTouch: boolean) => void} draw - Seconds since
 *   it was opened, or null for a still picture
 */

const GOOD = '#77ff77';
const RAD = Math.PI / 180;

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} words
 * @param {number} x - Centre
 * @param {number} y - Bottom of the letters
 * @param {number} size
 * @param {string} [colour]
 */
function write(ctx, words, x, y, size, colour = '#ffffff') {
    ctx.font = `bold ${size}px "Courier New", Courier, monospace`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.strokeText(words, x, y);
    ctx.fillStyle = colour;
    ctx.fillText(words, x, y);
}

/**
 * Draw something with its centre at a point.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {(graphics: Phaser.GameObjects.Graphics) => void} draw
 * @param {{ scale?: number, alpha?: number }} [options]
 */
function drawAt(ctx, x, y, draw, { scale = 1, alpha = 1 } = {}) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    draw(canvasGraphics(ctx));
    ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Point} at - Its centre
 * @param {string} team
 * @param {number} health
 * @param {number} gunAngle - In radians
 * @param {number} [alpha]
 */
function drawWholeBase(ctx, at, team, health, gunAngle, alpha = 1) {
    drawAt(ctx, at.x, at.y, graphics => {
        drawBase({ hull: graphics, gunMount: graphics, cracks: graphics }, team, health);
        ctx.translate(0, -GUN_PIVOT_OFFSET_Y);
        ctx.rotate(gunAngle);
        drawBarrel(graphics);
    }, { alpha });
}

/**
 * Sky, with ground up to a line of points.
 * @param {CanvasRenderingContext2D} ctx
 * @param {HelpPicture} picture
 * @param {Array<[number, number]>} surface
 */
function drawBackground(ctx, { width, height }, surface) {
    ctx.fillStyle = cssColour(SKY_COLOURS.planning);
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = cssColour(GROUND_COLOUR);
    ctx.beginPath();
    for (const [x, y] of [[0, height], ...surface, [width, height]]) ctx.lineTo(x, y);
    ctx.fill();
}

/**
 * A point along a curve that starts at one point, bends towards a second and ends at a third.
 * @param {[Point, Point, Point]} curve
 * @param {number} t - 0 to 1
 * @returns {Point}
 */
function along([from, bend, to], t) {
    const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t ** 2];
    return { x: a * from.x + b * bend.x + c * to.x, y: a * from.y + b * bend.y + c * to.y };
}

/**
 * Dots along a curve, like those showing where the last shot went.
 * @param {CanvasRenderingContext2D} ctx
 * @param {[Point, Point, Point]} curve
 * @param {number} [upTo=1] - How far along to stop, 0 to 1
 */
function drawDots(ctx, curve, upTo = 1) {
    const DOTS = 32;
    ctx.fillStyle = cssColour(getTeamColorHex('player1'), 0.7);
    for (let i = 1; i <= DOTS * upTo; i++) {
        const { x, y } = along(curve, i / DOTS);
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
    }
}

/** A shot over a hill that wins a balloon, then hits an opponent. @type {HelpPicture} */
const shot = {
    width: 340,
    height: 170,
    moves: true,
    draw(ctx, seconds) {
        const LOOP = 5.5;
        const LAUNCH = 0.5;
        const FLIGHT = 2.2;
        /** How far along the flight it reaches the balloon. */
        const BALLOON_AT = 0.35;
        const EXPLOSION = 0.5;
        const FLOAT = 1.3;

        const shooter = { x: 45, y: 122 };
        const target = { x: 300, y: 124 };
        const balloon = { x: 138, y: 37 };
        /** @type {[Point, Point, Point]} */
        const path = [{ x: 59.3, y: 96.5 }, { x: 169, y: -61 }, { x: 296, y: 118 }];

        const isStill = seconds === null;
        const time = isStill ? LOOP : seconds % LOOP;
        const flown = Math.max(0, Math.min(1, (time - LAUNCH) / FLIGHT));
        const sinceBalloon = time - LAUNCH - FLIGHT * BALLOON_AT;
        const sinceHit = time - LAUNCH - FLIGHT;

        drawBackground(ctx, shot, [[0, 142], [85, 142], [110, 134], [145, 95], [178, 80], [205, 92], [240, 138], [262, 144], [340, 144]]);
        drawDots(ctx, path, flown);
        drawWholeBase(ctx, shooter, 'player1', 100, -55 * RAD);
        drawWholeBase(ctx, target, 'player2', sinceHit >= 0 ? 78 : 100, -140 * RAD);

        if (isStill || sinceBalloon < 0) drawAt(ctx, balloon.x, balloon.y, graphics => drawBalloon(graphics, 'points'), { scale: 0.8 });
        else if (sinceBalloon < FLOAT) write(ctx, `+${BONUS_POINTS} points`, balloon.x, balloon.y - 6 * sinceBalloon, 14, GOOD);
        if (time >= LAUNCH && sinceHit < 0) {
            const { x, y } = along(path, flown);
            drawAt(ctx, x, y, graphics => drawMissile(/** @type {any} */ (Object.assign(graphics, { teamColor: getTeamColorHex('player1') })), null));
        }
        if (sinceHit < 0) return;
        if (sinceHit < EXPLOSION) {
            const spread = sinceHit / EXPLOSION;
            ctx.fillStyle = cssColour(0xff9933, 0.7 * (1 - spread));
            ctx.beginPath();
            ctx.arc(target.x, target.y - 6, 12 + 26 * spread, 0, Math.PI * 2);
            ctx.fill();
        }
        write(ctx, 'Long shot', 288, 78, 13);
        write(ctx, '+30 points', 288, 94, 14, GOOD);
    }
};

/** One base getting more damaged, until it is out. @type {HelpPicture} */
const health = {
    width: 340,
    height: 80,
    moves: false,
    draw(ctx) {
        drawBackground(ctx, health, [[0, 54], [340, 54]]);
        [100, 60, 25, 0].forEach((left, i) => {
            const at = { x: 43 + i * 85, y: 34 };
            drawWholeBase(ctx, at, 'player1', left, (left > 0 ? -45 : -10) * RAD, left > 0 ? 1 : 0.45);
            write(ctx, left > 0 ? `${left}` : 'Out!', at.x, 72, 14, left > 0 ? '#ffffff' : '#ff8888');
        });
    }
};

/** Dragging the aiming line. @type {HelpPicture} */
const aim = {
    width: 340,
    height: 160,
    moves: true,
    draw(ctx, seconds, isTouch) {
        const REACH = { min: 45, max: 118 };
        const at = { x: 84, y: 115 };
        const pivot = { x: at.x, y: at.y - GUN_PIVOT_OFFSET_Y };
        const t = seconds ?? 0;
        const current = { angle: -(46 + 16 * Math.sin(t * 1.1)) * RAD, power: 0.6 + 0.2 * Math.sin(t * 0.7) };
        const end = aimToPoint(current, REACH);
        const tip = { x: pivot.x + end.x, y: pivot.y + end.y };

        drawBackground(ctx, aim, [[0, 135], [340, 135]]);
        drawDots(ctx, [{ x: 104, y: 92 }, { x: 196, y: -20 }, { x: 306, y: 134 }]);
        drawWholeBase(ctx, at, 'player1', 100, current.angle);
        canvasGraphics(ctx).lineStyle(3, powerColour(current.power), 0.9);
        canvasGraphics(ctx).lineBetween(pivot.x + Math.cos(current.angle) * GUN_BARREL_LENGTH, pivot.y + Math.sin(current.angle) * GUN_BARREL_LENGTH, tip.x, tip.y);
        if (isTouch) drawFinger(ctx, tip);
        else drawMousePointer(ctx, tip);

        write(ctx, `${elevationDegrees(current.angle)}°`, 238, 28, 22);
        write(ctx, `${Math.round(current.power * 100)}%`, 298, 28, 22);
        write(ctx, 'angle', 238, 44, 12, '#bbbbbb');
        write(ctx, 'power', 298, 44, 12, '#bbbbbb');
    }
};

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Point} at
 */
function drawFinger(ctx, { x, y }) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.stroke();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Point} at - Its tip
 */
function drawMousePointer(ctx, { x, y }) {
    ctx.beginPath();
    for (const [px, py] of [[0, 0], [0, 19], [4.5, 15], [7.5, 22], [10.5, 20.5], [7.5, 14], [13.5, 14]]) ctx.lineTo(x + px, y + py);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#000000';
    ctx.stroke();
}

/** The panel at the bottom of the screen, with what its buttons do. @type {HelpPicture} */
const panel = {
    width: 340,
    height: 122,
    moves: false,
    draw(ctx) {
        /**
         * @param {[number, number, number, number]} rect
         * @param {number} radius
         * @param {string} fill
         * @param {string} stroke
         */
        const box = (rect, radius, fill, stroke) => {
            ctx.beginPath();
            ctx.roundRect(...rect, radius);
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = stroke;
            ctx.stroke();
        };
        ctx.fillStyle = cssColour(SKY_COLOURS.planning);
        ctx.fillRect(0, 0, panel.width, panel.height);
        box([20, 36, 300, 50], 7, '#0b0b0b', '#999999');
        box([26, 42, 92, 38], 4, cssColour(QUIET_COLORS.fill), cssColour(QUIET_COLORS.stroke));
        box([222, 42, 92, 38], 4, cssColour(FIRE_COLORS.fill), cssColour(FIRE_COLORS.stroke));
        write(ctx, 'TELEPORT', 72, 65, 14, QUIET_COLORS.text);
        write(ctx, 'FIRE', 268, 68, 21, FIRE_COLORS.text);
        write(ctx, 'ANGLE', 145, 54, 11, '#aaaaaa');
        write(ctx, 'POWER', 195, 54, 11, '#aaaaaa');
        write(ctx, '45°', 145, 74, 17);
        write(ctx, '60%', 195, 74, 17);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(72, 40);
        ctx.lineTo(72, 24);
        ctx.moveTo(268, 82);
        ctx.lineTo(268, 98);
        ctx.stroke();
        write(ctx, 'Move instead of firing', 100, 18, 14);
        write(ctx, 'Lock in your shot', 256, 114, 14);
    }
};

/** By the name in data-picture in index.html. @type {Record<string, HelpPicture>} */
export const HELP_PICTURES = { shot, health, aim, panel };

/**
 * A balloon for the list of bonuses.
 * @param {import('./core/bonusItems.js').BonusKind} kind
 * @returns {HelpPicture}
 */
export function balloonPicture(kind) {
    return { width: 58, height: 78, moves: false, draw: ctx => drawAt(ctx, 29, 34, graphics => drawBalloon(graphics, kind)) };
}

/**
 * Draw a picture on a canvas at the size it is shown, sharp on any screen.
 * @param {HTMLCanvasElement} canvas - Has to be on show
 * @param {HelpPicture} picture
 * @param {number|null} seconds
 * @param {boolean} isTouch
 */
export function drawPicture(canvas, picture, seconds, isTouch) {
    const scale = canvas.clientWidth * window.devicePixelRatio / picture.width;
    if (scale === 0) return;
    // Setting the size also wipes it
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);
    picture.draw(ctx, seconds, isTouch);
}
