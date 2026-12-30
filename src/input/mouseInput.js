// mouseInput.js
// Mouse and touch input handling for Rocket Wars

import { endAimDrag, isDraggingAim, moveAimDrag, startAimDrag } from '../aiming.js';
import { getFrameScale, scaleFactor } from '../frameTime.js';

/**
 * Mouse input handler object
 * @typedef {Object} MouseInputHandler
 * @property {Function} isDragging - Returns true if camera is being dragged
 * @property {Function} isPanning - Returns true if camera is being panned (multi-touch)
 * @property {Function} updateMomentum - Update momentum scrolling physics
 * @property {Function} stopDragging - Stop camera dragging
 * @property {Function} stopPanning - Stop camera panning
 */

/**
 * Setup mouse and touch input handling for the game scene
 * @param {Scene} scene - The Phaser scene
 * @returns {MouseInputHandler} Mouse input handler
 */
export function setupMouseInput(scene) {
    // Camera drag controls
    let isDragging = false;
    let dragStartX, dragStartY;
    let cameraStartX, cameraStartY;
    
    // Momentum scrolling variables
    let momentumVelocityX = 0;
    let momentumVelocityY = 0;
    let lastCalculatedVelocityX = 0; // Preserve last calculated velocity
    let lastCalculatedVelocityY = 0; // Preserve last calculated velocity
    let lastMoveTime = 0;
    let lastMoveX = 0;
    let lastMoveY = 0;
    let momentumActive = false;
    // Keep a short history of recent movements for better velocity calculation
    let moveHistory = [];
    const momentumDecay = 0.94; // How quickly momentum slows down (increased from 0.92 for longer effect)
    const momentumThreshold = 0.1; // Stop momentum when velocity is very low (reduced from 0.5)
    const maxMomentumSpeed = 20; // Maximum momentum speed per frame (increased from 15)
    
    // Multi-touch pan/scroll controls
    let isPanning = false;
    let panStartX, panStartY;
    let panCameraStartX, panCameraStartY;
    const activePointers = new Set(); // Track active touch points
    
    // Function to stop dragging (used by multiple events)
    const stopDragging = () => {
        if (isDragging) {
            const currentTime = Date.now();
            const timeDelta = currentTime - lastMoveTime;
            
            // Use the last calculated velocity instead of current momentum values
            const finalVelocityX = lastCalculatedVelocityX;
            const finalVelocityY = lastCalculatedVelocityY;
            
            // Use the preserved velocity and only apply momentum if movement was recent (within 100ms)
            if (timeDelta < 100 && (Math.abs(finalVelocityX) > momentumThreshold || Math.abs(finalVelocityY) > momentumThreshold)) {
                // Cap momentum to reasonable speeds
                momentumVelocityX = Math.max(-maxMomentumSpeed, Math.min(maxMomentumSpeed, finalVelocityX));
                momentumVelocityY = Math.max(-maxMomentumSpeed, Math.min(maxMomentumSpeed, finalVelocityY));
                
                momentumActive = true;
            } else {
                momentumVelocityX = 0;
                momentumVelocityY = 0;
            }
        }
        isDragging = false;
    };
    
    // Function to stop panning (used by multi-touch events)
    const stopPanning = () => {
        isPanning = false;
        activePointers.clear();
        // Also stop momentum when multi-touch ends
        momentumActive = false;
        momentumVelocityX = 0;
        momentumVelocityY = 0;
    };
    
    // Mouse/touch controls for camera panning and base interaction
    scene.input.on('pointerdown', (pointer) => {
        // While aiming, other fingers do nothing. The same pointer pressing again means it was let
        // go outside the window.
        endAimDrag(scene, pointer);
        if (isDraggingAim(scene)) return;

        // The base and its aiming line move the aim. Anywhere else moves the camera. A second
        // finger always pans, so it can't pick up the aim by accident.
        if (activePointers.size === 0 && startAimDrag(scene, pointer)) {
            // Stop momentum when starting to aim for precision
            momentumActive = false;
            return;
        }
        
        // Skip camera controls if following projectile
        if (scene.cameraControls && scene.cameraControls.followingProjectile) {
            return;
        }
        
        // Track active pointers for multi-touch detection
        activePointers.add(pointer.id);
        
        // If we have 2+ fingers, start panning instead of dragging
        if (activePointers.size >= 2) {
            // Cancel any single-finger dragging
            stopDragging();
            
            // Start multi-touch panning
            if (!isPanning) {
                isPanning = true;
                panStartX = pointer.x;
                panStartY = pointer.y;
                panCameraStartX = scene.cameras.main.scrollX;
                panCameraStartY = scene.cameras.main.scrollY;
            }
            return;
        }
        
        // Start camera dragging (single touch/mouse)
        isDragging = true;
        dragStartX = pointer.x;
        dragStartY = pointer.y;
        cameraStartX = scene.cameras.main.scrollX;
        cameraStartY = scene.cameras.main.scrollY;
        
        // Initialize momentum tracking
        lastMoveTime = Date.now();
        lastMoveX = pointer.x;
        lastMoveY = pointer.y;
        momentumVelocityX = 0;
        momentumVelocityY = 0;
        lastCalculatedVelocityX = 0;
        lastCalculatedVelocityY = 0;
        moveHistory = []; // Clear movement history
    });
    
    scene.input.on('pointerup', (pointer) => {
        if (isDraggingAim(scene)) {
            endAimDrag(scene, pointer);
            return;
        }

        // Remove pointer from active set
        activePointers.delete(pointer.id);
        
        // If no more pointers, stop panning
        if (activePointers.size === 0) {
            stopPanning();
        }
        
        // Only process dragging if we're not in multi-touch mode
        if (activePointers.size < 2) {
            stopDragging();
        }
    });
    
    scene.input.on('pointermove', (pointer) => {
        if (isDraggingAim(scene)) {
            moveAimDrag(scene, pointer);
            return;
        }

        // Skip camera controls if following projectile
        if (scene.cameraControls && scene.cameraControls.followingProjectile) {
            return;
        }
        
        if (isPanning && activePointers.size >= 2) {
            // Multi-touch panning mode
            const { zoom } = scene.cameras.main;
            const deltaX = (pointer.x - panStartX) / zoom;
            const deltaY = (pointer.y - panStartY) / zoom;
            
            scene.cameras.main.scrollX = panCameraStartX - deltaX;
            scene.cameras.main.scrollY = panCameraStartY - deltaY;
        } else if (isDragging && !isPanning && activePointers.size < 2) {
            // Camera panning mode (single touch/mouse drag)
            const currentTime = Date.now();
            // Divided by the zoom, so the ground stays under the pointer
            const { zoom } = scene.cameras.main;
            const deltaX = (pointer.x - dragStartX) / zoom;
            const deltaY = (pointer.y - dragStartY) / zoom;
            
            // Calculate velocity for momentum (pixels per millisecond)
            const timeDelta = currentTime - lastMoveTime;
            if (timeDelta > 0) {
                const moveX = pointer.x - lastMoveX;
                const moveY = pointer.y - lastMoveY;
                
                // Store this movement in history
                moveHistory.push({
                    time: currentTime,
                    x: pointer.x,
                    y: pointer.y,
                    moveX: moveX,
                    moveY: moveY,
                    timeDelta: timeDelta
                });
                
                // Keep only recent movements (last 100ms)
                moveHistory = moveHistory.filter(move => currentTime - move.time < 100);
                
                // Calculate velocity from recent movements
                if (moveHistory.length > 1) {
                    const oldest = moveHistory[0];
                    const newest = moveHistory[moveHistory.length - 1];
                    const totalTime = newest.time - oldest.time;
                    const totalMoveX = newest.x - oldest.x;
                    const totalMoveY = newest.y - oldest.y;
                    
                    if (totalTime > 0) {
                        // Invert velocity since camera moves opposite to pointer movement
                        // Increased multiplier from 16 to 24 for 50% stronger momentum effect
                        momentumVelocityX = -(totalMoveX / totalTime * 24); // Convert to ~60fps equivalent and invert
                        momentumVelocityY = -(totalMoveY / totalTime * 24); // Convert to ~60fps equivalent and invert
                        
                        // Preserve these values for when we stop dragging
                        lastCalculatedVelocityX = momentumVelocityX;
                        lastCalculatedVelocityY = momentumVelocityY;
                    }
                }
            }
            
            // Update last move tracking
            lastMoveTime = currentTime;
            lastMoveX = pointer.x;
            lastMoveY = pointer.y;
            
            // Stop any active momentum when actively dragging (but keep velocity for when we stop)
            momentumActive = false;
            
            scene.cameras.main.scrollX = cameraStartX - deltaX;
            scene.cameras.main.scrollY = cameraStartY - deltaY;
        }
    });
    
    // MacBook trackpad gesture support
    scene.game.canvas.addEventListener('wheel', (event) => {
        // Check if this is a trackpad gesture (has deltaX/deltaY and ctrlKey for pinch)
        if (Math.abs(event.deltaX) > 0 || Math.abs(event.deltaY) > 0) {
            // Prevent default scrolling behavior
            event.preventDefault();
            
            // Stop momentum when using trackpad (trackpad has its own momentum)
            momentumActive = false;
            momentumVelocityX = 0;
            momentumVelocityY = 0;
            
            // Use wheel delta for camera panning
            const sensitivity = 2 / scene.cameras.main.zoom; // Adjust for desired pan speed
            scene.cameras.main.scrollX += event.deltaX * sensitivity;
            scene.cameras.main.scrollY += event.deltaY * sensitivity;
        }
    }, { passive: false });
    
    // Handle mouse leaving the game area or window losing focus
    // These events fire when mouse goes outside browser window
    scene.input.on('pointerupoutside', (pointer) => {
        if (isDraggingAim(scene)) endAimDrag(scene, pointer);

        // Remove pointer from active set
        activePointers.delete(pointer.id);
        
        if (activePointers.size === 0) {
            stopDragging();
            stopPanning(); // Also stop panning when leaving area
        }
    });
    
    // Handle window losing focus (Alt+Tab, etc.)
    const handleWindowBlur = () => {
        stopDragging();
        stopPanning(); // Also stop panning on focus loss
        activePointers.clear(); // Clear all active pointers
    };
    window.addEventListener('blur', handleWindowBlur);
    // Remove the window listener with the scene, otherwise every finished game stays in memory
    scene.events.once('shutdown', () => window.removeEventListener('blur', handleWindowBlur));
    scene.events.once('destroy', () => window.removeEventListener('blur', handleWindowBlur));
    
    // Handle mouse leaving the canvas entirely. An aim carries on if it comes back still pressed.
    scene.game.canvas.addEventListener('mouseleave', () => {
        stopDragging();
        stopPanning(); // Also stop panning when leaving canvas
        activePointers.clear(); // Clear all active pointers
    });
    
    // Momentum update function (called from main update loop)
    const updateMomentum = () => {
        if (momentumActive && !isDragging && !isPanning && !scene.cameraControls?.followingProjectile) {
            // Apply momentum velocity to camera (velocity is in screen pixels per 60fps frame)
            const frameScale = getFrameScale() / scene.cameras.main.zoom;
            scene.cameras.main.scrollX += momentumVelocityX * frameScale;
            scene.cameras.main.scrollY += momentumVelocityY * frameScale;
            
            // Decay momentum, scaled to elapsed time
            const decay = scaleFactor(momentumDecay);
            momentumVelocityX *= decay;
            momentumVelocityY *= decay;
            
            // Stop momentum if velocity becomes too small
            if (Math.abs(momentumVelocityX) < momentumThreshold && Math.abs(momentumVelocityY) < momentumThreshold) {
                momentumActive = false;
                momentumVelocityX = 0;
                momentumVelocityY = 0;
            }
        }
    };
    
    return {
        isDragging: () => isDragging,
        isPanning: () => isPanning,
        updateMomentum,
        
        // Expose functions for external access
        stopDragging,
        stopPanning
    };
}
