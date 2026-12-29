// testMode.js
// Test mode, for trying out bonuses without having to win them: a panel, while planning, that gives
// the human any bonus and pauses the planning clock. Opened by adding ?test to the address (see
// debugSettings.js). It must not work in online games.

import { isMovingAim } from './aiming.js';
import { applyBonus } from './core/bonusItems.js';
import { humanPlayerKey } from './core/players.js';
import { loadDebugSetting } from './debugSettings.js';
import { canHumanAct } from './humanPlayer.js';
import { info } from './logger.js';
import { showBonusMessage } from './resolutionPlayback.js';
import { playSound } from './sound.js';
import { createTestPanel } from './ui/index.js';
import { updateGameUI } from './ui/updateUI.js';

/**
 * Turn test mode on if the address or localStorage asks for it.
 * @param {Scene} scene
 */
export function setUpTestMode(scene) {
    if (loadDebugSetting('test', false) !== true) return;
    info('🧪 Test mode is on');
    const testMode = { isPaused: false, lastTime: scene.time.now };
    scene.testMode = testMode;
    scene.ui.testPanel = createTestPanel(scene.ui, {
        onBonus: kind => giveBonus(scene, kind),
        onPause: () => {
            testMode.isPaused = !testMode.isPaused;
            scene.ui.testPanel.showPaused(testMode.isPaused);
        }
    });
}

/**
 * Called every frame, before the round flow: hold the clock while it is paused, and show the panel
 * while the human can act.
 * @param {Scene} scene
 */
export function updateTestMode(scene) {
    const { testMode, gameState } = scene;
    if (!testMode) return;
    const { now } = scene.time;
    if (testMode.isPaused && gameState.phase === 'planning') {
        // Moving the start along keeps the time used the same, for the CPU players as well
        gameState.planningStartTime = Math.min(now, gameState.planningStartTime + now - testMode.lastTime);
    }
    testMode.lastTime = now;
    // The aim's numbers show in the same place
    scene.ui.testPanel.setVisible(canHumanAct(scene) && !gameState.teleportMode && !isMovingAim(scene));
}

/**
 * Give the human a bonus, as if they had just won it.
 * @param {Scene} scene
 * @param {import('./core/bonusItems.js').BonusKind} kind
 */
function giveBonus(scene, kind) {
    const { gameState } = scene;
    const key = humanPlayerKey(gameState);
    if (!canHumanAct(scene)) return;
    const result = applyBonus(gameState, key, kind);
    info(`TLM TEST_BONUS player=${key} kind=${result.kind} amount=${result.amount}`);
    for (const base of scene.bases) base.updateHealthDisplay(gameState[base.team].health);
    updateGameUI(scene, gameState);
    const { centerX: x, centerY: y } = scene.cameras.main.worldView;
    showBonusMessage(scene, result, { x, y });
    // Usually played as the balloon pops
    if (result.drained.length > 0) playSound('drain');
}
