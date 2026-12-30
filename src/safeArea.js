// safeArea.js
// The edges of the screen that a phone's camera, rounded corners or gesture bar can cover. The landscape
// is drawn behind them, right to the edges, and the panels keep out of them. The browser gives their sizes
// to the page's CSS, as env(safe-area-inset-...), and style.css passes them on.

/**
 * How much of each edge to keep clear, in pixels.
 * @typedef {{ left: number, right: number, top: number, bottom: number }} SafeArea
 */

/**
 * The edges to keep clear now. They change when the screen is rotated.
 * @returns {SafeArea}
 */
export function readSafeArea() {
    const style = window.getComputedStyle(document.documentElement);
    const read = (/** @type {string} */ side) => parseFloat(style.getPropertyValue(`--safe-${side}`)) || 0;
    return { left: read('left'), right: read('right'), top: read('top'), bottom: read('bottom') };
}
