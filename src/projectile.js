// projectile.js
// Projectile physics and graphics for Rocket Wars

import { info } from './logger.js';
import { getTeamColorHex } from './constants.js';
import { launch, PROJECTILE_RADIUS } from './core/trajectory.js';

/**
 * Create a projectile with physics and visual trail
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {number} startX - Starting X position
 * @param {number} startY - Starting Y position
 * @param {number} angle - Launch angle in radians
 * @param {number} power - Launch power (0.1 to 1.0)
 * @param {string} [team] - Team key of firing turret so projectile/trail use player colour
 * @param {import('./core/bonusItems.js').SpecialShot|null} [special] - A heavy shot is drawn bigger, and a cluster shot as three together
 * @returns {Phaser.GameObjects.Graphics & {flight: import('./core/trajectory.js').Flight, trail: Array<{x: number, y: number, time: number}>, maxTrailLength: number, isProjectile: boolean, startTime: number, trailGraphics?: Phaser.GameObjects.Graphics, firingTurret?: any, baseColor?: number, sizeScale?: number}}
 */
export function createProjectile(scene, startX, startY, angle, power, team, special = null) {
    // Create projectile graphics (small rocket/bullet)
    const projectile = /** @type {Phaser.GameObjects.Graphics & {flight: import('./core/trajectory.js').Flight, trail: Array<{x: number, y: number, time: number}>, maxTrailLength: number, isProjectile: boolean, startTime: number, trailGraphics?: Phaser.GameObjects.Graphics, firingTurret?: any, baseColor?: number, sizeScale?: number}} */ (scene.add.graphics());

    // Team colour (red if not supplied)
    projectile.baseColor = team ? getTeamColorHex(team) : 0xff6b6b;
    drawMissile(projectile, special);

    // Position at start location
    projectile.x = startX;
    projectile.y = startY;
    
    // Flight is simulated in core/trajectory.js; this object only draws it
    projectile.flight = launch(startX, startY, angle, power);

    // Add trail effect
    projectile.trail = [];
    projectile.maxTrailLength = 60; // Cap only: trail length is set by TRAIL_DURATION_MS
    
    // Store projectile data
    projectile.isProjectile = true;
    projectile.startTime = scene.time.now;
    
    return projectile;
}

/**
 * Draw a missile, replacing how it was drawn before.
 * @param {Phaser.GameObjects.Graphics & {baseColor?: number, sizeScale?: number}} projectile
 * @param {import('./core/bonusItems.js').SpecialShot|null} special
 */
export function drawMissile(projectile, special) {
    /** How much bigger special shots and their trails are drawn. */
    const SCALES = { heavy: 2.4, cluster: 1.3 };

    const scale = special ? SCALES[special] : 1;
    projectile.sizeScale = scale;
    const radius = PROJECTILE_RADIUS * scale;
    // The three in a cluster touch each other until they split
    const centres = special === 'cluster' ? [[0, -radius * 1.15], [-radius, radius * 0.6], [radius, radius * 0.6]] : [[0, 0]];

    // Lighter and darker variants of the team colour for simple contrast
    const { red, green, blue } = Phaser.Display.Color.ValueToColor(projectile.baseColor ?? 0xff6b6b);
    const shade = (/** @type {number} */ change) => {
        const [r, g, b] = [red, green, blue].map(value => Math.max(0, Math.min(255, value + change)));
        return Phaser.Display.Color.GetColor(r, g, b);
    };
    projectile.clear();
    projectile.fillStyle(shade(40), 1);
    projectile.lineStyle(special === 'heavy' ? 2 : 1, shade(-40), 1);
    for (const [x, y] of centres) {
        projectile.fillCircle(x, y, radius);
        projectile.strokeCircle(x, y, radius);
    }
}

/**
 * Update projectile trail with current position
 * @param {Phaser.GameObjects.Graphics & {trail: Array<{x: number, y: number, time: number}>, maxTrailLength: number}} projectile
 */
export function updateProjectileTrail(projectile) {
    const TRAIL_DURATION_MS = 250; // How much recent flight path the trail shows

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
 * @param {Phaser.GameObjects.Graphics & {trail: Array<{x: number, y: number, time: number}>, trailGraphics?: Phaser.GameObjects.Graphics, baseColor?: number, sizeScale?: number}} projectile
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
        const lineWidth = alpha * 2 * (projectile.sizeScale ?? 1); // Thicker lines at front of trail
        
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
 * Clean up projectile and its associated graphics objects
 * @param {Phaser.GameObjects.Graphics & {trail?: Array, trailGraphics?: Phaser.GameObjects.Graphics}} projectile - The projectile to clean up
 * @returns {void}
 */
export function cleanupProjectile(projectile) {
    if (projectile.trailGraphics) {
        projectile.trailGraphics.destroy();
    }
    projectile.destroy();
}

