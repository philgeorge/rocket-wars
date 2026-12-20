import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildImportMap, listModules, readImportMap, writeImportMap } from '../scripts/importMap.js';

describe('index.html import map', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    const importMap = readImportMap(html);

    it('exists and comes before main.js', () => {
        assert.ok(importMap, 'run npm run update-version to add it');
        assert.ok(html.indexOf('type="importmap"') < html.indexOf('src="src/main.js'));
    });

    it('lists every module, so none can be served stale after a deployment', () => {
        // The hashes are refreshed by npm run update-version at deployment, so only the list is checked
        const listed = Object.keys(importMap?.imports || {}).sort();
        assert.deepEqual(listed, listModules('.'), 'a module was added or removed: run npm run update-version');
    });
});

describe('writeImportMap', () => {
    const html = '<body>\n  <script type="module" src="src/main.js?v=1"></script>\n</body>\n';

    it('inserts the map before main.js and replaces it on later runs', () => {
        const once = writeImportMap(html, { imports: { './src/a.js': './src/a.js?v=1' } });
        const twice = writeImportMap(once, { imports: { './src/a.js': './src/a.js?v=2' } });
        assert.equal(twice.match(/importmap/g).length, 1);
        assert.deepEqual(readImportMap(twice), { imports: { './src/a.js': './src/a.js?v=2' } });
        assert.equal(twice, writeImportMap(twice, readImportMap(twice)));
        assert.ok(twice.includes('\n  <script type="module" src="src/main.js'));
    });

    it('gives each module a hash of its contents', () => {
        const { imports } = buildImportMap('.');
        assert.match(imports['./src/core/trajectory.js'], /^\.\/src\/core\/trajectory\.js\?v=[0-9a-f]{8}$/);
        assert.equal(imports['./src/main.js'], undefined);
    });
});
