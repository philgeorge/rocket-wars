// logger.js
// Central logging helper for Rocket Wars
// Thin wrapper over console to prepare for future filtering / formatting.

import { loadDebugSetting } from './debugSettings.js';

// Cache console methods early to avoid later clobbering
const __console = typeof console !== 'undefined' ? console : /** @type {any} */ ({});
const __log = (...a) => { try { __console.log?.(...a); } catch { /* noop */ } };
const __warn = (...a) => { try { __console.warn?.(...a); } catch { /* noop */ } };
const __error = (...a) => { try { __console.error?.(...a); } catch { /* noop */ } };

// Numeric log levels (lower = more severe)
export const LOG_LEVEL_ERROR = 1;
export const LOG_LEVEL_WARNING = 2;
export const LOG_LEVEL_INFO = 3;
export const LOG_LEVEL_TRACE = 4;

/**
 * Resolve a stored log level (string/number) to numeric level via mapping.
 * Kept local to logger now.
 * @param {any} raw
 * @param {Record<string,number>} map
 * @param {number} fallback
 * @returns {number}
 */
function resolveNumericLevel(raw, map, fallback) {
    if (typeof raw === 'number') return raw;
    if (typeof raw === 'string') {
        const lower = raw.toLowerCase();
        if (map[lower] !== undefined) return map[lower];
        const parsed = parseInt(lower, 10);
        if (!isNaN(parsed)) return parsed;
    }
    return fallback;
}

// Current minimum level to output (can be changed at runtime)
// Default changed from TRACE (verbose) to WARNING to reduce console noise by default.
let currentLevel = LOG_LEVEL_WARNING; // default: warnings & errors only

function normalizeLevel(lvl) {
    if (typeof lvl !== 'number' || !isFinite(lvl)) return LOG_LEVEL_TRACE;
    if (lvl < LOG_LEVEL_ERROR || lvl > LOG_LEVEL_TRACE) return LOG_LEVEL_TRACE;
    return lvl;
}

/**
 * Set global minimum log output level.
 * @param {number} level One of LOG_LEVEL_*
 */
export function setLogLevel(level) {
    currentLevel = normalizeLevel(level);
    // Print using cached native console to guarantee visibility
    __log(`Log level set to: ${currentLevel}`);
}

/**
 * Get current minimum log output level.
 * @returns {number}
 */
export function getLogLevel() {
    return currentLevel;
}

/**
 * Core log function using numeric levels.
 * @param {number} level One of LOG_LEVEL_*
 * @param {...any} args Values to log
 */
export function log(level, ...args) {
    currentLevel = normalizeLevel(currentLevel);
    if (level > currentLevel) return; // filtered out
    switch (level) {
        case LOG_LEVEL_TRACE:
            __log(...args);
            break;
        case LOG_LEVEL_INFO:
            __log(...args);
            break;
        case LOG_LEVEL_WARNING:
            __warn(...args);
            break;
        case LOG_LEVEL_ERROR:
            __error(...args);
            break;
        default:
            __log(...args);
    }
}

// Convenience helpers
export const trace = (...a) => log(LOG_LEVEL_TRACE, ...a);
export const info = (...a) => log(LOG_LEVEL_INFO, ...a);
export const warn = (...a) => log(LOG_LEVEL_WARNING, ...a);
export const error = (...a) => log(LOG_LEVEL_ERROR, ...a);

// Initialize log level synchronously via debugSettings.
// If nothing stored, fall back to 'warning'. Users can override via localStorage.setItem('debug.logLevel', 'trace') etc.
const __rawLogLevel = loadDebugSetting('logLevel', 'warning');
const __levelMapping = {
    error: LOG_LEVEL_ERROR,
    warning: LOG_LEVEL_WARNING,
    warn: LOG_LEVEL_WARNING,
    info: LOG_LEVEL_INFO,
    trace: LOG_LEVEL_TRACE,
    debug: LOG_LEVEL_TRACE
};
const __resolvedLevel = resolveNumericLevel(__rawLogLevel, __levelMapping, LOG_LEVEL_INFO);
if (__resolvedLevel >= LOG_LEVEL_ERROR && __resolvedLevel <= LOG_LEVEL_TRACE) {
    setLogLevel(__resolvedLevel);
}
