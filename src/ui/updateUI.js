// updateUI.js
// Centralized helpers for updating game UI panels.

/**
 * Update environment panel and player stats panel.
 * Uses defensive optional chaining to avoid errors if panels not yet created.
 * @param {Scene} scene - The game scene
 * @param {any} gameState
 * @param {{updateEnvironment?: boolean, updatePlayers?: boolean}} [opts]
 */
export function updateGameUI(scene, gameState, opts = {}) {
    if (!gameState || !scene) return;
    const { updateEnvironment = true, updatePlayers = true } = opts;
    const { environmentPanel, playerStatsPanel } = scene.ui ?? {};
    if (updateEnvironment) {
        // Between rounds, the round just played shows until the next round's planning starts
        environmentPanel?.updateDisplay?.(gameState, scene.time?.now, scene.shownRound);
    }
    if (updatePlayers) {
        // During a round's playback, health and points change as each hit lands, rather than showing the final result
        playerStatsPanel?.updateDisplay?.(gameState, scene.shownHealth, scene.shownPoints);
    }
}
