// Builds the import map in index.html that gives every game module a content-hashed address.
//
// main.js is loaded with a ?v= stamp, but the modules it imports use plain relative paths,
// which browsers may serve from their cache after a deployment. The import map redirects
// each module's address to one ending in a hash of its contents, so a module is downloaded
// again exactly when it changes. Used by update-version.js and checked by the tests.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const IMPORT_MAP_PATTERN = /[ \t]*<script type="importmap">[\s\S]*?<\/script>\n?/;

/**
 * Every module the game can import: .js files under src/, except main.js (index.html
 * loads it directly with its own stamp). Paths are relative to the root, like ./src/turret.js.
 * @param {string} root - Project root folder
 * @returns {string[]}
 */
export function listModules(root) {
    /** @type {string[]} */
    const found = [];
    /** @param {string} dir */
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js')) found.push(`./${path.relative(root, full).split(path.sep).join('/')}`);
        }
    };
    walk(path.join(root, 'src'));
    return found.filter(p => p !== './src/main.js').sort();
}

/**
 * The import map: each module's address mapped to the same address with ?v=<content hash>.
 * @param {string} root - Project root folder
 * @returns {{imports: Record<string, string>}}
 */
export function buildImportMap(root) {
    /** @type {Record<string, string>} */
    const imports = {};
    for (const modulePath of listModules(root)) {
        const hash = createHash('sha256').update(fs.readFileSync(path.join(root, modulePath))).digest('hex').slice(0, 8);
        imports[modulePath] = `${modulePath}?v=${hash}`;
    }
    return { imports };
}

/**
 * Put the import map into index.html, replacing any existing one, just before the main.js script.
 * @param {string} html - index.html contents
 * @param {{imports: Record<string, string>}} importMap
 * @returns {string}
 */
export function writeImportMap(html, importMap) {
    const json = JSON.stringify(importMap, null, 2).replace(/\n/g, '\n  ');
    const block = `<script type="importmap">\n  ${json}\n  </script>\n`;
    const withoutOld = html.replace(IMPORT_MAP_PATTERN, '');
    const mainScript = withoutOld.indexOf('<script type="module" src="src/main.js');
    if (mainScript === -1) throw new Error('main.js script tag not found in index.html');
    return `${withoutOld.slice(0, mainScript)}${block}  ${withoutOld.slice(mainScript)}`;
}

/**
 * Read the import map currently in index.html, or null if there isn't one.
 * @param {string} html - index.html contents
 * @returns {{imports: Record<string, string>} | null}
 */
export function readImportMap(html) {
    const match = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    return match ? JSON.parse(match[1]) : null;
}
