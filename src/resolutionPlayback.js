// resolutionPlayback.js
// Plays back a resolved round (the events from core/rounds.js resolveRound): teleports first,
// then each shot flies along its recorded path with the camera following, and its explosion,
// terrain damage, falls, hits and floating damage numbers show as it lands. Shots that hurt
// nobody play faster, and a key press or tap skips to the end of the round. Nothing here
// decides anything: the outcome is already known.

import { STEP_SECONDS } from './core/trajectory.js';
import { startChunkDamage, CHUNK_DAMAGE_DURATION_MS } from './core/terrain.js';
import { createProjectile, updateProjectileTrail, drawProjectileTrail, cleanupProjectile, createExplosion } from './projectile.js';
import { updateProjectileCamera } from './camera.js';
import { showBanner } from './ui/banner.js';
import { isTouchDevice } from './deviceDetection.js';
import { info, trace } from './logger.js';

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

/** Shots that hurt nobody play this many times faster. */
const MISS_SPEED = 3;

/** Floating damage numbers: how far they rise and how long they last. */
const DAMAGE_NUMBER_RISE = 40;
const DAMAGE_NUMBER_MS = 1200;

/**
 * State of one round's playback, shared by its steps so a skip can cut them all short.
 * @typedef {Object} Playback
 * @property {any} scene
 * @property {boolean} skipped - Set when the player skips: everything left happens at once
 * @property {Set<any>} applied - Events already shown, so a skip doesn't apply them twice
 * @property {Set<Function>} waiting - Resolvers of the waits in progress, called on a skip
 * @property {Set<any>} timers - Delayed effects still to come, removed on a skip
 */

/**
 * Wait on Phaser's clock, or until the playback is skipped.
 * @param {Playback} playback
 * @param {number} ms
 * @returns {Promise<void>}
 */
function wait(playback, ms) {
    if (playback.skipped || ms <= 0) return Promise.resolve();
    return new Promise(resolve => {
        const done = () => {
            playback.waiting.delete(done);
            timer.remove();
            resolve();
        };
        const timer = playback.scene.time.delayedCall(ms, done);
        playback.waiting.add(done);
    });
}

/**
 * Show an effect after a delay (or straight away on a skip).
 * @param {Playback} playback
 * @param {number} ms
 * @param {Function} effect
 */
function later(playback, ms, effect) {
    if (playback.skipped || ms <= 0) {
        effect();
        return;
    }
    const timer = playback.scene.time.delayedCall(ms, () => {
        playback.timers.delete(timer);
        effect();
    });
    playback.timers.add(timer);
}

/**
 * Skip the rest of the playback.
 * @param {Playback} playback
 */
function skip(playback) {
    if (playback.skipped) return;
    info('⏩ Skipping the rest of the round');
    playback.skipped = true;
    for (const timer of playback.timers) timer.remove(true);
    playback.timers.clear();
    for (const done of [...playback.waiting]) done();

    // Falls and fades already under way jump to where they end
    for (const event of playback.applied) {
        const turret = turretOf(playback.scene, event.playerKey);
        if (!turret || (event.type !== 'fall' && event.type !== 'eliminated')) continue;
        playback.scene.tweens.killTweensOf(turret);
        if (event.type === 'fall') turret.y = event.toY;
        else turret.setAlpha(DESTROYED_ALPHA);
    }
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
 * @returns {Promise<void>} Resolves when the playback has finished (or been skipped)
 */
export async function playResolution(scene, events) {
    /** @type {Playback} */
    const playback = { scene, skipped: false, applied: new Set(), waiting: new Set(), timers: new Set() };

    // Any key or a tap skips to the end of the round
    const onSkip = () => skip(playback);
    scene.input.keyboard?.on('keydown', onSkip);
    scene.input.on('pointerdown', onSkip);
    const hint = showBanner(scene, isTouchDevice() ? 'Tap to skip' : 'Press any key to skip', 'bottom');

    // Split the timeline into teleports, then each shot with what follows from it
    /** @type {any[]} */
    const teleports = [];
    /** @type {Array<{shot: any, effects: any[]}>} */
    const shots = [];
    for (const event of events) {
        if (event.type === 'teleport' || event.type === 'teleport-blocked') {
            teleports.push(event);
        } else if (event.type === 'shot') {
            shots.push({ shot: event, effects: [] });
        } else if (shots.length > 0) {
            shots[shots.length - 1].effects.push(event);
        }
    }

    try {
        for (const event of teleports) await playTeleport(playback, event);
        for (const { shot, effects } of shots) {
            if (scene.gameEnded) return;
            // A shot that hurts nobody plays faster
            const speed = effects.some(e => e.type === 'damage') ? 1 : MISS_SPEED;
            await playShot(playback, shot, speed);
            playEffects(playback, effects);
            const settle = effects.some(e => e.type === 'terrain') ? CHUNK_DAMAGE_DURATION_MS : 0;
            await wait(playback, (IMPACT_PAUSE_MS + settle) / speed);
        }
    } finally {
        scene.input.keyboard?.off('keydown', onSkip);
        scene.input.off('pointerdown', onSkip);
        hint.destroy();
        // A skipped shot never reached the point where its aim tooltip fades
        for (const turret of scene.turrets ?? []) {
            if (turret.aimTooltip?.visible) turret.hideTooltip(0, 300);
        }
    }
}

/**
 * A teleport: the turret fades out and reappears at its new base.
 * @param {Playback} playback
 * @param {any} event
 */
async function playTeleport(playback, event) {
    const scene = playback.scene;
    if (event.playerKey === scene.teleportMarker?.team) {
        scene.teleportMarker.destroy();
        scene.teleportMarker = null;
    }
    const turret = turretOf(scene, event.playerKey);
    if (!turret || event.type === 'teleport-blocked') {
        trace(`🚫 ${event.playerKey}'s teleport to chunk ${event.chunkIndex} was blocked`);
        return;
    }
    if (!playback.skipped) {
        scene.cameras.main.pan(event.fromX, event.fromY, SHOOTER_PAN_MS, 'Power2');
        await wait(playback, SHOOTER_PAN_MS);
        await fade(playback, turret, 0);
    }
    turret.setPosition(event.toX, event.toY);
    if (!playback.skipped) {
        scene.cameras.main.pan(event.toX, event.toY, SHOOTER_PAN_MS, 'Power2');
        await wait(playback, SHOOTER_PAN_MS);
    }
    await fade(playback, turret, 1);
}

/**
 * Fade a turret to an alpha, or set it straight away when skipped.
 * @param {Playback} playback
 * @param {any} turret
 * @param {number} alpha
 * @returns {Promise<void>}
 */
function fade(playback, turret, alpha) {
    if (playback.skipped) {
        turret.setAlpha(alpha);
        return Promise.resolve();
    }
    return new Promise(resolve => playback.scene.tweens.add({
        targets: turret, alpha, duration: TELEPORT_FADE_MS, onComplete: () => resolve()
    }));
}

/**
 * Fly a shot along its recorded path, with the camera following.
 * @param {Playback} playback
 * @param {any} shot
 * @param {number} speed - Playback speed, 1 = real time
 * @returns {Promise<void>}
 */
async function playShot(playback, shot, speed) {
    const scene = playback.scene;
    const turret = turretOf(scene, shot.playerKey);
    if (turret) turret.barrel.rotation = shot.angle;
    if (playback.skipped) return;

    scene.cameras.main.pan(shot.x, shot.y, SHOOTER_PAN_MS / speed, 'Power2');
    await wait(playback, SHOOTER_PAN_MS / speed);
    if (playback.skipped) return;

    const projectile = createProjectile(scene, shot.x, shot.y, shot.angle, shot.power, shot.playerKey);
    const path = shot.path;
    let elapsed = 0;

    await /** @type {Promise<void>} */ (new Promise(resolve => {
        const finish = () => {
            scene.events.off('update', onUpdate);
            playback.waiting.delete(finish);
            cleanupProjectile(projectile);
            if (scene.cameraControls) scene.cameraControls.followingProjectile = false;
            resolve();
        };
        /**
         * @param {number} _time
         * @param {number} delta - Milliseconds since the last frame
         */
        const onUpdate = (_time, delta) => {
            elapsed += (delta / 1000) * speed;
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
            if (i >= path.length - 1) finish();
        };
        scene.events.on('update', onUpdate);
        // A skip ends the flight straight away
        playback.waiting.add(finish);
    }));

    if (turret?.aimTooltip?.visible) turret.hideTooltip(500, 1500);
}

/**
 * Show what a shot did when it landed: explosion, terrain damage, then falls and hits.
 * @param {Playback} playback
 * @param {any[]} effects - The events after the shot, up to the next shot
 */
function playEffects(playback, effects) {
    const scene = playback.scene;
    for (const event of effects) {
        if (playback.applied.has(event)) continue;
        playback.applied.add(event);
        switch (event.type) {
            case 'explosion':
                if (!playback.skipped) createExplosion(scene, event.x, event.y, event.radius, event.kind);
                break;
            case 'terrain': {
                const chunk = scene.landscapeData.chunks[event.chunkIndex];
                if (chunk) startChunkDamage(chunk, scene.time.now);
                break;
            }
            case 'fall': {
                const turret = turretOf(scene, event.playerKey);
                if (!turret) break;
                if (playback.skipped) {
                    turret.y = event.toY;
                } else {
                    scene.tweens.add({ targets: turret, y: event.toY, duration: FALL_MS, delay: CHUNK_DAMAGE_DURATION_MS, ease: 'Sine.easeIn' });
                }
                break;
            }
            case 'damage': {
                const delay = event.cause === 'fall' || event.cause === 'collapse' ? CHUNK_DAMAGE_DURATION_MS : 0;
                later(playback, delay, () => {
                    showHealth(scene, event.playerKey, event.health);
                    if (!playback.skipped) showDamageNumber(scene, event.playerKey, event.amount);
                });
                break;
            }
            case 'eliminated': {
                const turret = turretOf(scene, event.playerKey);
                if (!turret) break;
                if (playback.skipped) {
                    turret.setAlpha(DESTROYED_ALPHA);
                } else {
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

/**
 * A damage number (such as "−24") that floats up from a turret and fades.
 * @param {any} scene
 * @param {string} playerKey
 * @param {number} amount
 */
function showDamageNumber(scene, playerKey, amount) {
    const turret = turretOf(scene, playerKey);
    const rounded = Math.round(amount);
    if (!turret || rounded <= 0) return;
    const text = scene.add.text(turret.x, turret.y - 30, `−${rounded}`, {
        fontSize: '1.25rem',
        fontStyle: 'bold',
        color: '#ff4d4d',
        stroke: '#000000',
        strokeThickness: 4
    }).setOrigin(0.5, 1).setDepth(1000);
    scene.tweens.add({
        targets: text,
        y: text.y - DAMAGE_NUMBER_RISE,
        alpha: 0,
        duration: DAMAGE_NUMBER_MS,
        ease: 'Cubic.easeOut',
        onComplete: () => text.destroy()
    });
}
