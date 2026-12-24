# Animated Results

Status: implemented. See the [feature index](../Features.md).

At the end of the game, the player panel moves to the centre of the screen and turns into the results. It replaces the separate results panel, and shows where the [survival bonus](Scoring.md) comes from without having to explain it.

## Sequence

It starts once the last round's summary has gone, so the two never overlap. It takes about 10 seconds in all, set by `STEPS` in `src/ui/resultsSequence.js`.

1. **Move:** the player panel slides to the centre and stretches to fit a "GAME RESULTS" title at the top and a caption at the bottom (0.8s).
2. **Count the bonus:** a gold "+17" appears between each survivor's health bar and their points. Their health bars drain while their points count up by the same amount (3s), captioned "Adding points for remaining health...". Destroyed players stay dimmed and don't change.
3. **Re-order:** the rows slide to their final places, survivors first, then destroyed players, each by points (1.4s), captioned "Ordering...".
4. **Decorate:** the panel stretches to the left for position numbers and the icons (trophy, silver and bronze medals, and a skull for destroyed players), which appear from last place to first (2.2s).
5. **Finish:** the caption changes to "Click or press any key to restart", and the camera pans to the winner.

A key press or tap jumps to the finished results, but only from about 2 seconds in, when a skip hint appears. Before that, a player who hasn't noticed the game is over may still be clicking for their next turn. Only a second one restarts, and not within half a second or by holding a key down, so nobody skips past the results by accident.

## Design notes

- **Health bars:** a survivor's bar ends empty, which could look like being destroyed. It settles to a darker shade of their team colour, and only destroyed players are dimmed.
- **Turrets:** they keep showing the health the player really finished with.
- **Rules:** nothing here decides anything. Final points and order come from `getRankedPlayers`, and the animation ends by setting exactly those values.
- **Phones:** the finished panel needs room for a position, an icon, the longest name and three-digit points within 375px. The bonus figures are gone by then, so they can use the space the icons take later.
- **Resizing:** if the window changes size part way through, the sequence carries on in the middle of the new size.
- **Environment panel:** stays where it is. Its teleport button is already disabled.

## How it works

- `src/ui/resultsSequence.js` draws the whole panel from the time since the sequence started. Skipping just draws the last moment, so the finished results are always the same however they were reached.
- `src/ui/playerStatsPanel.js` puts each player's bar, name and points in their own container, so a whole row can slide.
- `src/gameLifecycle.js` starts the sequence once the round summary has gone, and says what to do at the end of it: pan to the winner, then restart.

The panel is in the [UI scene](UiScene.md), so the camera can pan to the winner without affecting it.
