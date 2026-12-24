// inputManager.js
// Centralized input management for Rocket Wars

import { setupMouseInput } from './mouseInput.js';
import { setupKeyboardInput } from './keyboardInput.js';
import { info } from '../logger.js';

/**
 * Input manager object
 * @typedef {Object} InputManager
 * @property {Object} mouse - Mouse input handler
 * @property {Object} keyboard - Keyboard input handler
 * @property {Function} update - Update all input handlers
 * @property {Function} disable - Disable all input
 * @property {Function} enable - Re-enable all input
 */

/**
 * Setup centralized input management for the game scene
 * @param {Scene} scene - The Phaser scene
 * @param {() => void} onFire - Fires the human's aim
 * @returns {InputManager} Input manager
 */
export function setupInputManager(scene, onFire) {
    // Setup mouse and keyboard input handlers
    const mouseInput = setupMouseInput(scene);
    const keyboardInput = setupKeyboardInput(scene, mouseInput, onFire);
    
    // Return input manager
    return {
        mouse: mouseInput,
        keyboard: keyboardInput,
        
        update: () => {
            // Update mouse momentum
            mouseInput.updateMomentum();
            
            // Update keyboard input
            keyboardInput.update(scene);
        },
        
        disable: () => {
            info('🚫 Disabling input manager');
            keyboardInput.disable();
        },
        
        enable: () => {
            info('✅ Re-enabling input manager');
            keyboardInput.enable();
            // Re-create keyboard controls after re-enabling
            const newKeyboardInput = setupKeyboardInput(scene, mouseInput, onFire);
            return {
                mouse: mouseInput,
                keyboard: newKeyboardInput,
                update: () => {
                    mouseInput.updateMomentum();
                    newKeyboardInput.update(scene);
                },
                disable: () => {
                    newKeyboardInput.disable();
                },
                enable: () => {
                    info('✅ Re-enabling input manager');
                    return setupInputManager(scene, onFire);
                }
            };
        }
    };
}
