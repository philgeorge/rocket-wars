// resolutionPlayback.js
// Plays back a resolved round (the events from core/rounds.js resolveRound): teleports first,
// then each shot flies along its recorded path with the camera following, and its explosion,
// terrain damage, falls and hits show as it lands. Nothing here decides anything: the outcome
// is already known.

import { STEP_SECONDS } from './core/trajectory.js';
import { startChunkDamage, CHUNK_DAMAGE_DURATION_MS } from './core/terrain.js';
import { createProjectile, updateProjectileTrail, drawProjectileTrail, cleanupProjectile, createExplosion } from './projectile.js';
import { updateProjectileCamera } from './camera.js';
import { trace } from './logger.js';

/** Camera pan to a shooter before its shot. */
const SHOOTER_PAN_MS = 500;

/** Pause on each impact before the next shot. */
const IMPACT_PAUSE_MS = 900;

/** Teleport: fade out, move, fade in. */
const TELEPORT_FADE_MS = 300;

/** A falling turret's drop. */
const FALL_MS = 400;

/** How faded a destroyed turret is until the round ends. */
const DESTROYED_ALPHA = 0.35;

/**
 * Wait on Phaser's clock.
 * @param {any} scene
 * @param {number} ms
 * @returns {Promise<void>}
 */
function wait(scene, ms) {
    return new Promise(resolve => scene.time.delayedCall(ms, resolve));
}

/**
 * Run a tween and wait for it to finish.
 * @param {any} scene
 * @param {object} config - Phaser tween config, without onComplete
 * @returns {Promise<void>}
 */
function tween(scene, config) {
    return new Promise(resolve => scene.tweens.add({ ...config, onComplete: () => resolve() }));
}

/**
 * A player's turret in the scene.
 * @param {any} scene
 * @param {string} playerKey
 * @returns {any}
 */
function turretOf(scene, playerKey) {
    return scene.turrets?.find(turret => turret.team === playerKey) ?? null;
}

/**
 * Play back a resolved round.
 * @param {any} scene
 * @param {import('./core/rounds.js').RoundEvent[]} events
 * @returns {Promise<void>} Resolves when the playback has finished
 */
export async function playResolution(scene, events) {
    // Split the timeline into teleports, then each shot with what follows from it
    /** @type {Array<{shot: any, effects: any[]}>} */
    const shots = [];
    for (const event of events) {
        if (event.type === 'teleport' || event.type === 'teleport-blocked') {
            await playTeleport(scene, event);
        } else if (event.type === 'shot') {
            shots.push({ shot: event, effects: [] });
        } else if (shots.length > 0) {
            shots[shots.length - 1].effects.push(event);
        }
    }

    for (const { shot, effects } of shots) {
        if (scene.gameEnded) return;
        await playShot(scene, shot);
        playEffects(scene, effects);
        await wait(scene, IMPACT_PAUSE_MS + (effects.some(e => e.type === 'terrain') ? CHUNK_DAMAGE_DURATION_MS : 0));
    }
}

/**
 * A teleport: the turret fades out and reappears at its new base.
 * @param {any} scene
 * @param {any} event
 */
async function playTeleport(scene, event) {
    if (event.playerKey === scene.teleportMarker?.team) {
        scene.teleportMarker.destroy();
        scene.teleportMarker = null;
    }
    const turret = turretOf(scene, event.playerKey);
    if (!turret || event.type === 'teleport-blocked') {
        trace(`🚫 ${event.playerKey}'s teleport to chunk ${event.chunkIndex} was blocked`);
        return;
    }
    scene.cameras.main.pan(event.fromX, event.fromY, SHOOTER_PAN_MS, 'Power2');
    await wait(scene, SHOOTER_PAN_MS);
    await tween(scene, { targets: turret, alpha: 0, duration: TELEPORT_FADE_MS });
    turret.setPosition(event.toX, event.toY);
    scene.cameras.main.pan(event.toX, event.toY, SHOOTER_PAN_MS, 'Power2');
    await wait(scene, SHOOTER_PAN_MS);
    await tween(scene, { targets: turret, alpha: 1, duration: TELEPORT_FADE_MS });
}

/**
 * Fly a shot along its recorded path, with the camera following.
 * @param {any} scene
 * @param {any} shot
 * @returns {Promise<void>}
 */
async function playShot(scene, shot) {
    const turret = turretOf(scene, shot.playerKey);
    scene.cameras.main.pan(shot.x, shot.y, SHOOTER_PAN_MS, 'Power2');
    await wait(scene, SHOOTER_PAN_MS);
    if (turret) turret.barrel.rotation = shot.angle;

    const projectile = createProjectile(scene, shot.x, shot.y, shot.angle, shot.power, shot.playerKey);
    const path = shot.path;
    let elapsed = 0;

    await /** @type {Promise<void>} */ (new Promise(resolve => {
        /**
         * @param {number} _time
         * @param {number} delta - Milliseconds since the last frame
         */
        const onUpdate = (_time, delta) => {
            elapsed += delta / 1000;
            const position = elapsed / STEP_SECONDS;
            const i = Math.min(Math.floor(position), path.length - 1);
            const next = path[Math.min(i + 1, path.length - 1)];
            const t = Math.min(1, position - i);
            projectile.x = path[i].x + (next.x - path[i].x) * t;
            projectile.y = path[i].y + (next.y - path[i].y) * t;
            // The camera leads in the direction of travel
            projectile.flight.vx = (next.x - path[i].x) / STEP_SECONDS;
            projectile.flight.vy = (next.y - path[i].y) / STEP_SECONDS;
            updateProjectileTrail(projectile);
            drawProjectileTrail(scene, projectile);
            updateProjectileCamera(scene, [projectile]);

            if (i >= path.length - 1) {
                scene.events.off('update', onUpdate);
                cleanupProjectile(projectile);
                if (scene.cameraControls) scene.cameraControls.followingProjectile = false;
                resolve();
            }
        };
        scene.events.on('update', onUpdate);
    }));

    if (turret?.aimTooltip?.visible) turret.hideTooltip(500, 1500);
}

/**
 * Show what a shot did when it landed: explosion, terrain damage, then falls and hits.
 * @param {any} scene
 * @param {any[]} effects - The events after the shot, up to the next shot
 */
function playEffects(scene, effects) {
    for (const event of effects) {
        switch (event.type) {
            case 'explosion':
                createExplosion(scene, event.x, event.y, event.radius, event.kind);
                break;
            case 'terrain': {
                const chunk = scene.landscapeData.chunks[event.chunkIndex];
                if (chunk) startChunkDamage(chunk, scene.time.now);
                break;
            }
            case 'fall': {
                const turret = turretOf(scene, event.playerKey);
                if (turret) {
                    scene.tweens.add({ targets: turret, y: event.toY, duration: FALL_MS, delay: CHUNK_DAMAGE_DURATION_MS, ease: 'Sine.easeIn' });
                }
                break;
            }
            case 'damage': {
                const delay = event.cause === 'fall' || event.cause === 'collapse' ? CHUNK_DAMAGE_DURATION_MS : 0;
                scene.time.delayedCall(delay, () => showHealth(scene, event.playerKey, event.health));
                break;
            }
            case 'eliminated': {
                const turret = turretOf(scene, event.playerKey);
                if (turret) {
                    scene.tweens.add({ targets: turret, alpha: DESTROYED_ALPHA, duration: 400, delay: CHUNK_DAMAGE_DURATION_MS });
                }
                break;
            }
        }
    }
}

/**
 * Show a player's new health on their turret and in the player panel.
 * @param {any} scene
 * @param {string} playerKey
 * @param {number} health
 */
function showHealth(scene, playerKey, health) {
    if (scene.shownHealth) scene.shownHealth[playerKey] = health;
    turretOf(scene, playerKey)?.updateHealthDisplay?.(health);
    scene.playerStatsPanel?.updateDisplay?.(scene.gameState, scene.shownHealth);
}
