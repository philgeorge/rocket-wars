// canvasGraphics.js
// Draws on an ordinary canvas with the same methods as Phaser's Graphics, so the game's drawing
// code can also draw on web pages, where no game is running. Only has the methods that code uses.

/**
 * @param {number} colour - Such as 0xff0000
 * @param {number} [alpha=1]
 * @returns {string} For a canvas
 */
export function cssColour(colour, alpha = 1) {
    return `rgba(${colour >> 16 & 255}, ${colour >> 8 & 255}, ${colour & 255}, ${alpha})`;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @returns {Phaser.GameObjects.Graphics} With only some of its methods
 */
export function canvasGraphics(ctx) {
    /**
     * @param {Array<{x: number, y: number}>} points
     * @param {boolean} [close]
     */
    const trace = (points, close) => {
        ctx.beginPath();
        for (const { x, y } of points) ctx.lineTo(x, y);
        if (close) ctx.closePath();
    };
    const circle = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ radius) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
    };
    const graphics = {
        // Whole pictures are wiped before they are drawn again, so nothing is cleared separately
        clear: () => {},
        fillStyle: (/** @type {number} */ colour, /** @type {number} */ alpha) => { ctx.fillStyle = cssColour(colour, alpha); },
        lineStyle: (/** @type {number} */ width, /** @type {number} */ colour, /** @type {number} */ alpha) => {
            ctx.lineWidth = width;
            ctx.strokeStyle = cssColour(colour, alpha);
        },
        fillPoints: (/** @type {Array<{x: number, y: number}>} */ points) => { trace(points, true); ctx.fill(); },
        strokePoints: (/** @type {Array<{x: number, y: number}>} */ points, /** @type {boolean} */ close) => { trace(points, close); ctx.stroke(); },
        fillCircle: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ radius) => { circle(x, y, radius); ctx.fill(); },
        strokeCircle: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ radius) => { circle(x, y, radius); ctx.stroke(); },
        fillRect: (/** @type {[number, number, number, number]} */ ...rect) => ctx.fillRect(...rect),
        strokeRect: (/** @type {[number, number, number, number]} */ ...rect) => ctx.strokeRect(...rect),
        lineBetween: (/** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ x2, /** @type {number} */ y2) => {
            trace([{ x: x1, y: y1 }, { x: x2, y: y2 }]);
            ctx.stroke();
        },
        beginPath: () => ctx.beginPath(),
        arc: (/** @type {[number, number, number, number, number]} */ ...arc) => ctx.arc(...arc),
        strokePath: () => ctx.stroke()
    };
    return /** @type {any} */ (graphics);
}
