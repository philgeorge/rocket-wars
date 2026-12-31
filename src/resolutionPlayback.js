// resolutionPlayback.js
// Plays back a resolved round (the events from core/rounds.js resolveRound): teleports first,
// then the shots fly along their recorded paths with overlapping launches and a zooming camera,
// and each one's explosion, terrain damage, falls, hits and floating damage numbers show as it
// lands. A key press or tap skips to the end of the round. Nothing here
// decides anything: the outcome is already known.

import { isLongShot } from './core/scoring.js';
import { SLOT_WIDTH } from './core/terrain.js';
import { STEP_SECONDS } from './core/trajectory.js';
import { finishGroundMoves, moveGround, GROUND_MOVE_MS } from './landscape.js';
import { createProjectile, drawMissile, updateProjectileTrail, drawProjectileTrail, cleanupProjectile, createExplosion } from './projectile.js';
import { popBalloon } from './balloons.js';
import { resetZoom } from './camera.js';
import { chooseFollowed, planFlights, planMoments, whistleState } from './replayPlan.js';
import { scaleLerp } from './frameTime.js';
import { showBanner } from './ui/banner.js';
import { updateGameUI } from './ui/updateUI.js';
import { isTouchDevice } from './deviceDetection.js';
import { GUN_BARREL_LENGTH, humanPlayerKey } from './core/players.js';
import { clearLastShotPath, clearLastShotPathIfMoved, showLastShotPaths } from './lastShotPath.js';
import { info, trace } from './logger.js';
import { closeZoom, farZoom, fittedZoom } from './view.js';
import { distantVolume } from './soundEffects.js';
import { playSound, stopAllSound, stopWhistle, whistle } from './sound.js';

/** Camera pan to a shooter before its shot. */
const SHOOTER_PAN_MS = 500;

/** How faded a destroyed base is until the round ends. */
const DESTROYED_ALPHA = 0.35;

/** Colour of text about harm to somebody. */
const HARM = '#ff4d4d';

/** @typedef {import('./replayPlan.js').Flight} Flight */

/**
 * State of one round's playback, shared by its steps so a skip can cut them all short.
 * @typedef {Object} Playback
 * @property {Scene} scene
 * @property {boolean} skipped - Set when the player skips: everything left happens at once
 * @property {Set<any>} applied - Events already shown, so a skip doesn't apply them twice
 * @property {Set<Function>} waiting - Resolvers of the waits in progress, called on a skip
 * @property {Set<any>} timers - Delayed effects still to come, removed on a skip
 * @property {Flight|null} following - The shot the camera is on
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
    stopAllSound();
    for (const timer of playback.timers) timer.remove(true);
    playback.timers.clear();
    for (const done of [...playback.waiting]) done();

    // Fades already under way jump to where they end
    for (const event of playback.applied) {
        const base = baseOf(playback.scene, event.playerKey);
        if (!base || event.type !== 'eliminated') continue;
        playback.scene.tweens.killTweensOf(base);
        base.setAlpha(DESTROYED_ALPHA);
    }
}

/**
 * A player's base in the scene.
 * @param {Scene} scene
 * @param {string} playerKey
 * @returns {any}
 */
function baseOf(scene, playerKey) {
    return scene.bases?.find(base => base.team === playerKey) ?? null;
}

/**
 * Play back a resolved round.
 * @param {Scene} scene
 * @param {import('./core/rounds.js').RoundEvent[]} events
 * @returns {Promise<void>} Resolves when the playback has finished (or been skipped)
 */
export async function playResolution(scene, events) {
    /** @type {Playback} */
    const playback = { scene, skipped: false, applied: new Set(), waiting: new Set(), timers: new Set(), following: null };

    // Any key or a tap skips to the end of the round
    const onSkip = () => skip(playback);
    scene.input.keyboard?.on('keydown', onSkip);
    scene.input.on('pointerdown', onSkip);
    const hint = showBanner(scene.ui, isTouchDevice() ? 'Tap to skip' : 'Click or press any key to skip', 'bottom');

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

    // The human's shots this round replace their last, which go while they fly
    const humanKey = humanPlayerKey(scene.gameState);
    // The main missile, for a cluster shot
    const humanShots = shots.map(({ shot }) => shot).filter(shot => shot.playerKey === humanKey && !shot.splitStep);
    if (humanShots.length > 0) clearLastShotPath(scene);
    const isLeavingMarker = humanShots.some(shot => isFiredFrom(scene.teleportMarker, shot));

    /** Going back to the usual zoom afterwards, in milliseconds. */
    const ZOOM_BACK_MS = 400;

    try {
        for (const event of teleports) await playTeleport(playback, event, isLeavingMarker);
        if (shots.length > 0 && !scene.gameEnded) await playShots(playback, shots);
    } finally {
        resetZoom(scene.cameras.main, playback.skipped ? 0 : ZOOM_BACK_MS);
        finishGroundMoves(scene);
        scene.input.keyboard?.off('keydown', onSkip);
        scene.input.off('pointerdown', onSkip);
        hint.destroy();
        // Leave the human's shots on screen while they plan the next one, if they were from the base
        // they have now. Without a new shot the last ones stay, unless their base has moved.
        const base = baseOf(scene, humanKey);
        const fromHere = humanShots.filter(shot => isFiredFrom(base, shot));
        if (fromHere.length > 0) showLastShotPaths(scene, fromHere, base);
        else clearLastShotPathIfMoved(scene, base);
    }
}

/**
 * Show the leader being teleported by a bonus somebody won, once the round is over.
 * @param {Scene} scene
 * @param {any[]} teleports - Events from core/rounds.js teleportLeaders
 * @returns {Promise<void>}
 */
export async function playLeaderTeleports(scene, teleports) {
    /** Time to take in who did it, and where they have gone. */
    const LOOK_MS = 1800;

    /** @type {Playback} */
    const playback = { scene, skipped: false, applied: new Set(), waiting: new Set(), timers: new Set(), following: null };
    for (const event of teleports) {
        const by = scene.gameState.players[event.causedBy]?.name ?? event.causedBy;
        // From the point of view of whoever is playing here
        const message = event.playerKey === humanPlayerKey(scene.gameState) ? `${by} teleported you!` : `Teleported by ${by}!`;
        await playTeleport(playback, event);
        floatTextOver(scene, event.playerKey, message, HARM, 45, LOOK_MS);
        await wait(playback, LOOK_MS);
    }
    clearLastShotPathIfMoved(scene, baseOf(scene, humanPlayerKey(scene.gameState)));
}

/**
 * Whether a shot leaves from a base, or the marker for one, going by where the end of its gun would be.
 * @param {any} base
 * @param {any} shot
 * @returns {boolean}
 */
function isFiredFrom(base, shot) {
    return !!base && Math.abs(shot.x - Math.cos(shot.angle) * GUN_BARREL_LENGTH - base.x) < SLOT_WIDTH / 2;
}

/**
 * A teleport: the base fades out and reappears in its new place. A free one was shown as the player
 * chose it, so there is nothing more to see.
 * @param {Playback} playback
 * @param {any} event
 * @param {boolean} [keepMarker=false] - The marker shows the old base, which a shot is still to leave from
 */
async function playTeleport(playback, event, keepMarker = false) {
    const scene = playback.scene;
    if (event.playerKey === scene.teleportMarker?.team && !keepMarker) {
        scene.teleportMarker.destroy();
        scene.teleportMarker = null;
    }
    const base = baseOf(scene, event.playerKey);
    if (base?.x === event.toX) {
        if (event.ground) moveGround(scene, event.ground);
        return;
    }
    if (!base || event.type === 'teleport-blocked') {
        trace(`🚫 ${event.playerKey}'s teleport to slot ${event.slot} was blocked`);
        // A free one had already been shown
        const { x, y } = scene.gameState[event.playerKey].base;
        base?.setPosition(x, y);
        return;
    }
    if (!playback.skipped) {
        scene.cameras.main.pan(event.fromX, event.fromY, SHOOTER_PAN_MS, 'Power2');
        await wait(playback, SHOOTER_PAN_MS);
        await fade(playback, base, 0);
    }
    if (event.ground) moveGround(scene, event.ground);
    base.setPosition(event.toX, event.toY);
    if (!playback.skipped) {
        scene.cameras.main.pan(event.toX, event.toY, SHOOTER_PAN_MS, 'Power2');
        await wait(playback, SHOOTER_PAN_MS);
    }
    if (!playback.skipped) playSound('teleport');
    await fade(playback, base, 1);
}

/**
 * Fade a base to an alpha, or set it straight away when skipped.
 * @param {Playback} playback
 * @param {any} base
 * @param {number} alpha
 * @returns {Promise<void>}
 */
function fade(playback, base, alpha) {
    /** Teleport: fade out, move, fade in. */
    const TELEPORT_FADE_MS = 300;

    if (playback.skipped) {
        base.setAlpha(alpha);
        return Promise.resolve();
    }
    return new Promise(resolve => playback.scene.tweens.add({
        targets: base, alpha, duration: TELEPORT_FADE_MS, onComplete: () => resolve()
    }));
}

/**
 * Fly every shot along its recorded path, with launches overlapping. The camera zooms out mid-flight
 * and back in for the impact. When shots launch and which one the camera follows are decided in replayPlan.js.
 * @param {Playback} playback
 * @param {Array<{shot: any, effects: any[]}>} shots
 * @returns {Promise<void>}
 */
async function playShots(playback, shots) {
    const scene = playback.scene;
    const camera = scene.cameras.main;

    const humanKey = humanPlayerKey(scene.gameState);
    const flights = planFlights(shots, humanKey);
    const moments = planMoments(flights, humanKey);

    // Start on the first shooter
    camera.pan(flights[0].shot.x, flights[0].shot.y, SHOOTER_PAN_MS, 'Power2');
    await wait(playback, SHOOTER_PAN_MS);
    camera.panEffect.reset();

    let clock = 0;
    let zoom = camera.zoom;
    /** @type {import('./replayPlan.js').Followed} */
    let followed = { flight: null, moment: null };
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
                    playEffects(playback, flight, flight.effects);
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
            const ZOOM_NEAR = fittedZoom(camera.height);
            const ZOOM_FAR = farZoom(camera.height);
            /** While the shot on camera wins a balloon, or the human scores or is hit: any further out, high ones go behind the panels. */
            const ZOOM_PICKUP = closeZoom(camera.height);
            /** Share of the remaining zoom and distance the camera covers per 60fps frame. */
            const ZOOM_LERP = 0.06;
            const CAMERA_LERP = 0.08;

            clock += delta;
            for (const flight of flights) {
                if (flight.state === 'waiting' && clock >= flight.launchAt) {
                    aimBarrel(scene, flight.shot);
                    fadeMarkerAfterLast(scene, flights.filter(other => other !== flight && other.state === 'waiting'));
                    const { x, y, angle, power, playerKey, special } = flight.shot;
                    const isSplitting = flight !== flight.pieces[0];
                    flight.projectile = createProjectile(scene, x, y, angle, power, playerKey, isSplitting ? null : special);
                    const main = flight.pieces[0].projectile;
                    if (isSplitting && main) drawMissile(main, null);
                    flight.state = 'flying';
                    playLaunch(playback, flight);
                }
                if (flight.state === 'flying') moveProjectile(playback, flight, clock);
            }

            // The camera: what to look at, and how far out
            const wasOn = followed;
            followed = chooseFollowed(flights, moments, clock, followed);
            playback.following = followed.flight;
            for (const flight of flights) updateWhistle(playback, flight, clock);
            if (followed.flight !== wasOn.flight || !!followed.moment?.isOnBase !== !!wasOn.moment?.isOnBase) logCamera(followed, clock);
            const focus = followed.moment?.isOnBase ? baseOf(scene, humanKey) ?? cameraFocus(flights, followed.flight) : cameraFocus(flights, followed.flight);
            const targetZoom = followed.moment && !followed.moment.isMiss ? ZOOM_PICKUP
                : followed.flight?.state === 'flying'
                    ? ZOOM_NEAR - (ZOOM_NEAR - ZOOM_FAR) * Math.sin(Math.PI * flightProgress(followed.flight, clock))
                    : ZOOM_NEAR;
            zoom += (targetZoom - zoom) * scaleLerp(ZOOM_LERP);
            camera.setZoom(zoom);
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
}

/**
 * Log which shot the camera has moved to, and why, for telemetry.
 * @param {import('./replayPlan.js').Followed} followed
 * @param {number} clock
 */
function logCamera({ flight, moment }, clock) {
    if (!flight) return;
    const reason = moment?.isOnBase ? 'hit_on_human' : moment?.isMiss ? 'human_miss' : moment ? 'moment' : 'next_to_land';
    info(`TLM CAMERA t=${Math.round(clock)} player=${flight.shot.playerKey} lands=${Math.round(flight.launchAt + flight.duration)} reason=${reason}`);
}

/**
 * Point a shooter's gun the way its shot leaves. If they have moved since firing, that is the gun on
 * the marker for their old base.
 * @param {Scene} scene
 * @param {any} shot
 */
function aimBarrel(scene, shot) {
    const { teleportMarker } = scene;
    const base = [baseOf(scene, shot.playerKey), teleportMarker?.team === shot.playerKey ? teleportMarker : null]
        .find(gun => isFiredFrom(gun, shot));
    if (base) base.barrel.rotation = shot.angle;
}

/**
 * Fade out the marker for the human's old base, once no more shots will leave from it.
 * @param {Scene} scene
 * @param {Flight[]} waiting - Still to launch
 */
function fadeMarkerAfterLast(scene, waiting) {
    /** Long enough to see the shot leave it. */
    const FADE_MS = 1200;

    const { teleportMarker } = scene;
    if (!teleportMarker || waiting.some(({ shot }) => shot.playerKey === teleportMarker.team && !shot.splitStep && isFiredFrom(teleportMarker, shot))) return;
    scene.teleportMarker = null;
    scene.tweens.add({ targets: teleportMarker, alpha: 0, duration: FADE_MS, onComplete: () => teleportMarker.destroy() });
}

/**
 * How far through its flight a shot is, from 0 to 1.
 * @param {Flight} flight
 * @param {number} clock
 * @returns {number}
 */
function flightProgress(flight, clock) {
    return Math.max(0, Math.min(1, (clock - flight.launchAt) / Math.max(1, flight.duration)));
}

/**
 * Move a projectile along its recorded path, and land it at the end.
 * @param {Playback} playback
 * @param {Flight} flight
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

    // Balloons pop as the missile reaches them, before it lands
    playEffects(playback, flight, flight.effects.filter(event => event.type === 'bonus' && event.step <= position));

    if (i >= path.length - 1) {
        cleanupProjectile(projectile);
        flight.projectile = undefined;
        flight.state = 'landed';
        flight.landedAt = clock;
        stopWhistle(flight);
        playEffects(playback, flight, flight.effects);
    }
}

/**
 * How loud a shot should be: quieter while the camera is on another, and more so the further away it is.
 * @param {Playback} playback
 * @param {Flight} flight
 * @returns {number} 1 is normal
 */
function volumeOf({ scene, following }, flight) {
    if (!following || following.pieces === flight.pieces) return 1;
    const x = flight.projectile?.x ?? flight.shot.endX;
    return distantVolume(Math.abs(x - scene.cameras.main.worldView.centerX));
}

/**
 * The sound of a shot launching, or of a cluster shot splitting.
 * @param {Playback} playback
 * @param {Flight} flight - The missile that has just appeared
 */
function playLaunch(playback, flight) {
    const volume = volumeOf(playback, flight);
    const piece = flight.pieces.indexOf(flight);
    if (piece === 0) playSound('launch', { volume, isHeavy: flight.shot.special === 'heavy' });
    // The other two appear together
    else if (piece === 1) playSound('split', { volume });
}

/**
 * The sound of an explosion.
 * @param {Flight} flight
 * @param {any} event
 * @param {number} volume
 */
function playExplosion(flight, { kind }, volume) {
    /** An impact this fast makes the longest rumble, in pixels per second. */
    const FULL_SPEED = 900;
    /** Between those of a cluster shot, which can land together, so that each is heard. In seconds. */
    const CLUSTER_GAP = 0.08;

    playSound(kind === 'base' ? 'hit' : 'ground', {
        volume, size: Phaser.Math.Clamp(flight.shot.speed / FULL_SPEED, 0.3, 1), isHeavy: flight.shot.special === 'heavy', delay: flight.pieces.indexOf(flight) * CLUSTER_GAP
    });
}

/**
 * Have a shot whistle as it is about to land. A cluster shot has one, as three so alike would clash.
 * @param {Playback} playback
 * @param {Flight} flight
 * @param {number} clock
 */
function updateWhistle(playback, flight, clock) {
    /** Share of a change in volume made per 60fps frame. */
    const VOLUME_LERP = 0.1;

    const { shot, launchAt, duration, state, pieces } = flight;
    const hits = shot.outcome === 'terrain' || shot.outcome === 'base';
    if (state !== 'flying' || !hits || flight !== pieces[0]) return;
    const whistling = whistleState(shot.path, (launchAt + duration - clock) / 1000);
    if (!whistling) return;
    // The camera can move to it from far away, so the volume catches up rather than jumping
    const volume = volumeOf(playback, flight);
    flight.whistleVolume = Phaser.Math.Linear(flight.whistleVolume ?? volume, volume, scaleLerp(VOLUME_LERP));
    whistle(flight, whistling, flight.whistleVolume);
}

/**
 * Where the camera should look: the shot it is following, then its impact, else the next shooter.
 * @param {Flight[]} flights
 * @param {Flight|null} following
 * @returns {{x: number, y: number}}
 */
function cameraFocus(flights, following) {
    /** How far ahead of a fast projectile the camera looks, in pixels. */
    const CAMERA_LEAD = 100;

    if (following?.projectile) {
        const { x, y, flight } = following.projectile;
        const speed = Math.hypot(flight.vx, flight.vy);
        const lead = speed > 0 ? Math.min(1, speed / 400) * CAMERA_LEAD / speed : 0;
        return { x: x + flight.vx * lead, y: y + flight.vy * lead };
    }
    if (following) return { x: following.shot.endX, y: following.shot.endY };

    const nextUp = flights.find(f => f.state === 'waiting');
    if (nextUp) return { x: nextUp.shot.x, y: nextUp.shot.y };
    const last = flights.reduce((a, b) => ((b.landedAt ?? 0) > (a.landedAt ?? 0) ? b : a));
    return { x: last.shot.endX, y: last.shot.endY };
}

/**
 * How long to stay on the last impact before the round ends.
 * @param {Flight[]} flights
 * @returns {number}
 */
function finalPause(flights) {
    /** Pause on each impact before the next shot. */
    const IMPACT_PAUSE_MS = 900;

    const last = flights.reduce((a, b) => ((b.landedAt ?? 0) > (a.landedAt ?? 0) ? b : a));
    const settle = last.effects.some(e => e.type === 'terrain') ? GROUND_MOVE_MS : 0;
    return IMPACT_PAUSE_MS + settle;
}

/**
 * Show what a shot did: bonuses won on the way, then its explosion, crater and hits. Bases that
 * fall need nothing here: they ride on the ground as it sinks (see landscape.js).
 * @param {Playback} playback
 * @param {Flight} flight
 * @param {any[]} effects - Which of the events that follow from it to show
 */
function playEffects(playback, flight, effects) {
    const scene = playback.scene;
    const volume = volumeOf(playback, flight);
    for (const event of effects) {
        if (playback.applied.has(event)) continue;
        playback.applied.add(event);
        switch (event.type) {
            case 'explosion':
                if (playback.skipped) break;
                createExplosion(scene, event.x, event.y, event.radius, event.kind);
                playExplosion(flight, event, volume);
                break;
            case 'terrain':
                moveGround(scene, event);
                break;
            case 'damage': {
                const delay = event.cause === 'fall' ? GROUND_MOVE_MS : 0;
                later(playback, delay, () => {
                    changeHealth(scene, event.playerKey, -event.amount);
                    showPoints(scene, event.attackerKey, event.points);
                    if (playback.skipped) return;
                    showDamageNumber(scene, event.playerKey, event.amount);
                    if (event.cause !== 'fall' && event.points > 0) showLongShot(scene, event.playerKey, event.multiplier);
                });
                break;
            }
            case 'bonus':
                showBonus(playback, event, volume);
                break;
            case 'eliminated': {
                if (event.killerKey) showPoints(scene, event.killerKey, event.points);
                const base = baseOf(scene, event.playerKey);
                if (!base) break;
                if (playback.skipped) {
                    base.setAlpha(DESTROYED_ALPHA);
                } else {
                    scene.tweens.add({ targets: base, alpha: DESTROYED_ALPHA, duration: 400, delay: GROUND_MOVE_MS });
                    playSound('destroyed', { volume, delay: GROUND_MOVE_MS / 1000 });
                }
                break;
            }
        }
    }
}

/**
 * Pop a balloon and show what winning it did.
 * @param {Playback} playback
 * @param {any} event
 * @param {number} volume
 */
function showBonus({ scene, skipped }, event, volume) {
    /** Leaves time for the balloon's own sound, in seconds. */
    const DRAIN_SOUND_DELAY = 0.45;

    popBalloon(scene, event.balloonId, !skipped);
    if (event.kind === 'points' || event.kind === 'smallPoints') showPoints(scene, event.playerKey, event.amount);
    if (event.kind === 'health') changeHealth(scene, event.playerKey, event.amount);
    for (const { playerKey, amount } of event.drained) {
        changeHealth(scene, playerKey, -amount);
        if (!skipped) showDamageNumber(scene, playerKey, amount);
    }
    if (skipped) return;
    playSound(event.wasted ? 'pop' : 'balloon', { volume });
    if (event.drained.length > 0) playSound('drain', { volume, delay: DRAIN_SOUND_DELAY });
    // Starting below the balloon, so that it doesn't rise behind the panels
    showBonusMessage(scene, event, { x: event.x, y: event.y + 45 });
}

/**
 * Say what a bonus did, in text that floats up.
 * @param {Scene} scene
 * @param {import('./core/bonusItems.js').BonusResult} event
 * @param {{x: number, y: number}} from
 */
export function showBonusMessage(scene, event, from) {
    /** For something good for the winner. Harm to others is in HARM. */
    const GOOD = '#5fe08a';

    const points = `+${event.amount} points`;
    const message = event.wasted ? 'Too late'
        : {
            health: `+${event.amount} health`, points, smallPoints: points, drain: 'Drain opponents', teleportLeader: 'Teleport the leader',
            heavy: 'Heavy shot loaded', cluster: 'Cluster shot loaded', twoShots: 'Two shots loaded', freeTeleport: 'Free teleport loaded'
        }[event.kind];
    const text = floatText(scene, from, message, ['drain', 'teleportLeader'].includes(event.kind) ? HARM : GOOD);
    keepOnScreen(scene, text);
}

/**
 * Change a player's health as shown on their base and in the player panel. Shots overlap on
 * screen, so changes can show in a different order from the one they were worked out in: adding
 * each one up still ends on the right total.
 * @param {Scene} scene
 * @param {string} playerKey
 * @param {number} change
 */
function changeHealth(scene, playerKey, change) {
    if (!scene.shownHealth) return;
    scene.shownHealth[playerKey] += change;
    baseOf(scene, playerKey)?.updateHealthDisplay?.(scene.shownHealth[playerKey]);
    updateGameUI(scene, scene.gameState, { updateEnvironment: false });
}

/**
 * Add points to a player's score in the player panel.
 * @param {Scene} scene
 * @param {string} playerKey
 * @param {number} points
 */
function showPoints(scene, playerKey, points) {
    if (!scene.shownPoints || points === 0) return;
    scene.shownPoints[playerKey] += points;
    updateGameUI(scene, scene.gameState, { updateEnvironment: false });
}

/**
 * Announce a long shot over the base it hit, such as "Long shot ×1.6".
 * @param {Scene} scene
 * @param {string} playerKey - The player who was hit
 * @param {number} multiplier
 */
function showLongShot(scene, playerKey, multiplier) {
    if (isLongShot(multiplier)) floatTextOver(scene, playerKey, `Long shot ×${multiplier.toFixed(1)}`, '#ffd700', 55);
}

/**
 * The damage number floating over each base, and how much it shows. Text that has faded is no longer active.
 * @type {WeakMap<object, {text: Phaser.GameObjects.Text, total: number}>}
 */
const damageNumbers = new WeakMap();

/**
 * A damage number (such as "−24") that floats up from a base and fades. There is only ever one over a base: more
 * damage while it is showing, such as from the fall after a blast, is added to it.
 * @param {Scene} scene
 * @param {string} playerKey
 * @param {number} amount
 */
function showDamageNumber(scene, playerKey, amount) {
    /** How much further it rises when more is added, in pixels. */
    const EXTRA_RISE = 20;

    const base = baseOf(scene, playerKey);
    if (!base || Math.round(amount) <= 0) return;
    const showing = damageNumbers.get(base);
    if (showing?.text.active) {
        showing.total += amount;
        showing.text.setText(`−${Math.round(showing.total)}`).setAlpha(1);
        floatAway(scene, showing.text, EXTRA_RISE);
        return;
    }
    const text = floatText(scene, { x: base.x, y: base.y - 30 }, `−${Math.round(amount)}`, HARM);
    damageNumbers.set(base, { text, total: amount });
}

/**
 * Text that floats up from a base and fades.
 * @param {Scene} scene
 * @param {string} playerKey
 * @param {string} message
 * @param {string} color
 * @param {number} above - How far above the base's centre it starts, in pixels
 * @param {number} [durationMs]
 */
function floatTextOver(scene, playerKey, message, color, above, durationMs) {
    const base = baseOf(scene, playerKey);
    if (base) floatText(scene, { x: base.x, y: base.y - above }, message, color, durationMs);
}

/**
 * Text that floats up from a place, stays long enough to read and then fades. It starts within the sides of the screen.
 * @param {Scene} scene
 * @param {{x: number, y: number}} from
 * @param {string} message
 * @param {string} color
 * @param {number} [durationMs]
 * @returns {Phaser.GameObjects.Text}
 */
function floatText(scene, { x, y }, message, color, durationMs) {
    const RISE = 40;
    /** Space left at each side of the screen, in pixels. */
    const MARGIN = 8;

    const text = scene.add.text(x, y, message, {
        fontSize: '1.25rem',
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: 4
    }).setOrigin(0.5, 1).setDepth(1000);
    // The same size on screen however far out the camera is, unless it is too wide for the screen
    const { zoom, worldView } = scene.cameras.main;
    const widest = worldView.width - 2 * MARGIN / zoom;
    text.setScale(Math.min(1 / zoom, widest / text.width));
    // Only when it is over something on screen: anywhere else, it stays where it is
    if (worldView.contains(x, y)) {
        const reach = text.displayWidth / 2 + MARGIN / zoom;
        text.x = Phaser.Math.Clamp(x, worldView.left + reach, worldView.right - reach);
    }
    floatAway(scene, text, RISE, durationMs);
    return text;
}

/**
 * Have text rise, stay long enough to read, then fade and go. Replaces any rise and fade it had already started.
 * @param {Scene} scene
 * @param {Phaser.GameObjects.Text} text
 * @param {number} rise - In pixels
 * @param {number} [durationMs]
 */
function floatAway(scene, text, rise, durationMs = 2200) {
    /** Share of the time it takes to fade, at the end. */
    const FADE_SHARE = 0.35;

    scene.tweens.killTweensOf(text);
    scene.tweens.add({ targets: text, y: text.y - rise, duration: durationMs, ease: 'Cubic.easeOut', onComplete: () => text.destroy() });
    scene.tweens.add({ targets: text, alpha: 0, duration: durationMs * FADE_SHARE, delay: durationMs * (1 - FADE_SHARE) });
}

/**
 * Keep floating text on screen while the camera moves on, as it does after a fast missile, if that is where it started.
 * @param {Scene} scene
 * @param {Phaser.GameObjects.Text} text
 */
function keepOnScreen(scene, text) {
    /** Space left at each side for the panels in the top corners, in pixels. On a narrow screen, messages are mostly below them. */
    const PANEL_ROOM = 200;
    const MARGIN = 8;
    const NARROW = 700;

    const camera = scene.cameras.main;
    const { x } = text;
    if (!camera.worldView.contains(x, text.y)) return;
    const follow = () => {
        const { zoom } = camera;
        // Worked out here, as the camera's worldView is still the last frame's
        const centre = camera.scrollX + camera.width / 2;
        const room = camera.width < NARROW ? MARGIN : PANEL_ROOM;
        const reach = Math.max(0, (camera.width / 2 - room) / zoom - text.displayWidth / 2);
        text.x = Phaser.Math.Clamp(x, centre - reach, centre + reach);
    };
    // After the camera has moved for this frame
    scene.events.on('prerender', follow);
    text.once('destroy', () => scene.events.off('prerender', follow));
}
