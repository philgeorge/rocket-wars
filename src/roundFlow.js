// roundFlow.js
// Plan-then-resolve rounds in the scene. Each round starts with planning: the human aims and
// locks in a shot or a teleport while the CPUs lock in on Phaser's clock. Planning ends when the
// human locks in or time runs out; core/rounds.js then works out the whole round, the scene
// plays it back, and the next round starts. The rules are all in core/rounds.js.

import {
    actionsLeft, endRound, finishPlanning, lockInAction, lockInDueCpus, planningTimeRemaining, roundSummary, shouldStartResolution, startPlanningClock,
    startRound, teleportLeaders
} from './core/rounds.js';
import { resolveAndRecord } from './core/roundRecord.js';
import { saveRound } from './roundHistory.js';
import { setSky } from './sky.js';
import { getRankedPlayers, shouldGameEnd } from './core/gameState.js';
import { alivePlayerKeys, humanPlayerKey, isCpuPlayer } from './core/players.js';
import { copyTerrain, levelPad, basePositionForSlot } from './core/terrain.js';
import { createBaseSprite } from './base.js';
import { initializeTeleportBaseSelection } from './baseSelection.js';
import { playLeaderTeleports, playResolution } from './resolutionPlayback.js';
import { handleGameEnd } from './gameLifecycle.js';
import { drawLandscape, setGround } from './landscape.js';
import { canHumanAct, canOnlyFinish, humanBase } from './humanPlayer.js';
import { cancelAim, resetAim } from './aiming.js';
import { updateBalloonSprites } from './balloons.js';
import { playOpeningSweep } from './openingSweep.js';
import { updateGameUI } from './ui/updateUI.js';
import { BANNER_FADE_MS, showBanner } from './ui/banner.js';
import { clockSound } from './clockSounds.js';
import { playSound } from './sound.js';
import { info, trace, warn } from './logger.js';

/**
 * A player's display name.
 * @param {any} gameState
 * @param {string} playerKey
 * @returns {string}
 */
function nameOf(gameState, playerKey) {
    return gameState.players?.[playerKey]?.name ?? playerKey;
}

/**
 * Seconds since planning started, for telemetry.
 * @param {Scene} scene
 * @returns {string}
 */
function planningSeconds(scene) {
    const start = scene.gameState.planningStartTime ?? scene.time.now;
    return ((scene.time.now - start) / 1000).toFixed(2);
}

/**
 * Pan the camera to a base.
 * @param {Scene} scene
 * @param {any} base
 * @param {number} [durationMs]
 */
function panCameraToBase(scene, base, durationMs = 1200) {
    if (!base) return;
    scene.cameras.main.pan(base.x, base.y, durationMs, 'Power2');
}

/**
 * Start the first round, once bases have been placed: work it out, so the balloons are up, then
 * show the player round before the planning clock starts.
 * @param {Scene} scene
 */
export async function startRounds(scene) {
    const gameState = scene.gameState;
    prepareRound(scene);
    gameState.phase = null; // Nobody can act yet
    updateGameUI(scene, gameState);
    await playOpeningSweep(scene);
    startPlanningClock(gameState, scene.time.now);
    showPlanning(scene);
}

/**
 * Start a round's planning phase.
 * @param {Scene} scene
 */
function beginPlanning(scene) {
    prepareRound(scene);
    showPlanning(scene);
    panCameraToBase(scene, humanBase(scene));
}

/**
 * Work out a new round's wind, balloons and CPU plans, and move the balloons.
 * @param {Scene} scene
 */
function prepareRound(scene) {
    const gameState = scene.gameState;
    scene.shownRound = null;
    resetAim(scene);
    const { lostBalloons } = startRound(gameState, scene.time.now, Math.random, scene.terrain);
    updateBalloonSprites(scene, lostBalloons);
    info(`TLM ROUND_START r=${gameState.currentRound} wind=${gameState.wind.current} limit=${gameState.planningTimeLimit}s alive=${gameState.playersAlive.length}`);
    for (const [key, plan] of Object.entries(gameState.cpuPlans)) {
        trace(`🤖 ${nameOf(gameState, key)} plans to lock in at ${(plan.lockAt / 1000).toFixed(1)}s`);
    }
}

/**
 * Show that planning is under way.
 * @param {Scene} scene
 */
function showPlanning(scene) {
    updateGameUI(scene, scene.gameState);
    setSky(scene, 'planning');
}

/**
 * Called every frame: lock in CPUs whose time has come, and start the resolution when planning
 * is over.
 * @param {Scene} scene
 */
export function updateRoundFlow(scene) {
    const gameState = scene.gameState;
    if (!gameState || scene.gameEnded || gameState.phase !== 'planning') return;

    const now = scene.time.now;
    const lockedCpus = lockInDueCpus(gameState, now);
    for (const key of lockedCpus) logLockIn(scene, key);
    if (lockedCpus.length > 0) updateGameUI(scene, gameState, { updateEnvironment: false });

    const reason = shouldStartResolution(gameState, now);
    playClock(scene, reason === 'timeout');
    if (!reason) return;
    // Out of time: fire the human's aim if they set one, at the last possible moment
    if (reason === 'timeout' && scene.aim.isSet && !gameState.teleportMode) {
        fireAim(scene, gameState.planningStartTime + gameState.planningTimeLimit * 1000 - 1);
    }
    beginResolution(scene, reason);
}

/**
 * The sound of the planning clock running low, then out.
 * @param {Scene} scene
 * @param {boolean} isOut
 */
function playClock(scene, isOut) {
    const secondsLeft = planningTimeRemaining(scene.gameState, scene.time.now);
    const sound = isOut ? 'timeUp' : canHumanAct(scene) ? clockSound(scene.secondsLeft ?? secondsLeft, secondsLeft) : null;
    if (sound) playSound(sound);
    scene.secondsLeft = secondsLeft;
}

/**
 * Log a lock-in for telemetry.
 * @param {Scene} scene
 * @param {string} playerKey
 */
function logLockIn(scene, playerKey) {
    const gameState = scene.gameState;
    const action = gameState.lockedActions[playerKey].at(-1);
    const t = (action.lockedAt / 1000).toFixed(2);
    if (action.type === 'teleport') {
        info(`TLM LOCK player=${playerKey} type=teleport t=${t} slot=${action.slot}`);
        return;
    }
    const angle = Math.round(-action.angle * 180 / Math.PI);
    const power = Math.round(action.power * 100);
    const cpu = isCpuPlayer(gameState, playerKey)
        ? ` target=${action.targetKey} level=${gameState.players[playerKey].level}`
        : '';
    info(`TLM LOCK player=${playerKey} type=fire t=${t} angle=${angle} power=${power}${cpu}`);
}

/**
 * The fire or done button was pressed, or its key: fire the aim, or finish without using a free teleport.
 * @param {Scene} scene
 */
export function pressFire(scene) {
    /** A second press this soon is a double click or tap, not meant for the next shot. */
    const DOUBLE_PRESS_MS = 400;

    const gameState = scene.gameState;
    const key = humanPlayerKey(gameState);
    if (scene.aim && scene.time.now - scene.aim.firedAt < DOUBLE_PRESS_MS) return;
    if (!canOnlyFinish(scene)) {
        if (fireAim(scene)) playSound('armed');
    } else if (finishPlanning(gameState, key, scene.time.now)) {
        info(`TLM DONE player=${key} t=${planningSeconds(scene)}`);
        updateGameUI(scene, gameState);
    }
}

/**
 * Fire the human's aim: lock in the shot. Nothing launches until the resolution.
 * @param {Scene} scene
 * @param {number} [now] - Clock time to lock it in at
 * @returns {boolean} Whether it was locked in
 */
function fireAim(scene, now = scene.time.now) {
    const gameState = scene.gameState;
    const base = humanBase(scene);
    if (!base || gameState.teleportMode || !lockInAction(gameState, base.team, { type: 'fire', ...base.aim }, now)) {
        warn('🚫 Shot not locked in: the human cannot act now');
        return false;
    }
    // Pressing the base goes back to this
    base.lastShot = { ...base.aim };
    // With another shot to fire, running out of time only fires it if they aim again
    cancelAim(scene);
    scene.aim.firedAt = scene.time.now;
    logLockIn(scene, base.team);
    updateGameUI(scene, gameState);
    return true;
}

/**
 * Enter teleport mode: the human chooses a destination, which locks in a teleport.
 * @param {Scene} scene
 * @returns {boolean} True if teleport mode started
 */
export function enterTeleportMode(scene) {
    const gameState = scene.gameState;
    if (gameState.teleportMode || !canHumanAct(scene) || !actionsLeft(gameState, humanPlayerKey(gameState)).canTeleport) {
        warn('🚫 Cannot enter teleport mode now');
        return false;
    }
    gameState.teleportMode = true;
    info('🔄 Choosing a teleport destination');

    initializeTeleportBaseSelection(scene, gameState)
        .then(slot => lockInHumanTeleport(scene, slot))
        .catch((err) => {
            info(`🚫 Teleport cancelled: ${err.message}`);
            exitTeleportMode(scene);
        });
    return true;
}

/**
 * Leave teleport mode without locking anything in.
 * @param {Scene} scene
 * @returns {boolean} True if teleport mode was on
 */
export function exitTeleportMode(scene) {
    const gameState = scene.gameState;
    if (!gameState?.teleportMode) return false;
    gameState.teleportMode = false;
    scene.activeBaseSelectionCleanup?.();
    return true;
}

/**
 * The teleport or cancel button was pressed: start choosing a destination, or stop.
 * @param {Scene} scene
 */
export function toggleTeleportMode(scene) {
    if (isTeleportMode(scene)) exitTeleportMode(scene);
    else enterTeleportMode(scene);
}

/**
 * Whether the human is choosing a teleport destination.
 * @param {Scene} scene
 * @returns {boolean}
 */
export function isTeleportMode(scene) {
    return scene.gameState?.teleportMode === true;
}

/**
 * Lock in a teleport to the chosen slot, and mark it.
 * @param {Scene} scene
 * @param {number} slot
 */
function lockInHumanTeleport(scene, slot) {
    const gameState = scene.gameState;
    gameState.teleportMode = false;
    const key = humanPlayerKey(gameState);
    const isFree = !!key && actionsLeft(gameState, key).isTeleportFree;
    if (!key || !lockInAction(gameState, key, { type: 'teleport', slot }, scene.time.now)) {
        warn('🚫 Teleport not locked in: the human cannot act now');
        updateGameUI(scene, gameState);
        return;
    }
    logLockIn(scene, key);
    markTeleport(scene, slot, isFree);
    // A free one happens straight away, so it has the sound of teleporting instead
    playSound(isFree ? 'teleport' : 'teleportArmed');
    if (isFree) {
        // An aim from the old base shouldn't fire from the new one unless they adjust it
        cancelAim(scene);
        panCameraToBase(scene, humanBase(scene), 500);
    }
    updateGameUI(scene, gameState);
}

/**
 * Mark where the human will teleport to. With a free teleport they move there now, so they can aim from
 * it, and the marker shows where they were. The ground there is levelled now too: even if the teleport is
 * blocked, that is by somebody else's base in the same place or right beside it.
 * @param {Scene} scene
 * @param {number} slot
 * @param {boolean} isFree
 */
export function markTeleport(scene, slot, isFree) {
    /** How faded the marker for where they will be, or were, is. */
    const TELEPORT_MARKER_ALPHA = 0.35;

    const base = humanBase(scene);
    const { x, y } = basePositionForSlot(scene.terrain, slot);
    const marked = isFree ? { x: base.x, y: base.y } : { x, y };
    scene.teleportMarker = createBaseSprite(scene, marked.x, marked.y, base.team);
    scene.teleportMarker.setAlpha(TELEPORT_MARKER_ALPHA);
    scene.teleportMarker.disableInteractive();
    if (isFree) {
        scene.teleportMarker.barrel.rotation = base.barrel.rotation;
        base.setPosition(x, y);
        levelPad(scene.terrain, slot);
        drawLandscape(scene);
    }
}

/**
 * Hold the health and points on screen as they are now: they then change as the playback reaches each hit.
 * @param {Scene} scene
 */
export function showTotalsNow(scene) {
    const gameState = scene.gameState;
    const keys = alivePlayerKeys(gameState);
    scene.shownHealth = Object.fromEntries(keys.map(key => [key, gameState[key].health]));
    scene.shownPoints = Object.fromEntries(keys.map(key => [key, gameState[key].points]));
}

/**
 * Planning is over: work out the round and play it back.
 * @param {Scene} scene
 * @param {'human_locked'|'timeout'} reason
 */
function beginResolution(scene, reason) {
    /** Pause after planning ends, so the last lock-in is seen before the shots start. */
    const RESOLUTION_START_DELAY_MS = 600;

    const gameState = scene.gameState;
    exitTeleportMode(scene);
    setSky(scene, 'playback');
    const resolveTime = planningSeconds(scene);
    const roundStart = gameState.planningStartTime;

    showTotalsNow(scene);

    // Resolve on a copy of the terrain: the real one changes as the playback reaches each impact
    const plannedTerrain = copyTerrain(scene.terrain);
    const lockedBefore = new Set(Object.keys(gameState.lockedActions));
    const { events, record } = resolveAndRecord(gameState, plannedTerrain);
    saveRound(record, scene.scale);
    // CPUs still thinking were locked in by resolveRound, with their planned times
    for (const key of Object.keys(gameState.lockedActions)) {
        if (!lockedBefore.has(key)) logLockIn(scene, key);
    }

    const order = Object.entries(gameState.lockedActions)
        .flatMap(([key, actions]) => actions.map(({ lockedAt }) => ({ key, lockedAt })))
        .sort((a, b) => a.lockedAt - b.lockedAt)
        .map(({ key }) => key);
    info(`TLM RESOLVE r=${gameState.currentRound} reason=${reason} t=${resolveTime} order=${order.join(',')}`);
    logImpacts(events);

    updateGameUI(scene, gameState);
    scene.time.delayedCall(RESOLUTION_START_DELAY_MS, () => {
        playResolution(scene, events).then(() => finishRound(scene, plannedTerrain, roundStart, events));
    });
}

/**
 * Log each impact and elimination of a round for telemetry.
 * @param {import('./core/rounds.js').RoundEvent[]} events
 */
function logImpacts(events) {
    for (let i = 0; i < events.length; i++) {
        const event = events[i];
        if (event.type === 'explosion') {
            const damages = [];
            for (let j = i + 1; j < events.length && events[j].type !== 'shot'; j++) {
                const next = events[j];
                if (next.type === 'damage') damages.push(`${next.playerKey}:${next.amount}`);
            }
            info(`TLM IMPACT type=${event.kind} player=${event.playerKey} x=${Math.round(event.x)} y=${Math.round(event.y)} aoe=${Math.round(event.radius)} damaged=${damages.join(',') || 'none'}`);
        } else if (event.type === 'eliminated') {
            info(`TLM ELIM player=${event.playerKey} killers=${event.killerKey ?? 'none'}`);
        } else if (event.type === 'bonus') {
            info(`TLM BONUS player=${event.playerKey} kind=${event.kind} amount=${event.amount}${event.wasted ? ` wasted=${event.wasted}` : ''}`);
        }
    }
}

/**
 * Say what happened in a round.
 * @param {Scene} scene
 * @param {import('./core/rounds.js').RoundEvent[]} events
 * @returns {number} How long it shows for, in milliseconds
 */
export function showRoundSummary(scene, events) {
    /** A base time plus some for each line. */
    const SUMMARY_BASE_MS = 1000;
    const SUMMARY_LINE_MS = 1000;

    const gameState = scene.gameState;
    const summary = roundSummary(events, key => nameOf(gameState, key), humanPlayerKey(gameState));
    info(`📣 Round ${scene.shownRound ?? gameState.currentRound}: ${summary.join('. ')}`);
    const summaryMs = SUMMARY_BASE_MS + SUMMARY_LINE_MS * summary.length;
    // Where a line has to wrap, keep its ending ("from distance: +44 points") together
    const lines = summary.map(line => line.replace(/(from distance: )?\S+ points?$/, ending => ending.replaceAll(' ', '\u00a0')));
    scene.roundBanner = showBanner(scene.ui, lines.join('\n'), 'top', summaryMs);
    return summaryMs;
}

/**
 * After the playback: make the terrain match the resolved round, remove destroyed players and
 * start the next round or end the game.
 * @param {Scene} scene
 * @param {import('./core/terrain.js').Terrain} plannedTerrain
 * @param {number} roundStart - Clock time planning started
 * @param {import('./core/rounds.js').RoundEvent[]} events - The round's timeline, for its summary
 */
async function finishRound(scene, plannedTerrain, roundStart, events) {
    const HOME_PAN_MS = 700;

    const gameState = scene.gameState;

    // The playback animated the same changes, but copy them to be sure the two never drift apart
    setGround(scene, plannedTerrain);

    scene.shownHealth = null;
    scene.shownPoints = null;
    scene.teleportMarker?.destroy();
    scene.teleportMarker = null;
    const round = gameState.currentRound;
    // The round panel keeps showing this round through its summary, until the next one starts
    scene.shownRound = round;
    const removed = endRound(gameState);
    for (const key of removed) {
        const index = scene.bases.findIndex(base => base.team === key);
        if (index !== -1) {
            scene.bases[index].destroy();
            scene.bases.splice(index, 1);
        }
    }
    info(`TLM ROUND_END r=${round} duration=${((scene.time.now - roundStart) / 1000).toFixed(1)}`);
    updateGameUI(scene, gameState);

    // Worked out on a copy, as in the round itself: the real ground changes as the move is shown
    const isOver = shouldGameEnd(gameState);
    const nextTerrain = copyTerrain(scene.terrain);
    const teleports = isOver ? [] : teleportLeaders(gameState, nextTerrain);
    for (const { causedBy, playerKey, slot } of teleports) info(`TLM TELEPORT_LEADER player=${playerKey} slot=${slot} by=${causedBy}`);

    // The next round's planning starts after it
    const summaryMs = showRoundSummary(scene, [...events, ...teleports]);

    if (isOver) {
        const human = humanPlayerKey(gameState);
        const reason = human && !(gameState[human].health > 0) ? 'human_destroyed'
            : gameState.playersAlive.length <= 1 ? 'last_player' : 'max_rounds';
        const winner = getRankedPlayers(gameState, scene.playerData)[0];
        info(`TLM GAME_END reason=${reason} winner=player${winner?.number} rounds=${round}`);
        setSky(scene, 'planning');
        handleGameEnd(scene, reason, summaryMs + BANNER_FADE_MS);
        return;
    }
    await new Promise(resolve => scene.time.delayedCall(summaryMs, resolve));
    if (teleports.length > 0) {
        await playLeaderTeleports(scene, teleports);
        setGround(scene, nextTerrain);
        // Back to the player's own base before the planning clock starts
        panCameraToBase(scene, humanBase(scene), HOME_PAN_MS);
        await new Promise(resolve => scene.time.delayedCall(HOME_PAN_MS, resolve));
    }
    if (!scene.gameEnded) beginPlanning(scene);
}

