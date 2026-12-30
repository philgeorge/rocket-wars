// roundReplay.js
// Watches the last game's rounds and results again, from test mode. Each is set up as it started, worked out again by
// the same rules and shown by the same playback as in the game. Nothing here changes what is saved.

import { hasSameOutcome, restoreRound } from './core/roundRecord.js';
import { shouldGameEnd } from './core/gameState.js';
import { alivePlayerKeys, humanPlayerKey } from './core/players.js';
import { copyTerrain } from './core/terrain.js';
import { endRound, resolveRound } from './core/rounds.js';
import { updateBalloonSprites } from './balloons.js';
import { resetZoom } from './camera.js';
import { showResults } from './gameLifecycle.js';
import { humanBase } from './humanPlayer.js';
import { setGround } from './landscape.js';
import { clearLastShotPath } from './lastShotPath.js';
import { info, warn } from './logger.js';
import { closePage } from './pageHistory.js';
import { playResolution } from './resolutionPlayback.js';
import { roundAsText } from './roundHistory.js';
import { markTeleport, showRoundSummary, showTotalsNow } from './roundFlow.js';
import { setSky } from './sky.js';
import { isSoundOn, toggleSound } from './sound.js';
import { createBaseSprite } from './base.js';
import { showBanner } from './ui/banner.js';
import { createEnvironmentPanel, createPlayerStatsPanel, createReplayPanel, createSoundButton } from './ui/index.js';
import { updateGameUI } from './ui/updateUI.js';

/** How long messages about the replay show. */
const MESSAGE_MS = 1500;

/** Time to see where everyone is, and for the balloons to rise into place, when a round plays straight away. */
const LOOK_MS = 1700;

/**
 * Show the last game's rounds, starting by playing the latest. Changing round shows how it starts, and
 * waits for the player to press REPLAY. After the last round come the results, if the game was finished,
 * which play straight away.
 * @param {Scene} scene
 * @param {import('./roundHistory.js').SavedGame} game
 */
export function startReplay(scene, game) {
    const { ui } = scene;
    let index = game.rounds.length - 1;
    const { gameState } = restoreRound(game.rounds[index]);
    const names = Object.keys(gameState.players).map(key => ({ name: gameState.players[key].name }));
    ui.environmentPanel = createEnvironmentPanel(ui, gameState);
    ui.soundButton = createSoundButton(ui, { isOn: isSoundOn, onToggle: toggleSound });
    const lastRound = game.rounds.length - 1;
    const end = gameAfter(game.rounds[lastRound]);
    const lastIndex = shouldGameEnd(end.gameState) ? lastRound + 1 : lastRound;
    const isResults = () => index > lastRound;
    /** Whether the round on screen is still as it started. */
    let isAtStart = false;
    const show = (/** @type {number} */ next) => {
        index = next;
        // The results turn the last one into something else
        ui.playerStatsPanel?.destroy();
        ui.playerStatsPanel = createPlayerStatsPanel(ui, gameState, names, ui.environmentPanel);
        // Between rounds, the panel shows the round just played
        scene.shownRound = isResults() ? end.gameState.currentRound - 1 : null;
        setUpGame(scene, isResults() ? end : restoreRound(game.rounds[index]));
        isAtStart = true;
        ui.replayPanel.showPlace(index > 0, index < lastIndex);
    };
    const play = async () => {
        ui.replayPanel.setVisible(false);
        if (!isAtStart) {
            show(index);
            if (!isResults()) await new Promise(resolve => scene.time.delayedCall(LOOK_MS, resolve));
        }
        isAtStart = false;
        if (isResults()) await new Promise(resolve => showResults(scene, { onFinished: () => resolve(undefined) }));
        else await playRound(scene, game.rounds[index]);
        ui.replayPanel.setVisible(true);
    };
    ui.replayPanel = createReplayPanel(ui, {
        onPrevious: () => show(index - 1),
        onReplay: play,
        onNext: () => {
            show(index + 1);
            if (isResults()) play();
        },
        onCopy: () => copyRound(scene, game, Math.min(index, lastRound)),
        onExit: closePage
    });
    info(`📼 Replaying the last game: ${game.rounds.length} rounds, played on version ${game.version}`);
    play();
}

/**
 * The game as it was once a round had finished.
 * @param {import('./roundHistory.js').SavedRound} saved
 * @returns {ReturnType<typeof restoreRound>}
 */
function gameAfter(saved) {
    const { gameState, terrain } = restoreRound(saved);
    resolveRound(gameState, terrain);
    endRound(gameState);
    return { gameState, terrain };
}

/**
 * Set the game up as it was at some point, with the camera on the player's base.
 * @param {Scene} scene
 * @param {ReturnType<typeof restoreRound>} game
 */
function setUpGame(scene, { gameState, terrain }) {
    clearLastRound(scene);
    scene.gameState = /** @type {any} */ (gameState);
    setGround(scene, terrain);
    scene.bases = alivePlayerKeys(gameState).map(key => {
        const { x, y } = gameState[key].base;
        const base = createBaseSprite(scene, x, y, key);
        base.disableInteractive();
        base.updateHealthDisplay(gameState[key].health);
        return base;
    });
    updateBalloonSprites(scene, []);
    // Mark the player's move, as it was when they chose it
    const key = humanPlayerKey(gameState);
    const move = key && gameState.lockedActions[key]?.find((/** @type {any} */ action) => action.type === 'teleport');
    if (move) markTeleport(scene, move.slot, gameState[key].freeTeleports > 0);
    const home = humanBase(scene) ?? scene.bases[0];
    scene.cameras.main.panEffect.reset();
    resetZoom(scene.cameras.main);
    if (home) scene.cameras.main.centerOn(home.x, home.y);
    showTotalsNow(scene);
    updateGameUI(scene, scene.gameState);
}

/**
 * Play the round that has been set up.
 * @param {Scene} scene
 * @param {import('./roundHistory.js').SavedRound} saved
 * @returns {Promise<void>} Resolves when it has finished or been skipped
 */
async function playRound(scene, saved) {
    const { gameState } = scene;
    const events = resolveRound(gameState, copyTerrain(scene.terrain));
    updateGameUI(scene, gameState);
    setSky(scene, 'playback');
    if (!hasSameOutcome(saved, gameState)) {
        warn('📼 This round came out differently from when it was played. The rules may have changed since.');
        showBanner(scene.ui, 'This differs from the round as played', 'top', MESSAGE_MS);
    }
    await playResolution(scene, events);
    gameState.phase = null;
    setSky(scene, 'planning');
    showRoundSummary(scene, events);
}

/**
 * Remove what is left of the round shown before.
 * @param {Scene} scene
 */
function clearLastRound(scene) {
    for (const base of scene.bases ?? []) {
        scene.tweens.killTweensOf(base);
        base.destroy();
    }
    for (const balloon of scene.balloonSprites?.values() ?? []) {
        scene.tweens.killTweensOf(balloon);
        balloon.destroy();
    }
    scene.balloonSprites?.clear();
    scene.teleportMarker?.destroy();
    scene.teleportMarker = null;
    scene.roundBanner?.destroy();
    clearLastShotPath(scene);
}

/**
 * Copy a round to the clipboard as text.
 * @param {Scene} scene
 * @param {import('./roundHistory.js').SavedGame} game
 * @param {number} index
 */
function copyRound(scene, game, index) {
    const round = game.rounds[index].start.state.currentRound;
    // Browsers only allow this as a press ends, and phones don't count the start of one
    window.addEventListener('pointerup', async () => {
        let message = `Copied round ${round}`;
        try {
            await navigator.clipboard.writeText(roundAsText(game, index));
        } catch (error) {
            warn('Failed to copy the round:', error);
            message = "Your browser didn't allow copying";
        }
        // Leaving the replay ends the scene before the browser answers
        if (scene.ui.replayPanel?.active) showBanner(scene.ui, message, 'top', MESSAGE_MS);
    }, { once: true });
}
