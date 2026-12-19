# Single Player + Immediate-Action AI Rounds

## Summary
Transition from multi-local-player sequential turns to **one local human player plus N CPU players** acting within a shared round window. Actions (fire / teleport / pass) execute immediately when chosen; there is **no explicit planning phase** and **no global synchronization of projectile launch**. A round ends when the round time limit expires *and* no projectiles remain in flight (or all living players have already acted and any resulting projectiles resolved). This is an intermediate architecture to enable future online multiplayer (hybrid human + remote + AI) while simplifying local flow.

## Goals
- Remove per-player turn sequencing (`currentPlayerIndex` concept) for local play.
- Allow multiple projectiles in a single round (launched at arbitrary times before the round timer expires).
- Keep one human player's experience responsive—firing is instant; no waiting for AI.
- Introduce minimal structural changes that generalize to eventual network replication (action events with timestamps; stateless resolution).
- Maintain existing projectile physics, damage, and terrain destruction logic with minimal intrusion.
 - Fully retire the legacy sequential turn system (no feature flag fallback).

## Non-Goals (Out of Scope for This Feature)
- Networking / remote player synchronization.
- Advanced AI targeting heuristics (basic angle/power selection is sufficient initially).
- Replay / deterministic lockstep guarantees.
- New abilities beyond existing fire + teleport.

## Current State (Relevant Excerpt)
- Sequential model driven by `turnManager.js` (`currentPlayerIndex`, `startPlayerTurn`, `advanceToNextPlayer`).
- Firing ends the turn; teleport consumes the turn.
- Wind updated per player turn (`updateWindForNewTurn`).
- `projectileManager.js` assumes turn progression after the *last* projectile is cleaned up.
- UI panels display active player turn and enforce exclusivity.

## Proposed Model
| Aspect | Current | New |
|--------|---------|-----|
| Active entity | Exactly 1 (current player) | All living players can act until round ends |
| Turn timer | Per-player | Global round countdown |
| Wind update | Per player turn | Once per round (at start) |
| Action gating | Must be current player | Human always allowed; AI acts autonomously subject to cooldown rules |
| Projectile concurrency | Typically 0 or 1 (sequential firing) | Multiple allowed simultaneously |
| Round advancement | After last player acts (cyclic) | After round timer + no in‑flight projectiles OR early if all acted and resolved |

## State Changes
Remove / Deprecate:
- `currentPlayerIndex`
- `hasPlayerFiredThisTurn`
- `turnTimer` (per-player) → replaced
- `turnStartTime` (per-player) → replaced
- Logic relying on `getCurrentPlayer()` for gating actions

Add / Replace:
- `roundStartTime: number | null`
- `roundTimeLimit: number` (reuse existing `turnTimeLimit` configuration key if desired or rename)
- `roundTimerId: any` (interval handle)
- `playerActions: { [playerKey: string]: PlayerActionState }` capturing per-round action metadata (e.g., { fired: boolean, teleported: boolean, lastActionAt: number })
- `windUpdatedForRound: boolean` (optional convenience)

Type (informal):
```js
/** @typedef {{ fired: boolean; teleported: boolean; lastActionAt: number|null; }} PlayerActionState */
```

## Action Semantics
- A player may perform at most ONE primary action per round: Fire OR Teleport (current assumption; can be relaxed later). If teleport is chosen, firing is locked out for that round.
- Additional adjustments (aim angle / power) are client-local until firing.
- AI: picks its action as soon as basic target solution available (can include a small randomized think delay to stagger launch times).
 - Early round end: permitted once every living player has taken their single action AND all projectiles have resolved (provided this is before the configured round time expires).
 - Action cooldown: no resets; once a player fires or teleports their action slot is consumed for the round.
 - Initial AI behavior (v1): always fire exactly once per round; never teleport; never skip/pass. A randomized 0.5–2.0s think delay staggers launches. This keeps implementation minimal and predictable.

## Firing Flow (Human or AI)
1. Validate player is alive and has not already taken a primary action this round.
2. If first action of round triggers? (No effect—round already active.)
3. Spawn projectile immediately (no waiting for others).
4. Record `playerActions[playerKey].fired = true; lastActionAt = now`.
5. No automatic round progression; round persists until timer + no projectiles OR early completion condition.

## Teleport Flow
- Similar to existing teleport mode but without turn ownership checks.
- Constraints:
  - Cannot teleport after firing (if mutual exclusivity enforced).
  - Completing teleport marks the player's action for the round as consumed.
- If teleport spawns visual effects or potential subsequent firing, we enforce rule: teleport ends their round action.
 - Initial AI implementation never selects teleport; only the human may teleport in v1.

## Round Lifecycle
1. Start Round:
   - Increment `currentRound`.
   - Set `roundStartTime = now`.
   - Initialize/clear `playerActions` for all alive players.
   - Update wind once (`updateWindForNewRound` – adapt existing function).
   - Start global interval for countdown (updates UI).
2. In-Round:
   - Players (human + AI) may act any time before `roundStartTime + roundTimeLimit`.
   - Multiple projectiles can be active; `updateProjectiles` already handles array iteration.
   - AI firing is staggered with a randomized think delay (0.5–2.0s) to avoid synchronous bursts and improve readability.
3. End Condition Check (performed each tick or on significant events):
   - If `now >= roundStartTime + roundTimeLimit` AND `projectiles.length === 0` → end round.
   - OR if all alive players have consumed action AND `projectiles.length === 0` → end round early.
   - After end: eliminate dead (already done on impact), check win, else start next round.

## Projectile Management Adjustments
Current `cleanupFinishedProjectile` triggers `scene.progressTurn` once projectiles array becomes empty (turn-based assumption). We must:
- Replace turn progression call with a **round end evaluation** function: `maybeEndRound(scene, reason)`.
- This function decides whether to start a new round per the rules above.
- Camera behavior (updated):
   - Do **not** auto-focus or pan when AI / CPU players fire.
   - Respect the human player's manual camera scroll position at all times unless their own projectile is in flight.
   - When the human player fires, smoothly follow only that projectile (existing follow logic retained / isolated to human projectile instances).
   - After the human projectile resolves (impact / out of bounds / timeout) and if no other human projectile is active, release follow and leave camera where it ended (no forced snap back). If desired later we can optionally pan back to the human turret, but not in this initial implementation.
   - Remove any dependency on `getCurrentPlayer()` for camera targeting; use explicit check: `projectile.firingTurret.team === 'player1'` (or whichever key denotes the local human) before enabling follow.

## Required Refactors
1. `turnManager.js`:
   - Strip sequential turn functions (`advanceToNextPlayer`, `startPlayerTurn`, `stopTurnTimer`) or wrap them with compatibility shims marked deprecated.
   - Introduce `startRound(gameState)`, `maybeEndRound(gameState, scene)`, `allPlayersActed(gameState)`.
2. `turnFlow.js`:
   - Replace `progressTurn` with `progressRoundIfNeeded` semantics.
   - Remove reason codes tied to per-player events (timeout/projectile) and replace with `reason: 'timer' | 'all_actions_resolved'`.
3. `projectileManager.js`:
   - In `cleanupFinishedProjectile`, call `maybeEndRound` instead of `scene.progressTurn`.
4. Input/Fire Trigger Code:
   - Remove active-player gating checks; replace with `canPlayerAct(gameState, playerKey)` checking action state + alive.
5. Teleport Code:
   - Replace checks referencing `hasPlayerFiredThisTurn` and `currentPlayerIndex` with `playerActions[playerKey].fired/teleported`.
6. UI (`updateUI`, panels):
   - Change any “Player X Turn” labels to “Round N” and optionally show per-player action status (Ready / Fired / Teleported / Eliminated).
   - Add global round countdown display (reuse existing remaining time logic but global).
7. Wind Logic:
   - Rename `updateWindForNewTurn` → `updateWindForNewRound` and call once per round.
8. Game Setup:
   - Enforce `numHumanPlayers = 1`; transform any additional selected humans into AI or restrict config UI.

## Utility Functions (New)
```js
function canPlayerAct(gameState, playerKey) { /* alive && !playerActions[playerKey].fired && !playerActions[playerKey].teleported */ }
function recordPlayerFire(gameState, playerKey) { /* update playerActions */ }
function recordPlayerTeleport(gameState, playerKey) { /* update playerActions */ }
function allPlayersActed(gameState) { /* iterate alive players */ }
function roundTimeExpired(gameState) { return now >= roundStartTime + roundTimeLimit; }
```



## Migration Plan (Incremental Steps)
1. Introduce new round state alongside old turn fields temporarily (internal only) to facilitate stepwise removal.
2. Implement `startRound` + global round timer; route new code paths for firing & teleport through `playerActions`.
3. Add `maybeEndRound` and switch `projectileManager.cleanupFinishedProjectile` to call it.
4. Update UI to remove "active player" emphasis; show per-player action status and global round timer.
5. Remove sequential-only functions (`advanceToNextPlayer`, `startPlayerTurn`, `stopTurnTimer`, `progressTurn`) and associated state.
6. Rename / repurpose config: `turnTimeLimit` -> `roundTimeLimit` (keep backward-compatible key read).
7. Enforce single human player in setup UI; convert extras to AI automatically or disallow selection.

## Risks & Mitigations
| Risk | Impact | Mitigation |
|------|--------|------------|
| Multiple simultaneous explosions causing heavy terrain recalcs | Performance | Throttle terrain destruction calls or batch modifications per frame |
| Residual references to `currentPlayerIndex` cause bugs | Logic errors | Temporary runtime assertions when in simultaneousMode |
| AI instant firing ends round too quickly | Player experience | Minimum round duration before early end (e.g., 3s) |
| Edge case: last projectile triggers eliminations + immediate win while timer running | Incorrect state | Central `maybeEndRound` also invokes win check right after elimination pass |

## Future Multiplayer Hooks
- Action events naturally become network messages: `{playerId, type:'fire', angle, power, timestamp}`.
- Server could validate timing (within round window) and broadcast order-of-execution (already loosely ordered by timestamp).
- Deterministic round boundaries (timestamp + flush when no in-flight projectiles) map well to authoritative simulation.

## Implementation Complexity Estimate
Medium: refactor of turn core but reuse of projectile & damage systems. Largest churn: removal of current-player gating & UI adjustments.



## Telemetry / Action Timing
Choice: **Option 2 – Console-only logging**.

Purpose: Provide lightweight insight for balancing, AI tuning, and later multiplayer protocol design without adding persistent state or memory overhead.

When logged:
- On round start
- On each player action (fire, teleport)
- On projectile impact (terrain / turret)
- On player elimination
- On round end (with reason)
- On game end (with outcome)

Proposed log formats (single-line, prefixed with `TLM` for easy filtering):
```
TLM ROUND_START r=3 wind=-27 limit=30s alive=3
TLM ACTION player=player2 type=fire t=3.42 angle=47 power=62
TLM IMPACT type=terrain player=player2 t=5.01 x=1234 y=512 aoe=132 damaged=player1:20,player3:10
TLM IMPACT type=turret player=player3 victim=player1 t=8.73 dmg=34 aoe=12 healthRemaining=66
TLM ELIM player=player1 round=3 killers=player3
TLM ROUND_END r=3 reason=all_acted duration=12.4
TLM GAME_END reason=last_player winner=player2 rounds=5
```

Implementation notes:
- Use existing `info()` logger (respects log level) so users can suppress via `debug.logLevel`.
- Timestamp `t` = seconds since `roundStartTime` to 2 decimal places.
- Angles / power pulled from the firing turret state at action time.
- Damage aggregations computed from existing collision handlers; keep formatting concise.
- Avoid JSON to stay human-readable and low-noise; can introduce structured mode later if needed.

No in-memory or persistent storage added in this phase.
