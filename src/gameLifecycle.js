// gameLifecycle.js
// Game lifecycle management functions

import { getRankedPlayers } from './core/gameState.js';
import { info } from './logger.js';
import { updateGameUI } from './ui/updateUI.js';
import { playResultsSequence, hideAimingInstructionsPanel } from './ui/index.js';

/**
 * Handle end of game: once the last round's summary has gone, show the results, then the winner
 * @param {Scene} scene - The Phaser scene
 * @param {string} reason - Reason for game end ('max_rounds', 'last_player' or 'human_destroyed')
 * @param {number} summaryMs - How long the round summary is still showing for
 */
export function handleGameEnd(scene, reason, summaryMs) {
    info(`🏁 Game ended: ${reason}`);
    
    // Set game ended flag for keyboard input handling
    scene.gameEnded = true;
    
    // Update UI (teleport button included) to reflect game end state
    updateGameUI(scene, scene.gameState, { updateEnvironment: false, updatePlayers: false, updateTeleport: true });
    
    // Hide aiming instructions panel if it's still visible
    const ui = scene.ui;
    if (ui.aimingInstructionsPanel) {
        hideAimingInstructionsPanel(ui.aimingInstructionsPanel);
    }
    
    const ranked = getRankedPlayers(scene.gameState, scene.playerData);
    const winner = ranked[0];
    ui.time.delayedCall(summaryMs, () => playResultsSequence(ui, scene.gameState, ranked, {
        onFinished: () => {
            const winnerTurret = scene.turrets.find(turret => turret.team === `player${winner.number}`);
            if (winnerTurret) scene.cameras.main.pan(winnerTurret.x, winnerTurret.y - 100, 2000, 'Power2');
        },
        onRestart: () => {
            info('🔄 Restarting to setup...');
            // main.js tears down Phaser and shows the setup form
            window.dispatchEvent(new window.CustomEvent('rocketwars:restart-to-setup'));
        }
    }));
    
    info(`🎊 Game complete! Winner: Player ${winner.number}`);
}
