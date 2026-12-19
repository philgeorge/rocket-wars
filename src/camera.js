// camera.js
// Camera controls and operations for Rocket Wars

import { setupInputManager } from './input/inputManager.js';
import { info } from './logger.js';
import { scaleLerp } from './frameTime.js';

/**
 * Camera controls object with methods and state
 * @typedef {Object} CameraControls
 * @property {Object} input - Input manager for mouse and keyboard
 * @property {boolean} followingProjectile - Flag to disable manual controls during projectile flight
 * @property {Function} disable - Disable camera controls for player setup
 * @property {Function} enable - Re-enable camera controls after player setup
 */

/**
 * Setup camera controls and input handling for the game scene
 * @param {Phaser.Scene & {turrets?: any[], currentPlayerTurret?: any, projectiles?: any[], gameState?: any, environmentPanel?: any, playerStatsPanel?: any, cameraControls?: any, onShoot?: Function, startPlayerAiming?: Function, stopAimingAndShoot?: Function}} scene - The Phaser scene
 * @param {Function} onShoot - Callback function called when player shoots (receives turret and shoot data)
 * @returns {CameraControls} Camera controls object
 */
export function setupCameraAndInput(scene, onShoot) {
    // Setup input manager for mouse and keyboard
    const inputManager = setupInputManager(scene, onShoot);
    
    // Return camera controls object
    return {
        input: inputManager,
        followingProjectile: false,  // Flag to disable manual camera controls during projectile flight
        
        // Methods to enable/disable camera controls during setup
        disable: () => {
            info('🚫 Disabling camera controls for player setup');
            inputManager.disable();
        },
        
        enable: () => {
            info('✅ Re-enabling camera controls after player setup');
            const newInputManager = inputManager.enable();
            // Return updated camera controls with new input manager
            return {
                input: newInputManager,
                followingProjectile: false,
                disable: () => {
                    newInputManager.disable();
                },
                enable: () => {
                    return setupCameraAndInput(scene, onShoot);
                }
            };
        }
    };
}

/**
 * Update camera to follow the active projectile smoothly.
 * The camera eases towards a point slightly ahead of the projectile. Easing is scaled by
 * elapsed time so it feels the same at 30fps, 60fps or 120Hz.
 * @param {Phaser.Scene & {cameraControls?: any}} scene - The Phaser scene
 * @param {Array} projectiles - Array of active projectiles
 */
export function updateProjectileCamera(scene, projectiles) {
    if (projectiles.length === 0) {
        return;
    }

    // Follow the first projectile in the list
    const activeProjectile = projectiles[0];
    const body = activeProjectile.body;
    if (!body || !body.velocity) {
        return;
    }

    const camera = scene.cameras.main;

    // A turn-start pan may still be running if the player fired quickly: it would fight the follow
    if (camera.panEffect && camera.panEffect.isRunning) {
        camera.panEffect.reset();
    }

    const vx = body.velocity.x;
    const vy = body.velocity.y;
    const speed = Math.sqrt(vx * vx + vy * vy);

    // Look ahead in the direction of travel. The lead shrinks smoothly as the projectile slows
    // (for example at the top of its arc) instead of switching on and off at a speed threshold.
    const maxLead = 100;
    const leadAmount = speed > 0 ? Math.min(1, speed / 400) * maxLead / speed : 0;
    const targetX = activeProjectile.x + vx * leadAmount;
    const targetY = activeProjectile.y + vy * leadAmount;

    const currentX = camera.scrollX + camera.width / 2;
    const currentY = camera.scrollY + camera.height / 2;

    // 0.08 of the remaining distance per 60fps frame, adjusted for the actual frame time
    const lerp = scaleLerp(0.08);
    camera.centerOn(currentX + (targetX - currentX) * lerp, currentY + (targetY - currentY) * lerp);

    if (scene.cameraControls) {
        scene.cameraControls.followingProjectile = true;
    }
}

/**
 * Handle keyboard camera movement and input in the update loop
 * @param {Phaser.Scene & {cameraControls?: any}} scene - The Phaser scene
 */
export function updateKeyboardCamera(scene) {
    // Update input manager (handles both mouse momentum and keyboard input)
    if (scene.cameraControls && scene.cameraControls.input) {
        scene.cameraControls.input.update();
    }
}

/**
 * Setup camera bounds and physics world bounds for the game
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {number} worldWidth - World width in pixels
 * @param {number} worldHeight - World height in pixels
 */
export function setupWorldBounds(scene, worldWidth, worldHeight) {
    info(`Setting up world bounds: ${worldWidth}x${worldHeight}px`);
    
    // Set camera bounds to the world size
    scene.cameras.main.setBounds(0, 0, worldWidth, worldHeight);
    
    // Set physics world bounds
    scene.physics.world.setBounds(0, 0, worldWidth, worldHeight);
}
