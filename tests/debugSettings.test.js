import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadDebugSetting } from '../src/debugSettings.js';

/** Pretend to be a browser with this address and these stored values. */
function browser(search, stored = {}) {
    const values = { location: { search }, localStorage: { getItem: key => stored[key] ?? null } };
    for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, { value, configurable: true });
}

describe('loadDebugSetting', () => {
    afterEach(() => browser(''));

    it('reads the address first, then localStorage, then the default', () => {
        browser('?logLevel=info', { 'debug.logLevel': 'trace' });
        assert.equal(loadDebugSetting('logLevel', 'warning'), 'info');
        browser('?test', { 'debug.logLevel': 'trace' });
        assert.equal(loadDebugSetting('logLevel', 'warning'), 'trace');
        browser('');
        assert.equal(loadDebugSetting('logLevel', 'warning'), 'warning');
    });

    it('is true for a name with no value, and can be turned off in the address', () => {
        browser('?test&logLevel=info');
        assert.equal(loadDebugSetting('test', false), true);
        browser('?test=false', { 'debug.test': 'true' });
        assert.equal(loadDebugSetting('test', false), false);
    });
});
