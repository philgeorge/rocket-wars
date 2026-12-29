// gameLifecycle.js
// Game lifecycle management functions

import { getRankedPlayers } from './core/gameState.js';
import { info } from './logger.js';
import { closePage, stopAskingFirst } from './pageHistory.js';
import { playSound } from './sound.js';
import { playResultsSequence } from './ui/index.js';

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
    stopAskingFirst();
    
    const ui = scene.ui;
    const ranked = getRankedPlayers(scene.gameState, scene.playerData);
    const winner = ranked[0];
    ui.time.delayedCall(summaryMs, () => playResultsSequence(ui, scene.gameState, ranked, {
        onSound: playSound,
        onFinished: () => {
            const winnerBase = scene.bases.find(base => base.team === `player${winner.number}`);
            if (winnerBase) scene.cameras.main.pan(winnerBase.x, winnerBase.y - 100, 2000, 'Power2');
        },
        onRestart: () => {
            info('🔄 Restarting to setup...');
            closePage();
        }
    }));
    
    info(`🎊 Game complete! Winner: Player ${winner.number}`);
}
