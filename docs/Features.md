# Feature Index

Every feature of Rocket Wars, built or not, in one line each. A feature gets its own document in [`features/`](features) when it needs a detailed plan, linked from its name here. For the overall vision, see the [README](../README.md#vision).

**Statuses**
- **Next up**: agreed as the next things to work on, in order
- **Future**: an idea we may build, listed in rough priority order
- **Implemented**: in the game now
- **Discarded**: replaced, or decided against

## Next up

Nothing at the moment.

## Future

| Feature | Description |
|---------|-------------|
| Online multiplayer | Play against other people through a server that runs the same core rules. Test mode (`?test`) must not work in these games. `src/core/roundRecord.js` already splits a round into its start, which everyone can be sent, and each player's actions, which stay secret until it plays out. Browsers can differ in the last digits of their maths, so the server should decide the result. |
| Personal bests | Save your best scores between games. |
| Opponent ladder | A series of games against tougher and tougher CPU players. |
| CPU personality | CPU players that teleport under fire, hold grudges and taunt in character. |
| Daily challenge | The same landscape and opponents for everyone each day. |
| Cosmetic customisation | Custom base graphics and funny-looking weapons that are no more powerful. |
| Balloons to avoid | A balloon that works against whoever touches it, such as one that makes your base two or three times as wide, and easier to hit, for a while. |

## Implemented

| Feature | Description |
|---------|-------------|
| Game balance | Damage, scoring, planning time and CPU skill tuned by playing and by simulating games. CPU players miss by a distance and misjudge hills, so difficulty rises evenly from level 1 to 5. |
| Going back | The browser's back button, or swiping back on a phone, returns to the first setup page. During a game it asks "Leave this game?" first, and the browser warns before reloading or closing the tab. The planning clock keeps running while it asks. |
| [How to Play pages](features/HowToPlay.md) | Three short optional pages before the game: the aim and scoring, what each balloon does, and the controls. |
| [Single player against CPUs](features/SinglePlayerVsCpu.md) | One human against up to five CPU players, with five difficulty levels. |
| [Plan-then-resolve rounds](features/SinglePlayerVsCpu.md) | Everyone locks in an action at the same time, then the round plays out in order. |
| [Smooth landscape](features/SmoothLandscape.md) | One smooth ground line that explosions dig round craters in, with bases that always sit on the ground. |
| [Base selection](features/BaseSelection.md) | Place your base almost anywhere on the landscape. |
| [Player setup](features/PlayerSetup.md) | Enter your name and choose your base before the game starts. |
| [Teleport](features/TurretTeleport.md) | Move your base to a new spot instead of firing. |
| [Keyboard controls and instructions](features/Accessibility.md) | Choose a base, aim and fire with the keyboard, with instructions for each device. |
| [Zoom to fit](features/Zoom.md) | The full height of the world always fits on the screen, whatever its size or rotation, with a tip to rotate a phone to see more. |
| Full screen on phones | Starting a game on a phone hides the browser's address bar, where the browser allows it (not Safari on an iPhone), and returning to the setup page brings it back. Swiping back asks "Leave this game?", and staying goes full screen again. |
| Opening sweep | Before round 1, the camera sweeps the landscape to show every base, with its player's name, and every balloon. |
| Projectile flight | Rockets affected by gravity and wind, landing in the same place at any frame rate. |
| Generated landscapes | Random flat stretches and mountains, with the world sized to how far a shot can reach. |
| Damage and explosions | Direct hits do 15 to 35 damage and near misses 3 to 15, depending on accuracy, and bases crack and lose chunks as it adds up. |
| [Aiming](features/Aiming.md) | Drag to set your aim, with the angle and power in large numbers near the top, adjust it as often as you like, then press FIRE. A dotted line shows where your last shot went. |
| [Animated results](features/AnimatedResults.md) | At the end of the game the player panel moves to the centre and becomes the results, counting health into points and re-ordering the players. |
| [Separate UI scene](features/UiScene.md) | The panels are drawn in their own Phaser scene, so camera effects don't affect them. |
| Mobile support | Touch controls, compact panels and a camera that follows each shot. |
| [Points scoring](features/Scoring.md) | Score for damage to others, more for long shots, plus bonuses for kills and for surviving. |
| [Bonus items](features/BonusItems.md) | Balloons carrying crates drift across the sky. Fly a shot through one to win health, points, a heavy or cluster shot, two shots in one round, a free teleport that still lets you fire, health drained from opponents, or the leader teleported. |
| [Sound effects](features/SoundEffects.md) | Optional sounds for the main moments of a round, made in code. Off until the player turns them on. |
| Round recording | Every game saves its rounds, and test mode (`?test`) can replay them, show the results again, or copy one as text to investigate. |
| Results table | Survivors first, then destroyed players, each ranked by points. |

## Discarded

| Feature | Description |
|---------|-------------|
| [Turn-by-turn play](features/RoundsAndTurns.md) | Two to four people taking turns on one device, replaced by plan-then-resolve rounds. |
| Active player highlights | An arrow and a screen border in the active player's colour, no longer relevant now that nobody takes turns. |
| [Chunked terrain](features/DestructibleTerrain.md) | A landscape made of 40px columns that explosions wore down, replaced by the smooth landscape. |
| [Zoom controls](features/Zoom.md#decided-against-zoom-controls) | Pinching, or pressing keys, to zoom. Not needed now that the view fits the height of the world by itself. |
| Mini-map | A small overview of the whole landscape and where each base is. Rotating a phone sideways now shows most of it. |
| Slow motion in the replay | The replay slowed down for balloons won, direct hits and knockouts. It made the arc of a shot harder to judge, and looked as if balloons were pulling missiles in. |
| Smarter base suggestions | Rating base spots by wind exposure, elevation and slope. |
| Fixed flat bases | Bases limited to pre-calculated flat areas, replaced by placing a base almost anywhere. |

## Keeping this up to date

- Add a new idea as one row under Future. It doesn't need its own document yet.
- When planning a feature in detail, add `features/FeatureName.md` with a `Status:` line under its title, and link it from its row.
- When a feature's status changes, move its row and update the `Status:` line in its document.
