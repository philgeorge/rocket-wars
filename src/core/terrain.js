// core/terrain.js
// Destructible terrain model: the ground is one line, stored as a list of evenly spaced heights
// joined by straight lines, and everything below it is solid. Explosions dig round craters in
// it, and every turret stands on a level pad. Collisions, turrets and drawing all use this same
// line. Plain JavaScript with no Phaser or browser dependencies; drawing lives in landscape.js.

/** Distance between ground points, in pixels. A slot is a whole number of these wide. */
export const POINT_SPACING = 8;

/**
 * Width of a base slot in pixels, matching the turret width. Slots are only the positions a base
 * can be placed at: they hold no terrain.
 */
export const SLOT_WIDTH = 40;

/** Spaces between ground points across a slot, so a turret's pad has one more point than this. */
const SPACES_PER_SLOT = SLOT_WIDTH / POINT_SPACING;

/** How far a turret's centre sits above the ground, in pixels: down to its drawn outline. */
export const TURRET_HEIGHT_ABOVE_GROUND = 21;

/** Ground this close to the bottom of the world can't be dug away, in pixels. */
export const BEDROCK_HEIGHT = 15;

/** Most damage a turret can take from dropping when the ground under it is dug away. */
export const MAX_FALL_DAMAGE = 10;

/**
 * The ground. heights[i] is the y of the ground at x = i * spacing. y grows downwards, so a
 * smaller number is higher ground.
 * @typedef {Object} Terrain
 * @property {number[]} heights
 * @property {number} spacing - Pixels between points
 * @property {number} width - World width in pixels
 * @property {number} height - World height in pixels
 */

/**
 * How far a run of neighbouring ground points moves down (negative for up).
 * @typedef {Object} GroundChange
 * @property {number} first - Index of the first point that moves
 * @property {number[]} drops - Pixels each point moves, from the first one on
 */

/**
 * Build the ground from landscape surface points, filling in between them along straight lines.
 * @param {Array<{x: number, y: number}>} points - Surface points from left to right
 * @param {number} width - World width, a whole number of slots
 * @param {number} height - World height
 * @returns {Terrain}
 */
export function createTerrain(points, width, height) {
    const count = Math.round(width / POINT_SPACING) + 1;
    const heights = [];
    let next = 1;
    for (let i = 0; i < count; i++) {
        const x = i * POINT_SPACING;
        while (next < points.length - 1 && points[next].x < x) next++;
        const from = points[next - 1];
        const to = points[next] ?? from;
        const t = to.x > from.x ? Math.max(0, Math.min(1, (x - from.x) / (to.x - from.x))) : 0;
        heights.push(Math.min(height - BEDROCK_HEIGHT, from.y + (to.y - from.y) * t));
    }
    return { heights, spacing: POINT_SPACING, width, height };
}

/**
 * Copy the ground, so a round can be worked out without changing the original.
 * @param {Terrain} terrain
 * @returns {Terrain}
 */
export function copyTerrain(terrain) {
    return { ...terrain, heights: [...terrain.heights] };
}

/**
 * Height (y) of the ground at a horizontal position. Beyond the edges it carries on level.
 * @param {Terrain} terrain
 * @param {number} x
 * @returns {number}
 */
export function groundYAt(terrain, x) {
    const { heights, spacing } = terrain;
    const position = Math.max(0, Math.min(heights.length - 1, x / spacing));
    const i = Math.min(Math.floor(position), heights.length - 2);
    return heights[i] + (heights[i + 1] - heights[i]) * (position - i);
}

/**
 * Whether a circle (such as a projectile) touches the ground or is inside it. Only checks the
 * lines beside it, so it stays fast however wide the world is.
 * @param {Terrain} terrain
 * @param {number} x - Circle centre
 * @param {number} y
 * @param {number} radius
 * @returns {boolean}
 */
export function circleHitsTerrain(terrain, x, y, radius) {
    const { heights, spacing, width } = terrain;
    if (x < -radius || x > width + radius) return false;
    if (x >= 0 && x <= width && y >= groundYAt(terrain, x)) return true;
    // Above the line, but its edge may touch a slope beside it
    const first = Math.max(0, Math.floor((x - radius) / spacing));
    const last = Math.min(heights.length - 2, Math.floor((x + radius) / spacing));
    for (let i = first; i <= last; i++) {
        if (distanceToLine(x, y, i * spacing, heights[i], (i + 1) * spacing, heights[i + 1]) <= radius) return true;
    }
    return false;
}

/**
 * Where a circle moving in a straight line first touches the ground. Checks points close
 * together along the way, so a fast projectile can't jump over a thin ridge.
 * @param {Terrain} terrain
 * @param {{x: number, y: number}} from - Not checked itself: it was the end of the last move
 * @param {{x: number, y: number}} to
 * @param {number} radius
 * @returns {{x: number, y: number}|null} The circle's centre when it touches, or null
 */
export function findGroundHit(terrain, from, to, radius) {
    /** Furthest apart the points checked are, in pixels: half the space between ground points. */
    const CHECK_SPACING = POINT_SPACING / 2;

    // Most of a flight is well above the ground: skip it with one quick look at the heights below
    const { heights, spacing } = terrain;
    const first = Math.max(0, Math.floor((Math.min(from.x, to.x) - radius) / spacing));
    const last = Math.min(heights.length - 1, Math.ceil((Math.max(from.x, to.x) + radius) / spacing));
    const lowest = Math.max(from.y, to.y) + radius;
    let clear = true;
    for (let i = first; i <= last && clear; i++) clear = heights[i] > lowest;
    if (clear) return null;

    const checks = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / CHECK_SPACING));
    for (let i = 1; i <= checks; i++) {
        const x = from.x + (to.x - from.x) * i / checks;
        const y = from.y + (to.y - from.y) * i / checks;
        if (circleHitsTerrain(terrain, x, y, radius)) return { x, y };
    }
    return null;
}

/**
 * Dig a round crater: remove a circle of ground. Land above the hole drops down into it, so
 * there is never an overhang, and bedrock stays.
 * @param {Terrain} terrain - Changed in place
 * @param {number} x - Crater centre
 * @param {number} y
 * @param {number} radius
 */
export function digCrater(terrain, x, y, radius) {
    const { heights, spacing, height } = terrain;
    const first = Math.max(0, Math.ceil((x - radius) / spacing));
    const last = Math.min(heights.length - 1, Math.floor((x + radius) / spacing));
    for (let i = first; i <= last; i++) {
        const half = Math.sqrt(Math.max(0, radius ** 2 - (i * spacing - x) ** 2));
        const top = Math.max(heights[i], y - half);
        const removed = Math.max(0, y + half - top);
        heights[i] = Math.min(height - BEDROCK_HEIGHT, heights[i] + removed);
    }
}

/**
 * What changed between two versions of the ground.
 * @param {number[]} before - Heights
 * @param {number[]} after
 * @returns {GroundChange|null} Null if nothing moved
 */
export function groundChange(before, after) {
    const first = after.findIndex((y, i) => y !== before[i]);
    if (first === -1) return null;
    let last = after.length - 1;
    while (after[last] === before[last]) last--;
    return { first, drops: after.slice(first, last + 1).map((y, i) => y - before[first + i]) };
}

/**
 * How many base slots the world has.
 * @param {Terrain} terrain
 * @returns {number}
 */
export function slotCount(terrain) {
    return Math.floor((terrain.heights.length - 1) / SPACES_PER_SLOT);
}

/**
 * The slot at a horizontal position, or -1 outside the world. The world's right edge counts as
 * inside the last slot.
 * @param {Terrain} terrain
 * @param {number} x
 * @returns {number}
 */
export function slotAtX(terrain, x) {
    if (x < 0 || x > terrain.width) return -1;
    return Math.min(Math.floor(x / SLOT_WIDTH), slotCount(terrain) - 1);
}

/**
 * Slots a base can go in: not an occupied one, nor one right beside it (their pads would share
 * an edge).
 * @param {Terrain} terrain
 * @param {number[]} [occupied=[]]
 * @returns {number[]}
 */
export function listFreeSlots(terrain, occupied = []) {
    return Array.from({ length: slotCount(terrain) }, (_, slot) => slot).filter(slot => isSlotFree(terrain, slot, occupied));
}

/**
 * Whether a base can go in a slot (see listFreeSlots).
 * @param {Terrain} terrain
 * @param {number} slot
 * @param {number[]} occupied
 * @returns {boolean}
 */
export function isSlotFree(terrain, slot, occupied) {
    return slot >= 0 && slot < slotCount(terrain) && occupied.every(other => Math.abs(other - slot) > 1);
}

/**
 * Average height (y) of the ground across a slot, which is where a base's pad goes.
 * @param {Terrain} terrain
 * @param {number} slot
 * @returns {number}
 */
export function slotGroundY(terrain, slot) {
    const first = slot * SPACES_PER_SLOT;
    let total = 0;
    for (let i = first; i <= first + SPACES_PER_SLOT; i++) total += terrain.heights[i];
    return total / (SPACES_PER_SLOT + 1);
}

/**
 * Where a turret's centre sits in a slot, once its pad is level.
 * @param {Terrain} terrain
 * @param {number} slot
 * @returns {{x: number, y: number}}
 */
export function turretPositionForSlot(terrain, slot) {
    return { x: (slot + 0.5) * SLOT_WIDTH, y: slotGroundY(terrain, slot) - TURRET_HEIGHT_ABOVE_GROUND };
}

/**
 * Level the ground across a slot at its average height, cutting the high side and filling the
 * low side, so a turret stands flat on it.
 * @param {Terrain} terrain - Changed in place
 * @param {number} slot
 */
export function levelPad(terrain, slot) {
    const first = slot * SPACES_PER_SLOT;
    const end = first + SPACES_PER_SLOT + 1;
    // A level pad stays exactly as it is, rather than moving by a rounding error
    if (terrain.heights.slice(first, end).every(y => y === terrain.heights[first])) return;
    terrain.heights.fill(slotGroundY(terrain, slot), first, end);
}

/**
 * Damage a turret takes when the ground under it drops: more for a bigger drop, up to
 * MAX_FALL_DAMAGE.
 * @param {number} drop - Pixels
 * @returns {number}
 */
export function fallDamage(drop) {
    return Math.min(MAX_FALL_DAMAGE, Math.round(Math.max(0, drop) / 4));
}

/**
 * Distance from a point to the nearest part of a straight line between two others.
 * @param {number} x
 * @param {number} y
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @returns {number}
 */
export function distanceToLine(x, y, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t));
}
