# Separate UI scene

Status: next up, not started. See the [feature index](../Features.md).

## Why

The panels (round and wind, player health, banners, instructions, results) are drawn by the game scene with `setScrollFactor(0)`. That stops them scrolling with the camera, but Phaser still zooms them with it. When the resolution playback zooms the camera out mid-flight, `setZoom` in `src/resolutionPlayback.js` scales and moves every fixed object the other way to keep the panels the same size. It works, but it's a workaround: any new camera effect (zoom, shake, rotation) needs the same care, and anything with a scroll factor of 0 that isn't a panel gets counter-scaled too.

Phaser's usual way to keep a HUD out of the world is a second scene that runs on top of the game scene. It has its own camera, so it never scrolls, zooms or shakes with the game, and Phaser draws it above the game and gives it input first.

## What changes

- Add a `UiScene`, listed after the game scene in the game config (or brought to the top), and launched by the game scene once the game starts. It creates and owns the environment panel, player stats panel, banners, aiming instructions, base selection panel and results panel.
- The game scene keeps the world: terrain, turrets, projectiles, explosions, damage numbers, the teleport marker and the aim tooltip (which follows its turret).
- The two scenes talk through events rather than reaching into each other. For example:
  - The game scene emits `ui:update` with what the panels need (game state, shown health, the time) instead of calling `updateGameUI(scene, ...)`. It emits `ui:banner` with the summary text and position.
  - The UI scene emits `ui:teleport` when the teleport button is pressed, and `ui:dismissed` when an instruction panel is closed, instead of calling scene methods.
  - Whether the human can act (`canHumanAct`) is worked out in the game scene and sent with the update, so the UI scene doesn't need the game scene's state.
- The resize handler in `main.js` repositions panels through the UI scene, which resizes its own camera.
- Remove the counter-scaling in `setZoom`, leaving just `camera.setZoom`.

## Things to watch

- Input: the UI scene gets pointer input first. Make sure a click on a panel doesn't also start aiming in the game scene, and that clicks elsewhere pass through (Phaser only stops them if the UI scene's objects are interactive and `topOnly` is set).
- Keyboard: the instruction and results panels listen for keys to dismiss them. Keyboard events go to every running scene, so check that Enter on a panel doesn't also start aiming.
- Restarting a game should stop and relaunch the UI scene too.
- `src/ui/` already takes `scene` as an argument everywhere, so most panel code should move across with the UI scene passed in its place.

## Why not now

It's a moderate refactor of the UI wiring, and the counter-scaling works for the one effect that needs it. It's worth doing when the UI next needs rework, when a second camera effect comes along, or as part of the move to a server, where a cleaner split between game state and display helps anyway.

A smaller alternative is a second camera in the game scene that draws only the panels, with the main camera ignoring them. That avoids the event wiring, but every world object would need to go into a Layer that the UI camera ignores, so it touches nearly as many places for less of the benefit.
