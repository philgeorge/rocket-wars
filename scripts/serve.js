#!/usr/bin/env node
// scripts/serve.js
// Local development server for Rocket Wars: serves the project folder as static files with
// caching turned off, so edited modules always load fresh. Uses only Node's built-in modules.
//
// Usage: npm run serve              (http://127.0.0.1:8123)
//        PORT=9000 npm run serve    (another port)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 8123;

const CONTENT_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.woff2': 'font/woff2'
};

/**
 * Map a request path to a file inside the project, or null if it would escape the project.
 * @param {string} urlPath
 * @returns {string|null}
 */
function resolveFile(urlPath) {
    let decoded;
    try {
        decoded = decodeURIComponent(urlPath);
    } catch {
        return null;
    }
    const filePath = path.join(ROOT, path.normalize(decoded));
    if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) return null;
    return filePath;
}

/**
 * @param {http.ServerResponse} res
 * @param {number} status
 * @param {string} message
 */
function sendText(res, status, message) {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(message);
}

const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendText(res, 405, 'Method not allowed');
        return;
    }

    const { pathname } = new URL(req.url || '/', 'http://localhost');
    let filePath = resolveFile(pathname);
    if (!filePath) {
        sendText(res, 403, 'Forbidden');
        return;
    }

    fs.stat(filePath, (statError, stats) => {
        if (!statError && stats.isDirectory()) {
            filePath = path.join(filePath, 'index.html');
        }
        fs.readFile(filePath, (readError, data) => {
            if (readError) {
                sendText(res, 404, 'Not found');
                return;
            }
            res.writeHead(200, {
                'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
                'Content-Length': data.length,
                'Cache-Control': 'no-store'
            });
            res.end(req.method === 'HEAD' ? undefined : data);
        });
    });
});

server.on('error', (error) => {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    if (code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Stop the other server or run: PORT=<number> npm run serve`);
    } else {
        console.error(error);
    }
    process.exit(1);
});

server.listen(PORT, HOST, () => {
    console.log(`Rocket Wars running at http://${HOST}:${PORT}/ (caching off, Ctrl+C to stop)`);
});
