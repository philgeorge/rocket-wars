# Animated Results

Status: next up, not started. See the [feature index](../Features.md).

At the end of the game, the player panel moves to the centre of the screen and turns into the results. It replaces the separate results panel, and shows where the [survival bonus](Scoring.md) comes from without having to explain it.

## Sequence

It starts once the last round's summary has gone, so the two never overlap. Timings are starting points, about 5 seconds in all.

1. **Move:** the player panel slides to the centre and stretches upwards to fit a "GAME RESULTS" title (0.6s).
2. **Count the bonus:** a gold "+17" appears beside each survivor's points. Their health bars drain while their points count up by the same amount (2s). Destroyed players stay dimmed and don't change.
3. **Re-order:** the rows slide to their final places, survivors first, then destroyed players, each by points (0.8s).
4. **Decorate:** the panel stretches to the left for position numbers and the trophy, medal, wooden spoon and skull icons, which appear from last place to first (1s).
5. **Finish:** "Click to restart" appears, and the camera pans to the winner.

A key press or tap during the sequence jumps to the finished results. Only a second one restarts, so nobody skips past the results by accident.

## Design notes

- **Health bars:** a survivor's bar ends empty, which could look like being destroyed. Survivors keep their full brightness and an outline in their team colour, and only destroyed players are dimmed.
- **Turrets:** they keep showing the health the player really finished with.
- **Rules:** nothing here decides anything. Final points and order come from `getRankedPlayers`, and the animation ends by setting exactly those values.
- **Phones:** the finished panel needs room for a position, an icon, the longest name and three-digit points within 375px. The bonus figures are gone by then, so they can use the space the icons take later.
- **Resizing:** if the window changes size part way through, jump to the finished results and centre them.
- **Environment panel:** stays where it is. Its teleport button is already disabled.

## What changes in the code

- `src/ui/playerStatsPanel.js`: group each row's bar, name and points in its own container, so a whole row can slide.
- A new `src/ui/resultsSequence.js` runs the steps with Phaser tweens.
- `src/gameLifecycle.js`: start the sequence after the summary, in place of creating the results panel.
- `src/ui/resultsPanel.js`: removed, with its restart handling moved across.
- Resizing: replace the panel's position function (`keepPlaced` in `src/ui/uiScene.js`) with one that centres it.

The panel is in the [UI scene](UiScene.md), so the camera can pan to the winner without affecting the animation.
