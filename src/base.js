// base.js
// A player's base on screen: its hull, gun and damage

import { getTeamColorHex } from './constants.js';
import { DEFAULT_AIM } from './core/aim.js';

/**
 * Create a player's base on screen
 * @param {Phaser.Scene} scene - The Phaser scene instance
 * @param {number} x - X position for the base
 * @param {number} y - Y position for the base
 * @param {string} [team='player1'] - Team identifier (player1, player2, etc.)
 * @returns {BaseSprite} The base with attached methods and properties
 */
export function createBaseSprite(scene, x, y, team = 'player1') {
    // Create a container to hold all its parts
    const base = /** @type {BaseSprite} */ (scene.add.container(x, y));
    
    // Create the hull (a dome on a box)
    const hull = scene.add.graphics();
    
    // Create the gun mount (smaller circle on top)
    const gunMount = scene.add.graphics();
    
    // Cracks from damage, over the hull and gun mount but under the barrel
    const cracks = scene.add.graphics();
    
    // Create the gun barrel (rectangle that will rotate)
    const barrel = scene.add.graphics();
    drawBarrel(barrel);
    
    // Position the barrel at the base center
    barrel.x = 0;
    barrel.y = -5;
    
    // Add all parts to the container
    base.add([hull, gunMount, cracks, barrel]);
    
    base.hull = hull;
    base.gunMount = gunMount;
    base.cracks = cracks;
    base.barrel = barrel;
    base.team = team;
    drawBase(base, team, 100);
    
    // Make the base interactive (this works even with pointer-events: none on canvas)
    base.setInteractive(new Phaser.Geom.Circle(0, 0, 30), Phaser.Geom.Circle.Contains);
    
    // Where the human is aiming, and their last shot (see aiming.js)
    base.aim = { ...DEFAULT_AIM };
    base.lastShot = null;

    // Method to rotate the gun barrel
    base.setGunAngle = function(angleInDegrees) {
        // Bases can aim from -180° to 0° (upper half-circle, left to right)
        const clampedAngle = Math.max(-180, Math.min(0, angleInDegrees));
        this.barrel.rotation = Phaser.Math.DegToRad(clampedAngle);
        return clampedAngle;
    };
    
    // Method to get the gun tip position (for launching projectiles)
    base.getGunTipPosition = function() {
        const barrelLength = 25;
        const angle = this.barrel.rotation;
        const tipX = this.x + Math.cos(angle) * barrelLength;
        const tipY = this.y - 5 + Math.sin(angle) * barrelLength; // -5 for barrel Y offset
        return { x: tipX, y: tipY };
    };
    
    // Method to show the damage taken, for a health of 0 to 100
    base.updateHealthDisplay = function(health) {
        drawBase(/** @type {BaseSprite} */ (this), team, Math.max(0, Math.min(100, health)));
    };

    // Set initial angle (pointing slightly upward)
    base.setGunAngle(-15);
    
    return base;
}

/** Shape of the hull, in pixels from the base's centre: a dome on a box. */
const HULL_RADIUS = 20;
const HULL_BOTTOM = 20;

/** Chunks that can break off the hull's edge: the notch each leaves, going clockwise. */
const CHUNKS = {
    leftWall: [[-20, 13], [-14, 10], [-16, 4], [-20, 1]],
    leftShoulder: [[-18, -8.7], [-13, -9], [-14, -14], [-9, -13], [-8, -18.3]],
    rightShoulder: [[8, -18.3], [9, -13], [13, -14], [14, -9], [18, -8.7]],
    rightWall: [[20, 2], [14, 6], [17, 11], [20, 13]]
};

/** The order chunks break off in, which starts from a different one for each player. */
const CHUNK_ORDER = ['rightShoulder', 'leftWall', 'leftShoulder', 'rightWall'];

/** Health at which each chunk breaks off. The last goes when the base is destroyed. */
const CHUNK_HEALTH = [65, 40, 20, 0];

/** Cracks that can appear, clear of the notches the chunks leave. */
const CRACKS = [
    [[-20, 16], [-14, 15], [-11, 18], [-5, 15]],
    [[-7, -14.5], [-3, -9], [-6, -5], [-2, 0]],
    [[20, -2], [15, 0], [13, 3], [9, 9]],
    [[2, 20], [0, 14], [4, 11], [1, 8]],
    [[11, -1], [6, -2], [5, 3], [0, 5]],
    [[20, 16], [13, 14], [10, 17], [5, 13]],
    [[-20, -2], [-15, 0], [-12, 6], [-7, 8]]
];

/**
 * Draw a gun barrel pointing right, from its pivot.
 * @param {Phaser.GameObjects.Graphics} graphics
 */
export function drawBarrel(graphics) {
    graphics.fillStyle(0x34495e, 1); // Darker gray for barrel (unchanged)
    graphics.fillRect(0, -3, 25, 6); // 25px long, 6px wide
    graphics.lineStyle(1, 0x5d6d7e, 1); // Use same medium gray for outline
    graphics.strokeRect(0, -3, 25, 6);
}

/**
 * Draw a base with the damage it has taken: the first hit cracks it, then more cracks appear
 * and chunks break off its edge as its health falls.
 * @param {Pick<BaseSprite, 'hull' | 'gunMount' | 'cracks'>} base
 * @param {string} team
 * @param {number} health - 0 to 100
 */
export function drawBase(base, team, health) {
    /** Cracks are nearly black, to show on every team colour. */
    const CRACK_COLOR = 0x0d1520;

    // The team colour, filled with a slightly darker version of it
    const outlineColor = getTeamColorHex(team);
    const { red, green, blue } = Phaser.Display.Color.ValueToColor(outlineColor);
    const fillColor = Phaser.Display.Color.GetColor(Math.max(0, red - 40), Math.max(0, green - 40), Math.max(0, blue - 40));

    // Each player's damage appears in a different order, so damaged bases don't look alike
    const playerNumber = Number(team.replace('player', '')) || 1;
    const lost = new Set(CHUNK_HEALTH.filter(limit => health <= limit)
        .map((_, i) => CHUNK_ORDER[(playerNumber + i) % CHUNK_ORDER.length]));
    const crackCount = Math.ceil((1 - health / 100) * CRACKS.length);

    const outline = hullOutline(lost);
    base.hull.clear();
    base.hull.fillStyle(fillColor, 1);
    base.hull.fillPoints(outline, true);
    base.hull.lineStyle(3, outlineColor, 1);
    base.hull.strokePoints(outline, true, true);

    base.gunMount.clear();
    base.gunMount.fillStyle(fillColor, 1);
    base.gunMount.fillCircle(0, -5, 12);
    base.gunMount.lineStyle(2, outlineColor, 1);
    base.gunMount.strokeCircle(0, -5, 12);

    base.cracks.clear();
    base.cracks.lineStyle(1.5, CRACK_COLOR, 0.9);
    for (let i = 0; i < crackCount; i++) {
        // Steps of 3 spread the cracks around the base
        base.cracks.strokePoints(toPoints(CRACKS[(playerNumber + i * 3) % CRACKS.length]));
    }
}

/**
 * The outline of the hull, clockwise from its bottom left corner, with notches for lost chunks.
 * @param {Set<string>} lost - Keys of CHUNKS
 * @returns {Phaser.Math.Vector2[]}
 */
function hullOutline(lost) {
    /** Angle between points around the dome, in degrees. */
    const ARC_STEP = 6;

    const points = [[-HULL_RADIUS, HULL_BOTTOM]];
    if (lost.has('leftWall')) points.push(...CHUNKS.leftWall);
    for (let degrees = 180; degrees <= 360; degrees += ARC_STEP) {
        const angle = Phaser.Math.DegToRad(degrees);
        const x = Math.cos(angle) * HULL_RADIUS;
        // A notch replaces the part of the dome between its ends
        const side = x < 0 ? 'leftShoulder' : 'rightShoulder';
        if (lost.has(side) && Math.abs(x) >= 8 && Math.abs(x) <= 18) {
            if (!points.includes(CHUNKS[side][0])) points.push(...CHUNKS[side]);
            continue;
        }
        points.push([x, Math.sin(angle) * HULL_RADIUS]);
    }
    if (lost.has('rightWall')) points.push(...CHUNKS.rightWall);
    points.push([HULL_RADIUS, HULL_BOTTOM]);
    return toPoints(points);
}

/**
 * @param {number[][]} pairs - [x, y] pairs
 * @returns {Phaser.Math.Vector2[]}
 */
function toPoints(pairs) {
    return pairs.map(([x, y]) => new Phaser.Math.Vector2(x, y));
}
