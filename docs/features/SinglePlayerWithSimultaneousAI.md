# Single Player + Immediate-Action AI Rounds

## Summary
Change from 2 to 4 local players taking turns to **one human player against 1 to 3 CPU players**, all acting within a shared, timed round. Actions (fire or teleport) happen as soon as they are chosen: there is **no planning phase** and launches are **not synchronised**. A round ends when its time limit has passed *and* no projectiles are in flight, or earlier once every living player has acted and every projectile has landed. This is a step towards online play (humans, remote players and CPU players together) and simplifies the local flow.

## Goals
- Remove per-player turn sequencing (`currentPlayerIndex`) for local play.
- Allow several projectiles in flight at once, launched at any time before the round timer runs out.
- Keep the human's experience responsive: firing is instant, with no waiting for CPU players.
- Make CPU players feel human: they close in on a target over several rounds, still miss sometimes, and have a difficulty setting each.
- Keep the round rules in `src/core` with unit tests, so they can later run on a server (see [AGENTS.md](../../AGENTS.md)).
- Keep the existing damage and terrain destruction rules.
- Fully retire the sequential turn system (no feature flag fallback).

## Non-Goals
- Networking or remote players.
- Replays or deterministic lockstep guarantees (though seeded random sources keep this possible).
- New abilities beyond firing and teleporting.
- CPU players teleporting or passing (v1 CPU players always fire once per round).

## Prerequisite: Trajectory Simulation in `src/core`
CPU players aim by simulating candidate shots before firing, which can't be done while flight only exists inside Phaser's Arcade physics. Before this feature:
- Add a core function that steps a projectile through gravity, wind and air resistance and reports where it lands (terrain, turret or out of bounds), using the existing `src/core/terrain.js` and `src/core/damage.js` collision rules.
- Fly live projectiles with the same function, so a CPU's simulated shot and the real one match.
- Tune it to match how shots feel today, and compare side by side with the Arcade version before switching over.
- Performance: a CPU trying about 200 candidate shots of about 300 steps each is roughly 60,000 cheap steps, a few milliseconds per round. Spread the work across frames if it ever shows up.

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
| Who can act | Only the current player | Every living player, until the round ends |
| Timer | Per player | One countdown per round |
| Wind | Changes every turn | Changes once per round, at the start |
| Projectiles in flight | Usually 0 or 1 | Several at once |
| Next round | After the last player has had a turn | When the timer has run out and nothing is in flight, or early once everyone has acted and everything has landed |

## Game Setup
- **Configuration form**: number of CPU players (1 to 3), rounds, round time (the current turn time setting, renamed), wind variation, gravity.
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
- Teleporting (human only in v1) keeps using the existing base selection screen.

## State Changes
Remove:
- `currentPlayerIndex`, `hasPlayerFiredThisTurn`, `turnTimer`, `turnStartTime`, `lastRemainingTime`
- Logic that relies on `getCurrentPlayer()` to decide who may act

Add:
- `roundStartTime: number | null`: Phaser clock time when the round started, in milliseconds
- `roundTimeLimit: number`: seconds (read the old `turnTime` setting if present)
- `playerActions: { [playerKey: string]: PlayerActionState }`, reset each round
- `players: { [playerKey: string]: { kind: 'human' | 'cpu', difficulty?: 'easy' | 'normal' | 'hard' } }`
- `cpuMemory: { [playerKey: string]: CpuMemory }`: what each CPU remembers between rounds (see CPU Players)

```js
/** @typedef {{ fired: boolean; teleported: boolean; lastActionAt: number|null }} PlayerActionState */
/** @typedef {{ targetKey: string|null; aimError: { angle: number; power: number } }} CpuMemory */
```

Time comes from Phaser's clock (`scene.time.now`) and is passed into the core functions as `now`, so core stays free of timers and is easy to test. No `setInterval` anywhere.

## Action Rules
- Each player may take **one** action per round: fire or teleport. Teleporting uses up the round's action.
- Adjusting aim (angle and power) is local to the human's screen until they fire.
- The human may also do nothing; the round still ends when the timer runs out.
- CPU players always fire once per round, after a random 0.5 to 2 second "thinking" delay (on Phaser's clock) so their launches are staggered and easy to follow.
- Early round end: allowed once every living player has acted **and** every projectile has landed, but not before a minimum round time of 3 seconds, so fast CPU players don't rush the human.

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
1. **Find the ideal shot**: simulate candidate angles and powers with the trajectory function, using the current wind, and keep the one that lands closest to the target. Recalculate every round, because the wind changes.
2. **Aim error carried between rounds**: the CPU fires the ideal shot plus an aim error.
   - New target (or first shot): the error starts at a random value up to the difficulty's starting error.
   - Same target as last round: the error shrinks towards zero by the difficulty's correction rate. For example at 50%, half of last round's error remains.
3. **Random wobble every shot**: add a small random error to angle and power on every shot, even when the aim error has shrunk to nothing. This is what lets a CPU mess up a shot it has already zeroed in on.

Starting values, to tune in play-testing:

| Difficulty | Starting error (angle / power) | Correction per round | Wobble every shot (angle / power) |
|------------|-------------------------------|----------------------|-----------------------------------|
| Easy | up to ±15° / ±20% | 30% | ±4° / ±5% |
| Normal | up to ±10° / ±12% | 50% | ±2° / ±3% |
| Hard | up to ±6° / ±8% | 70% | ±1° / ±1.5% |

The core functions take a random source, so these behaviours can be unit tested with a seeded one.

## Firing Flow (Human or CPU)
1. Check the player is alive and hasn't acted this round (`canPlayerAct`).
2. Launch the projectile immediately; don't wait for anyone else.
3. Record the action: `playerActions[playerKey].fired = true`, `lastActionAt = now`.
4. The round carries on until the end condition is met (see Round Lifecycle).

## Teleport Flow
- Uses the existing teleport mode, without checking whose turn it is.
- Not allowed after firing in the same round.
- Completing a teleport uses up the player's action for the round.
- Only the human teleports in v1.

## Round Lifecycle
1. **Start round** (`startRound(gameState, now, random)` in core):
   - Increase `currentRound`, set `roundStartTime = now`, and reset `playerActions` for living players.
   - Change the wind once with `updateWind`.
   - Schedule each CPU's thinking delay, then its shot.
2. **During the round**:
   - Any player may act until `roundStartTime + roundTimeLimit`.
   - Several projectiles can be in flight; `updateProjectiles` already loops over all of them.
3. **End check** (`shouldEndRound(gameState, now, projectilesInFlight)` in core, checked every frame and when a projectile lands):
   - The timer has run out and nothing is in flight, **or**
   - every living player has acted, nothing is in flight, and the minimum round time has passed.
4. **After the round**: remove players destroyed during the round, then check for the end of the game (`shouldGameEnd`), otherwise start the next round.

## Projectiles and Camera
- `cleanupFinishedProjectile` calls the round end check instead of `scene.progressTurn`.
- Each projectile already records its `firingTurret`, which credits kills and decides camera behaviour.
- Camera:
  - Don't pan or follow when CPU players fire.
  - Leave the camera where the human scrolled it, except while their own projectile is in flight.
  - Follow the human's projectile smoothly (the existing follow logic), and when it lands leave the camera where it ended, with no snap back.
  - Decide this with `projectile.firingTurret.team === humanPlayerKey`, not `getCurrentPlayer()`.

## Changes by File
1. **`src/core/`** (new, with tests):
   - `trajectory.js`: the prerequisite above.
   - `rounds.js`: `startRound`, `canPlayerAct`, `recordAction`, `allPlayersActed`, `roundTimeRemaining`, `shouldEndRound`.
   - `cpu.js`: `chooseTarget`, `chooseShot` (ideal shot, aim error and wobble), `chooseBaseChunk`, `chooseCpuNames`.
   - `cpuNames.js`: the curated name list.
   - `gameState.js`: create the round and player fields above; drop the turn fields.
2. **`turnManager.js` and `turnFlow.js`**: replace them with a round flow that calls core and schedules CPU actions on Phaser's clock. Move the teleport handling across.
3. **`projectileManager.js`**: call the round end check instead of `progressTurn`.
4. **Input**: replace the current-player checks with `canPlayerAct` for the human.
5. **UI**:
   - Replace the "current player" highlight with "Round N" and each player's status (Ready, Fired, Teleported, Destroyed).
   - Show one round countdown.
   - Show each CPU's difficulty.
6. **Setup** (`gameSetup.js`, `storage.js`, `index.html`): the forms and saved settings described in Game Setup.
7. **Base selection**: the human places, then CPUs place automatically.

## Migration Plan
1. Trajectory simulation in core, matched to today's shots (prerequisite).
2. Core round rules and CPU decision rules with unit tests, before any scene changes.
3. Setup forms and saved settings for one human and CPU difficulties.
4. CPU base placement.
5. Round flow in the scene: start, CPU scheduling, end check, game end. Remove the sequential turn code and its state.
6. UI: round countdown and player status panels.
7. Camera rules for the human's projectile only.
8. Play-test and tune the CPU weights, errors and thinking delays.

## Risks
| Risk | Impact | Mitigation |
|------|--------|------------|
| Several explosions at once causing heavy terrain recalculation | Performance | Batch chunk changes per frame if it shows up |
| Leftover references to `currentPlayerIndex` | Logic errors | Remove the field outright so any leftover use fails loudly |
| CPU players firing so quickly the round ends too soon | Player experience | Minimum round time (3 seconds) before an early end |
| The last projectile kills a player and ends the game while the timer is still running | Wrong end state | The round end check also runs the game end check |
| Simulated and real flight differ, so CPU aim is off | CPU players look broken | Fly real shots with the same core function |
| CPU players too easy or too hard | Player experience | Per-CPU difficulty, with tuning in play-testing |

## Future Multiplayer Hooks
- Actions are natural network messages: `{ playerId, type: 'fire', angle, power, timestamp }`.
- A server could check the timing (within the round) and broadcast the actions; the server and browsers would run the same `src/core` trajectory and damage rules.
- Clear round boundaries (timestamp, then flush once nothing is in flight) suit an authoritative server.

## Telemetry
Console-only logging, through `info()` in `src/logger.js` so the `debug.logLevel` setting can silence it, with no stored data. One line per event, prefixed `TLM` for easy filtering. `t` is seconds since the round started.

When logged: round start, each action (fire or teleport), each impact, each elimination, round end (with the reason) and game end.

```
TLM ROUND_START r=3 wind=-27 limit=30s alive=3
TLM ACTION player=player2 type=fire t=3.42 angle=47 power=62 target=player1 difficulty=normal
TLM IMPACT type=terrain player=player2 t=5.01 x=1234 y=512 aoe=132 damaged=player1:20,player3:10
TLM IMPACT type=turret player=player3 victim=player1 t=8.73 dmg=34 aoe=12 healthRemaining=66
TLM ELIM player=player1 round=3 killers=player3
TLM ROUND_END r=3 reason=all_acted duration=12.4
TLM GAME_END reason=last_player winner=player2 rounds=5
```

CPU `ACTION` lines include the target and difficulty, to help tune the CPU players.
