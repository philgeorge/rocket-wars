// debugSettings.js
// Settings for testing and debugging, such as logLevel and test. Each can be given in the web
// address, which works on a phone (?test&logLevel=info), or in localStorage to leave it on
// (localStorage.setItem('debug.logLevel', 'info')). The address wins, and is never saved.
// Intentionally has no dependencies to avoid circular imports.

/**
 * Load a single debug setting.
 * Interprets 'true'/'false' as booleans; returns raw string otherwise. In the address, a name with no
 * value is true.
 * @param {string} key
 * @param {any} defaultValue
 * @returns {any}
 */
export function loadDebugSetting(key, defaultValue) {
    try {
        const inAddress = new URLSearchParams(globalThis.location?.search).get(key);
        const value = inAddress ?? globalThis.localStorage?.getItem(`debug.${key}`) ?? null;
        if (value === null) return defaultValue;
        if (value === 'true' || value === '') return true;
        if (value === 'false') return false;
        return value;
    } catch {
        return defaultValue;
    }
}
