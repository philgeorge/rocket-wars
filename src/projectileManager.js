// projectileManager.js
// Projectile update and management system for Rocket Wars

import { updateProjectileTrail, drawProjectileTrail, cleanupProjectile, calculateDamage, calculateAOEDamage, calculateVelocityFactor, createExplosion } from './projectile.js';
import { getCurrentPlayer } from './turnManager.js';
import { applyDamage, explosionRadius } from './core/damage.js';
import { updateGameUI } from './ui/updateUI.js';
import { updateProjectileCamera } from './camera.js';
import { createTerrainDestruction, updateChunkAnimations, handleTurretFalling } from './chunkedLandscape.js';
import { info, trace, warn } from './logger.js';
import { getFrameSeconds } from './frameTime.js';
import { advanceFlight, flightConditions, flightDrawPosition } from './core/trajectory.js';

/**
 * Update all projectiles in the scene
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {any[]} projectiles - Array of active projectiles
 * @param {any} gameState - Current game state
 * @param {any} landscapeData - Landscape collision data
 * @param {any[]} turrets - Array of turrets
 * @param {any} cameraControls - Camera control state
 */
export function updateProjectiles(scene, projectiles, gameState, landscapeData, turrets, cameraControls) {
    // Camera follows projectiles with smooth following
    updateProjectileCamera(scene, projectiles);

    // Update chunk animations if chunked terrain is active
    const sceneAny = /** @type {any} */ (scene);
    if (landscapeData && landscapeData.chunks && sceneAny.landscapeGraphics) {
        const stillAnimating = updateChunkAnimations(scene, landscapeData.chunks, sceneAny.landscapeGraphics);
        
        // Track animation state to detect when animations complete
        if (!sceneAny.chunksWereAnimating) {
            sceneAny.chunksWereAnimating = false;
        }
        
        // If animations just finished, check for turret falling
        if (sceneAny.chunksWereAnimating && !stillAnimating) {
            info('🔍 Chunk animations completed - checking turrets for falling...');
            const fallDamageOccurred = handleTurretFalling(scene, landscapeData.chunks, turrets, gameState);
            
            // Update UI panels if any falling damage occurred
            if (fallDamageOccurred && sceneAny.environmentPanel && sceneAny.playerStatsPanel) {
                sceneAny.environmentPanel.updateDisplay?.(gameState);
                sceneAny.playerStatsPanel.updateDisplay?.(gameState);
            }
        }
        
        // Update animation state for next frame
        sceneAny.chunksWereAnimating = stillAnimating;
    }

    // Forces and obstacles for this frame's flight steps
    const conditions = gameState ? flightConditions(gameState.gravity, gameState.wind.current) : null;
    const bounds = scene.physics.world.bounds;
    const world = { chunks: landscapeData?.chunks || [], turrets, width: bounds.width, height: bounds.height };
    const elapsedSeconds = getFrameSeconds();

    // Update each projectile
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const projectile = projectiles[i];
        if (!conditions) continue;

        // Fly it forward in fixed steps (core/trajectory.js), then draw it
        const outcome = advanceFlight(projectile.flight, conditions, world, elapsedSeconds);
        const position = outcome ? outcome : flightDrawPosition(projectile.flight);
        projectile.x = position.x;
        projectile.y = position.y;

        // Update trail effect
        updateProjectileTrail(projectile);
        drawProjectileTrail(scene, projectile);

        // Handle how the flight ended, if it did
        const shouldRemove = outcome ? handleFlightOutcome(scene, projectile, outcome, gameState, turrets) : false;

        // Remove projectile if needed
        if (shouldRemove) {
            cleanupFinishedProjectile(projectile, projectiles, i, cameraControls, gameState, scene);
        }
    }

    // Ensure camera following is disabled when no projectiles remain
    if (projectiles.length === 0 && cameraControls && cameraControls.followingProjectile) {
        info('No projectiles remaining - disabling camera following');
        cameraControls.followingProjectile = false;
    }
}

/**
 * Handle how a projectile's flight ended
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {any} projectile - The projectile
 * @param {import('./core/trajectory.js').FlightOutcome} outcome - How the flight ended
 * @param {any} gameState - Current game state
 * @param {any[]} turrets - Array of turrets
 * @returns {boolean} True (the projectile should be removed)
 */
export function handleFlightOutcome(scene, projectile, outcome, gameState, turrets) {
    const environmentPanel = /** @type {any} */ (scene).environmentPanel;
    const playerStatsPanel = /** @type {any} */ (scene).playerStatsPanel;

    switch (outcome.type) {
        case 'terrain':
            return handleTerrainCollision(scene, projectile, gameState, turrets, environmentPanel, playerStatsPanel);
        case 'turret':
            return handleTurretCollision(scene, projectile, { turret: outcome.turret, turretDistance: outcome.distance }, gameState, turrets, environmentPanel, playerStatsPanel);
        case 'out-of-bounds':
            info('Projectile left world bounds');
            return true;
        default:
            info('Projectile timed out');
            return true;
    }
}

/**
 * Handle terrain collision
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {any} projectile - The projectile
 * @param {any} gameState - Current game state
 * @param {any[]} turrets - Array of turrets
 * @param {any} environmentPanel - Environment panel for updates
 * @param {any} playerStatsPanel - Player stats panel for updates
 * @returns {boolean} True (projectile should be removed)
 */
function handleTerrainCollision(scene, projectile, gameState, turrets, environmentPanel, playerStatsPanel) {
    info('Projectile hit terrain!');

    // Calculate velocity-based explosion size (includes visual scaling)
    const velocityFactor = calculateVelocityFactor(projectile);
    const terrainExplosionSize = explosionRadius('terrain', velocityFactor);

    info(`🌍 Terrain explosion: velocity factor ${(velocityFactor * 100).toFixed(1)}%, size: ${terrainExplosionSize.toFixed(1)}px`);
    createExplosion(scene, projectile.x, projectile.y, terrainExplosionSize, 'terrain');

    // Apply terrain destruction if chunked terrain is active
    const sceneAny = /** @type {any} */ (scene);
    trace('🔍 Checking terrain destruction conditions:');
    trace('- landscapeData exists:', !!sceneAny.landscapeData);
    trace('- chunks exist:', !!(sceneAny.landscapeData && sceneAny.landscapeData.chunks));
    trace('- landscapeGraphics exists:', !!sceneAny.landscapeGraphics);
    trace('- chunks length:', sceneAny.landscapeData?.chunks?.length || 0);
    
    if (sceneAny.landscapeData && sceneAny.landscapeData.chunks && sceneAny.landscapeGraphics) {
        info('💥 Applying chunked terrain destruction...');
        trace(`🔍 DEBUG: Passing ${turrets.length} turrets to createTerrainDestruction`);
        turrets.forEach((turret, i) => {
            trace(`  Turret ${i}: ${turret.team} at (${turret.x.toFixed(1)}, ${turret.y.toFixed(1)})`);
        });
        createTerrainDestruction(scene, sceneAny.landscapeData.chunks, sceneAny.landscapeGraphics, 
            projectile.x, projectile.y);
    } else {
        warn('⚠️ Chunked terrain destruction skipped - conditions not met');
    }

    // Check for AOE damage to nearby turrets
    const affectedTurrets = calculateAOEDamage(projectile.x, projectile.y, terrainExplosionSize, turrets);

    // Apply AOE damage to affected turrets
    affectedTurrets.forEach(({ turret, damage }) => {
        applyDamage(gameState, turret.team, damage, projectile.firingTurret?.team);
        // Update turret visual health indicator
        if (turret.updateHealthDisplay) {
            turret.updateHealthDisplay(gameState[turret.team].health);
        }
        info(`🌊 ${turret.team} turret took ${damage} AOE damage from terrain explosion, health now: ${gameState[turret.team].health}%`);
    });

    // Update panels if any turrets were damaged
    if (affectedTurrets.length > 0) {
        updateGamePanels(environmentPanel, playerStatsPanel, gameState);
    }

    return true;
}

/**
 * Handle turret collision
 * @param {Phaser.Scene} scene - The Phaser scene
 * @param {any} projectile - The projectile
 * @param {any} collisions - Collision data
 * @param {any} gameState - Current game state
 * @param {any[]} turrets - Array of turrets
 * @param {any} environmentPanel - Environment panel for updates
 * @param {any} playerStatsPanel - Player stats panel for updates
 * @returns {boolean} True (projectile should be removed)
 */
function handleTurretCollision(scene, projectile, collisions, gameState, turrets, environmentPanel, playerStatsPanel) {
    info(`Projectile hit ${collisions.turret.team} turret!`);

    // Calculate dynamic damage based on accuracy and velocity
    const damage = calculateDamage(projectile, collisions.turret, collisions.turretDistance || 0);

    // Calculate velocity-based explosion size
    const velocityFactor = calculateVelocityFactor(projectile);
    const explosionSize = explosionRadius('turret', velocityFactor);

    info(`🎯 Turret explosion: velocity factor ${(velocityFactor * 100).toFixed(1)}%, size: ${explosionSize.toFixed(1)}px (damage: ${damage})`);
    createExplosion(scene, projectile.x, projectile.y, explosionSize, 'turret');

    // Apply direct damage to hit turret
    applyDamage(gameState, collisions.turret.team, damage, projectile.firingTurret?.team);
    // Update turret visual health indicator
    if (collisions.turret.updateHealthDisplay) {
        collisions.turret.updateHealthDisplay(gameState[collisions.turret.team].health);
    }
    info(`💥 ${collisions.turret.team} turret took ${damage} direct damage, health now: ${gameState[collisions.turret.team].health}%`);

    // Check for AOE damage to other nearby turrets (excluding the directly hit one)
    const otherTurrets = turrets.filter(t => t !== collisions.turret);
    const affectedTurrets = calculateAOEDamage(projectile.x, projectile.y, explosionSize, otherTurrets);

    // Apply AOE damage to affected turrets
    affectedTurrets.forEach(({ turret, damage: aoeDamage }) => {
        applyDamage(gameState, turret.team, aoeDamage, projectile.firingTurret?.team);
        // Update turret visual health indicator
        if (turret.updateHealthDisplay) {
            turret.updateHealthDisplay(gameState[turret.team].health);
        }
        info(`🌊 ${turret.team} turret took ${aoeDamage} AOE damage from turret explosion, health now: ${gameState[turret.team].health}%`);
    });

    // Update panel displays
    updateGamePanels(environmentPanel, playerStatsPanel, gameState);

    return true;
}

/**
 * Update game UI panels
 * @param {any} environmentPanel - Environment panel
 * @param {any} playerStatsPanel - Player stats panel
 * @param {any} gameState - Current game state
 */
function updateGamePanels(environmentPanel, playerStatsPanel, gameState) {
    if (environmentPanel && environmentPanel.updateDisplay) {
        environmentPanel.updateDisplay(gameState);
    }
    if (playerStatsPanel && playerStatsPanel.updateDisplay) {
        playerStatsPanel.updateDisplay(gameState);
    }
}

/**
 * Clean up a finished projectile and manage camera state
 * @param {any} projectile - The projectile to clean up
 * @param {any[]} projectiles - Array of all projectiles
 * @param {number} index - Index of projectile to remove
 * @param {any} cameraControls - Camera control state
 * @param {any} gameState - Current game state (optional)
 * @param {any} scene - The Phaser scene (optional, for UI updates)
 */
export function cleanupFinishedProjectile(projectile, projectiles, index, cameraControls, gameState = null, scene = null) {
    // Trigger tooltip fade for the turret that fired this projectile
    if (projectile.firingTurret && projectile.firingTurret.aimTooltip && projectile.firingTurret.aimTooltip.visible) {
        projectile.firingTurret.hideTooltip(500, 1500); // Shorter delay, faster fade
    }

    cleanupProjectile(projectile);
    projectiles.splice(index, 1);

    // When last projectile is removed, handle turn progression
    if (projectiles.length === 0) {
        // Disable camera following if it was active
        if (cameraControls && cameraControls.followingProjectile) {
            cameraControls.followingProjectile = false;
        }

        // Centralized UI update (only teleport button needed here)
        updateGameUI(scene, gameState, { updateEnvironment: false, updatePlayers: false, updateTeleport: true });
        
        // Handle turn progression if game state is available
        if (gameState && scene) {
            const delay = 1200; // match previous explosion delay
            if (scene.progressTurn) {
                scene.progressTurn('projectile', { delayMs: delay });
            } else {
                warn('⚠️ progressTurn not found on scene; turn will not advance automatically');
            }
        } else {
            warn('⚠️ Cannot progress turn: missing gameState or scene');
        }
    }
}

/**
 * Handle turn progression after projectile impact
 * @param {any} gameState - Current game state
 * @param {any} scene - The Phaser scene
 */
// Removed legacy handleTurnProgression placeholder (logic unified in turnFlow.js)

/**
 * Check for and handle player eliminations
 * @param {any} gameState - Current game state
 * @param {any} scene - The Phaser scene
 */

/**
 * Move camera to focus on the active player's turret
 * @param {any} gameState - Current game state
 * @param {any} scene - The Phaser scene
 */
export function focusCameraOnActivePlayer(gameState, scene) {
    if (!scene.turrets || scene.turrets.length === 0) {
        return;
    }
    
    const currentPlayerNum = getCurrentPlayer(gameState);
    const currentPlayerKey = `player${currentPlayerNum}`;
    
    // Find the active player's turret
    const activeTurret = scene.turrets.find(turret => turret.team === currentPlayerKey);
    
    if (activeTurret) {
        info(`📹 Smoothly panning camera to ${currentPlayerKey} turret at (${activeTurret.x}, ${activeTurret.y})`);
        
        // Use Phaser's pan method for smooth camera movement over 2 seconds
        scene.cameras.main.pan(activeTurret.x, activeTurret.y, 2000, 'Power2', false, (camera, progress) => {
            // Optional: Add callback during pan animation if needed
            if (progress === 1) {
                trace(`📹 Camera pan to ${currentPlayerKey} completed`);
            }
        });
    } else {
        warn(`⚠️ Could not find turret for active player ${currentPlayerKey}`);
    }
}
