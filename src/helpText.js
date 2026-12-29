// helpText.js
// Words and numbers for the How to Play pages that depend on the rules, so tuning the game updates
// them. No Phaser or browser code, so it can be tested. The rest of the text is in index.html.

import { BONUS_HEALTH, BONUS_POINTS, DRAIN_DAMAGE, HEAVY_STRENGTH, SMALL_BONUS_POINTS } from './core/bonusItems.js';
import { KILL_POINTS } from './core/scoring.js';

/**
 * Numbers in the text of index.html: each replaces what is in elements with its name as data-number.
 * @type {Record<string, number>}
 */
export const HELP_NUMBERS = { killPoints: KILL_POINTS };

/**
 * What each bonus is called and does, in the order they are listed.
 * @type {Array<{ kind: import('./core/bonusItems.js').BonusKind, name: string, text: string }>}
 */
export const BONUS_HELP = [
    { kind: 'points', name: 'Points', text: `${BONUS_POINTS} points.` },
    { kind: 'health', name: 'Health', text: `Repairs up to ${BONUS_HEALTH} health.` },
    { kind: 'drain', name: 'Drain', text: `Takes ${DRAIN_DAMAGE} health from every opponent, but never destroys them.` },
    { kind: 'heavy', name: 'Heavy shot', text: `Your next shot does ${HEAVY_STRENGTH} times the damage.` },
    { kind: 'cluster', name: 'Cluster shot', text: 'Your next shot splits into three.' },
    { kind: 'twoShots', name: 'Two shots', text: 'Fire twice next round.' },
    { kind: 'freeTeleport', name: 'Free teleport', text: 'Move and still fire in the same round, in either order.' },
    { kind: 'teleportLeader', name: 'Teleport the leader', text: 'Moves the opponent with the most points to a random place.' },
    { kind: 'smallPoints', name: 'Small bonus', text: `${SMALL_BONUS_POINTS} points. Replaces bonuses there's no time left to use, in the last round.` }
];
