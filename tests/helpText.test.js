import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BONUS_KINDS } from '../src/core/bonusItems.js';
import { BONUS_HELP, HELP_NUMBERS } from '../src/helpText.js';

describe('How to Play text', () => {
    it('explains every bonus once', () => {
        const explained = BONUS_HELP.map(({ kind }) => kind).sort();
        assert.deepEqual(explained, [...new Set([...BONUS_KINDS, 'smallPoints'])].sort());
        for (const { name, text } of BONUS_HELP) assert.ok(name && text && !text.includes('undefined'));
    });

    it('has every number the page asks for', () => {
        const names = [...fs.readFileSync('index.html', 'utf8').matchAll(/data-number="(\w+)"/g)].map(match => match[1]);
        assert.ok(names.length > 0);
        for (const name of names) assert.equal(typeof HELP_NUMBERS[name], 'number', name);
    });
});
