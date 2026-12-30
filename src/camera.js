// camera.js
// Camera controls and operations for Rocket Wars

import { dropAimDrag } from './aiming.js';
import { WORLD_HEIGHT } from './constants.js';
import { humanBase } from './humanPlayer.js';
import { setupInputManager } from './input/inputManager.js';
import { redrawLastShotPath } from './lastShotPath.js';
import { info } from './logger.js';
import { fittedZoom, spacePastWorld } from './view.js';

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
 * @param {Scene} scene - The Phaser scene
 * @param {() => void} onFire - Fires the human's aim
 * @returns {CameraControls} Camera controls object
 */
export function setupCameraAndInput(scene, onFire) {
    // Setup input manager for mouse and keyboard
    const inputManager = setupInputManager(scene, onFire);
    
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
                    return setupCameraAndInput(scene, onFire);
                }
            };
        }
    };
}

/**
 * Handle keyboard camera movement and input in the update loop
 * @param {Scene} scene - The Phaser scene
 */
export function updateKeyboardCamera(scene) {
    // Update input manager (handles both mouse momentum and keyboard input)
    if (scene.cameraControls && scene.cameraControls.input) {
        scene.cameraControls.input.update();
    }
}

/**
 * Setup physics world bounds for the game. fitCamera sets the camera's.
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {number} worldWidth - World width in pixels
 * @param {number} worldHeight - World height in pixels
 */
export function setupWorldBounds(scene, worldWidth, worldHeight) {
    info(`Setting up world bounds: ${worldWidth}x${worldHeight}px`);
    
    // Set physics world bounds
    scene.physics.world.setBounds(0, 0, worldWidth, worldHeight);
}

/**
 * Fit the camera to the screen: its size, the zoom that shows the full height of the world, and how far
 * it can go. Called again whenever the screen changes size or is rotated, keeping
 * the human's base in view if it was, or otherwise the middle.
 * @param {Scene} scene
 * @param {number} width - Of the screen
 * @param {number} height
 * @param {import('./safeArea.js').SafeArea} safeArea
 */
export function fitCamera(scene, width, height, safeArea) {
    scene.safeArea = safeArea;
    const camera = scene.cameras.main;
    const { panEffect } = camera;
    // Where it was going, if it was on its way somewhere
    let middle = panEffect.isRunning ? panEffect.destination.x : camera.midPoint.x;
    // Browser bars coming and going change only the height, and shouldn't interrupt an aim
    if (width !== camera.width) {
        dropAimDrag(scene);
        // A narrower view could lose the human's base, so go to it if they could see it
        const base = scene.bases && humanBase(scene);
        if (base && !panEffect.isRunning && base.x >= camera.worldView.left && base.x <= camera.worldView.right) middle = base.x;
    }
    panEffect.reset();
    camera.zoomEffect.reset();
    camera.setSize(width, height);
    const { left, right } = spacePastWorld(width, height, safeArea);
    camera.setBounds(-left, 0, left + scene.terrain.width + right, WORLD_HEIGHT);
    camera.setZoom(fittedZoom(height)).centerOn(middle, WORLD_HEIGHT / 2);
    redrawLastShotPath(scene);
}

/**
 * Go back to the zoom that fits the world's height, after the camera has been doing something else.
 * @param {Phaser.Cameras.Scene2D.Camera} camera
 * @param {number} [durationMs] - 0 to change at once
 */
export function resetZoom(camera, durationMs = 0) {
    const zoom = fittedZoom(camera.height);
    camera.zoomEffect.reset();
    if (durationMs > 0) camera.zoomTo(zoom, durationMs, 'Sine.easeInOut');
    else camera.setZoom(zoom);
}
