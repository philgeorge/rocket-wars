// projectile.js
// Projectile physics and graphics for Rocket Wars

import { checkChunkedTerrainCollision } from './chunkedLandscape.js';
import { info, trace } from './logger.js';
import { getTeamColorHex } from './constants.js';
import { blastDamage, directHitDamage, findDirectHit, velocityFactor } from './core/damage.js';

const TRAIL_DURATION_MS = 250; // How much recent flight path the trail shows

/**
 * Create a projectile with physics and visual trail
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {number} startX - Starting X position
 * @param {number} startY - Starting Y position
 * @param {number} angle - Launch angle in radians
 * @param {number} power - Launch power (0.1 to 1.0)
 * @param {string} [team] - Team key of firing turret so projectile/trail use player colour
 * @returns {Phaser.GameObjects.Graphics & {trail: Array<{x: number, y: number, time: number}>, maxTrailLength: number, isProjectile: boolean, startTime: number, maxFlightTime: number, trailGraphics?: Phaser.GameObjects.Graphics, firingTurret?: any, baseColor?: number}}
 */
export function createProjectile(scene, startX, startY, angle, power, team) {
    // Create projectile graphics (small rocket/bullet)
    const projectile = /** @type {Phaser.GameObjects.Graphics & {trail: Array<{x: number, y: number, time: number}>, maxTrailLength: number, isProjectile: boolean, startTime: number, maxFlightTime: number, trailGraphics?: Phaser.GameObjects.Graphics, firingTurret?: any, baseColor?: number}} */ (scene.add.graphics());

    // Resolve team colour (fallback to existing red if not supplied)
    const baseColor = team ? getTeamColorHex(team) : 0xff6b6b;
    projectile.baseColor = baseColor;

    // Derive lighter & darker variants for simple contrast
    const colorObj = Phaser.Display.Color.ValueToColor(baseColor);
    const lighter = Phaser.Display.Color.ObjectToColor({
        r: Math.min(255, colorObj.red + 40),
        g: Math.min(255, colorObj.green + 40),
        b: Math.min(255, colorObj.blue + 40)
    }).color;
    const darker = Phaser.Display.Color.ObjectToColor({
        r: Math.max(0, colorObj.red - 40),
        g: Math.max(0, colorObj.green - 40),
        b: Math.max(0, colorObj.blue - 40)
    }).color;

    // Draw projectile using team colour theme
    projectile.fillStyle(lighter, 1);
    projectile.fillCircle(0, 0, 3); // 3px radius circle
    projectile.lineStyle(1, darker, 1);
    projectile.strokeCircle(0, 0, 3);
    
    // Position at start location
    projectile.x = startX;
    projectile.y = startY;
    
    // Enable physics on the projectile
    scene.physics.add.existing(projectile);
    /** @type {Phaser.Physics.Arcade.Body} */ (projectile.body).setCircle(3); // Set physics body to match visual circle
    
    // Calculate initial velocity based on angle and power
    // Power ranges from 0.1 to 1.0, let's scale it to reasonable velocity
    const baseVelocity = 100; // Base velocity (pixels per second)
    const maxVelocity = 2000; // Maximum velocity at full power
    const velocity = baseVelocity + (maxVelocity - baseVelocity) * power;
    
    // Convert angle and power to velocity components
    const velocityX = Math.cos(angle) * velocity;
    const velocityY = Math.sin(angle) * velocity;
    
    // Set initial velocity
    /** @type {Phaser.Physics.Arcade.Body} */ (projectile.body).setVelocity(velocityX, velocityY);
    
    // Add some bounce (optional - projectiles can bounce off terrain)
    /** @type {Phaser.Physics.Arcade.Body} */ (projectile.body).setBounce(0.3, 0.3);
    
    // Add trail effect
    projectile.trail = [];
    projectile.maxTrailLength = 60; // Cap only: trail length is set by TRAIL_DURATION_MS
    
    // Store projectile data
    projectile.isProjectile = true;
    projectile.startTime = scene.time.now;
    projectile.maxFlightTime = 10000; // 10 seconds max flight time
    
    return projectile;
}

/**
 * Update projectile trail with current position
 * @param {Phaser.GameObjects.Graphics & {trail: Array<{x: number, y: number, time: number}>, maxTrailLength: number}} projectile
 */
export function updateProjectileTrail(projectile) {
    // Add current position to trail
    const now = Date.now();
    projectile.trail.push({
        x: projectile.x,
        y: projectile.y,
        time: now
    });
    
    // Keep a fixed duration of trail (15 frames at 60fps) so it looks the same at any refresh rate,
    // with maxTrailLength as a safety cap
    const cutoff = now - TRAIL_DURATION_MS;
    while (projectile.trail.length > 2 && (projectile.trail[0].time < cutoff || projectile.trail.length > projectile.maxTrailLength)) {
        projectile.trail.shift();
    }
}

/**
 * Draw projectile trail as a single connected path with gradient effect
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {Phaser.GameObjects.Graphics & {trail: Array<{x: number, y: number, time: number}>, trailGraphics?: Phaser.GameObjects.Graphics, baseColor?: number}} projectile
 */
export function drawProjectileTrail(scene, projectile) {
    if (!projectile.trailGraphics) {
        projectile.trailGraphics = scene.add.graphics();
    }
    
    projectile.trailGraphics.clear();
    
    if (projectile.trail.length < 2) return;
    
    // Optimized: Draw trail as segments with varying thickness for better performance
    // Use fewer segments but with better visual effect
    const numSegments = Math.ceil(projectile.trail.length / 2); // Reduce segments by half
    
    for (let seg = 0; seg < numSegments; seg++) {
        const startIdx = seg * 2;
        const endIdx = Math.min(startIdx + 2, projectile.trail.length - 1);
        
        if (startIdx >= projectile.trail.length - 1) break;
        
        const alpha = (seg + 1) / numSegments; // Fade from 0 to 1
        const lineWidth = alpha * 2; // Thicker lines at front of trail
        
        // Use the stored baseColor (player colour). Slightly fade earlier segments.
        projectile.trailGraphics.lineStyle(lineWidth, projectile.baseColor || 0xff6b6b, alpha * 0.6);
        projectile.trailGraphics.beginPath();
        
        // Start the path
        projectile.trailGraphics.moveTo(projectile.trail[startIdx].x, projectile.trail[startIdx].y);
        
        // Connect to next points
        for (let i = startIdx + 1; i <= endIdx; i++) {
            projectile.trailGraphics.lineTo(projectile.trail[i].x, projectile.trail[i].y);
        }
        
        projectile.trailGraphics.strokePath();
    }
}

/**
 * Create explosion effect with concentric rings
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {number} x - Explosion X coordinate
 * @param {number} y - Explosion Y coordinate
 * @param {number} [radius=80] - Maximum explosion radius
 * @param {string} [hitType='turret'] - Type of hit ('terrain' or 'turret') for shake intensity
 * @returns {null}
 */
export function createExplosion(scene, x, y, radius = 80, hitType = 'turret') {
    info(`💥 Creating explosion at (${Math.round(x)}, ${Math.round(y)}) with radius ${radius}`);
    
    // Define explosion ring colors (from center outward)
    const ringColors = [
        0xffffff, // White core
        0xffff99, // Bright yellow
        0xff9933, // Orange
        0xff6666, // Red
        0x996633  // Brown smoke
    ];
    
    // Create multiple concentric rings
    const numRings = 3; // Reduced from 4 for better performance
    const explosionDuration = 800; // 0.8 seconds
    
    for (let ringIndex = 0; ringIndex < numRings; ringIndex++) {
        // Create graphics object for this ring
        const ringGraphics = scene.add.graphics();
        
        // Calculate ring properties
        const ringDelay = ringIndex * 80; // Stagger ring appearances
        const ringColor = ringColors[ringIndex % ringColors.length];
        const finalRadius = radius * (1 - ringIndex * 0.15); // Smaller rings for inner ones
        
        // Position the ring at explosion center
        ringGraphics.x = x;
        ringGraphics.y = y;
        
        // Start ring animation after delay
        scene.time.delayedCall(ringDelay, () => {
            // Animate the ring expanding and fading
            scene.tweens.add({
                targets: ringGraphics,
                scaleX: { from: 0.1, to: 2.0 },
                scaleY: { from: 0.1, to: 2.0 },
                alpha: { from: 0.9, to: 0.0 },
                duration: explosionDuration - ringDelay,
                ease: 'Power2',
                onUpdate: (tween) => {
                    // Redraw the ring with current scale and alpha
                    const progress = tween.progress;
                    const currentRadius = finalRadius * progress;
                    const currentAlpha = ringGraphics.alpha;
                    const lineWidth = Math.max(1, 6 - progress * 4); // Thicker lines at start
                    
                    ringGraphics.clear();
                    ringGraphics.lineStyle(lineWidth, ringColor, currentAlpha);
                    ringGraphics.strokeCircle(0, 0, currentRadius);
                    
                    // Add some fill for the inner rings
                    if (ringIndex < 2) {
                        const fillAlpha = currentAlpha * 0.3;
                        ringGraphics.fillStyle(ringColor, fillAlpha);
                        ringGraphics.fillCircle(0, 0, currentRadius);
                    }
                },
                onComplete: () => {
                    ringGraphics.destroy();
                }
            });
        });
    }
    
    // Add screen shake effect for impact
    if (scene.cameras && scene.cameras.main) {
        // Reduce shake intensity for terrain hits
        const baseShakeIntensity = Math.min(0.02, radius / 1000); // Scale shake with explosion size
        const shakeIntensity = hitType === 'terrain' ? baseShakeIntensity * 0.5 : baseShakeIntensity;
        scene.cameras.main.shake(200, shakeIntensity);
    }
    
    // Add initial flash effect
    const flashGraphics = scene.add.graphics();
    flashGraphics.x = x;
    flashGraphics.y = y;
    flashGraphics.fillStyle(0xffffff, 0.8);
    flashGraphics.fillCircle(0, 0, radius * 0.3);
    
    // Flash fade out quickly
    scene.tweens.add({
        targets: flashGraphics,
        alpha: { from: 0.8, to: 0 },
        scaleX: { from: 1, to: 1.5 },
        scaleY: { from: 1, to: 1.5 },
        duration: 150,
        ease: 'Power3',
        onComplete: () => flashGraphics.destroy()
    });
    
    // Add radiating sparks
    const numSparks = 6; // Reduced from 8 for better performance
    for (let i = 0; i < numSparks; i++) {
        const sparkGraphics = scene.add.graphics();
        const sparkAngle = (Math.PI * 2 * i) / numSparks + (Math.random() - 0.5) * 0.4;
        const sparkDistance = radius + Math.random() * radius;
        
        sparkGraphics.x = x;
        sparkGraphics.y = y;
        
        // Draw small spark
        sparkGraphics.fillStyle(0xffffff, 0.9);
        sparkGraphics.fillCircle(0, 0, 2);
        
        // Animate spark flying outward
        scene.tweens.add({
            targets: sparkGraphics,
            x: x + Math.cos(sparkAngle) * sparkDistance,
            y: y + Math.sin(sparkAngle) * sparkDistance,
            alpha: { from: 0.9, to: 0 },
            duration: 400 + Math.random() * 200,
            ease: 'Power2',
            onComplete: () => sparkGraphics.destroy()
        });
    }
    
    return null;
}

/**
 * Calculate area-of-effect damage for turrets within explosion radius
 * @param {number} explosionX - X coordinate of explosion center
 * @param {number} explosionY - Y coordinate of explosion center
 * @param {number} explosionRadius - Radius of the explosion
 * @param {Array<any>} turrets - Array of turret objects
 * @returns {Array<{turret: any, damage: number, distance: number}>} Array of affected turrets and damage info
 */
export function calculateAOEDamage(explosionX, explosionY, explosionRadius, turrets) {
    const affected = blastDamage(explosionX, explosionY, explosionRadius, turrets);
    trace(`🎯 AOE at (${explosionX.toFixed(1)}, ${explosionY.toFixed(1)}) r=${explosionRadius.toFixed(1)}: ${affected.map(a => `${a.turret.team} ${a.damage} (d=${a.distance.toFixed(1)})`).join(', ') || 'no turrets'}`);
    return affected;
}

/**
 * Check if projectile collides with terrain, turrets, or world bounds
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {Phaser.GameObjects.Graphics} projectile - The projectile object
 * @param {{points: Array<{x: number, y: number}>, flatBases: Array, chunks?: Array}} landscapeData - Landscape collision data
 * @param {Array<any>} turrets - Array of turret objects to check collision against
 * @returns {{terrain: boolean, turret: any|null, turretDistance?: number, worldBounds: boolean}} Collision results
 */
export function checkProjectileCollisions(scene, projectile, landscapeData, turrets) {
    const collisions = {
        terrain: false,
        turret: null,
        worldBounds: false
    };

    // Check world bounds (allow projectiles to fly above the top of the world)
    const worldBounds = scene.physics.world.bounds;
    if (projectile.x < 0 || projectile.x > worldBounds.width || 
        projectile.y > worldBounds.height) {
        collisions.worldBounds = true;
        return collisions;
    }

    // Check turret collisions
    const hit = findDirectHit(projectile.x, projectile.y, turrets);
    if (hit) {
        collisions.turret = hit.turret;
        collisions.turretDistance = hit.distance; // Store distance for damage calculation
    }

    // Terrain collision check - support both chunked and point-based systems
    if (landscapeData) {
        // Check for chunked terrain first (if available)
        if (landscapeData.chunks) {
            collisions.terrain = checkChunkedTerrainCollision(projectile, landscapeData.chunks);
        } 
        // Fallback to point-based terrain collision
        else if (landscapeData.points) {
            trace(`🔍 Using point-based terrain collision (no chunks available)`);
            const points = landscapeData.points;
            const projectileX = projectile.x;
            const projectileY = projectile.y;
            
            // Find the two closest landscape points to interpolate between
            let leftPoint = null;
            let rightPoint = null;
            
            for (let i = 0; i < points.length - 1; i++) {
                if (points[i].x <= projectileX && points[i + 1].x >= projectileX) {
                    leftPoint = points[i];
                    rightPoint = points[i + 1];
                    break;
                }
            }
            
            if (leftPoint && rightPoint) {
                // Linear interpolation to find ground height at projectile X position
                const t = (projectileX - leftPoint.x) / (rightPoint.x - leftPoint.x);
                const groundY = leftPoint.y + t * (rightPoint.y - leftPoint.y);
                
                // Check if projectile is below ground level (with small tolerance)
                if (projectileY >= groundY - 3) {
                    collisions.terrain = true;
                }
            } else {
                // Fallback to simple ground level check if points not found
                const fallbackGroundLevel = worldBounds.height - 100;
                if (projectileY > fallbackGroundLevel) {
                    collisions.terrain = true;
                }
            }
        }
    }
    
    return collisions;
}

/**
 * Clean up projectile and its associated graphics objects
 * @param {Phaser.GameObjects.Graphics & {trail?: Array, trailGraphics?: Phaser.GameObjects.Graphics, body?: Phaser.Physics.Arcade.Body}} projectile - The projectile to clean up
 * @returns {void}
 */
export function cleanupProjectile(projectile) {
    if (projectile.trailGraphics) {
        projectile.trailGraphics.destroy();
    }
    if (projectile.body) {
        projectile.body.destroy();
    }
    projectile.destroy();
}

/**
 * Calculate damage based on impact accuracy and projectile velocity
 * @param {Phaser.GameObjects.Graphics} projectile - The projectile object
 * @param {any} turret - The turret that was hit
 * @param {number} distance - Distance from projectile to turret center
 * @returns {number} Calculated damage amount (20-50)
 */
export function calculateDamage(projectile, turret, distance) {
    const speedFactor = calculateVelocityFactor(projectile);
    const damage = directHitDamage(distance, speedFactor);
    trace(`🎯 Direct hit on ${turret.team}: ${distance.toFixed(1)}px from centre, speed ${(speedFactor * 100).toFixed(1)}% -> ${damage} damage`);
    return damage;
}

/**
 * Calculate velocity factor from projectile speed
 * @param {Phaser.GameObjects.Graphics} projectile - The projectile object
 * @returns {number} Velocity factor (0.0-1.0)
 */
export function calculateVelocityFactor(projectile) {
    const velocity = projectile.body?.velocity;
    return velocity ? velocityFactor(Math.hypot(velocity.x, velocity.y)) : 0;
}
