// resolutionPlayback.js
// Plays back a resolved round (the events from core/rounds.js resolveRound): teleports first,
// then the shots fly along their recorded paths with overlapping launches and a zooming camera,
// and each one's explosion, terrain damage, falls, hits and floating damage numbers show as it
// lands. A key press or tap skips to the end of the round. Nothing here
// decides anything: the outcome is already known.

import { STEP_SECONDS } from './core/trajectory.js';
import { startChunkDamage, CHUNK_DAMAGE_DURATION_MS } from './core/terrain.js';
import { createProjectile, updateProjectileTrail, drawProjectileTrail, cleanupProjectile, createExplosion } from './projectile.js';
import { scaleLerp } from './frameTime.js';
import { showBanner } from './ui/banner.js';
import { isTouchDevice } from './deviceDetection.js';
import { humanPlayerKey } from './core/players.js';
import { clearLastShotPath, clearLastShotPathIfMoved, showLastShotPath } from './lastShotPath.js';
import { info, trace } from './logger.js';

/** Camera pan to a shooter before its shot. */
const SHOOTER_PAN_MS = 500;

/** How faded a destroyed turret is until the round ends. */
const DESTROYED_ALPHA = 0.35;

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

    // The human's shot this round replaces their last one, which goes while it flies
    const humanKey = humanPlayerKey(scene.gameState);
    const humanShot = shots.find(({ shot }) => shot.playerKey === humanKey);
    if (humanShot) clearLastShotPath(scene);

    try {
        for (const event of teleports) await playTeleport(playback, event);
        if (shots.length > 0 && !scene.gameEnded) await playShots(playback, shots);
    } finally {
        setZoom(scene, 1);
        scene.input.keyboard?.off('keydown', onSkip);
        scene.input.off('pointerdown', onSkip);
        hint.destroy();
        // A skipped shot never reached the point where its aim tooltip fades
        for (const turret of scene.turrets ?? []) {
            if (turret.aimTooltip?.visible) turret.hideTooltip(0, 300);
        }
        // Leave the human's shot on screen while they plan the next one. Without a new shot the
        // last one stays, unless their base has moved.
        const turret = turretOf(scene, humanKey);
        if (humanShot && turret) showLastShotPath(scene, humanShot.shot, turret);
        else clearLastShotPathIfMoved(scene, turret);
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
    /** Teleport: fade out, move, fade in. */
    const TELEPORT_FADE_MS = 300;

    if (playback.skipped) {
        turret.setAlpha(alpha);
        return Promise.resolve();
    }
    return new Promise(resolve => playback.scene.tweens.add({
        targets: turret, alpha, duration: TELEPORT_FADE_MS, onComplete: () => resolve()
    }));
}

/**
 * One shot in the playback.
 * @typedef {Object} ShotPlayback
 * @property {any} shot - The shot event
 * @property {any[]} effects - What follows from it, up to the next shot
 * @property {number} launchAt - Playback time it launches, in milliseconds
 * @property {number} duration - How long its flight plays, in milliseconds
 * @property {any} [projectile] - Drawn while in flight
 * @property {'waiting'|'flying'|'landed'} state
 * @property {number} [landedAt] - Playback time it landed
 */

/**
 * Fly every shot along its recorded path. Launches overlap: each shot leaves when the one
 * before is part way through its flight. The camera follows the shot that lands next, zooms out
 * mid-flight and back in for the impact, and holds briefly on each impact so every hit is seen.
 * @param {Playback} playback
 * @param {Array<{shot: any, effects: any[]}>} shots
 * @returns {Promise<void>}
 */
async function playShots(playback, shots) {
    /** Each shot launches when the one before is this far through its flight... */
    const LAUNCH_OVERLAP = 0.5;
    /** ...but never sooner than this after it. */
    const MIN_LAUNCH_GAP_MS = 700;

    const scene = playback.scene;
    const camera = scene.cameras.main;

    /** @type {ShotPlayback[]} */
    const flights = [];
    let launchAt = 0;
    for (const { shot, effects } of shots) {
        const duration = (shot.path.length - 1) * STEP_SECONDS * 1000;
        flights.push({ shot, effects, launchAt, duration, state: 'waiting' });
        launchAt += Math.max(MIN_LAUNCH_GAP_MS, duration * LAUNCH_OVERLAP);
    }

    // Start on the first shooter
    camera.pan(flights[0].shot.x, flights[0].shot.y, SHOOTER_PAN_MS, 'Power2');
    await wait(playback, SHOOTER_PAN_MS);
    camera.panEffect.reset();

    let clock = 0;
    let zoom = camera.zoom;
    /** @type {{flight: ShotPlayback|null}} The shot the camera is following */
    const followed = { flight: null };
    await /** @type {Promise<void>} */ (new Promise(resolve => {
        const finish = () => {
            scene.events.off('update', onUpdate);
            playback.waiting.delete(finish);
            // On a skip, everything still to come happens at once
            for (const flight of flights) {
                if (flight.projectile) cleanupProjectile(flight.projectile);
                flight.projectile = undefined;
                if (flight.state !== 'landed') {
                    aimBarrel(scene, flight.shot);
                    playEffects(playback, flight.effects);
                    flight.state = 'landed';
                }
            }
            if (scene.cameraControls) scene.cameraControls.followingProjectile = false;
            resolve();
        };

        /**
         * @param {number} _time
         * @param {number} delta - Milliseconds since the last frame
         */
        const onUpdate = (_time, delta) => {
            /** Camera zoom at launch and impact, and at the middle of a flight. */
            const ZOOM_NEAR = 1;
            const ZOOM_FAR = 0.6;
            /** Share of the remaining zoom and distance the camera covers per 60fps frame. */
            const ZOOM_LERP = 0.06;
            const CAMERA_LERP = 0.08;

            clock += delta;
            for (const flight of flights) {
                if (flight.state === 'waiting' && clock >= flight.launchAt) {
                    aimBarrel(scene, flight.shot);
                    flight.projectile = createProjectile(scene, flight.shot.x, flight.shot.y, flight.shot.angle, flight.shot.power, flight.shot.playerKey);
                    flight.state = 'flying';
                }
                if (flight.state === 'flying') moveProjectile(playback, flight, clock);
            }

            // The camera: what to look at, and how far out
            const focus = cameraFocus(flights, clock, followed);
            const targetZoom = focus.flight
                ? ZOOM_NEAR - (ZOOM_NEAR - ZOOM_FAR) * Math.sin(Math.PI * flightProgress(focus.flight, clock))
                : ZOOM_NEAR;
            zoom += (targetZoom - zoom) * scaleLerp(ZOOM_LERP);
            setZoom(scene, zoom);
            const centreX = camera.scrollX + camera.width / 2;
            const centreY = camera.scrollY + camera.height / 2;
            const lerp = scaleLerp(CAMERA_LERP);
            camera.centerOn(centreX + (focus.x - centreX) * lerp, centreY + (focus.y - centreY) * lerp);
            if (scene.cameraControls) scene.cameraControls.followingProjectile = true;

            // Done once the last shot has landed and the camera has held on it
            if (flights.every(f => f.state === 'landed')
                && clock >= Math.max(...flights.map(f => f.landedAt ?? 0)) + finalPause(flights)) {
                finish();
            }
        };
        scene.events.on('update', onUpdate);
        // A skip ends the flights straight away
        playback.waiting.add(finish);
    }));

    for (const flight of flights) {
        const turret = turretOf(scene, flight.shot.playerKey);
        if (turret?.aimTooltip?.visible) turret.hideTooltip(500, 1500);
    }
}

/**
 * Point a shooter's gun the way its shot leaves.
 * @param {any} scene
 * @param {any} shot
 */
function aimBarrel(scene, shot) {
    const turret = turretOf(scene, shot.playerKey);
    if (turret) turret.barrel.rotation = shot.angle;
}

/**
 * How far through its flight a shot is, from 0 to 1.
 * @param {ShotPlayback} flight
 * @param {number} clock
 * @returns {number}
 */
function flightProgress(flight, clock) {
    return Math.max(0, Math.min(1, (clock - flight.launchAt) / Math.max(1, flight.duration)));
}

/**
 * Move a projectile along its recorded path, and land it at the end.
 * @param {Playback} playback
 * @param {ShotPlayback} flight
 * @param {number} clock
 */
function moveProjectile(playback, flight, clock) {
    const scene = playback.scene;
    const path = flight.shot.path;
    const position = ((clock - flight.launchAt) / 1000) / STEP_SECONDS;
    const i = Math.min(Math.floor(position), path.length - 1);
    const next = path[Math.min(i + 1, path.length - 1)];
    const t = Math.min(1, position - i);
    const projectile = flight.projectile;
    projectile.x = path[i].x + (next.x - path[i].x) * t;
    projectile.y = path[i].y + (next.y - path[i].y) * t;
    projectile.flight.vx = (next.x - path[i].x) / STEP_SECONDS;
    projectile.flight.vy = (next.y - path[i].y) / STEP_SECONDS;
    updateProjectileTrail(projectile);
    drawProjectileTrail(scene, projectile);

    if (i >= path.length - 1) {
        cleanupProjectile(projectile);
        flight.projectile = undefined;
        flight.state = 'landed';
        flight.landedAt = clock;
        playEffects(playback, flight.effects);
    }
}

/**
 * Where the camera should look: the shot it is following until that lands, then its impact for
 * a moment, then the flying shot that lands next, else the next shooter. Staying with one shot
 * until it lands keeps the camera from swinging about as other shots launch.
 * @param {ShotPlayback[]} flights
 * @param {number} clock
 * @param {{flight: ShotPlayback|null}} followed - Updated with the shot being followed
 * @returns {{x: number, y: number, flight: ShotPlayback|null}}
 */
function cameraFocus(flights, clock, followed) {
    /** How far ahead of a fast projectile the camera looks, in pixels. */
    const CAMERA_LEAD = 100;
    /** The camera stays on each impact this long before following the next shot. */
    const IMPACT_HOLD_MS = 700;

    const current = followed.flight;
    if (current?.state === 'landed' && clock < (current.landedAt ?? 0) + IMPACT_HOLD_MS) {
        return { x: current.shot.endX, y: current.shot.endY, flight: null };
    }
    if (current?.state !== 'flying') {
        followed.flight = flights
            .filter(f => f.state === 'flying')
            .sort((a, b) => (a.launchAt + a.duration) - (b.launchAt + b.duration))[0] ?? null;
    }

    const flying = followed.flight;
    if (flying?.projectile) {
        const { x, y, flight } = flying.projectile;
        const speed = Math.hypot(flight.vx, flight.vy);
        const lead = speed > 0 ? Math.min(1, speed / 400) * CAMERA_LEAD / speed : 0;
        return { x: x + flight.vx * lead, y: y + flight.vy * lead, flight: flying };
    }

    const nextUp = flights.find(f => f.state === 'waiting');
    if (nextUp) return { x: nextUp.shot.x, y: nextUp.shot.y, flight: null };
    const last = flights.reduce((a, b) => ((b.landedAt ?? 0) > (a.landedAt ?? 0) ? b : a));
    return { x: last.shot.endX, y: last.shot.endY, flight: null };
}

/**
 * How long to stay on the last impact before the round ends.
 * @param {ShotPlayback[]} flights
 * @returns {number}
 */
function finalPause(flights) {
    /** Pause on each impact before the next shot. */
    const IMPACT_PAUSE_MS = 900;

    const last = flights.reduce((a, b) => ((b.landedAt ?? 0) > (a.landedAt ?? 0) ? b : a));
    const settle = last.effects.some(e => e.type === 'terrain') ? CHUNK_DAMAGE_DURATION_MS : 0;
    return IMPACT_PAUSE_MS + settle;
}

/**
 * Zoom the camera, keeping the fixed panels (scroll factor 0) the same size and in the same
 * place on screen: Phaser zooms them with the camera, so they are scaled and moved the other way.
 * A separate UI scene would make this unnecessary: see docs/features/UiScene.md.
 * @param {any} scene
 * @param {number} zoom
 */
function setZoom(scene, zoom) {
    const camera = scene.cameras.main;
    camera.setZoom(zoom);
    const centreX = camera.width / 2;
    const centreY = camera.height / 2;
    for (const object of scene.children.list) {
        if (object.scrollFactorX !== 0) continue;
        if (!object.unzoomed) object.unzoomed = { x: object.x, y: object.y, scaleX: object.scaleX, scaleY: object.scaleY };
        const base = object.unzoomed;
        object.setPosition(centreX + (base.x - centreX) / zoom, centreY + (base.y - centreY) / zoom);
        object.setScale(base.scaleX / zoom, base.scaleY / zoom);
        if (zoom === 1) delete object.unzoomed;
    }
}

/**
 * Show what a shot did when it landed: explosion, terrain damage, then falls and hits.
 * @param {Playback} playback
 * @param {any[]} effects - The events after the shot, up to the next shot
 */
function playEffects(playback, effects) {
    /** A falling turret's drop. */
    const FALL_MS = 400;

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
    /** Floating damage numbers: how far they rise and how long they last. */
    const DAMAGE_NUMBER_RISE = 40;
    const DAMAGE_NUMBER_MS = 1200;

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
