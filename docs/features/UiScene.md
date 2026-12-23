# Separate UI scene

Status: implemented. See the [feature index](../Features.md).

The panels (round and wind, player health, banners, instructions, base selection, results) are drawn in their own Phaser scene, which runs on top of the game scene. It has its own camera, so the panels never scroll, zoom or shake with the game, and Phaser draws it above the game and gives it input first.

## Why

The panels used to be in the game scene with `setScrollFactor(0)`. That stopped them scrolling with the camera, but Phaser still zoomed them with it, so the playback had to scale and move every panel the other way on each frame. Any new camera effect would have needed the same care.

## How it works

- `src/ui/uiScene.js` defines the scene. The game scene starts it before base selection and keeps it as `scene.ui`.
- **Game to UI:** the game scene calls the functions in `src/ui/` with `scene.ui`, such as `showBanner(scene.ui, ...)`. `updateGameUI(scene, ...)` is the one place that takes the game scene, works out what the panels need, and passes it on.
- **UI to game:** panels never reach into the game scene. They call a function they were given when created, such as the teleport button's `onTeleport`. The original plan used named events both ways, but plain function calls are easier to follow and can be type checked.
- **Placing panels:** `keepPlaced(ui, panel, position)` puts a panel in its place and does so again whenever the window changes size.
- **Aim tooltip:** it belongs to the world while aiming, at the tip of the aiming line. Once the shot is locked in it moves to the UI scene, so it stays put while the camera follows the shots.
- Turrets, projectiles, damage numbers and the teleport marker stay in the game scene.

## Input

- **Overlap:** Phaser normally hides the pointer from the game scene while it's over a button in the UI scene. That would freeze a map drag or an aim that crossed the teleport button, so it's turned off with `setGlobalTopOnly(false)`.
- **Handled clicks:** a button press, or a click that dismisses a panel, calls `input.stopPropagation()` so it doesn't also do something in the game.
- **Keyboard:** key presses go to both scenes. The game only counts them while planning, so the Enter that dismisses the instructions doesn't also start aiming.
