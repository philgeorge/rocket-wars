// fullScreen.js
// Hides the browser's address bar during a game on a small touch screen, where the game needs the room.
// Browsers only allow it from a tap, and some, such as Safari on an iPhone, not at all: the game then
// plays in the page as usual.

import { isSmallTouchScreen } from './deviceDetection.js';
import { info } from './logger.js';

/** Whether the game should be in full screen, to tell the player leaving it from the game doing so. */
let isWanted = false;

/**
 * Do something when the player leaves full screen, as by swiping back. Call once.
 * @param {() => void} onLeft
 */
export function setUpFullScreen(onLeft) {
    document.addEventListener('fullscreenchange', () => {
        if (document.fullscreenElement || !isWanted) return;
        isWanted = false;
        info('📱 The player left full screen');
        // Switching to another app isn't going back
        if (!document.hidden) onLeft();
    });
}

/**
 * Go full screen, if this is a small touch screen and the browser allows it. Call it from a tap.
 */
export async function enterFullScreen() {
    if (!isSmallTouchScreen() || !document.documentElement.requestFullscreen) return;
    isWanted = true;
    try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        // The game was left while it was starting
        if (!isWanted) await document.exitFullscreen();
    } catch (err) {
        isWanted = false;
        info('📱 Full screen is not available:', err);
    }
}

/**
 * Leave full screen, bringing the address bar back.
 */
export function leaveFullScreen() {
    isWanted = false;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
