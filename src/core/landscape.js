// core/landscape.js
// Landscape shape generation: alternating flat and mountainous sections.
// Plain JavaScript with no Phaser or browser dependencies.

/** Largest height step allowed between neighbouring points before they are smoothed, in pixels. */
export const MAX_HEIGHT_STEP = 25;

/**
 * Generate landscape surface points with alternating flat and mountainous sections,
 * two sections per player.
 * @param {Object} options
 * @param {number} options.width - World width in pixels
 * @param {number} options.worldHeight - World height in pixels
 * @param {number} options.baseY - Typical surface height of the flat sections (y grows downwards)
 * @param {number} options.numPoints - Number of points to generate
 * @param {number} [options.numPlayers=2]
 * @param {import('./random.js').RandomSource} [options.random=Math.random] - Pass a seeded source
 *   to get the same landscape every time
 * @returns {Array<{x: number, y: number}>} Surface points from left to right
 */
export function generateLandscapePoints({ width, worldHeight, baseY, numPoints, numPlayers = 2, random = Math.random }) {
    const points = [];
    const numSections = 2 * numPlayers;
    const sectionSize = Math.floor(numPoints / numSections);

    // Mountain peaks reach 50-80% of the world height
    const minMountainHeight = worldHeight * 0.5;
    const maxMountainHeight = worldHeight * 0.8;

    // 1. Rough shape: flat sections (even) alternate with mountains (odd)
    for (let i = 0; i < numPoints; i++) {
        const x = Math.floor((i / (numPoints - 1)) * width);
        const sectionIndex = Math.floor(i / sectionSize);
        const sectionProgress = (i % sectionSize) / sectionSize; // 0 to 1 across the section
        let y;

        if (sectionIndex % 2 === 0) {
            y = baseY + Math.floor(random() * 40 - 20); // ±20px variation
        } else {
            const mountainHeight = minMountainHeight + random() * (maxMountainHeight - minMountainHeight);
            const mountainDepth = baseY - (worldHeight - mountainHeight);
            // Sine-shaped mountain with a little noise
            y = baseY - mountainDepth * Math.sin(Math.PI * sectionProgress) + Math.floor(random() * 20 - 10); // ±10px noise
        }

        points.push({ x, y });
    }

    // 2. Smooth out spikes between neighbouring points
    for (let i = 1; i < points.length - 1; i++) {
        const prev = points[i - 1];
        const curr = points[i];
        const next = points[i + 1];
        if (Math.abs(curr.y - prev.y) > MAX_HEIGHT_STEP || Math.abs(curr.y - next.y) > MAX_HEIGHT_STEP) {
            curr.y = Math.round(prev.y * 0.25 + curr.y * 0.5 + next.y * 0.25);
        }
    }

    return points;
}
