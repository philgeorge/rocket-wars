// turret.js
// Player gun turret graphics and logic for Rocket Wars

import { getTeamColorHex } from './constants.js';
import { DEFAULT_AIM } from './core/aim.js';

/**
 * Create a gun turret
 * @param {Phaser.Scene} scene - The Phaser scene instance
 * @param {number} x - X position for the turret
 * @param {number} y - Y position for the turret
 * @param {string} [team='player1'] - Team identifier (player1, player2, etc.)
 * @returns {TurretContainer} The turret container with attached methods and properties
 */
export function createGunTurret(scene, x, y, team = 'player1') {
    // Create a container to hold all turret parts
    const turret = /** @type {TurretContainer} */ (scene.add.container(x, y));
    
    // Get team color from shared constants
    const color = getTeamColorHex(team);
    
    // Create slightly darker version of team color for fills
    const colorObj = Phaser.Display.Color.ValueToColor(color);
    const darkerColor = Phaser.Display.Color.ObjectToColor({
        r: Math.max(0, colorObj.red - 40),
        g: Math.max(0, colorObj.green - 40), 
        b: Math.max(0, colorObj.blue - 40)
    }).color;
    
    // Create the base (flat-bottomed platform)  
    const base = scene.add.graphics();
    
    // Create the turret body (smaller circle on top)
    const turretBody = scene.add.graphics();
    
    // Cracks from damage, over the base and body but under the barrel
    const cracks = scene.add.graphics();
    
    // Create the gun barrel (rectangle that will rotate)
    const barrel = scene.add.graphics();
    barrel.fillStyle(0x34495e, 1); // Darker gray for barrel (unchanged)
    barrel.fillRect(0, -3, 25, 6); // 25px long, 6px wide
    barrel.lineStyle(1, 0x5d6d7e, 1); // Use same medium gray for outline
    barrel.strokeRect(0, -3, 25, 6);
    
    // Position the barrel at the turret center
    barrel.x = 0;
    barrel.y = -5;
    
    // Add all parts to the container
    turret.add([base, turretBody, cracks, barrel]);
    
    turret.base = base;
    turret.turretBody = turretBody;
    turret.cracks = cracks;
    turret.barrel = barrel;
    turret.team = team;
    drawTurret(turret, darkerColor, color, 100);
    
    // Make the turret interactive (this works even with pointer-events: none on canvas)
    turret.setInteractive(new Phaser.Geom.Circle(0, 0, 30), Phaser.Geom.Circle.Contains);
    
    // Where the human is aiming, and their last shot (see aiming.js)
    turret.aim = { ...DEFAULT_AIM };
    turret.lastShot = null;

    // Method to rotate the gun barrel
    turret.setGunAngle = function(angleInDegrees) {
        // Both turrets can aim from -180° to 0° (upper half-circle, left to right)
        const clampedAngle = Math.max(-180, Math.min(0, angleInDegrees));
        this.barrel.rotation = Phaser.Math.DegToRad(clampedAngle);
        return clampedAngle;
    };
    
    // Method to get the gun tip position (for launching projectiles)
    turret.getGunTipPosition = function() {
        const barrelLength = 25;
        const angle = this.barrel.rotation;
        const tipX = this.x + Math.cos(angle) * barrelLength;
        const tipY = this.y - 5 + Math.sin(angle) * barrelLength; // -5 for barrel Y offset
        return { x: tipX, y: tipY };
    };
    
    // Method to show the damage taken, for a health of 0 to 100
    turret.updateHealthDisplay = function(health) {
        drawTurret(/** @type {TurretContainer} */ (this), darkerColor, color, Math.max(0, Math.min(100, health)));
    };

    // Set initial angle (pointing slightly upward)
    turret.setGunAngle(-15);
    
    return turret;
}

/** Shape of the base, in pixels from the turret's centre: a dome on a box. */
const BASE_RADIUS = 20;
const BASE_BOTTOM = 20;

/** Chunks that can break off the base's edge: the notch each leaves, going clockwise. */
const CHUNKS = {
    leftWall: [[-20, 13], [-14, 10], [-16, 4], [-20, 1]],
    leftShoulder: [[-18, -8.7], [-13, -9], [-14, -14], [-9, -13], [-8, -18.3]],
    rightShoulder: [[8, -18.3], [9, -13], [13, -14], [14, -9], [18, -8.7]],
    rightWall: [[20, 2], [14, 6], [17, 11], [20, 13]]
};

/** The order chunks break off in, which starts from a different one for each player. */
const CHUNK_ORDER = ['rightShoulder', 'leftWall', 'leftShoulder', 'rightWall'];

/** Health at which each chunk breaks off. The last goes when the turret is destroyed. */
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
 * Draw a turret with the damage it has taken: the first hit cracks it, then more cracks appear
 * and chunks break off its edge as its health falls.
 * @param {TurretContainer} turret
 * @param {number} fillColor
 * @param {number} outlineColor
 * @param {number} health - 0 to 100
 */
function drawTurret(turret, fillColor, outlineColor, health) {
    /** Cracks are nearly black, to show on every team colour. */
    const CRACK_COLOR = 0x0d1520;

    // Each player's damage appears in a different order, so damaged turrets don't look alike
    const playerNumber = Number(turret.team.replace('player', '')) || 1;
    const lost = new Set(CHUNK_HEALTH.filter(limit => health <= limit)
        .map((_, i) => CHUNK_ORDER[(playerNumber + i) % CHUNK_ORDER.length]));
    const crackCount = Math.ceil((1 - health / 100) * CRACKS.length);

    const outline = baseOutline(lost);
    turret.base.clear();
    turret.base.fillStyle(fillColor, 1);
    turret.base.fillPoints(outline, true);
    turret.base.lineStyle(3, outlineColor, 1);
    turret.base.strokePoints(outline, true, true);

    turret.turretBody.clear();
    turret.turretBody.fillStyle(fillColor, 1);
    turret.turretBody.fillCircle(0, -5, 12);
    turret.turretBody.lineStyle(2, outlineColor, 1);
    turret.turretBody.strokeCircle(0, -5, 12);

    turret.cracks.clear();
    turret.cracks.lineStyle(1.5, CRACK_COLOR, 0.9);
    for (let i = 0; i < crackCount; i++) {
        // Steps of 3 spread the cracks around the turret
        turret.cracks.strokePoints(toPoints(CRACKS[(playerNumber + i * 3) % CRACKS.length]));
    }
}

/**
 * The outline of the base, clockwise from its bottom left corner, with notches for lost chunks.
 * @param {Set<string>} lost - Keys of CHUNKS
 * @returns {Phaser.Math.Vector2[]}
 */
function baseOutline(lost) {
    /** Angle between points around the dome, in degrees. */
    const ARC_STEP = 6;

    const points = [[-BASE_RADIUS, BASE_BOTTOM]];
    if (lost.has('leftWall')) points.push(...CHUNKS.leftWall);
    for (let degrees = 180; degrees <= 360; degrees += ARC_STEP) {
        const angle = Phaser.Math.DegToRad(degrees);
        const x = Math.cos(angle) * BASE_RADIUS;
        // A notch replaces the part of the dome between its ends
        const side = x < 0 ? 'leftShoulder' : 'rightShoulder';
        if (lost.has(side) && Math.abs(x) >= 8 && Math.abs(x) <= 18) {
            if (!points.includes(CHUNKS[side][0])) points.push(...CHUNKS[side]);
            continue;
        }
        points.push([x, Math.sin(angle) * BASE_RADIUS]);
    }
    if (lost.has('rightWall')) points.push(...CHUNKS.rightWall);
    points.push([BASE_RADIUS, BASE_BOTTOM]);
    return toPoints(points);
}

/**
 * @param {number[][]} pairs - [x, y] pairs
 * @returns {Phaser.Math.Vector2[]}
 */
function toPoints(pairs) {
    return pairs.map(([x, y]) => new Phaser.Math.Vector2(x, y));
}
