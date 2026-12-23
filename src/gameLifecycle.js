// gameLifecycle.js
// Game lifecycle management functions

import { getRankedPlayers } from './core/gameState.js';
import { info } from './logger.js';
import { updateGameUI } from './ui/updateUI.js';
import { createResultsPanel, positionResultsPanel, setupResultsPanelRestart, hideAimingInstructionsPanel } from './ui/index.js';

/**
 * Handle end of game - show results panel and focus on winner
 * @param {any} scene - The Phaser scene
 * @param {string} reason - Reason for game end ('max_rounds' or 'last_player')
 */
export function handleGameEnd(scene, reason) {
    info(`🏁 Game ended: ${reason}`);
    
    // Set game ended flag for keyboard input handling
    scene.gameEnded = true;
    
    // Update UI (teleport button included) to reflect game end state
    updateGameUI(scene, scene.gameState, { updateEnvironment: false, updatePlayers: false, updateTeleport: true });
    
    // Hide aiming instructions panel if it's still visible
    if (scene.aimingInstructionsPanel) {
        hideAimingInstructionsPanel(scene.aimingInstructionsPanel);
    }
    
    // The player panel shows final points, survival bonus included, so it matches the results
    const ranked = getRankedPlayers(scene.gameState, scene.playerData);
    scene.playerStatsPanel?.updateDisplay?.(scene.gameState, null,
        Object.fromEntries(ranked.map(player => [`player${player.number}`, player.points])));
    
    // Create and show results panel
    scene.resultsPanel = createResultsPanel(scene, scene.gameState, scene.playerData);
    positionResultsPanel(scene.resultsPanel, scene.cameras.main.width, scene.cameras.main.height);
    
    // Set up restart functionality
    setupResultsPanelRestart(scene);
    
    // Focus camera on the winner (first player in results)
    const winner = ranked[0];
    if (winner && scene.turrets) {
        const winnerTurret = scene.turrets.find(turret => turret.team === `player${winner.number}`);
        if (winnerTurret) {
            // Smooth pan to winner's turret
            scene.cameras.main.pan(winnerTurret.x, winnerTurret.y - 100, 2000, 'Power2');
        }
    }
    
    info(`🎊 Game complete! Winner: Player ${winner ? winner.number : 'Unknown'}`);
}
