// resultsSequence.js
// The end of the game: the player panel moves to the centre and turns into the results.
// See docs/features/AnimatedResults.md.

import { isTouchDevice } from '../deviceDetection.js';
import { info } from '../logger.js';
import { showBanner } from './banner.js';
import { setupPanelInputDismissal } from './panelFactory.js';
import { PADDING, ROW_HEIGHT } from './playerStatsPanel.js';

/** When each step starts and how long it takes, in milliseconds from the start of the sequence. */
const STEPS = {
    move: { start: 0, duration: 800 },
    bonus: { start: 1200, duration: 300 },
    count: { start: 2200, duration: 3000 },
    reorder: { start: 5900, duration: 1400 },
    decorate: { start: 7800, duration: 400 },
    icons: { start: 8200, duration: 1800 },
    restart: { start: 10000, duration: 300 }
};
const SEQUENCE_MS = STEPS.restart.start + STEPS.restart.duration;

/** How long a caption takes to fade in or out, in milliseconds. */
const CAPTION_FADE_MS = 200;

/** How long before a click or key can skip the sequence. A player who hasn't noticed the game is
 * over may still be clicking for their next turn. */
const SKIP_GUARD_MS = 2200;

/** How long after the results are finished before a click or key restarts, so that a double click
 * or an impatient run of taps doesn't skip straight past them. */
const RESTART_GUARD_MS = 500;

/** How strongly a survivor's drained health bar is tinted in their team colour, 0 to 1. */
const DRAINED_TINT = 0.5;

/** Space added around the player rows, in pixels. */
const TITLE_HEIGHT = 30;
const BONUS_WIDTH = 40;
const BADGE_WIDTH = 50;
/** Room for a caption of up to two lines. */
const CAPTION_HEIGHT = 40;

/**
 * Icon for a place in the results: a skull if destroyed, a trophy or medal for the top three
 * survivors, and nothing for the rest.
 * @param {Array<{isAlive: boolean}>} ranked - Players in their final order, survivors first
 * @param {number} index - Place, from 0
 * @returns {string}
 */
function resultIcon(ranked, index) {
    if (!ranked[index].isAlive) return '💀';
    return ['🏆', '🥈', '🥉'][index] ?? '';
}

/**
 * Turn the player panel into the results: count each survivor's remaining health into points, put
 * the players in their final order, then add their places. Once a hint says so, a click or key
 * jumps to the finished results, and another one after that restarts.
 *
 * Everything on the panel is worked out from the time since the start, so jumping to the end is
 * just drawing the last moment.
 * @param {UiScene} ui
 * @param {GameState} gameState
 * @param {ReturnType<typeof import('../core/gameState.js').getRankedPlayers>} ranked - Final order and points
 * @param {{ onSound: (name: 'count'|'shuffle'|'winner', options?: { pitch: number }) => void, onFinished: () => void, onRestart?: () => void }} callbacks -
 *   Without onRestart, the results stay up
 */
export function playResultsSequence(ui, gameState, ranked, { onSound, onFinished, onRestart }) {
    const panel = ui.playerStatsPanel;
    const from = { x: panel.x, y: panel.y, width: panel.panelWidth, height: panel.panelHeight };
    const { Clamp, Linear, Easing } = Phaser.Math;
    panel.setDepth(1000);

    const title = ui.add.text(0, PADDING, 'GAME RESULTS', { fontSize: '1.2rem', color: '#00ff00', fontStyle: 'bold' }).setOrigin(0.5, 0);
    /** What the bottom of the panel says, and when. The last one stays. */
    const captions = [
        { text: 'Adding points for\nremaining health...', start: STEPS.bonus.start, end: STEPS.reorder.start - 300 },
        { text: 'Ordering...', start: STEPS.reorder.start - 300, end: STEPS.restart.start },
        { text: !onRestart ? '' : isTouchDevice() ? 'Tap to restart' : 'Click or press\nany key to restart', start: STEPS.restart.start, end: Infinity }
    ];
    const caption = ui.add.text(0, 0, '', { fontSize: '0.8rem', color: '#aaaaaa', fontStyle: 'italic', align: 'center' }).setOrigin(0.5);
    panel.add([title, caption]);

    const rows = panel.playerElements.map((element, startPlace) => {
        const place = ranked.findIndex(player => `player${player.number}` === element.playerKey);
        const { health, points } = gameState[element.playerKey];
        const bonusPoints = ranked[place].points - points;
        const bonus = ui.add.text(panel.barWidth + 8, element.points.y, bonusPoints > 0 ? `+${bonusPoints}` : '', {
            fontSize: '0.9rem', color: '#ffd700', fontStyle: 'bold'
        }).setOrigin(0, 0.5);
        const number = ui.add.text(-BADGE_WIDTH + 2, element.points.y, String(place + 1), {
            fontSize: '1rem', color: '#ffffff', fontStyle: 'bold'
        }).setOrigin(0, 0.5);
        const icon = ui.add.text(-20, element.points.y, resultIcon(ranked, place), { fontSize: '1rem' }).setOrigin(0.5);
        element.row.add([bonus, number, icon]);
        return { element, pointsX: element.points.x, startPlace, place, alive: ranked[place].isAlive, health, points, bonusPoints, bonus, number, icon };
    });

    let drawnTime = 0;
    /**
     * Draw the panel as it is part way through the sequence.
     * @param {number} time - Milliseconds since the start
     */
    const draw = time => {
        drawnTime = time;
        /** How far through a step it is, 0 to 1. @param {{start: number, duration: number}} step */
        const progress = step => Clamp((time - step.start) / step.duration, 0, 1);
        const move = Easing.Cubic.InOut(progress(STEPS.move));
        const count = Easing.Sine.InOut(progress(STEPS.count));
        const reorder = Easing.Cubic.InOut(progress(STEPS.reorder));
        const decorate = Easing.Cubic.InOut(progress(STEPS.decorate));

        // The bonuses go between the health bars and the points, which stay against the right edge.
        // Their column then makes way for the places and icons on the left.
        const bonusWidth = BONUS_WIDTH * (move - decorate);
        const left = BADGE_WIDTH * decorate;
        const top = TITLE_HEIGHT * move;
        const width = from.width + left + bonusWidth;
        const height = from.height + top + CAPTION_HEIGHT * move;
        panel.updateSize(width, height);
        panel.setPosition(
            Math.round(Linear(from.x, (ui.cameras.main.width - width) / 2, move)),
            Math.round(Linear(from.y, (ui.cameras.main.height - height) / 2, move))
        );
        title.setX(width / 2).setAlpha(move);
        const current = captions.find(({ start, end }) => time >= start && time < end);
        caption.setText(current?.text ?? '')
            .setPosition(width / 2, height - CAPTION_HEIGHT / 2 - 2)
            .setAlpha(current ? Clamp(Math.min(time - current.start, current.end - time) / CAPTION_FADE_MS, 0, 1) : 0);

        for (const row of rows) {
            row.element.row.setPosition(PADDING + left, PADDING + top + ROW_HEIGHT * Linear(row.startPlace, row.place, reorder));
            // Survivors' bars settle to a darker team colour, so an empty bar doesn't look destroyed
            panel.drawHealthBar(row.element, row.health * (1 - count), row.alive ? DRAINED_TINT * count : 0);
            row.element.points.setX(row.pointsX + bonusWidth).setText(String(Math.round(row.points + row.bonusPoints * count)));
            row.bonus.setAlpha(progress(STEPS.bonus) * (1 - reorder));
            // Last place first, up to the winner
            const each = STEPS.icons.duration / rows.length;
            const shown = progress({ start: STEPS.icons.start + each * (rows.length - 1 - row.place), duration: each });
            row.number.setAlpha(shown);
            row.icon.setAlpha(shown).setScale(Easing.Back.Out(shown));
        }
    };

    /** When the trophy starts to appear: the winner's place comes last. */
    const winnerAt = STEPS.icons.start + STEPS.icons.duration * (rows.length - 1) / rows.length;
    /**
     * Make the sounds for what happens from one time to another.
     * @param {number} before - Milliseconds since the start
     * @param {number} now
     */
    const makeSounds = (before, now) => {
        /** The rows have just started to move noticeably, as they ease in. */
        const SHUFFLE_AT = STEPS.reorder.start + 350;
        /** So that small bonuses still sound like counting. */
        const FEWEST_BLIPS = 12;

        // One for each point of the biggest bonus, rising an octave by the end
        const biggest = Math.max(...rows.map(({ bonusPoints }) => bonusPoints));
        const blips = Math.max(FEWEST_BLIPS, biggest);
        const blipsBy = (/** @type {number} */ time) =>
            Math.round(blips * Easing.Sine.InOut(Clamp((time - STEPS.count.start) / STEPS.count.duration, 0, 1)));
        if (biggest > 0 && blipsBy(now) > blipsBy(before)) onSound('count', { pitch: 2 ** (blipsBy(now) / blips - 1) });

        const isTimeFor = (/** @type {number} */ at) => before < at && now >= at;
        if (isTimeFor(SHUFFLE_AT) && rows.some(({ startPlace, place }) => startPlace !== place)) onSound('shuffle');
        if (isTimeFor(winnerAt)) onSound('winner');
    };

    let finished = false;
    /** @type {(() => void) | undefined} */
    let stopSkipping;
    const finish = () => {
        if (finished) return;
        finished = true;
        clock.remove();
        stopSkipping?.();
        // Only the winner's, if it was skipped
        if (drawnTime < winnerAt) onSound('winner');
        draw(SEQUENCE_MS);
        info('🏆 Results shown');
        onFinished();
        if (!onRestart) return;
        ui.time.delayedCall(RESTART_GUARD_MS, () => setupPanelInputDismissal(ui, () => {
            panel.setVisible(false);
            onRestart();
        }));
    };

    ui.time.delayedCall(SKIP_GUARD_MS, () => {
        const skipHint = showBanner(ui, isTouchDevice() ? 'Tap to skip' : 'Click or press any key to skip', 'bottom');
        const skip = setupPanelInputDismissal(ui, finish);
        stopSkipping = () => {
            skip.cleanup();
            skipHint.destroy();
        };
    });

    // If the window changes size, carry on in the middle of the new size
    panel.place = () => draw(drawnTime);
    const clock = ui.tweens.addCounter({
        from: 0,
        to: SEQUENCE_MS,
        duration: SEQUENCE_MS,
        onUpdate: tween => {
            makeSounds(drawnTime, tween.getValue());
            draw(tween.getValue());
        },
        onComplete: finish
    });
}
