// pageHistory.js
// Makes the browser's back button, and swiping back on a phone, return to the first setup page
// rather than leave the site. There is at most one history entry above the setup page, whichever
// page is open, so going back once always gets there. The address doesn't change.

import { stopAllSound } from './sound.js';

/**
 * @typedef {Object} Page
 * @property {() => void} open
 * @property {() => void} close - Has to put the setup page back
 * @property {boolean} [asksFirst] - Going back asks "Leave this game?" before closing it
 * @property {() => void} [onStay] - The player was asked, and is staying
 * @property {string} [reopenAs] - The page to show instead when the browser goes forward to this one
 */

/** Every page opened so far, by name, for going forward to. @type {Record<string, Page>} */
const pages = {};

/** The name of the open page, or null for the setup page. @type {string|null} */
let shown = null;

/** Whether the browser has been told to go back, but hasn't yet. */
let isGoingBack = false;

/**
 * Start following the browser's history. Call once, before showing any page.
 */
export function setUpPageHistory() {
    window.addEventListener('popstate', () => {
        isGoingBack = false;
        followHistory();
    });
    // Reloading or closing the tab gets the browser's own warning
    window.addEventListener('beforeunload', event => {
        if (shown && pages[shown].asksFirst) event.preventDefault();
    });
    const dialog = leaveDialog();
    // Keys pressed in the dialog aren't for the game behind it
    for (const type of ['keydown', 'keyup']) dialog.addEventListener(type, event => event.stopPropagation());
    dialog.addEventListener('close', () => {
        if (dialog.returnValue === 'leave') {
            closeShown();
            // Asked without going back, so its history entry is still there
            if (historyPage()) goBack();
            return;
        }
        // Going back has already left its history entry, so staying needs another
        if (historyPage() !== shown) window.history.pushState({ page: shown }, '');
        if (shown) pages[shown].onStay?.();
    });
    // Reloading always starts at the setup page, so leave the entry of the page that was open
    if (historyPage()) goBack();
}

/**
 * Open a page from the setup page, or in place of the one that's open.
 * @param {string} name
 * @param {Page} page
 */
export function showPage(name, page) {
    stopAllSound();
    pages[name] = page;
    if (shown) window.history.replaceState({ page: name }, '');
    else window.history.pushState({ page: name }, '');
    shown = name;
    page.open();
}

/**
 * Go back to the setup page without asking, as the page's own button does.
 */
export function closePage() {
    stopAskingFirst();
    goBack();
}

/**
 * Ask whether to leave the open page, if it asks first, as going back from it does.
 */
export function askToLeave() {
    const dialog = leaveDialog();
    if (!shown || !pages[shown].asksFirst || dialog.open) return;
    dialog.returnValue = '';
    dialog.showModal();
}

/**
 * Let the player leave the open page without being asked, once there's nothing to lose.
 */
export function stopAskingFirst() {
    if (shown) pages[shown].asksFirst = false;
}

/** @returns {string|undefined} The page the browser's history is at, or undefined for the setup page */
function historyPage() {
    return window.history.state?.page;
}

/** @returns {HTMLDialogElement} */
function leaveDialog() {
    return /** @type {HTMLDialogElement} */ (document.getElementById('leave-game-dialog'));
}

function goBack() {
    // A second click before the browser has gone back would leave the site
    if (isGoingBack) return;
    isGoingBack = true;
    window.history.back();
}

function closeShown() {
    if (!shown) return;
    stopAllSound();
    const { close } = pages[shown];
    shown = null;
    close();
}

/** Show the page the browser has gone back or forward to. */
function followHistory() {
    const dialog = leaveDialog();
    const name = historyPage();
    if (!name) {
        if (shown && pages[shown].asksFirst) askToLeave();
        else closeShown();
        return;
    }
    if (shown) {
        // Forward again instead of answering
        if (dialog.open) dialog.close('stay');
        return;
    }
    const again = pages[name]?.reopenAs ?? name;
    if (!pages[again]) {
        // Opened before the page was reloaded
        goBack();
        return;
    }
    window.history.replaceState({ page: again }, '');
    shown = again;
    stopAllSound();
    pages[again].open();
}
