// chunkedLandscape.js
// Chunked terrain system for destructible landscape in Rocket Wars

import { generateLandscapePoints } from './core/landscape.js';
import { loadDebugSetting } from './debugSettings.js';
import { applyDamage } from './core/damage.js';
import { info, trace, warn } from './logger.js';
import { advanceChunkDamage, circleHitsTerrain, createChunks, findImpactChunkIndex, resolveTurretSupport, startChunkDamage, CHUNK_WIDTH } from './core/terrain.js';

/** @typedef {import('./core/terrain.js').TerrainChunk} TerrainChunk */

/**
 * Convert existing landscape points into terrain chunks
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {Array<{x: number, y: number}>} points - Landscape points
 * @param {number} worldWidth - World width in pixels
 * @param {number} worldHeight - World height in pixels
 * @param {number} [chunkWidth=30] - Width of each chunk in pixels (aligned with landscape points)
 * @returns {{chunks: TerrainChunk[], graphics: Phaser.GameObjects.Graphics}} Chunk data and graphics
 */
export function createChunkedLandscape(scene, points, worldWidth, worldHeight, chunkWidth = CHUNK_WIDTH) {
    const chunks = createChunks(points, worldWidth, worldHeight, chunkWidth);

    const graphics = scene.add.graphics();
    graphics.fillStyle(0x3a5c2c, 1); // Same green as original landscape
    drawChunkedLandscape(graphics, chunks);

    info(`📊 Created ${chunks.length} terrain chunks, each ${chunks[0]?.width.toFixed(1)}px wide`);
    return { chunks, graphics };
}

/**
 * Draw the chunked landscape with smooth edge transitions
 * @param {Phaser.GameObjects.Graphics} graphics - Graphics object to draw with
 * @param {TerrainChunk[]} chunks - Array of terrain chunks
 */
export function drawChunkedLandscape(graphics, chunks) {
    graphics.clear();
    
    // Set fill style for green terrain chunks
    graphics.fillStyle(0x3a5c2c, 1); // Same green as original landscape
    
    if (chunks.length === 0) return;
    
    // Calculate world dimensions from chunks
    const worldWidth = chunks.length > 0 ? chunks[chunks.length - 1].x + chunks[chunks.length - 1].width : 1000;
    const worldHeight = chunks.length > 0 ? chunks[0].height + chunks[0].y : 800; // Approximate from first chunk
    
    // Create smooth terrain shape
    graphics.beginPath();
    graphics.moveTo(0, worldHeight); // Start at bottom-left
    
    // Build array of chunk top points for smoothing.
    // CHANGE: Use TWO points per chunk (near left & right edges) instead of the single centered point.
    // Example: 40px chunk from x=1000..1040 at y=600 now gets points (1005,600) & (1035,600) giving a flatter top.
    // We'll still interpolate BETWEEN chunks to allow smooth curves, but keep the line flat *within* a chunk.
    const topPoints = [];
    const edgeOffsetBase = 10; // Increased inset to 10px for clearer rounding visibility
    chunks.forEach((chunk, idx) => {
        if (chunk.destroyed) return;
        // Use a fixed 10px inset unless chunk is too narrow; ensures flatter plateau & clearer transitions.
        const maxInset = (chunk.width / 2) - 1; // prevent crossing over
        const inset = Math.min(edgeOffsetBase, maxInset);
        const leftX = chunk.x + inset;
        const rightX = chunk.x + chunk.width - inset;
        // Determine vertical offset relative to neighbors for smoother perceived rounding.
        const OFF = 5; // magnitude of vertical offset in pixels
        // Helper to find previous/next non-destroyed chunk
        function findPrev(i) { for (let p = i - 1; p >= 0; p--) { if (!chunks[p].destroyed) return chunks[p]; } return null; }
        function findNext(i) { for (let n = i + 1; n < chunks.length; n++) { if (!chunks[n].destroyed) return chunks[n]; } return null; }
        const prev = findPrev(idx);
        const next = findNext(idx);
        // Screen coords: smaller y = higher elevation.
        let leftY = chunk.y;
        let rightY = chunk.y;
        if (prev) {
            if (prev.y < chunk.y) { // previous higher
                leftY = chunk.y - OFF; // lift left side a bit
            } else if (prev.y > chunk.y) { // previous lower
                leftY = chunk.y + OFF; // dip left side
            }
        }
        if (next) {
            if (next.y < chunk.y) {
                rightY = chunk.y - OFF; // lift toward a higher next plateau
            } else if (next.y > chunk.y) {
                rightY = chunk.y + OFF; // dip toward a lower next plateau
            }
        }
        topPoints.push({ x: leftX, y: leftY, chunkIndex: idx, side: 'left' });
        topPoints.push({ x: rightX, y: rightY, chunkIndex: idx, side: 'right' });
    });
    
    if (topPoints.length === 0) {
        // No chunks left, draw empty
        graphics.closePath();
        graphics.fillPath();
        return;
    }
    
    // Helper to add a curved transition between two chunk edge points.
    function addTransition(prev, curr, targetGraphics) {
        // Rounded corner between chunk plateaus: use cubic smoothstep on Y for zero slope at both ends.
        // This avoids humps while making the join visibly curved instead of a straight diagonal.
        const steps = 12; // higher resolution for a smooth arc
        for (let step = 1; step <= steps; step++) {
            const t = step / (steps + 1);
            // Cubic smoothstep (Hermite) gives dy/dt = 0 at t=0 and t=1
            const smooth = t * t * (3 - 2 * t);
            const interpX = prev.x + (curr.x - prev.x) * t; // keep x linear for consistent spacing
            const interpY = prev.y + (curr.y - prev.y) * smooth;
            targetGraphics.lineTo(interpX, interpY);
        }
    }

    // Draw landscape line through chunk top points.
    // Interpolate only between different chunks so tops remain flat.
    graphics.lineTo(topPoints[0].x, topPoints[0].y);
    for (let i = 1; i < topPoints.length; i++) {
        const prev = topPoints[i - 1];
        const curr = topPoints[i];
        const sameChunk = prev.chunkIndex === curr.chunkIndex;
        if (!sameChunk) addTransition(prev, curr, graphics);
        graphics.lineTo(curr.x, curr.y);
    }
    
    // Complete the shape by going to bottom-right and back to start
    const lastPoint = topPoints[topPoints.length - 1];
    
    graphics.lineTo(worldWidth, lastPoint.y);
    graphics.lineTo(worldWidth, worldHeight);
    graphics.lineTo(0, worldHeight);
    graphics.closePath();
    graphics.fillPath();
    
    // DEBUG: Draw chunk boundaries and smoothed line for visibility (conditional)
    const landscapeChunkOutlines = loadDebugSetting('landscapeChunkOutlines', false);
    if (landscapeChunkOutlines) {
        graphics.lineStyle(2, 0xff0000, 0.7); // Red lines for chunk boundaries
        chunks.forEach((chunk, idx) => {
            if (chunk.destroyed) return;
            graphics.strokeRect(chunk.x, chunk.y, chunk.width, chunk.height);
            const debugMaxInset = (chunk.width / 2) - 1;
            const inset = Math.min(10, debugMaxInset);
            // Recompute display offsets like main logic for debugging positions
            function findPrev(i) { for (let p = i - 1; p >= 0; p--) { if (!chunks[p].destroyed) return chunks[p]; } return null; }
            function findNext(i) { for (let n = i + 1; n < chunks.length; n++) { if (!chunks[n].destroyed) return chunks[n]; } return null; }
            const prev = findPrev(idx); const next = findNext(idx);
            let leftY = chunk.y; let rightY = chunk.y; const OFF = 5;
            if (prev) { if (prev.y < chunk.y) leftY = chunk.y - OFF; else if (prev.y > chunk.y) leftY = chunk.y + OFF; }
            if (next) { if (next.y < chunk.y) rightY = chunk.y - OFF; else if (next.y > chunk.y) rightY = chunk.y + OFF; }
            graphics.fillStyle(0xff0000, 1);
            graphics.fillCircle(chunk.x + inset, leftY, 3);
            graphics.fillCircle(chunk.x + chunk.width - inset, rightY, 3);
        });
        
        // Draw the smoothed line in bright blue for visibility
        if (topPoints.length > 1) {
            graphics.lineStyle(3, 0x00ffff, 0.9); // Bright cyan line
            graphics.beginPath();
            graphics.moveTo(topPoints[0].x, topPoints[0].y);
            
            for (let i = 1; i < topPoints.length; i++) {
                const prev = topPoints[i - 1];
                const curr = topPoints[i];
                const sameChunk = prev.chunkIndex === curr.chunkIndex;
                if (!sameChunk) addTransition(prev, curr, graphics);
                graphics.lineTo(curr.x, curr.y);
            }
            graphics.strokePath();
        }
        
        // Reset fill style for future drawing
        graphics.fillStyle(0x3a5c2c, 1);
    }
}

/**
 * After the terrain changes, check what is holding each turret up: apply collapse or fall
 * damage and move turrets down onto lowered chunks. The rules are in core/terrain.js.
 * @param {Phaser.Scene} scene
 * @param {TerrainChunk[]} chunks
 * @param {any[]} turrets
 * @param {any} gameState
 * @returns {boolean} True if any turret collapsed or fell
 */
export function handleTurretFalling(scene, chunks, turrets, gameState) {
    let anyTurretFell = false;
    turrets.forEach(turret => {
        const support = resolveTurretSupport(turret, chunks);
        if (support.kind === 'unsupported') {
            trace(`⚠️ No supporting chunk found for turret ${turret.team} at x=${turret.x}`);
            return;
        }
        if (support.kind === 'steady') return;

        if (support.damage > 0) {
            applyDamage(gameState, turret.team, support.damage);
            if (turret.updateHealthDisplay) turret.updateHealthDisplay(gameState[turret.team].health);
        }
        if (support.kind === 'collapse') {
            info(`🪂 Turret ${turret.team} lost its chunk and took ${support.damage} collapse damage`);
        } else {
            info(`🪂 Turret ${turret.team} falling from y=${turret.y.toFixed(1)} to y=${support.targetY.toFixed(1)} (${support.damage} damage)`);
            scene.tweens.add({
                targets: turret,
                y: support.targetY,
                duration: 400,
                ease: 'Sine.easeIn'
            });
        }
        anyTurretFell = true;
    });
    return anyTurretFell;
}

/**
 * Create explosion damage to terrain chunks with animated reduction
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {TerrainChunk[]} chunks - Array of terrain chunks
 * @param {Phaser.GameObjects.Graphics} graphics - Graphics object for redrawing
 * @param {number} impactX - X coordinate of projectile impact
 * @param {number} impactY - Y coordinate of projectile impact
 */
export function createTerrainDestruction(scene, chunks, graphics, impactX, impactY) {
    const idx = findImpactChunkIndex(chunks, impactX, impactY);
    if (idx === -1) {
        warn(`⚠️ No chunk in line with impact at (${impactX.toFixed(1)}, ${impactY.toFixed(1)})`);
        return;
    }
    const { targetHeight, willBeDestroyed } = startChunkDamage(chunks[idx], scene.time.now);
    info(`💥 Impact at (${impactX.toFixed(1)}, ${impactY.toFixed(1)}) wears chunk ${idx} down to ${targetHeight.toFixed(1)}px${willBeDestroyed ? ' (will be destroyed)' : ''}`);
}

/**
 * Update animations for damaged chunks
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {TerrainChunk[]} chunks - Array of terrain chunks
 * @param {Phaser.GameObjects.Graphics} graphics - Graphics object for redrawing
 */
export function updateChunkAnimations(scene, chunks, graphics) {
    let anyChunkAnimating = false;
    for (const chunk of chunks) {
        if (advanceChunkDamage(chunk, scene.time.now)) anyChunkAnimating = true;
    }
    if (anyChunkAnimating) {
        drawChunkedLandscape(graphics, chunks);
    }
    return anyChunkAnimating;
}

/**
 * Check if projectile collides with chunked terrain
 * @param {Phaser.GameObjects.Graphics} projectile - The projectile
 * @param {TerrainChunk[]} chunks - Array of terrain chunks
 * @returns {boolean} True if collision detected
 */
export function checkChunkedTerrainCollision(projectile, chunks) {
    return circleHitsTerrain(chunks, projectile.x, projectile.y, 3); // 3 = projectile radius
}

/**
 * Convert existing landscape to chunked system and replace original
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {number} worldWidth - World width in pixels
 * @param {number} worldHeight - World height in pixels
 * @param {Object} gameConfig - Game configuration
 * @returns {{landscapeData: {points: Array, chunks: TerrainChunk[]}, graphics: Phaser.GameObjects.Graphics}} Chunked landscape
 */
export function setupChunkedLandscape(scene, worldWidth, worldHeight, gameConfig) {
    info(`🏔️ Setting up chunked landscape: ${worldWidth}x${worldHeight}px for ${gameConfig.numPlayers} players`);
    
    // Generate points with same spacing as chunks for perfect alignment
    const baseY = worldHeight - 100;
    const chunkWidth = CHUNK_WIDTH;
    const numPoints = Math.floor(worldWidth / chunkWidth);
    const points = generateLandscapePoints({ width: worldWidth, worldHeight, baseY, numPoints, numPlayers: gameConfig.numPlayers });
    info(`📊 Generated ${points.length} landscape points across ${2 * gameConfig.numPlayers} sections`);
    
    // Convert to chunks with perfect 1:1 alignment
    const { chunks, graphics } = createChunkedLandscape(scene, points, worldWidth, worldHeight, chunkWidth);
    
    const landscapeData = { points, chunks };
    
    return { landscapeData, graphics };
}
