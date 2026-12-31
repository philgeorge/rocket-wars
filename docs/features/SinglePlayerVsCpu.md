# Single Player + CPU Players: Plan-then-Resolve Rounds

Status: implemented. See the [feature index](../Features.md).

## Summary
Change from 2 to 4 local players taking turns to **one human player against multiple CPU players**, playing in rounds with two phases:
1. **Planning**: everyone aims at the same time, against the same terrain and wind, and locks in one action (a shot or a teleport). Nothing flies yet.
2. **Resolution**: once everyone has locked in, or the round timer runs out, the actions play out one after another while everyone watches, with the camera following each shot.

Planning in parallel keeps the game moving (no waiting for other players' turns), and resolving in sequence makes each round easy to follow and exciting to watch. The same model suits future online play: a server only has to collect each player's locked-in action and share them, then every browser runs the same deterministic resolution, so network lag doesn't affect who wins.

## Goals
- Remove per-player turn sequencing (`currentPlayerIndex`).
- No waiting: everyone plans at once, so a round takes about the planning time plus a few seconds of resolution.
- Rounds that are easy to follow without extra interface: the resolution shows every shot.
- Fairness: everyone aims at the same snapshot of terrain and wind, and reaction speed doesn't matter.
- CPU players that feel human: they close in on a target over several rounds, still miss sometimes, and play at a skill level that suits their character, with one game difficulty from 1 to 5 chosen by the human.
- Keep the round rules in `src/core` with unit tests, so a server can later run them too (see [AGENTS.md](../../AGENTS.md)).
- Keep the existing damage and terrain destruction rules.
- Fully retire the sequential turn system (no feature flag fallback).

## Non-Goals
- Networking or remote players (but keep the round model ready for it).
- New abilities beyond firing and teleporting.
- CPU players teleporting or passing (v1 CPU players always fire once per round).
- A mini-map or off-screen projectile indicators: nothing flies during planning, and the resolution camera follows each shot. Revisit after play-testing if aiming at distant opponents is hard on phones.

## Builds On
Projectiles already fly with deterministic, fixed-step maths in `src/core/trajectory.js`: `simulateShot` flies a whole shot in advance (for CPU aiming and `resolveRound`), and `advanceFlight` flies a live projectile, so what a CPU simulates, what the resolution shows and what a server would compute all match. A CPU trying 200 candidate shots takes about 13ms on a 2019 Intel Mac; spread the search across frames if it ever shows on slower devices.

## Current State
- Sequential turns driven by `turnManager.js` and `turnFlow.js` (`currentPlayerIndex`, `startPlayerTurn`, `advanceToNextPlayer`, `progressTurn`).
- Firing or teleporting ends the turn.
- Wind changes every turn (`updateWind` in `src/core/gameState.js`).
- The turn timer uses `setInterval`, outside Phaser's clock, so it keeps running when the game is paused or the tab is hidden.
- `projectileManager.js` moves to the next turn once the last projectile has been cleaned up.
- The UI panels highlight the current player.
- Setup asks for 2 to 4 player names.

## Proposed Model
| Aspect | Current | New |
|--------|---------|-----|
| Players | 2 to 4 humans | 1 human + multiple CPU players |
| Who can act | Only the current player | Everyone, during the planning phase |
| When actions happen | Immediately, on your turn | Locked in during planning, played out during resolution |
| Timer | Per player | One planning countdown per round |
| Wind | Changes every turn | Changes once per round, at the start of planning |
| Projectiles in flight | Usually 0 or 1 | One at a time, during resolution |
| Next round | After the last player has had a turn | After the resolution finishes |

## Game Setup
- **Configuration form**: rounds, planning time and bonus item balloons. Wind (up to 20) and gravity (60) used to be settings, but are now the same in every game (`WIND_VARIATION` and `GRAVITY` in `src/core/settings.js`).
- **Players form**: the human's name, the number of CPU opponents (up to `MAX_CPUS` in `src/core/settings.js`), and one **game difficulty from 1 to 5** (default 3). Keeping who plays on one form should carry over naturally to online multiplayer later.
- **Team colours**: one per player (blue, yellow, orange, green, purple and pink so far), in `TEAM_COLORS` in `src/constants.js`. A unit test checks there's one for every player `MAX_CPUS` allows.
- **CPU names and skill**: a name from a fixed list followed straight away by the robot emoji, for example "Hal🤖" or "Vader🤖". Each name in the list has its own **skill level** from 1 to 5, judged by how menacing the character is: a toaster or a friendly droid is a 1, Palpatine is a 5. A CPU plays at its name's level, so its name tells the human what they're up against. Each CPU's level is shown alongside its name in the panels.
  - Terms: **difficulty** is the human's game setting; **level** is a CPU's skill. They use the same 1 to 5 scale.
  - The CPUs for a game are chosen so that **the average of their levels equals the game difficulty exactly**. With 3 CPUs at game difficulty 3, that might be levels 3, 3 and 3, or 1, 3 and 5, or 2, 3 and 4. With one CPU, it is always a name whose level equals the game difficulty.
  - How to choose (`chooseCpuPlayers` in core): list every combination of levels, one per CPU, whose total is the number of CPUs times the game difficulty; pick one combination at random; then pick a random unused name at each level. There are 5 to the power of the number of CPUs combinations (3,125 for 5 CPUs), so listing them all is simple and every valid mix has a fair chance.
  - If the names can't make an exact match (for example after names are removed from the list), it logs an error and carries on with the nearest set: the average closest to the game difficulty, and fewer CPUs only if there aren't enough names at all. A game always starts.
  - Every level needs at least `MAX_CPUS` names, so that game difficulty 1 or 5 with the most CPUs (which needs that many names at one level) always works. A unit test checks this, and more names per level gives more variety.
  - The list lives in `src/core/cpuNames.js` as `{ name, level }` entries: robots, computers and characters from sci-fi books, comics and films, plus a few joke names.
  - Pick without repeats, so no two CPUs in a game share a name, and skip any name matching the human's.
  - Keep names to about 10 characters so the panels stay tidy. The emoji is drawn with each system's emoji font and is wider than a letter in the panels' monospace font, so allow a little extra width for CPU rows.
- Saved settings (`storage.js`) store the human's name and the game difficulty. Older saved settings with several player names still load: keep player 1's name and default the difficulty to 3.

## World Size
The world is sized by how far a shot can reach, not by a fixed amount per player (`src/core/worldSize.js`), so players stay in range of each other:
- **Shot reach**: how far a full-power shot travels across flat ground with no wind, at the best angle. It depends on the gravity setting: about 2,770px at the default gravity of 60, more in low gravity and less in high gravity.
- **Width**: one reach for 2 players, so they can always hit each other, growing evenly to two reaches for 10 players (and no wider beyond that), where a shot covers about half the world. A player in the middle can always reach both edges, while a player at an edge can't expect to shoot right across. Teleporting moves players into or out of range.
- **Landscape**: alternating flat stretches and mountains about 550px wide each, always an odd number so the world starts and ends flat. The count depends on the width, not the number of players, so mountains keep their shape as players are added.

| Players | Width at gravity 60 | Sections |
|---------|---------------------|----------|
| 2 | 2,760px | 5 |
| 4 | 3,480px | 7 |
| 6 | 4,160px | 7 |
| 10 | 5,560px | 11 |

## Base Placement
- The human places their base first, as today.
- The CPUs then place automatically, all at once. The camera sweeps the landscape for 5 seconds, with names over the bases, before the planning clock starts (`src/openingSweep.js`). A CPU prefers spots that are:
  1. **Far from other bases**: it only considers spots at least 75% as far from the nearest base as the farthest free spot, so bases spread across the map.
  2. **Low and flat**: among those, it favours lower chunks whose neighbours are a similar height, as the design document suggests.
- Pick randomly among the best few candidates rather than always the single best, so games vary.

## Planning Phase
- Starts with the new wind shown and the camera centred on the human's base. The human can then scroll freely.
- The human aims with mouse, touch or keyboard (see [Aiming](Aiming.md)). If time runs out, an aim they have set is fired. **Firing locks in the shot**: the angle and power are recorded, but nothing launches yet. Choosing a teleport destination locks in a teleport instead.
- Each player gets **one** action per round, or more with a [bonus](BonusItems.md). Once locked in, it can't be changed.
- Each CPU gets a **planned lock-in time** when the round starts: a random point in a window of the planning time that depends on its level, so stronger CPUs are quicker to decide. With a 30 second limit:

  | Level | Locks in at | With 30 seconds |
  |-------|-------------|-----------------|
  | 1 | 60% to 95% | 18 to 28.5 s |
  | 2 | 50% to 85% | 15 to 25.5 s |
  | 3 | 40% to 75% | 12 to 22.5 s |
  | 4 | 30% to 60% | 9 to 18 s |
  | 5 | 20% to 50% | 6 to 15 s |

  Even a level 5 CPU never decides instantly, so the human always has time to aim. A quick human beats the weaker CPUs to the first shot, but can't count on firing before a strong one. CPU players don't see what anyone else has locked in.
- While the human is still planning, each CPU shows as **Locked in** when its planned time arrives (on Phaser's clock).
- The player panel shows each player's status through the colour of their points: grey while planning, bright green once locked in, and the row dimmed when destroyed. Marks rather than words keep each player to one short row on a phone.
- **Planning ends as soon as the human locks in**, or when the planning timer runs out. CPUs still thinking at that moment lock in straight away, at every level, so the human never waits for them. A human who hasn't locked in by the time limit does nothing that round.
- **Firing order still uses each CPU's planned time, not the moment it was cut short.** If the human locks in at 10 seconds and a CPU was planned for 18 seconds, the human fires first; a CPU planned for 7 seconds fires before the human. So ending planning early never changes who fires first, it only removes the wait. Online, the same works if each CPU's planned time is decided when the round starts.

## Resolution Phase
1. **Teleports first**: every locked-in teleport happens before any shot, so a teleport works as a dodge against shots aimed at your old position.
2. **Then shots, one at a time, in lock-in order**: whoever locked in first fires first, which rewards decisiveness and adds tension to planning (ties, which are unlikely, go in player order). Each shot flies from its base with the locked-in angle and power, the round's wind, and the terrain as earlier shots in the order have left it.
3. The camera follows each shot, then pauses briefly on the impact.
4. **Floating damage numbers** (such as "−24") appear over bases as they're hit. A base only ever has one: further damage while it is showing, such as from the fall after a blast, is added to it. When the human scores or takes the hit, however small, the camera stays 1.3 seconds so it can be read.
5. Base falls and collapses are applied after each impact, as today.
6. **Every locked-in shot fires**, even if its player is destroyed by an earlier shot in the same resolution. Everyone committed at the same time, so it's fairest, and it allows dramatic last shots.
7. At the end, a summary of up to three lines: who destroyed whom, then the other hits, with the points earned, for example "Hal🤖 destroyed Ava🤖: +56 points" and "Pat hit Hal🤖 from distance: +18 points". Lines about the human are always kept. It shows for 1 second plus 1 second per line, then the next round's planning starts.

Presentation:
- The whole resolution is simulated up front when it starts, which is deterministic. Playback overlaps the shots: each launches when the one before is about halfway through its flight, and the camera follows one shot at a time, zooming out mid-flight and back in for the impact. It always shows the human winning a balloon, their shot landing, hit or miss (see [Bonus Items](BonusItems.md)), or them being hit. A miss is shown from further out, so they can see how far off it was. For a hit on them, it waits at their base for the shot to arrive, and goes there before a very short shot is fired. Shots are held back where needed, so these never land together. The rules still resolve shots one at a time, so a later shot can occasionally be seen passing through terrain that an earlier one is about to remove.
- A tap or key press speeds up or skips the rest of the resolution. Online, this would be local only: it doesn't affect anyone else.
- Aim to keep a resolution under about 10 seconds with four players, and not much longer with six.

## State Changes
Remove:
- `currentPlayerIndex`, `hasPlayerFiredThisTurn`, `turnTimer`, `turnStartTime`, `lastRemainingTime`
- Logic that relies on `getCurrentPlayer()` to decide who may act

Add:
- `phase: 'planning' | 'resolving'`
- `planningStartTime: number | null`: Phaser clock time when planning started, in milliseconds
- `planningTimeLimit: number`: seconds (read the old `turnTime` setting if present)
- `lockedActions: { [playerKey: string]: LockedAction }`, cleared each round
- `players: { [playerKey: string]: { kind: 'human' | 'cpu', name: string, level?: 1 | 2 | 3 | 4 | 5 } }`: `level` is a CPU's skill level
- `difficulty: 1 | 2 | 3 | 4 | 5`: the game difficulty the human chose
- `cpuMemory: { [playerKey: string]: CpuMemory }`: what each CPU remembers between rounds (see CPU Players)

```js
/** @typedef {{ type: 'fire', angle: number, power: number, lockedAt: number } | { type: 'teleport', chunkIndex: number, lockedAt: number }} LockedAction */
/** @typedef {{ targetKey: string|null; aimError: { miss: number; hills: number } }} CpuMemory */
```

`lockedAt` is when the human locked in, or a CPU's planned lock-in time. Resolution sorts shots by it.

Time comes from Phaser's clock (`scene.time.now`) and is passed into the core functions as `now`, so core stays free of timers and is easy to test. No `setInterval` anywhere.

## CPU Players

### Choosing a target
Each round, a CPU picks a random living opponent (the human or another CPU), weighted towards these, from most to least likely:

| Choice | Starting weight |
|--------|-----------------|
| The opponent it shot at last round | 50% |
| The nearest opponent | 25% |
| The opponent with the least health | 15% |
| Any other opponent | 10% |

- These weights are starting values to tune in play-testing.
- When one opponent fits several choices (for example the nearest is also the weakest), it gets the combined weight.
- When a choice doesn't apply (the first round, or last round's target has died), share its weight among the others in proportion.
- Because CPUs also target each other, the human isn't always the one under fire.

### Aiming: closing in, with random error
CPU players aim like a person who knows roughly where the target is and roughly how high the hills are. They close in over several rounds, but can still miss once they've found the range:
1. **Aim error for the target**: a CPU gets two things wrong, separately.
   - **Miss**: it aims at a spot on the ground to one side of the target, never closer on its first shot than its level's least.
   - **Hills**: it misjudges how high the hills between it and that spot are. Too low, and the shot can hit the hillside. Too high, and it goes well over.
   - For a new target, both start at a random value within the level's limits. For the same target as last round, both shrink by the level's correction rate. For example at 50%, half of last round's error remains.
2. **Random wobble every shot**: the spot moves by a small random distance on every shot, even when the aim error has shrunk to nothing. This is what lets a CPU mess up a shot it has already zeroed in on.
3. **Find the shot**: simulate candidate angles (20° to 80°) and powers with the trajectory function, using the round's wind and the hills as the CPU sees them, and keep the one that lands closest to the spot. Recalculate every round, because the wind changes.

The errors are distances on the ground, not angles and powers. The first version changed the angle and power, which barely matters up close, so even a level 1 CPU hit a neighbour with nearly half of its first shots.

Like the human, a CPU aims at the terrain as it is during planning, so shots earlier in the resolution order can still spoil its aim. That's fair, and part of the fun.

| Level | Miss at first (pixels) | Hill heights misjudged by | Correction per round | Wobble every shot (pixels) | Shots that damage their target |
|-------|------------------------|---------------------------|----------------------|----------------------------|--------------------------------|
| 1 | 150 to 410 | up to ±80% | 20% | ±90 | 5% |
| 2 | 135 to 385 | up to ±60% | 30% | ±80 | 11% |
| 3 | 110 to 340 | up to ±40% | 40% | ±65 | 22% |
| 4 | 80 to 270 | up to ±25% | 50% | ±50 | 36% |
| 5 | 53 to 200 | up to ±10% | 50% | ±43 | 50% |

The last column was measured over about 2,000 shots or more at each level, in four-round games between 4 CPUs of the same level.

The core functions take a random source, so these behaviours can be unit tested with a seeded one.

## Round Lifecycle
1. **Start round** (`startRound(gameState, now, random)` in core): increase `currentRound`, change the wind once with `updateWind`, clear `lockedActions`, set `phase = 'planning'` and `planningStartTime = now`. Give each CPU its planned lock-in time from its level's window (and choose its action).
2. **Lock in** (`lockInAction(gameState, playerKey, action, now)`): check the player is alive, still planning and hasn't locked in (`canPlayerAct`).
3. **End of planning** (`shouldStartResolution(gameState, now)`): the human has locked in, or the planning time has run out. Any CPU not yet shown as locked in is locked in now, keeping its planned time as `lockedAt`.
4. **Resolve** (`resolveRound(gameState, terrain)` in core): apply teleports, then simulate each shot in lock-in order (including shots from players destroyed earlier in the round) with its damage, kills and terrain changes. Returns a timeline of events (teleports, flights, impacts, damage, falls, eliminations) for the scene to play back.
5. **Play back** the timeline in the scene, as described in Resolution Phase.
6. **After the round**: remove players destroyed during the round, then check for the end of the game, otherwise start the next round. The game ends when the human has been destroyed, when one player is left, or after the last round (`shouldGameEnd`, extended for the human). The results table ranks survivors first, then destroyed players, each by points (see [Scoring.md](Scoring.md)).

Computing the whole round in core and playing back its timeline keeps the rules and the presentation separate. It's also exactly what a server would do online: compute the timeline once and send it to every player.

## Camera
- Planning: starts centred on the human's base, then the human can scroll freely.
- Resolution: follows each shot in turn, pausing briefly on each impact.
- No dependency on `getCurrentPlayer()`.

## Changes by File
1. **`src/core/`** (new, with tests):
   - `rounds.js`: `startRound`, `canPlayerAct`, `lockInAction`, `shouldStartResolution`, `planningTimeRemaining`, `resolveRound`.
   - `cpu.js`: `chooseTarget`, `chooseShot` (ideal shot, aim error and wobble), `chooseBaseChunk`, `chooseCpuPlayers` (names whose levels average the game difficulty).
   - `cpuNames.js`: the curated name list, with a skill level for each name.
   - `gameState.js`: create the round and player fields above; drop the turn fields.
2. **`turnManager.js` and `turnFlow.js`**: replace them with a round flow that calls core, schedules CPU lock-ins on Phaser's clock and plays back the resolution timeline. Move the teleport handling across.
3. **`projectileManager.js`**: fly projectiles from the resolution timeline rather than flying them live, and stop moving to the next turn when a projectile is cleaned up.
4. **Input**: firing and teleporting lock in an action instead of happening immediately; replace the current-player checks with `canPlayerAct`.
5. **UI**:
   - Replace the "current player" highlight with "Round N", the planning countdown and each player's status (Planning, Locked in, Destroyed).
   - Floating damage numbers during resolution, and the optional round summary.
   - Show each CPU's level.
6. **Setup** (`gameSetup.js`, `storage.js`, `index.html`): the forms and saved settings described in Game Setup.
7. **Base selection**: the human places, then CPUs place automatically.

## Migration Plan
1. Core round rules (`resolveRound` and its timeline) and CPU decision rules, with unit tests, before any scene changes.
2. Setup forms and saved settings for one human and the game difficulty.
3. CPU base placement.
4. Planning phase in the scene: lock-in for the human and CPUs, countdown, status panel. Remove the sequential turn code and its state.
5. Resolution playback: overlapped shots with a zooming camera, skip, damage numbers, round summary.
6. Play-test and tune the CPU weights, aim errors and lock-in windows.

## Decisions
Settled before building (previously open questions):
1. **Resolution order**: lock-in order. Each CPU's planned lock-in time falls in a window that depends on its level (20% to 50% of the planning time at level 5, up to 60% to 95% at level 1). Planning ends as soon as the human locks in, and CPUs still thinking keep their planned time for the firing order.
2. **Shots from players destroyed earlier in the same resolution**: still fire.
3. **When the human is destroyed**: the game ends after that round, and the results table ranks survivors first, then destroyed players, each by points.

## Risks
| Risk | Impact | Mitigation |
|------|--------|------------|
| Simulated and played-back flight differ | Shots look wrong | Play back the core timeline instead of re-simulating in Phaser |
| Resolution feels slow with four to six players | Player experience | Faster misses, tap to skip, about 10 seconds as a target |
| Leftover references to `currentPlayerIndex` | Logic errors | Remove the field outright so any leftover use fails loudly |
| Losing the chance to dodge feels less dynamic | Player experience | Teleports resolve first, so a teleport is a planned dodge |
| CPU players too easy or too hard | Player experience | Game difficulty 1 to 5, a skill table to tune in play-testing, and names that can be moved between levels |

## Future Multiplayer Hooks
- A locked-in action is a natural network message: `{ playerId, round, type: 'fire', angle, power }` or `{ playerId, round, type: 'teleport', chunkIndex }`.
- The server collects the actions for a round, then either broadcasts them for every browser to resolve with the same `src/core` code, or runs `resolveRound` itself and sends the timeline. Both depend on deterministic core physics and seeded random sources.
- Lag only affects how quickly actions arrive, not the result, because nobody reacts in real time.

## Telemetry
Console-only logging, through `info()` in `src/logger.js` so the `debug.logLevel` setting can silence it, with no stored data. One line per event, prefixed `TLM` for easy filtering. `t` is seconds since planning started.

When logged: round start, each lock-in, start of resolution, each impact, each elimination, round end and game end.

```
TLM ROUND_START r=3 wind=-27 limit=30s alive=3
TLM LOCK player=player2 type=fire t=1.42 angle=47 power=62 target=player1 level=3
TLM LOCK player=player1 type=teleport t=12.80 chunk=41
TLM RESOLVE r=3 reason=human_locked t=12.80 order=player2,player3,player1
TLM IMPACT type=terrain player=player2 x=1234 y=512 aoe=132 damaged=player1:20,player3:10
TLM IMPACT type=base player=player3 victim=player1 dmg=34 aoe=12 healthRemaining=66
TLM ELIM player=player1 round=3 killers=player3
TLM ROUND_END r=3 duration=21.4
TLM GAME_END reason=last_player winner=player2 rounds=5
```

CPU `LOCK` lines include the target and level, to help tune the CPU players.
