// howToPlay.js
// The How to Play pages, opened from the first setup page: the game, its bonuses and its controls,
// on three tabs. The text is in index.html, apart from what helpText.js gives.

import { isTouchMainInput } from './deviceDetection.js';
import { balloonPicture, drawPicture, HELP_PICTURES } from './helpPictures.js';
import { BONUS_HELP, HELP_NUMBERS } from './helpText.js';
import { error } from './logger.js';
import { closePage, showPage } from './pageHistory.js';

/**
 * Set up the pages and the button that opens them.
 */
export function setUpHowToPlay() {
    const setupPage = document.getElementById('config-form-container');
    const container = document.getElementById('how-to-play-container');
    const openButton = document.getElementById('how-to-play-button');
    const backButton = document.getElementById('back-from-how-to-play-button');
    if (!setupPage || !container || !openButton || !backButton) {
        error('Could not find the How to Play pages');
        return;
    }

    const isTouch = isTouchMainInput();
    container.classList.toggle('touch', isTouch);
    if (isTouch) {
        for (const word of container.querySelectorAll('.mouse-word')) word.textContent = 'Tap';
    }
    for (const element of /** @type {NodeListOf<HTMLElement>} */ (container.querySelectorAll('[data-number]'))) {
        element.textContent = `${HELP_NUMBERS[element.dataset.number ?? '']}`;
    }
    const pictures = [...addBonuses(), ...findPictures(container)];
    const tabs = /** @type {HTMLElement[]} */ ([...container.querySelectorAll('[role="tab"]')]);
    const player = createPicturePlayer(pictures, isTouch);

    /** @param {HTMLElement} chosen */
    const choose = chosen => {
        for (const tab of tabs) {
            const isChosen = tab === chosen;
            tab.setAttribute('aria-selected', `${isChosen}`);
            // Tab moves on from the chosen tab to the page, and the arrow keys between tabs
            tab.tabIndex = isChosen ? 0 : -1;
            const page = document.getElementById(tab.getAttribute('aria-controls') ?? '');
            if (page) page.hidden = !isChosen;
        }
        container.scrollIntoView();
        player.restart();
    };
    const open = () => {
        setupPage.style.display = 'none';
        container.style.display = 'flex';
        choose(tabs[0]);
        tabs[0].focus({ preventScroll: true });
    };
    const close = () => {
        container.style.display = 'none';
        setupPage.style.display = 'flex';
        player.stop();
        setupPage.scrollIntoView();
        openButton.focus({ preventScroll: true });
    };

    openButton.addEventListener('click', () => showPage('help', { open, close }));
    backButton.addEventListener('click', closePage);
    for (const tab of tabs) tab.addEventListener('click', () => choose(tab));
    container.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            closePage();
            return;
        }
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        const from = tabs.indexOf(/** @type {HTMLElement} */ (document.activeElement));
        if (!step || from === -1) return;
        event.preventDefault();
        const next = tabs[(from + step + tabs.length) % tabs.length];
        choose(next);
        next.focus({ preventScroll: true });
    });
}

/** @typedef {{ canvas: HTMLCanvasElement, picture: import('./helpPictures.js').HelpPicture }} PlacedPicture */

/**
 * List every bonus on its page.
 * @returns {PlacedPicture[]} Their balloons
 */
function addBonuses() {
    const list = document.getElementById('bonus-list');
    return BONUS_HELP.map(({ kind, name, text }) => {
        const canvas = document.createElement('canvas');
        // The name beside it says the same
        canvas.setAttribute('aria-hidden', 'true');
        const words = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = name;
        words.append(title, text);
        const item = document.createElement('li');
        item.append(canvas, words);
        list?.append(item);
        return { canvas, picture: balloonPicture(kind) };
    });
}

/**
 * The pictures placed in the text.
 * @param {HTMLElement} container
 * @returns {PlacedPicture[]}
 */
function findPictures(container) {
    const canvases = /** @type {NodeListOf<HTMLCanvasElement>} */ (container.querySelectorAll('canvas[data-picture]'));
    return [...canvases].map(canvas => {
        const picture = HELP_PICTURES[canvas.dataset.picture ?? ''];
        canvas.style.aspectRatio = `${picture.width} / ${picture.height}`;
        return { canvas, picture };
    });
}

/**
 * Draws the pictures on the page being shown, and keeps the moving ones moving unless the device
 * asks for less motion.
 * @param {PlacedPicture[]} pictures
 * @param {boolean} isTouch
 * @returns {{ restart: () => void, stop: () => void }}
 */
function createPicturePlayer(pictures, isTouch) {
    const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let startedAt = 0;
    let isShowing = false;

    const onShow = () => pictures.filter(({ canvas }) => canvas.clientWidth > 0);
    const drawAll = () => {
        const seconds = lessMotion.matches ? null : (performance.now() - startedAt) / 1000;
        for (const { canvas, picture } of onShow()) drawPicture(canvas, picture, seconds, isTouch);
    };
    const play = () => {
        const seconds = (performance.now() - startedAt) / 1000;
        for (const { canvas, picture } of onShow()) {
            if (picture.moves) drawPicture(canvas, picture, seconds, isTouch);
        }
        frame = requestAnimationFrame(play);
    };
    const stop = () => {
        isShowing = false;
        cancelAnimationFrame(frame);
    };
    const restart = () => {
        stop();
        isShowing = true;
        startedAt = performance.now();
        drawAll();
        if (!lessMotion.matches && onShow().some(({ picture }) => picture.moves)) frame = requestAnimationFrame(play);
    };
    lessMotion.addEventListener('change', () => { if (isShowing) restart(); });
    window.addEventListener('resize', () => { if (isShowing) drawAll(); });
    return { restart, stop };
}
