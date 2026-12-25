// gameSetup.js
// Game startup and configuration form handling for Rocket Wars

import { loadGameConfig, saveGameConfig } from './storage.js';
import { loadDebugSetting } from './debugSettings.js';
import { loadLastGame } from './roundHistory.js';
import { isTouchDevice } from './deviceDetection.js';
import { info, error } from './logger.js';
import { GAME_VERSION } from './constants.js';
import { buildGameConfig, MAX_CPUS } from './core/settings.js';

/**
 * Text shown for a difficulty, e.g. "3 (Medium)".
 * @param {number|string} value
 * @returns {string}
 */
function difficultyText(value) {
    /** Words shown beside each game difficulty. */
    const DIFFICULTY_NAMES = { 1: 'Easy', 2: 'Fair', 3: 'Medium', 4: 'Hard', 5: 'Brutal' };

    return `${value} (${DIFFICULTY_NAMES[value] ?? ''})`;
}

/**
 * Initialize the game setup form and return a promise that resolves with game config
 * @returns {Promise<Object>} Promise that resolves with the game configuration when form is submitted
 */
export function initializeGameSetup() {
    return new Promise((resolve) => {
        // Initialize form handlers when DOM is loaded
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => initializeFormHandlers(resolve));
        } else {
            initializeFormHandlers(resolve);
        }
    });
}

/**
 * Initialize form event handlers and slider updates
 * @param {Function} onGameStart - Callback function called with game config when form is submitted
 */
function initializeFormHandlers(onGameStart) {
    const form = document.getElementById('game-config-form');
    const windVariationSlider = /** @type {HTMLInputElement} */ (document.getElementById('wind-variation'));
    const windVariationValue = document.getElementById('wind-variation-value');
    const gravitySlider = /** @type {HTMLInputElement} */ (document.getElementById('gravity'));
    const gravityValue = document.getElementById('gravity-value');
    const roundsSlider = /** @type {HTMLInputElement} */ (document.getElementById('rounds'));
    const roundsValue = document.getElementById('rounds-value');
    const planningTimeSlider = /** @type {HTMLInputElement} */ (document.getElementById('planning-time'));
    const planningTimeValue = document.getElementById('planning-time-value');
    const bonusItemsSlider = /** @type {HTMLInputElement} */ (document.getElementById('bonus-items'));
    const bonusItemsValue = document.getElementById('bonus-items-value');
    const gameVersionInfo = document.getElementById('game-version-info');
    
    if (!form || !windVariationSlider || !windVariationValue || !gravitySlider || !gravityValue || 
        !planningTimeSlider || !planningTimeValue || !roundsSlider || !roundsValue ||
        !bonusItemsSlider || !bonusItemsValue) {
        error('Could not find required form elements');
        return;
    }
    
    // Display game version
    if (gameVersionInfo) {
        gameVersionInfo.textContent = `v${GAME_VERSION}`;
    }
    
    // Load saved configuration and set form values
    const savedConfig = loadGameConfig();
    roundsSlider.value = savedConfig.rounds.toString();
    planningTimeSlider.value = savedConfig.planningTime.toString();
    windVariationSlider.value = savedConfig.windVariation.toString();
    gravitySlider.value = savedConfig.gravity.toString();
    bonusItemsSlider.value = savedConfig.bonusItems.toString();
    
    // Update display values
    roundsValue.textContent = savedConfig.rounds.toString();
    planningTimeValue.textContent = `${savedConfig.planningTime}s`;
    windVariationValue.textContent = `${savedConfig.windVariation}%`;
    gravityValue.textContent = savedConfig.gravity.toString();
    bonusItemsValue.textContent = savedConfig.bonusItems.toString();
    
    // Set up slider event listeners with a helper function
    const setupSliderListener = (slider, valueElement, formatter = (val) => val) => {
        slider.addEventListener('input', (e) => {
            valueElement.textContent = formatter(e.target.value);
        });
    };

    setupSliderListener(roundsSlider, roundsValue);
    setupSliderListener(planningTimeSlider, planningTimeValue, val => `${val}s`);
    setupSliderListener(windVariationSlider, windVariationValue, val => `${val}%`);
    setupSliderListener(gravitySlider, gravityValue);
    setupSliderListener(bonusItemsSlider, bonusItemsValue);
    
    setupGameControlsPage();
    document.getElementById('watch-last-game-button')?.addEventListener('click', () => {
        const replay = loadLastGame();
        if (replay) launchGame({ replay }, onGameStart);
    });
    offerLastGame();

    // Handle form submission
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        
        // Update only this form's values, keeping the saved players settings
        const currentConfig = loadGameConfig();
        const gameConfig = {
            ...currentConfig,
            rounds: parseInt(roundsSlider.value),
            planningTime: parseInt(planningTimeSlider.value),
            windVariation: parseInt(windVariationSlider.value),
            gravity: parseInt(gravitySlider.value),
            bonusItems: parseInt(bonusItemsSlider.value)
        };
        
        info('Starting player setup with settings:', gameConfig);
        saveGameConfig(gameConfig);
        showPlayerNamesForm(gameConfig, onGameStart);
    });
}

/**
 * Set up the Game Controls page, opened from the configuration form
 */
function setupGameControlsPage() {
    const configPage = document.getElementById('config-form-container');
    const controlsPage = document.getElementById('game-controls-container');
    const openButton = document.getElementById('game-controls-button');
    const backButton = document.getElementById('back-from-controls-button');
    if (!configPage || !controlsPage || !openButton || !backButton) {
        error('Could not find the Game Controls page');
        return;
    }

    if (isTouchDevice()) {
        controlsPage.classList.add('touch');
        for (const word of controlsPage.querySelectorAll('.mouse-word')) word.textContent = 'Tap';
    }
    const show = (/** @type {boolean} */ showControls) => {
        configPage.style.display = showControls ? 'none' : 'flex';
        controlsPage.style.display = showControls ? 'flex' : 'none';
        window.scrollTo(0, 0);
    };
    openButton.addEventListener('click', () => show(true));
    backButton.addEventListener('click', () => show(false));
}

/**
 * Hide the configuration form and show the game container
 * @returns {void}
 */
function hideFormShowGame() {
    const formContainer = document.getElementById('config-form-container');
    const playerNamesFormContainer = document.getElementById('player-names-form-container');
    const gameContainer = document.getElementById('game-container');
    
    if (formContainer) {
        formContainer.style.display = 'none';
    }
    
    if (playerNamesFormContainer) {
        playerNamesFormContainer.style.display = 'none';
    }
    
    if (gameContainer) {
        gameContainer.style.display = 'flex';
    }
}

/**
 * Show the configuration form and hide the game container (for returning to menu)
 * @returns {void}
 */
export function showFormHideGame() {
    const formContainer = document.getElementById('config-form-container');
    const playerNamesFormContainer = document.getElementById('player-names-form-container');
    const gameContainer = document.getElementById('game-container');
    
    if (formContainer) {
        formContainer.style.display = 'flex';
    }
    
    if (playerNamesFormContainer) {
        playerNamesFormContainer.style.display = 'none';
    }
    
    if (gameContainer) {
        gameContainer.style.display = 'none';
    }
    offerLastGame();
}

/**
 * Show the players form: the human's name, how many CPU opponents and the game difficulty
 * @param {import('./core/settings.js').GameSettings} settings - Settings from the configuration form
 * @param {Function} onGameStart - Called with the game configuration when the game starts
 */
function showPlayerNamesForm(settings, onGameStart) {
    const configFormContainer = document.getElementById('config-form-container');
    const playerNamesFormContainer = document.getElementById('player-names-form-container');
    const playerNamesForm = document.getElementById('player-names-form');
    const nameInput = /** @type {HTMLInputElement} */ (document.getElementById('player-name'));
    const numCpusSlider = /** @type {HTMLInputElement} */ (document.getElementById('num-cpus'));
    const numCpusValue = document.getElementById('num-cpus-value');
    const difficultySlider = /** @type {HTMLInputElement} */ (document.getElementById('difficulty'));
    const difficultyValue = document.getElementById('difficulty-value');

    if (!configFormContainer || !playerNamesFormContainer || !playerNamesForm || !nameInput || !numCpusSlider || !numCpusValue || !difficultySlider || !difficultyValue) {
        error('Could not find required players form elements');
        return;
    }

    configFormContainer.style.display = 'none';
    playerNamesFormContainer.style.display = 'flex';

    nameInput.value = settings.playerName;
    numCpusSlider.max = MAX_CPUS.toString();
    numCpusSlider.value = settings.numCpus.toString();
    numCpusValue.textContent = numCpusSlider.value;
    difficultySlider.value = settings.difficulty.toString();
    difficultyValue.textContent = difficultyText(settings.difficulty);

    // Handlers are assigned as properties (not addEventListener) because this form is shown again
    // on every restart: assigning replaces the previous handler, which would otherwise still fire
    // first with the old game's settings.
    numCpusSlider.oninput = () => {
        numCpusValue.textContent = numCpusSlider.value;
    };
    difficultySlider.oninput = () => {
        difficultyValue.textContent = difficultyText(difficultySlider.value);
    };

    const backButton = document.getElementById('back-to-config-button');
    if (backButton) {
        backButton.onclick = () => {
            configFormContainer.style.display = 'flex';
            playerNamesFormContainer.style.display = 'none';
        };
    }

    playerNamesForm.onsubmit = (e) => {
        e.preventDefault();

        const finalSettings = {
            ...settings,
            playerName: nameInput.value.trim(),
            numCpus: parseInt(numCpusSlider.value),
            difficulty: parseInt(difficultySlider.value)
        };
        saveGameConfig(finalSettings);

        // Choose this game's CPU players
        const gameConfig = buildGameConfig(finalSettings, Math.random, error);
        info('Game config with players:', gameConfig);

        launchGame(gameConfig, onGameStart);
    };
}

/**
 * Show the game and start it.
 * @param {Object} config - The game's settings, or { replay } with the last game's rounds to watch
 * @param {Function} onGameStart
 */
function launchGame(config, onGameStart) {
    hideFormShowGame();
    // The first time the page starts a game
    onGameStart(config);
    // Any later time
    try {
        window.dispatchEvent(new window.CustomEvent('rocketwars:start-game', { detail: config }));
    } catch {}
}

/**
 * In test mode, show the button to watch the last game's rounds, if there are any.
 */
function offerLastGame() {
    const button = document.getElementById('watch-last-game-button');
    if (button) button.hidden = loadDebugSetting('test', false) !== true || !loadLastGame();
}
