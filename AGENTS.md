# Rocket Wars: guide for AI agents

Browser artillery game for one human player against multiple CPU players, in plan-then-resolve rounds, built with Phaser 4 in plain JavaScript ES modules with JSDoc types. There is no build step: `index.html` loads `src/main.js` directly, and Phaser comes from a CDN (the npm package is only for type definitions). See [README.md](README.md) for an overview.

## Commands

- `npm run serve`: play locally at http://127.0.0.1:8123/ (static server with caching off)
- `npm run check`: lint, type check and unit tests. Run it before saying a change is done.
- `npm test`, `npm run lint`, `npm run lint:fix`, `npm run typecheck`: the individual checks
- `npm run update-version`: cache-busting stamps and the content-hashed import map in `index.html`, needed before pushing changes to the game, and after adding or removing a module (`npm run check` fails until you do)

Node 24 is installed with fnm. If `node` or `npm` isn't found in a non-interactive shell, run `source ~/.zshrc` first.

## Code layout and rules

- `src/core/`: game rules (projectile flight, damage, terrain, landscape, game state, seeded random) with **no Phaser, DOM or browser globals**, so they can run in Node for tests and, later, on a server. Only import from within `src/core`; ESLint enforces this. New rules and logic belong here, with tests.
- `tests/core/`: unit tests using Node's built-in runner (`node:test`, `node:assert/strict`). No test framework dependency.
- The rest of `src/`: Phaser scene, drawing, input, UI and turn flow. Calls `src/core` for the rules. Follow Phaser conventions here: the camera for scrolling the world, world coordinates (`pointer.worldX`) for game logic, Phaser input events rather than DOM listeners, Phaser's clock and tweens.
- Make gameplay frame-rate independent: scale per-frame changes with `src/frameTime.js` rather than assuming 60fps.
- Log through `src/logger.js` (`trace`, `info`, `warn`, `error`), not `console`.
- Type the game scene as `Scene` and the UI scene as `UiScene`, both defined in `types.d.ts`. When you add a field to either, add it there too.
- Say **base** for a player's base, in code and on screen. A **slot** is a position on the ground, whether or not a base is in it. Don't use "base" for anything else, such as a starting value or a shared parent: `createPanel`, not `createBasePanel`. Older design documents call a base a turret.
- Style: 4-space indentation, JSDoc types on exported functions, plain functions rather than classes where practical. Reuse or extend existing helpers rather than duplicating them: search first.

## Gotchas

- Modules are cache-busted by the import map in `index.html`, so keep imports as plain relative paths (no `?v=` in import lines) and let `npm run update-version` maintain the map.
- Base selection destroys its keyboard `Key` objects when it finishes, and Phaser shares those objects, so listen for presses with `scene.input.keyboard.on('keydown')` rather than `key.on('down')`.
- `?test` on the address turns on test mode (`src/testMode.js`), which gives you any bonus and pauses the planning clock. Read new debug settings with `loadDebugSetting` in `src/debugSettings.js`, which takes them from the address or localStorage.
- Every game saves its rounds in localStorage as `lastGame` (`src/roundHistory.js`). To investigate one the user has copied, use `restoreRound` in `src/core/roundRecord.js`, then `resolveRound`, which also works in Node. `hasSameOutcome` shows whether it still plays the same. With `logLevel=info`, `TLM CAMERA` lines show what the replay camera followed and why.

## Working agreements

- Commit or push only when asked. GitHub Pages publishes the root of `main`, so **pushing `main` deploys the live game**: run `npm run update-version` and commit before pushing changes to the game. Keep `.nojekyll` (Jekyll fails on `{{ }}` in the docs).
- Check gameplay changes in a browser where you can, not just with the unit tests.

## Direction

- Rounds are plan-then-resolve: everyone locks in an action at the same time, then the actions play out in order. The rules are in `src/core/rounds.js`; the scene side is `src/roundFlow.js` (planning) and `src/resolutionPlayback.js` (playback, with its timing and camera choices in `src/replayPlan.js`, which has no Phaser so it can be tested). See [docs/features/SinglePlayerVsCpu.md](docs/features/SinglePlayerVsCpu.md).
- The ground is one list of heights in `src/core/terrain.js`, used by collisions, craters, bases and drawing alike (`src/landscape.js` draws it). Don't add smoothing or offsets when drawing, or what players see stops matching what shots hit. See [docs/features/SmoothLandscape.md](docs/features/SmoothLandscape.md).
- Projectiles fly with `src/core/trajectory.js`, in fixed steps, so a shot lands in the same place at any frame rate and can be simulated in advance (CPU aiming, resolution playback, a future server). Arcade physics is only used for the world bounds. Don't move flight back into Phaser, and treat changes to the flight constants as gameplay changes.
- Long term the game needs a server, so GitHub Pages hosting is temporary.
- The panels are in their own Phaser scene, `scene.ui`, so the camera doesn't affect them. Create anything fixed to the screen there rather than with `setScrollFactor(0)`, and have panels call back to the game through functions they are given. See [docs/features/UiScene.md](docs/features/UiScene.md).
- [docs/Features.md](docs/Features.md) lists every feature and its status. Update it when a feature is added or its status changes, and give a feature its own document in `docs/features/` only when it needs a detailed plan.
- The overall vision is in [README.md](README.md#vision): read it before proposing features or changing the look. Keep each fact in one place, and link to it from the others.
