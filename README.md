# Rocket Wars

A browser-based artillery game where players fire rockets at each other's bases. Built with Phaser.js.

## Features

- **You against the CPU**: one human player against multiple CPU opponents, with five difficulty levels
- **Plan-then-resolve rounds**: everyone locks in a shot or teleport at the same time, then the round plays out
- **Physics-based projectiles**: Realistic trajectory with wind effects
- **Dynamic landscape**: Destructible terrain
- **Bonus items**: Fly a shot through a drifting balloon to win health, points, a heavy or cluster shot, two shots in one round, a free teleport, a drain on every opponent or a teleport for the leader
- **Mobile-friendly**: Touch controls and responsive camera
- **Camera following**: Automatic projectile tracking for better gameplay on small screens

## Vision

- **Who it's for**: fans of retro games, and anyone with a few minutes to fill. A game should be easy to pick up and shouldn't go on forever.
- **Where it runs**: laptops, tablets and phones, in all modern browsers.
- **What makes it interesting**: finding your range on new ground each game, with wind that changes every round.
- **Look**: simple 2D graphics that recall 1980s games, drawn at full resolution and seen from the side. A small palette, with the landscape clearly different from bases, shots and balloons.
- **Sound**: most people are expected to play with it off, so it is optional and nothing should depend on it.
- **Cost**: free to play, made for fun and to share with friends. If it became popular, players might pay for custom base graphics or funny-looking weapons, but never for more power. Preferably no ads, ever.

See the [feature index](./docs/Features.md) for what is built, what is next and future ideas, with links to the detailed rules.

## Getting Started

### Playing the Game

1. **Local Development**: Run `npm run serve` and open http://127.0.0.1:8123/ (any static server works; this one turns caching off so edits always load). In VS Code, the "Play in Chrome (debug)" launch configuration starts the server and opens the game with breakpoints.
2. **Live Version**: Visit the [GitHub Pages deployment](https://philgeorge.github.io/rocket-wars/)

### Game Controls

The **How to Play** button on the first page explains the rules, the bonuses and the controls.

- **Desktop**: 
  - Drag from your base or its aiming line to aim, then press FIRE
  - Drag anywhere else to move camera
  - Arrow keys or WASD for camera movement
- **Mobile**: 
  - Drag from your base or its aiming line to aim, then tap FIRE
  - Single finger drag anywhere else for camera
  - Rotate a phone sideways to see more of the landscape

## Development

### Key Files / Folders

- [`index.html`](./index.html) – Entry point served by GitHub Pages / local server
- [`AGENTS.md`](./AGENTS.md) – Instructions for AI coding agents (Copilot and Claude Code read it automatically)
- [`src/`](./src) – All game source (scenes, systems, UI, input, physics)
- [`src/core/`](./src/core) – Game rules with no Phaser or browser code (projectile flight, damage, terrain, landscape, game state), so they can be unit tested and later run on a server. ESLint stops anything in here importing from outside it.
- [`tests/`](./tests) – Unit tests for `src/core`
- [`docs/`](./docs) – General documentation (design, refactors, syntax notes)
- [`docs/Features.md`](./docs/Features.md) – Index of every feature and its status
- [`docs/features/`](./docs/features) – Feature design & implementation notes
- [`update-version.js`](./update-version.js) – Cache-busting utility for deployments

### Deployment & Cache-Busting

GitHub Pages publishes the game from the root of the `main` branch, so **every push to `main` deploys**. A `.nojekyll` file tells Pages to serve the files as they are, without running Jekyll. To handle browser caching:

#### Updating Version Numbers

Before pushing changes to the game, update the cache-busting version numbers:

```bash
npm run update-version
```

This automatically updates `index.html`:
- `src/style.css?v=TIMESTAMP` and `src/main.js?v=TIMESTAMP`
- An import map giving every other module an address ending in a hash of its contents, so browsers download a module again exactly when it has changed

It also stamps `GAME_VERSION` in `src/constants.js`. The version is the date and time in Sydney and Melbourne, wherever the command runs. `npm run check` fails if a module is missing from the import map.

#### Deployment Workflow

1. Make changes on the `main` branch and run `npm run check`
2. Update version numbers with `npm run update-version`
3. Commit and push:
   ```bash
   git add .
   git commit -m "Add new features + version bump"
   git push origin main
   ```

The live site updates within a few minutes, once the "pages build and deployment" run on GitHub has finished.

### Testing and debugging in the browser

These go on the end of the game's address, so they work on a phone too, and on the live version:

- `?test`: test mode. While planning, a row of buttons gives you any bonus straight away, and pauses the planning clock.
- `?test` also adds a **Watch Last Game** button to the setup page, once you have played a round. It replays any round of the latest game, even one played without `?test`, then the results if the game was finished, and **COPY** copies a round as text to investigate.
- `?test` also adds a **Sound Test** button to the setup page, which plays each of the game's sounds.
- `?logLevel=info`: log more to the console (`error`, `warning`, `info` or `trace`). Use `?test&logLevel=info` for both.

To leave one on in your own browser, set it in local storage instead, such as `localStorage.setItem('debug.logLevel', 'info')` or `localStorage.setItem('debug.test', 'true')`.

### Technical Notes

- **ES6 Modules**: Uses modern JavaScript module system
- **Phaser 4**: Game engine loaded via CDN
- **No build step**: the browser loads the `src/` modules directly; Node is only used for the checks below
- **JSDoc**: Type annotations for better development experience
- **Pure Functions**: Preferred over classes where possible
- **Single Responsibility**: Each file handles one main game system

Checks (Node 24 LTS recommended, see `.nvmrc`; Node 20.19 or later required):

- Linting: `npm run lint` (ESLint 10, flat config in `eslint.config.cjs`)
- Type checking: `npm run typecheck` (TypeScript 7 checking the JSDoc types against `jsconfig.json`)
- Unit tests: `npm test` (Node's built-in test runner, no extra dependencies)
- All three at once: `npm run check`

## License

GPL-3.0 - See `LICENSE` file for details.
