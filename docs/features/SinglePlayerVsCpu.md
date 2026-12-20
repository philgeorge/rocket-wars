# Single Player + CPU Players: Plan-then-Resolve Rounds

## Summary
Change from 2 to 4 local players taking turns to **one human player against 1 to 3 CPU players**, playing in rounds with two phases:
1. **Planning**: everyone aims at the same time, against the same terrain and wind, and locks in one action (a shot or a teleport). Nothing flies yet.
2. **Resolution**: once everyone has locked in, or the round timer runs out, the actions play out one after another while everyone watches, with the camera following each shot.

Planning in parallel keeps the game moving (no waiting for other players' turns), and resolving in sequence makes each round easy to follow and exciting to watch. The same model suits future online play: a server only has to collect each player's locked-in action and share them, then every browser runs the same deterministic resolution, so network lag doesn't affect who wins.

## Goals
- Remove per-player turn sequencing (`currentPlayerIndex`).
- No waiting: everyone plans at once, so a round takes about the planning time plus a few seconds of resolution.
- Rounds that are easy to follow without extra interface: the resolution shows every shot.
- Fairness: everyone aims at the same snapshot of terrain and wind, and reaction speed doesn't matter.
- CPU players that feel human: they close in on a target over several rounds, still miss sometimes, and have a difficulty setting each.
- Keep the round rules in `src/core` with unit tests, so a server can later run them too (see [AGENTS.md](../../AGENTS.md)).
- Keep the existing damage and terrain destruction rules.
- Fully retire the sequential turn system (no feature flag fallback).

## Non-Goals
- Networking or remote players (but keep the round model ready for it).
- New abilities beyond firing and teleporting.
- CPU players teleporting or passing (v1 CPU players always fire once per round).
- A mini-map or off-screen projectile indicators: nothing flies during planning, and the resolution camera follows each shot. Revisit after play-testing if aiming at distant opponents is hard on phones.

## Prerequisite: Trajectory Simulation in `src/core` (done)
Resolution replays locked-in shots in order, CPU players aim by simulating candidate shots, and a server would need to compute the same results. All of this needs deterministic flight outside Phaser's Arcade physics. Done in `src/core/trajectory.js` (`simulateShot` for whole shots in advance, `advanceFlight` for live projectiles), landing within about 0.4% of the old Arcade flight:
- Add a core function that steps a projectile through gravity, wind and air resistance and reports where it lands (terrain, turret or out of bounds), using the existing `src/core/terrain.js` and `src/core/damage.js` collision rules.
- Fly every projectile with it, so what a CPU simulates, what the resolution shows and what a server would compute all match.
- Tune it to match how shots feel today, and compare side by side with the Arcade version before switching over.
- Performance: a CPU trying 200 candidate shots (about 79,000 steps) takes about 13ms on a 2019 Intel Mac, because terrain checks only look at the chunks under the projectile. CPUs have most of the planning time to think, so spread the search across frames if it ever shows on slower devices.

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
| Players | 2 to 4 humans | 1 human + 1 to 3 CPU players |
| Who can act | Only the current player | Everyone, during the planning phase |
| When actions happen | Immediately, on your turn | Locked in during planning, played out during resolution |
| Timer | Per player | One planning countdown per round |
| Wind | Changes every turn | Changes once per round, at the start of planning |
| Projectiles in flight | Usually 0 or 1 | One at a time, during resolution |
| Next round | After the last player has had a turn | After the resolution finishes |

## Game Setup
- **Configuration form**: number of CPU players (1 to 3), rounds, planning time (the current turn time setting, renamed), wind variation, gravity.
- **Players form**: the human's name, plus a difficulty for each CPU player: **Easy**, **Normal** or **Hard**, set separately per CPU.
- **CPU names**: the robot emoji, a space, then a first name picked at random from a fixed list of about 30, for example "🤖 Hal" or "🤖 Ming". Each CPU's difficulty is shown alongside its name in the panels.
  - The list is first names only of robots, computers and characters from sci-fi books, comics and films. It is being curated separately and will live in `src/core/cpuNames.js`.
  - Pick without repeats, so no two CPUs in a game share a name, and skip any name matching the human's.
  - Keep names to about 10 characters so the panels stay tidy. The emoji is drawn with each system's emoji font and is wider than a letter in the panels' monospace font, so allow a little extra width for CPU rows.
- Saved settings (`storage.js`) store the human's name and each CPU's difficulty. Older saved settings with several player names still load: keep player 1's name and default the CPU difficulties to Normal.

## Base Placement
- The human places their base first, as today.
- Each CPU then places automatically, with a short pause so the player can see each base appear. A CPU prefers spots that are:
  1. **Far from other bases**: weighted strongly, so bases spread across the map.
  2. **Low and flat**: favour lower chunks whose neighbours are a similar height, as the design document suggests.
- Pick randomly among the best few candidates rather than always the single best, so games vary.

## Planning Phase
- Starts with the new wind shown and the camera centred on the human's turret. The human can then scroll freely.
- The human aims as today (mouse, touch or keyboard). **Firing locks in the shot**: the angle and power are recorded, but nothing launches yet. Choosing a teleport destination locks in a teleport instead.
- Each player gets **one** action per round. Once locked in, it can't be changed.
- CPU players lock in after a random "thinking" delay of **50% to 95% of the planning time** (on Phaser's clock), at every difficulty: with a 30 second limit, between 15 and 28.5 seconds. Even a Hard CPU never fires instantly, so the human always has time to aim, and a decisive human who locks in within the first half of the time fires before every CPU. CPU players don't see what anyone else has locked in.
- The player panel shows each player's status: **Planning**, **Locked in** or **Destroyed**.
- Planning ends as soon as every living player has locked in, or when the planning timer runs out. A human who hasn't locked in by then does nothing that round.

## Resolution Phase
1. **Teleports first**: every locked-in teleport happens before any shot, so a teleport works as a dodge against shots aimed at your old position.
2. **Then shots, one at a time, in lock-in order**: whoever locked in first fires first, which rewards decisiveness and adds tension to planning (ties, which are unlikely, go in player order). Each shot flies from its turret with the locked-in angle and power, the round's wind, and the terrain as earlier shots in the order have left it.
3. The camera follows each shot, then pauses briefly on the impact.
4. **Floating damage numbers** (such as "−24") appear over turrets as they're hit.
5. Turret falls and collapses are applied after each impact, as today.
6. **Every locked-in shot fires**, even if its player is destroyed by an earlier shot in the same resolution. Everyone committed at the same time, so it's fairest, and it allows dramatic last shots.
7. At the end, an optional one-line summary of the round, for example "🤖 Hal destroyed 🤖 Ava".

Presentation:
- The whole resolution is simulated up front when it starts, which is deterministic, so the game knows which shots miss. Misses can play faster (for example at 3× speed) and hits at normal speed.
- A tap or key press speeds up or skips the rest of the resolution. Online, this would be local only: it doesn't affect anyone else.
- Aim to keep a resolution under about 10 seconds with four players.

## State Changes
Remove:
- `currentPlayerIndex`, `hasPlayerFiredThisTurn`, `turnTimer`, `turnStartTime`, `lastRemainingTime`
- Logic that relies on `getCurrentPlayer()` to decide who may act

Add:
- `phase: 'planning' | 'resolving'`
- `planningStartTime: number | null`: Phaser clock time when planning started, in milliseconds
- `planningTimeLimit: number`: seconds (read the old `turnTime` setting if present)
- `lockedActions: { [playerKey: string]: LockedAction }`, cleared each round
- `players: { [playerKey: string]: { kind: 'human' | 'cpu', name: string, difficulty?: 'easy' | 'normal' | 'hard' } }`
- `cpuMemory: { [playerKey: string]: CpuMemory }`: what each CPU remembers between rounds (see CPU Players)

```js
/** @typedef {{ type: 'fire', angle: number, power: number, lockedAt: number } | { type: 'teleport', chunkIndex: number, lockedAt: number }} LockedAction */
/** @typedef {{ targetKey: string|null; aimError: { angle: number; power: number } }} CpuMemory */
```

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

### Aiming: bracketing with random error
CPU players close in on a target over several rounds like a human would, but can still miss once they've found the range:
1. **Find the ideal shot**: simulate candidate angles and powers with the trajectory function, using the round's wind and the terrain at the start of planning, and keep the one that lands closest to the target. Recalculate every round, because the wind changes.
2. **Aim error carried between rounds**: the CPU locks in the ideal shot plus an aim error.
   - New target (or first shot): the error starts at a random value up to the difficulty's starting error.
   - Same target as last round: the error shrinks towards zero by the difficulty's correction rate. For example at 50%, half of last round's error remains.
3. **Random wobble every shot**: add a small random error to angle and power on every shot, even when the aim error has shrunk to nothing. This is what lets a CPU mess up a shot it has already zeroed in on.

Like the human, a CPU aims at the terrain as it is during planning, so shots earlier in the resolution order can still spoil its aim. That's fair, and part of the fun.

Starting values, to tune in play-testing:

| Difficulty | Starting error (angle / power) | Correction per round | Wobble every shot (angle / power) |
|------------|-------------------------------|----------------------|-----------------------------------|
| Easy | up to ±15° / ±20% | 30% | ±4° / ±5% |
| Normal | up to ±10° / ±12% | 50% | ±2° / ±3% |
| Hard | up to ±6° / ±8% | 70% | ±1° / ±1.5% |

The core functions take a random source, so these behaviours can be unit tested with a seeded one.

## Round Lifecycle
1. **Start round** (`startRound(gameState, now, random)` in core): increase `currentRound`, change the wind once with `updateWind`, clear `lockedActions`, set `phase = 'planning'` and `planningStartTime = now`. Schedule each CPU's thinking delay and lock-in.
2. **Lock in** (`lockInAction(gameState, playerKey, action, now)`): check the player is alive, still planning and hasn't locked in (`canPlayerAct`).
3. **End of planning** (`shouldStartResolution(gameState, now)`): every living player has locked in, or the planning time has run out.
4. **Resolve** (`resolveRound(gameState, terrain)` in core): apply teleports, then simulate each shot in lock-in order (including shots from players destroyed earlier in the round) with its damage, kills and terrain changes. Returns a timeline of events (teleports, flights, impacts, damage, falls, eliminations) for the scene to play back.
5. **Play back** the timeline in the scene, as described in Resolution Phase.
6. **After the round**: remove players destroyed during the round, then check for the end of the game, otherwise start the next round. The game ends when the human has been destroyed, when one player is left, or after the last round (`shouldGameEnd`, extended for the human). The results table ranks players by their remaining health, as today, so when the human is destroyed the CPUs still standing are ranked by the health they have left.

Computing the whole round in core and playing back its timeline keeps the rules and the presentation separate. It's also exactly what a server would do online: compute the timeline once and send it to every player.

## Camera
- Planning: starts centred on the human's turret, then the human can scroll freely.
- Resolution: follows each shot in turn, pausing briefly on each impact.
- No dependency on `getCurrentPlayer()`.

## Changes by File
1. **`src/core/`** (new, with tests):
   - `trajectory.js`: done (the prerequisite above).
   - `rounds.js`: `startRound`, `canPlayerAct`, `lockInAction`, `shouldStartResolution`, `planningTimeRemaining`, `resolveRound`.
   - `cpu.js`: `chooseTarget`, `chooseShot` (ideal shot, aim error and wobble), `chooseBaseChunk`, `chooseCpuNames`.
   - `cpuNames.js`: the curated name list.
   - `gameState.js`: create the round and player fields above; drop the turn fields.
2. **`turnManager.js` and `turnFlow.js`**: replace them with a round flow that calls core, schedules CPU lock-ins on Phaser's clock and plays back the resolution timeline. Move the teleport handling across.
3. **`projectileManager.js`**: fly projectiles from the resolution timeline rather than flying them live, and stop moving to the next turn when a projectile is cleaned up.
4. **Input**: firing and teleporting lock in an action instead of happening immediately; replace the current-player checks with `canPlayerAct`.
5. **UI**:
   - Replace the "current player" highlight with "Round N", the planning countdown and each player's status (Planning, Locked in, Destroyed).
   - Floating damage numbers during resolution, and the optional round summary.
   - Show each CPU's difficulty.
6. **Setup** (`gameSetup.js`, `storage.js`, `index.html`): the forms and saved settings described in Game Setup.
7. **Base selection**: the human places, then CPUs place automatically.

## Migration Plan
1. ~~Trajectory simulation in core, matched to today's shots (prerequisite).~~ Done.
2. Core round rules (`resolveRound` and its timeline) and CPU decision rules, with unit tests, before any scene changes.
3. Setup forms and saved settings for one human and CPU difficulties.
4. CPU base placement.
5. Planning phase in the scene: lock-in for the human and CPUs, countdown, status panel. Remove the sequential turn code and its state.
6. Resolution playback: camera, faster misses, skip, damage numbers, round summary.
7. Play-test and tune the CPU weights, aim errors and thinking delays.

## Decisions
Settled before building (previously open questions):
1. **Resolution order**: lock-in order. CPU players take 50% to 95% of the planning time, at every difficulty.
2. **Shots from players destroyed earlier in the same resolution**: still fire.
3. **When the human is destroyed**: the game ends after that round, and the results table ranks everyone by their remaining health.

## Risks
| Risk | Impact | Mitigation |
|------|--------|------------|
| Simulated and played-back flight differ | Shots look wrong | Play back the core timeline instead of re-simulating in Phaser |
| Resolution feels slow with four players | Player experience | Faster misses, tap to skip, about 10 seconds as a target |
| Leftover references to `currentPlayerIndex` | Logic errors | Remove the field outright so any leftover use fails loudly |
| Losing the chance to dodge feels less dynamic | Player experience | Teleports resolve first, so a teleport is a planned dodge |
| CPU players too easy or too hard | Player experience | Per-CPU difficulty, with tuning in play-testing |

## Future Multiplayer Hooks
- A locked-in action is a natural network message: `{ playerId, round, type: 'fire', angle, power }` or `{ playerId, round, type: 'teleport', chunkIndex }`.
- The server collects the actions for a round, then either broadcasts them for every browser to resolve with the same `src/core` code, or runs `resolveRound` itself and sends the timeline. Both depend on deterministic core physics and seeded random sources.
- Lag only affects how quickly actions arrive, not the result, because nobody reacts in real time.

## Telemetry
Console-only logging, through `info()` in `src/logger.js` so the `debug.logLevel` setting can silence it, with no stored data. One line per event, prefixed `TLM` for easy filtering. `t` is seconds since planning started.

When logged: round start, each lock-in, start of resolution, each impact, each elimination, round end and game end.

```
TLM ROUND_START r=3 wind=-27 limit=30s alive=3
TLM LOCK player=player2 type=fire t=1.42 angle=47 power=62 target=player1 difficulty=normal
TLM LOCK player=player1 type=teleport t=12.80 chunk=41
TLM RESOLVE r=3 reason=all_locked t=12.80 order=player2,player3,player1
TLM IMPACT type=terrain player=player2 x=1234 y=512 aoe=132 damaged=player1:20,player3:10
TLM IMPACT type=turret player=player3 victim=player1 dmg=34 aoe=12 healthRemaining=66
TLM ELIM player=player1 round=3 killers=player3
TLM ROUND_END r=3 duration=21.4
TLM GAME_END reason=last_player winner=player2 rounds=5
```

CPU `LOCK` lines include the target and difficulty, to help tune the CPU players.
