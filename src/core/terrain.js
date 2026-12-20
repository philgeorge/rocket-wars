// core/terrain.js
// Destructible terrain model: the landscape is a row of vertical chunks that explosions wear
// down, and turrets stand on top of one chunk each. Plain JavaScript with no Phaser or browser
// dependencies; drawing lives in chunkedLandscape.js.

/** Default chunk width in pixels, matching the turret width. */
export const CHUNK_WIDTH = 40;

/** How far above the top of its chunk a turret's centre sits, in pixels. */
export const TURRET_HEIGHT_ABOVE_CHUNK = 25;

/** A chunk this short or shorter is destroyed and no longer supports anything. */
export const MIN_CHUNK_HEIGHT = 15;

/** How far outside a chunk's left and right edges an impact still counts, in pixels. */
export const IMPACT_TOLERANCE = 5;

/** How long a damaged chunk takes to sink to its new height, in milliseconds. */
export const CHUNK_DAMAGE_DURATION_MS = 500;

/** Damage when the chunk under a turret is destroyed. */
export const COLLAPSE_DAMAGE = 15;

/** Most damage a turret can take from dropping onto a lower chunk. */
export const MAX_FALL_DAMAGE = 10;

/**
 * @typedef {Object} TerrainChunk
 * @property {number} x - Left edge
 * @property {number} y - Top surface (y grows downwards)
 * @property {number} width
 * @property {number} height - From the top surface to the bottom of the world
 * @property {boolean} destroyed - Too small to support anything
 * @property {boolean} animating - Sinking after damage
 * @property {number} startY - Top surface when the current damage started
 * @property {number} startHeight
 * @property {number} targetY - Top surface once the current damage has finished
 * @property {number} targetHeight
 * @property {number} animationStartTime - Clock time when the current damage started, in milliseconds
 */

/**
 * Build terrain chunks from landscape surface points, one chunk per point.
 * @param {Array<{x: number, y: number}>} points - Surface points from left to right
 * @param {number} worldWidth
 * @param {number} worldHeight
 * @param {number} [chunkWidth=CHUNK_WIDTH] - Adjusted slightly so the chunks fill the world exactly
 * @returns {TerrainChunk[]}
 */
export function createChunks(points, worldWidth, worldHeight, chunkWidth = CHUNK_WIDTH) {
    const numChunks = Math.floor(worldWidth / chunkWidth);
    const actualWidth = worldWidth / numChunks;
    const chunks = [];
    for (let i = 0; i < numChunks && i < points.length; i++) {
        const y = points[i].y;
        const height = worldHeight - y;
        chunks.push({
            x: i * actualWidth,
            y,
            width: actualWidth,
            height,
            destroyed: false,
            animating: false,
            startY: y,
            startHeight: height,
            targetY: y,
            targetHeight: height,
            animationStartTime: 0
        });
    }
    return chunks;
}

/**
 * Index of the chunk at a horizontal position, or -1 if outside the terrain.
 * The right edge of the last chunk counts as inside it.
 * Chunks are equal-width and side by side (as createChunks makes them), so this is a direct
 * calculation rather than a search.
 * @param {TerrainChunk[]} chunks
 * @param {number} x
 * @returns {number}
 */
export function findChunkIndexAtX(chunks, x) {
    if (chunks.length === 0) return -1;
    const left = chunks[0].x;
    const width = chunks[0].width;
    const right = left + width * chunks.length;
    if (x < left || x > right + 0.5) return -1;
    return Math.min(Math.floor((x - left) / width), chunks.length - 1);
}

/**
 * Where a turret's centre sits when standing on a chunk.
 * @param {{x: number, y: number, width: number}} chunk
 * @returns {{x: number, y: number}}
 */
export function getTurretPositionForChunk(chunk) {
    return {
        x: chunk.x + chunk.width / 2,
        y: chunk.y - TURRET_HEIGHT_ABOVE_CHUNK
    };
}

/**
 * Whether a turret can be placed on a chunk: it exists, isn't destroyed and is tall enough.
 * @param {TerrainChunk|undefined|null} chunk
 * @returns {boolean}
 */
export function isChunkSelectable(chunk) {
    return !!chunk && !chunk.destroyed && chunk.height > MIN_CHUNK_HEIGHT;
}

/**
 * Indices of the chunks a turret can be placed on, leaving out occupied ones.
 * @param {TerrainChunk[]} chunks
 * @param {number[]} [occupiedIndices=[]]
 * @returns {number[]}
 */
export function listSelectableChunkIndices(chunks, occupiedIndices = []) {
    const occupied = new Set(occupiedIndices);
    const result = [];
    chunks.forEach((chunk, i) => {
        if (isChunkSelectable(chunk) && !occupied.has(i)) result.push(i);
    });
    return result;
}

/**
 * Whether a circle (such as a projectile) touches any standing chunk. Only checks the chunks
 * under the circle, so it stays fast however wide the world is (it runs on every flight step).
 * @param {TerrainChunk[]} chunks
 * @param {number} x - Circle centre
 * @param {number} y
 * @param {number} radius
 * @returns {boolean}
 */
export function circleHitsTerrain(chunks, x, y, radius) {
    if (chunks.length === 0) return false;
    // Only the chunks within the circle's width can touch it
    const left = chunks[0].x;
    const width = chunks[0].width;
    const first = Math.max(0, Math.floor((x - radius - left) / width));
    const last = Math.min(chunks.length - 1, Math.floor((x + radius - left) / width));
    for (let i = first; i <= last; i++) {
        const chunk = chunks[i];
        if (!chunk.destroyed && distanceToChunk(chunk, x, y) <= radius) return true;
    }
    return false;
}

/**
 * Which chunk an explosion damages: the standing chunk nearest the impact, among those
 * horizontally in line with it (within IMPACT_TOLERANCE of their edges).
 * @param {TerrainChunk[]} chunks
 * @param {number} x - Impact point
 * @param {number} y
 * @returns {number} Chunk index, or -1 if none is in line with the impact
 */
export function findImpactChunkIndex(chunks, x, y) {
    let bestIndex = -1;
    let bestDistance = Infinity;
    chunks.forEach((chunk, i) => {
        if (chunk.destroyed) return;
        const inLine = x >= chunk.x - IMPACT_TOLERANCE && x <= chunk.x + chunk.width + IMPACT_TOLERANCE;
        if (!inLine) return;
        const distance = distanceToChunk(chunk, x, y);
        if (distance < bestDistance) {
            bestDistance = distance;
            bestIndex = i;
        }
    });
    return bestIndex;
}

/**
 * Start wearing a chunk down after an explosion: it loses a square block (its own width in
 * height) and sinks to the new height over CHUNK_DAMAGE_DURATION_MS.
 * @param {TerrainChunk} chunk
 * @param {number} now - Current clock time in milliseconds
 * @returns {{targetY: number, targetHeight: number, willBeDestroyed: boolean}}
 */
export function startChunkDamage(chunk, now) {
    const targetHeight = Math.max(0, chunk.height - chunk.width);
    const targetY = chunk.y + (chunk.height - targetHeight);
    chunk.animating = true;
    chunk.startY = chunk.y;
    chunk.startHeight = chunk.height;
    chunk.targetY = targetY;
    chunk.targetHeight = targetHeight;
    chunk.animationStartTime = now;
    return { targetY, targetHeight, willBeDestroyed: targetHeight <= MIN_CHUNK_HEIGHT };
}

/**
 * Move a sinking chunk along to where it should be at this time, easing out towards the end.
 * When it arrives it stops animating, and is destroyed if it is now too short.
 * @param {TerrainChunk} chunk
 * @param {number} now - Current clock time in milliseconds
 * @returns {boolean} True if the chunk was animating during this step
 */
export function advanceChunkDamage(chunk, now) {
    if (!chunk.animating) return false;
    const progress = Math.min((now - chunk.animationStartTime) / CHUNK_DAMAGE_DURATION_MS, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    chunk.y = chunk.startY + (chunk.targetY - chunk.startY) * eased;
    chunk.height = chunk.startHeight + (chunk.targetHeight - chunk.startHeight) * eased;
    if (progress >= 1) {
        chunk.animating = false;
        chunk.y = chunk.targetY;
        chunk.height = chunk.targetHeight;
        if (chunk.height <= MIN_CHUNK_HEIGHT) chunk.destroyed = true;
    }
    return true;
}

/**
 * @typedef {Object} SupportResult
 * @property {'unsupported'|'collapse'|'fall'|'steady'} kind
 *   unsupported: no chunk under the turret at all;
 *   collapse: the chunk under it has just been destroyed (charged once per chunk);
 *   fall: the chunk under it is at a different height, so the turret moves to its new top;
 *   steady: nothing to do (including standing over a chunk already charged as collapsed)
 * @property {number} chunkIndex - Chunk under the turret, or -1
 * @property {number} damage - Damage the turret takes
 * @property {number} [targetY] - Where the turret should move to, for a fall
 */

/**
 * Check what is holding a turret up after the terrain changes. Updates the turret's
 * chunkIndex and collapsedChunkIndex, and says what should happen; the caller applies the
 * damage and moves the turret.
 * @param {{x: number, y: number, chunkIndex?: number, collapsedChunkIndex?: number}} turret
 * @param {TerrainChunk[]} chunks
 * @returns {SupportResult}
 */
export function resolveTurretSupport(turret, chunks) {
    const chunkIndex = findChunkIndexAtX(chunks, turret.x);
    if (chunkIndex === -1) return { kind: 'unsupported', chunkIndex, damage: 0 };
    turret.chunkIndex = chunkIndex;
    const chunk = chunks[chunkIndex];

    if (chunk.destroyed) {
        // The turret stays where it is, so only charge collapse damage once per lost chunk,
        // not again after every later terrain change anywhere on the map
        if (turret.y < chunk.y + chunk.height && turret.collapsedChunkIndex !== chunkIndex) {
            turret.collapsedChunkIndex = chunkIndex;
            return { kind: 'collapse', chunkIndex, damage: COLLAPSE_DAMAGE };
        }
        return { kind: 'steady', chunkIndex, damage: 0 };
    }

    // Standing on intact ground again (for example after teleporting)
    turret.collapsedChunkIndex = undefined;
    const targetY = chunk.y - TURRET_HEIGHT_ABOVE_CHUNK;
    const drop = targetY - turret.y;
    if (Math.abs(drop) <= 1) return { kind: 'steady', chunkIndex, damage: 0 };
    // Fall damage grows with the drop; moving up costs nothing
    const damage = Math.min(MAX_FALL_DAMAGE, Math.round(Math.max(0, drop) / 4));
    return { kind: 'fall', chunkIndex, damage, targetY };
}

/**
 * Distance from a point to the nearest part of a chunk (0 if inside it).
 * @param {TerrainChunk} chunk
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
function distanceToChunk(chunk, x, y) {
    const nearestX = Math.max(chunk.x, Math.min(x, chunk.x + chunk.width));
    const nearestY = Math.max(chunk.y, Math.min(y, chunk.y + chunk.height));
    return Math.hypot(x - nearestX, y - nearestY);
}
