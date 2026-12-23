// turret.js
// Player gun turret graphics and logic for Rocket Wars

import { getTeamColorHex } from './constants.js';
import { trace } from './logger.js';

/** Shot power range: 10% at the shortest aiming line, 100% at the longest. */
const MIN_POWER = 0.1;
const MAX_POWER = 1.0;

/**
 * Create a gun turret with interactive aiming capabilities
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
    
    // Add aiming state tracking
    turret.isAiming = false;
    turret.aimingLine = null;
    turret.currentPower = 0.5; // Default to 50% power
    turret.aimTooltip = null; // Add tooltip reference
    turret.tooltipTimer = null; // Add timer reference for delayed tooltip hiding
    turret.minDistance = 0; // Will be calculated when aiming starts
    turret.maxDistance = 0; // Will be calculated when aiming starts
    
    // Add keyboard aiming state properties
    turret.isKeyboardAiming = false;
    turret.keyboardAngle = -45; // Default angle: 45 degrees upward
    turret.keyboardPower = 0.5; // Default power: 50%

    // The last shot locked in ({angle, power}), shown as a ghost line while aiming
    turret.lastShot = null;
    turret.ghostLine = null;
    // While aiming by dragging: added to the pointer so the aim starts from the previous one
    turret.dragOffset = null;

    // Method to lock tooltip position to current screen coordinates
    turret.lockTooltipPosition = function() {
        if (this.aimTooltip && this.aimTooltip.visible) {
            // Get current screen position before changing scroll factor
            const camera = scene.cameras.main;
            const currentScreenX = this.aimTooltip.x - camera.scrollX;
            const currentScreenY = this.aimTooltip.y - camera.scrollY;
            
            // Make tooltip stay fixed on screen regardless of camera movement
            this.aimTooltip.setScrollFactor(0);
            
            // Set position to maintain the same visual location on screen
            this.aimTooltip.x = currentScreenX;
            this.aimTooltip.y = currentScreenY;
        }
    };

    // Method to create or update the aiming tooltip
    turret.createOrUpdateTooltip = function(angle, power, aimLineEndX, aimLineEndY) {
        if (!this.aimTooltip) {
            // Create tooltip container
            this.aimTooltip = scene.add.container(0, 0);
            
            // Create background rectangle to match status panel style
            const bg = scene.add.graphics();
            bg.fillStyle(0x000000, 0.8);
            bg.lineStyle(2, 0xffffff, 0.6);
            bg.fillRoundedRect(-35, -25, 70, 50, 8);
            bg.strokeRoundedRect(-35, -25, 70, 50, 8);
            
            // Create text to match status panel style
            const text = scene.add.text(0, 0, '', {
                fontSize: '1rem',
                color: '#ffffff',
                align: 'center'
            }).setOrigin(0.5, 0.5);
            
            this.aimTooltip.add([bg, text]);
            /** @type {any} */ (this.aimTooltip).text = text; // Store reference for updates
        }
        
        // Reset scroll factor to follow world coordinates (aiming line tip position) while aiming
        this.aimTooltip.setScrollFactor(1);
        
        // Update tooltip content
        const angleDegrees = Phaser.Math.RadToDeg(angle);
        
        // Convert to 0-90° where 90° is straight up and 0° is horizontal
        let displayAngle;
        
        if (angleDegrees <= -90) {
            // Left side: -180° to -90° maps to 0° to 90°
            displayAngle = Math.round(angleDegrees + 180);
        } else {
            // Right side: -90° to 0° maps to 90° to 0° (abs converts negative angles to positive elevation angles)
            displayAngle = Math.round(Math.abs(angleDegrees));
        }
        
        const powerPercent = Math.round(power * 100);
        /** @type {any} */ (this.aimTooltip).text.setText(`${displayAngle}°\n${powerPercent}%`);
        
        // Position tooltip away from aiming line tip, offset towards screen center for touch usability
        const camera = scene.cameras.main;
        const screenCenterX = camera.scrollX + camera.width / 2;
        const screenCenterY = camera.scrollY + camera.height / 2;
        
        // Calculate direction from aiming line tip towards screen center
        const towardsCenterX = screenCenterX - aimLineEndX;
        const towardsCenterY = screenCenterY - aimLineEndY;
        const towardsCenterLength = Math.sqrt(towardsCenterX * towardsCenterX + towardsCenterY * towardsCenterY);
        
        // Normalize the direction vector
        let directionX = 0;
        let directionY = -1; // Default to upward if we're at screen center
        if (towardsCenterLength > 0) {
            directionX = towardsCenterX / towardsCenterLength;
            directionY = towardsCenterY / towardsCenterLength;
        }
        
        // Position tooltip 150px away from aiming line tip in the direction towards screen center
        const tooltipDistance = 150;
        let tooltipX = aimLineEndX + (directionX * tooltipDistance);
        let tooltipY = aimLineEndY + (directionY * tooltipDistance);
        
        // Ensure tooltip stays within viewport bounds with padding
        const padding = 50;
        const viewportLeft = camera.scrollX + padding;
        const viewportRight = camera.scrollX + camera.width - padding;
        const viewportTop = camera.scrollY + padding;
        const viewportBottom = camera.scrollY + camera.height - padding;
        
        tooltipX = Phaser.Math.Clamp(tooltipX, viewportLeft, viewportRight);
        tooltipY = Phaser.Math.Clamp(tooltipY, viewportTop, viewportBottom);
        
        this.aimTooltip.x = tooltipX;
        this.aimTooltip.y = tooltipY;
        
        // Make sure tooltip stays visible
        this.aimTooltip.setVisible(true);
    };

    // Method to hide the tooltip with optional delay and fade
    turret.hideTooltip = function(delayMs = 0, fadeMs = 0) {
        const turret = /** @type {TurretContainer} */ (this);
        if (turret.aimTooltip) {
            if (delayMs === 0 && fadeMs === 0) {
                // Immediate hide (for interruptions like clicking elsewhere)
                turret.aimTooltip.setVisible(false);
                // Clear any existing timers
                if (turret.tooltipTimer) {
                    turret.tooltipTimer.destroy();
                    turret.tooltipTimer = null;
                }
            } else {
                // Delayed hide with fade effect
                turret.tooltipTimer = scene.time.delayedCall(delayMs, () => {
                    if (turret.aimTooltip && turret.aimTooltip.visible) {
                        // Fade out over specified duration
                        scene.tweens.add({
                            targets: turret.aimTooltip,
                            alpha: 0,
                            duration: fadeMs,
                            ease: 'Power2',
                            onComplete: () => {
                                if (turret.aimTooltip) {
                                    turret.aimTooltip.setVisible(false);
                                    turret.aimTooltip.setAlpha(1); // Reset alpha for next use
                                }
                            }
                        });
                    }
                });
            }
        }
    };
    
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
    
    // Method to start aiming
    turret.startAiming = function() {
        this.isAiming = true;
        
        // Calculate responsive distances once when aiming starts (based on current screen size)
        const camera = scene.cameras.main;
        const screenSize = Math.min(camera.width, camera.height);
        this.minDistance = Math.max(40, screenSize * 0.05);  // At least 40px, or 5% of screen
        this.maxDistance = Math.max(120, screenSize * 0.3); // At least 120px, or 30% of screen
        trace(`🔫 Turret aiming on screenSize=${screenSize} with responsive distances: min=${this.minDistance}, max=${this.maxDistance}`);
        
        // The ghost line first, so the aiming line draws over it
        if (!this.ghostLine) {
            this.ghostLine = scene.add.graphics();
        }
        this.drawGhostLine();

        // Create aiming line graphics
        if (!this.aimingLine) {
            this.aimingLine = scene.add.graphics();
        }
    };

    // Method to draw a faint line where the last shot was aimed, to adjust from
    turret.drawGhostLine = function() {
        /** How faded the ghost line is. */
        const GHOST_ALPHA = 0.35;

        const turret = /** @type {TurretContainer} */ (this);
        turret.ghostLine.clear();
        if (!turret.lastShot) return;
        const { tipX, tipY, endX, endY } = turret.aimLineEnds(turret.lastShot.angle, turret.lastShot.power);
        turret.ghostLine.lineStyle(3, 0xffffff, GHOST_ALPHA);
        turret.ghostLine.lineBetween(tipX, tipY, endX, endY);
    };

    // Method to start aiming by dragging from a pointer position: the aim starts where it was
    // last left (as keyboard aiming does) and moves with the pointer from there, so releasing
    // without moving repeats it exactly and small moves make small changes.
    turret.startDragAim = function(worldX, worldY) {
        const turret = /** @type {TurretContainer} */ (this);
        const angle = Phaser.Math.DegToRad(turret.keyboardAngle);
        // The pointer position that gives the previous aim (the inverse of updateAim)
        const share = (Phaser.Math.Clamp(turret.keyboardPower, MIN_POWER, MAX_POWER) - MIN_POWER) / (MAX_POWER - MIN_POWER);
        const distance = turret.minDistance + (turret.maxDistance - turret.minDistance) * share;
        const aimX = turret.x + Math.cos(angle) * distance;
        const aimY = turret.y - 5 + Math.sin(angle) * distance; // -5 for barrel Y offset
        turret.dragOffset = { x: aimX - worldX, y: aimY - worldY };
        turret.updateAim(worldX, worldY);
    };
    
    // Method to update aim based on world coordinates
    turret.updateAim = function(worldX, worldY) {
        const turret = /** @type {TurretContainer} */ (this);
        if (!turret.isAiming) return;
        if (turret.dragOffset) {
            worldX += turret.dragOffset.x;
            worldY += turret.dragOffset.y;
        }

        // Calculate angle from turret to target point
        const deltaX = worldX - turret.x;
        const deltaY = worldY - (turret.y - 5); // -5 for barrel Y offset
        const angleInRadians = Math.atan2(deltaY, deltaX);
        let angleInDegrees = Phaser.Math.RadToDeg(angleInRadians);
        
        // Calculate power based on distance from turret using pre-calculated responsive distances
        const distanceFromTurret = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

        // Use the responsive distances calculated when aiming started
        const clampedDistance = Math.max(turret.minDistance, Math.min(turret.maxDistance, distanceFromTurret));
        const power = MIN_POWER + (MAX_POWER - MIN_POWER) * ((clampedDistance - turret.minDistance) / (turret.maxDistance - turret.minDistance));
        
        // Store power for shooting
        turret.currentPower = power;
        
        // Normalize angle to -180 to +180 range
        while (angleInDegrees > 180) angleInDegrees -= 360;
        while (angleInDegrees < -180) angleInDegrees += 360;
        
        // If angle is in bottom half (positive Y, meaning below turret), 
        // clamp to nearest valid angle based on which side of turret the mouse is on
        if (deltaY > 0) {
            // Mouse is below turret - snap to nearest edge based on X position
            if (deltaX <= 0) {
                // Mouse is on left side or directly below -> snap to -180° (left)
                angleInDegrees = -180;
            } else {
                // Mouse is on right side -> snap to 0° (right)  
                angleInDegrees = 0;
            }
        }
        
        // Set gun angle (with clamping to -180° to 0° range)
        const clampedAngle = turret.setGunAngle(angleInDegrees);
        
        // Draw aiming line and update tooltip using helper method
        turret.drawAimingLineAndTooltip(Phaser.Math.DegToRad(clampedAngle), power, false);
    };

    // Helper method to draw aiming line and update tooltip
    turret.drawAimingLineAndTooltip = function(angle, power, _isKeyboardMode = false) {
        const turret = /** @type {TurretContainer} */ (this);
        
        // Clear previous aiming line
        turret.aimingLine.clear();
        
        // Color intensity based on power (more red = more power) for all aiming modes
        const powerColor = Phaser.Display.Color.Interpolate.ColorWithColor(
            Phaser.Display.Color.ValueToColor(0xffff00), // Yellow (low power)
            Phaser.Display.Color.ValueToColor(0xff4444), // Red (high power)
            100,
            Math.floor(power * 100)
        );
        const colorValue = Phaser.Display.Color.ObjectToColor(powerColor).color;
        
        // Set line style (consistent alpha for all aiming modes)
        turret.aimingLine.lineStyle(3, colorValue, 0.9);

        const { tipX, tipY, endX, endY } = turret.aimLineEnds(angle, power);
        turret.aimingLine.lineBetween(tipX, tipY, endX, endY);

        // Update tooltip with current angle and power
        turret.createOrUpdateTooltip(angle, power, endX, endY);
    };

    // Method to find where an aiming line starts (the gun tip) and ends, for an angle in
    // radians and a power: its length grows with power, within the responsive distances
    turret.aimLineEnds = function(angle, power) {
        const turret = /** @type {TurretContainer} */ (this);
        const barrelLength = 25;
        const tipX = turret.x + Math.cos(angle) * barrelLength;
        const tipY = turret.y - 5 + Math.sin(angle) * barrelLength; // -5 for barrel Y offset
        const lineLength = turret.minDistance + (turret.maxDistance - turret.minDistance) * power;
        return { tipX, tipY, endX: tipX + Math.cos(angle) * lineLength, endY: tipY + Math.sin(angle) * lineLength };
    };
    
    // Method to stop aiming
    turret.stopAiming = function() {
        const turret = /** @type {TurretContainer} */ (this);
        turret.isAiming = false;
        // Otherwise arrow keys keep adjusting the aim during a later mouse aim
        turret.isKeyboardAiming = false;
        turret.dragOffset = null;
        if (turret.aimingLine) {
            turret.aimingLine.clear();
        }
        turret.ghostLine?.clear();
        // Lock tooltip position to current screen coordinates but don't start fade timer yet
        // Tooltip will fade when projectile finishes its flight
        turret.lockTooltipPosition();
        
        const finalAngle = turret.barrel.rotation;
        const finalPower = turret.currentPower || 0.5; // Default to 50% power if not set
        
        // Store the final angle and power in keyboard aiming properties for next turn
        // Convert radians to degrees for keyboard aiming storage
        turret.keyboardAngle = Phaser.Math.RadToDeg(finalAngle);
        turret.keyboardPower = finalPower;
        
        trace(`💾 Stored aiming preferences - angle: ${turret.keyboardAngle.toFixed(1)}°, power: ${Math.round(turret.keyboardPower * 100)}%`);
        
        return {
            angle: finalAngle,
            power: finalPower
        };
    };
    
    // Method to show the damage taken, for a health of 0 to 100
    turret.updateHealthDisplay = function(health) {
        drawTurret(/** @type {TurretContainer} */ (this), darkerColor, color, Math.max(0, Math.min(100, health)));
    };

    // Method to start keyboard aiming
    turret.startKeyboardAiming = function() {
        const turret = /** @type {TurretContainer} */ (this);
        trace(`⌨️ Starting keyboard aiming for ${turret.team}`);
        
        // Start standard aiming first
        turret.startAiming();
        
        // Set keyboard aiming mode
        turret.isKeyboardAiming = true;
        
        // Set gun angle to stored keyboard angle (convert degrees to radians)
        const angleInRadians = Phaser.Math.DegToRad(turret.keyboardAngle);
        turret.setGunAngle(turret.keyboardAngle);
        
        // Set current power to stored keyboard power
        turret.currentPower = turret.keyboardPower;
        
        // Draw aiming line and update tooltip using helper method
        turret.drawAimingLineAndTooltip(angleInRadians, turret.currentPower, true);
        
        trace(`⌨️ Keyboard aiming initialized - angle: ${turret.keyboardAngle}°, power: ${Math.round(turret.currentPower * 100)}%`);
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
