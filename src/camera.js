// camera.js
// Camera controls and operations for Rocket Wars

import { setupInputManager } from './input/inputManager.js';
import { info } from './logger.js';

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
