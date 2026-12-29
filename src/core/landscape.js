// core/landscape.js
// Landscape shape generation: alternating flat and mountainous sections.
// Plain JavaScript with no Phaser or browser dependencies.

/**
 * Generate landscape surface points with alternating flat and mountainous sections, starting
 * with a flat one (see landscapeSectionCount in worldSize.js).
 * @param {Object} options
 * @param {number} options.width - World width in pixels
 * @param {number} options.worldHeight - World height in pixels
 * @param {number} options.groundY - Typical surface height of the flat sections (y grows downwards)
 * @param {number} options.numPoints - Number of points to generate
 * @param {number} [options.numSections=5] - Flat and mountain sections in total
 * @param {import('./random.js').RandomSource} [options.random=Math.random] - Pass a seeded source
 *   to get the same landscape every time
 * @returns {Array<{x: number, y: number}>} Surface points from left to right
 */
export function generateLandscapePoints({ width, worldHeight, groundY, numPoints, numSections = 5, random = Math.random }) {
    /** Largest height step allowed between neighbouring points before they are smoothed, in pixels. */
    const MAX_HEIGHT_STEP = 25;

    const points = [];

    // Each mountain's peak reaches 35-70% of the world height, chosen once per mountain so they
    // range from low hills to tall peaks
    const minMountainHeight = worldHeight * 0.35;
    const maxMountainHeight = worldHeight * 0.7;
    // Each mountain also gets its own shape: its peak off centre, and a ripple along its slopes
    const mountains = Array.from({ length: numSections }, () => ({
        height: minMountainHeight + random() * (maxMountainHeight - minMountainHeight),
        peakAt: 0.3 + random() * 0.4, // How far across the section the peak is
        ripple: 0.08 + random() * 0.12, // Share of the height the ripple adds or takes away
        rippleWaves: 2 + random() * 2,
        ripplePhase: random() * Math.PI * 2
    }));

    // 1. Rough shape: flat sections (even) alternate with mountains (odd)
    for (let i = 0; i < numPoints; i++) {
        const x = Math.floor((i / (numPoints - 1)) * width);
        // Sections share the points as evenly as possible, so none is left over at the end
        const sectionPosition = (i * numSections) / numPoints;
        const sectionIndex = Math.floor(sectionPosition);
        const sectionProgress = sectionPosition - sectionIndex; // 0 to 1 across the section
        let y;

        if (sectionIndex % 2 === 0) {
            y = groundY + Math.floor(random() * 40 - 20); // ±20px variation
        } else {
            const mountain = mountains[sectionIndex];
            const mountainDepth = groundY - (worldHeight - mountain.height);
            // Stretch one side and squash the other so the peak sits at peakAt
            const t = sectionProgress < mountain.peakAt
                ? 0.5 * sectionProgress / mountain.peakAt
                : 0.5 + 0.5 * (sectionProgress - mountain.peakAt) / (1 - mountain.peakAt);
            const rise = Math.sin(Math.PI * t);
            // A ripple along the slopes (gone at the foot and the peak), then rough noise on top
            const ripple = mountain.ripple * Math.sin(Math.PI * 2 * t) ** 2 * Math.sin(mountain.rippleWaves * Math.PI * t + mountain.ripplePhase);
            const roughness = rise * (random() * 0.12 - 0.06); // Up to ±6% of the height, most near the top
            y = groundY - mountainDepth * Math.min(1, rise + ripple + roughness) + Math.floor(random() * 20 - 10); // ±10px noise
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
