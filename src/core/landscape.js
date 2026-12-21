// core/landscape.js
// Landscape shape generation: alternating flat and mountainous sections.
// Plain JavaScript with no Phaser or browser dependencies.

/**
 * Generate landscape surface points with alternating flat and mountainous sections, starting
 * with a flat one (see landscapeSectionCount in worldSize.js).
 * @param {Object} options
 * @param {number} options.width - World width in pixels
 * @param {number} options.worldHeight - World height in pixels
 * @param {number} options.baseY - Typical surface height of the flat sections (y grows downwards)
 * @param {number} options.numPoints - Number of points to generate
 * @param {number} [options.numSections=5] - Flat and mountain sections in total
 * @param {import('./random.js').RandomSource} [options.random=Math.random] - Pass a seeded source
 *   to get the same landscape every time
 * @returns {Array<{x: number, y: number}>} Surface points from left to right
 */
export function generateLandscapePoints({ width, worldHeight, baseY, numPoints, numSections = 5, random = Math.random }) {
    /** Largest height step allowed between neighbouring points before they are smoothed, in pixels. */
    const MAX_HEIGHT_STEP = 25;

    const points = [];

    // Each mountain's peak reaches 35-80% of the world height, chosen once per mountain so they
    // range from low hills to tall peaks
    const minMountainHeight = worldHeight * 0.35;
    const maxMountainHeight = worldHeight * 0.8;
    const mountainHeights = Array.from({ length: numSections },
        () => minMountainHeight + random() * (maxMountainHeight - minMountainHeight));

    // 1. Rough shape: flat sections (even) alternate with mountains (odd)
    for (let i = 0; i < numPoints; i++) {
        const x = Math.floor((i / (numPoints - 1)) * width);
        // Sections share the points as evenly as possible, so none is left over at the end
        const sectionPosition = (i * numSections) / numPoints;
        const sectionIndex = Math.floor(sectionPosition);
        const sectionProgress = sectionPosition - sectionIndex; // 0 to 1 across the section
        let y;

        if (sectionIndex % 2 === 0) {
            y = baseY + Math.floor(random() * 40 - 20); // ±20px variation
        } else {
            const mountainDepth = baseY - (worldHeight - mountainHeights[sectionIndex]);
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
