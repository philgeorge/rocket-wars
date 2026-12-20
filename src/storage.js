// storage.js
// Browser localStorage utilities for Rocket Wars. The settings rules (defaults, reading older
// saved settings) are in core/settings.js.

import { info, warn, trace } from './logger.js';
import { DEFAULT_SETTINGS, normaliseSettings } from './core/settings.js';

const STORAGE_KEY = 'gameConfig';

/**
 * Load the saved game settings, or the defaults if there are none.
 * @returns {import('./core/settings.js').GameSettings}
 */
export function loadGameConfig() {
    try {
        if (typeof localStorage === 'undefined') {
            warn('localStorage not available - returning defaults');
            return { ...DEFAULT_SETTINGS };
        }
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            const settings = normaliseSettings(JSON.parse(saved));
            info('Loaded saved game settings:', settings);
            return settings;
        }
    } catch (error) {
        warn('Failed to load saved game settings:', error);
    }
    info('Using default game settings');
    return { ...DEFAULT_SETTINGS };
}

/**
 * Save the game settings (only the settings, not a game's chosen CPU players).
 * @param {Partial<import('./core/settings.js').GameSettings>} settings
 */
export function saveGameConfig(settings) {
    try {
        if (typeof localStorage === 'undefined') return;
        const toSave = normaliseSettings(settings);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
        trace('Saved game settings to localStorage:', toSave);
    } catch (error) {
        warn('Failed to save game settings:', error);
    }
}
