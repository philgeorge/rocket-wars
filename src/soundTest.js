// soundTest.js
// The Sound Test page, opened from the setup page in test mode, for hearing every sound without having
// to play a game. The sounds are the game's own, so any added to soundEffects.js are listed too.

import { clockSound } from './clockSounds.js';
import { error } from './logger.js';
import { closePage, showPage } from './pageHistory.js';
import { playFlight, playSound, stopAllSound } from './sound.js';
import { distantVolume, SOUND_EFFECTS } from './soundEffects.js';

/** Whole shots, to hear the whistle. The climbing ones hit something that high before they start to fall. */
const SHOTS = {
    'High lob': { degrees: 76, power: 0.62 },
    'Normal shot': { degrees: 48, power: 0.5 },
    'Flat shot': { degrees: 16, power: 0.62 },
    'Climbing shot': { degrees: 15, power: 1, climb: 240 },
    'Low climbing shot': { degrees: 10, power: 0.75, climb: 80 }
};

/** Sounds as the game changes or combines them. @type {Record<string, () => void>} */
const IN_USE = {
    'Heavy launch': () => playSound('launch', { isHeavy: true }),
    'Heavy hit': () => playSound('hit', { isHeavy: true }),
    'Distant hit': () => playSound('hit', { volume: distantVolume(2000) }),
    'Three explosions': () => [0, 0.08, 0.16].forEach(delay => playSound('ground', { delay })),
    'Clock running low': playClock,
    'Adding points': () => {
        const POINTS = 24;
        for (let i = 1; i <= POINTS; i++) playSound('count', { delay: i * 0.1, pitch: 2 ** (i / POINTS - 1) });
    }
};

/** The last seconds of planning, as they sound if time runs out. */
function playClock() {
    const SECONDS = 12.5;
    const STEP = 0.05;
    for (let i = 1; i <= SECONDS / STEP; i++) {
        const name = clockSound(SECONDS - (i - 1) * STEP, SECONDS - i * STEP);
        if (name) playSound(name, { delay: i * STEP });
    }
    playSound('timeUp', { delay: SECONDS });
}

/**
 * Set up the page and the button that opens it.
 */
export function setUpSoundTest() {
    const setupPage = document.getElementById('config-form-container');
    const container = document.getElementById('sound-test-container');
    const openButton = document.getElementById('sound-test-button');
    const backButton = document.getElementById('back-from-sound-test-button');
    if (!setupPage || !container || !openButton || !backButton) {
        error('Could not find the Sound Test page');
        return;
    }

    addButtons('sound-test-shots', Object.entries(SHOTS).map(([label, shot]) => [label, () => playFlight(shot)]));
    addButtons('sound-test-sounds', soundNames().map(name => [labelFor(name), () => playSound(name)]));
    addButtons('sound-test-in-use', Object.entries(IN_USE));

    const open = () => {
        setupPage.style.display = 'none';
        container.style.display = 'flex';
        container.scrollIntoView();
        backButton.focus({ preventScroll: true });
    };
    const close = () => {
        container.style.display = 'none';
        setupPage.style.display = 'flex';
        openButton.focus({ preventScroll: true });
    };
    openButton.addEventListener('click', () => showPage('soundTest', { open, close }));
    backButton.addEventListener('click', closePage);
    container.addEventListener('keydown', event => {
        if (event.key === 'Escape') closePage();
    });
}

/** @returns {import('./soundEffects.js').SoundName[]} */
function soundNames() {
    return /** @type {import('./soundEffects.js').SoundName[]} */ (Object.keys(SOUND_EFFECTS));
}

/**
 * A sound's name in words, e.g. "Teleport armed".
 * @param {string} name
 * @returns {string}
 */
function labelFor(name) {
    const words = name.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`);
    return words[0].toUpperCase() + words.slice(1);
}

/**
 * Add buttons that each play something, in place of whatever is already playing.
 * @param {string} id - Of the element to put them in
 * @param {[label: string, play: () => void][]} choices
 */
function addButtons(id, choices) {
    document.getElementById(id)?.append(...choices.map(([label, play]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'secondary-button';
        button.textContent = label;
        button.addEventListener('click', () => {
            stopAllSound();
            play();
        });
        return button;
    }));
}
