// updateUI.js
// Centralized helpers for updating game UI panels & teleport button state.

/**
 * Update environment panel (display + teleport button) and player stats panel.
 * Uses defensive optional chaining to avoid errors if panels not yet created.
 * @param {any} scene
 * @param {any} gameState
 * @param {{updateEnvironment?: boolean, updatePlayers?: boolean, updateTeleport?: boolean, focusCamera?: boolean}} [opts]
 */
export function updateGameUI(scene, gameState, opts = {}) {
    if (!gameState || !scene) return;
    const { updateEnvironment = true, updatePlayers = true, updateTeleport = true } = opts;
    if (updateEnvironment) {
        // Between rounds, the round just played shows until the next round's planning starts
        scene.environmentPanel?.updateDisplay?.(gameState, scene.time?.now, scene.shownRound);
    }
    if (updatePlayers) {
        // During a round's playback, health and points change as each hit lands, rather than showing the final result
        scene.playerStatsPanel?.updateDisplay?.(gameState, scene.shownHealth, scene.shownPoints);
    }
    if (updateTeleport) {
        scene.environmentPanel?.updateTeleportButton?.(gameState, scene);
    }
}
