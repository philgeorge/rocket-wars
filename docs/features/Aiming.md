# Aiming

Status: implemented. See the [feature index](../Features.md).

Players set an aim, adjust it as often as they like, then fire as a separate step. Letting go of the mouse or lifting a finger never fires.

## How it works for the player

- The aiming line is there from the start of each round, where it was last left.
- **Drag** from the turret or anywhere along the line to move the aim. The end of the line moves as far as the pointer does, so grabbing its tip makes it follow the pointer. Letting go leaves it in place, so running out of space only means dragging again.
- **Drag anywhere else** to look around the landscape between adjustments.
- **Click or tap the turret** without dragging to go back to the last shot's aim.
- **FIRE**, in the panel at the bottom, locks in the shot. The panel also shows the angle and power.
- **Keyboard:** Enter starts aiming with the arrow keys, and Enter again fires. Enter also fires an aim set by dragging. Escape stops aiming, and the arrow keys go back to moving the camera.
- **Out of time:** the aim is fired if the player aimed at all this round. It isn't if they left it alone, pressed Escape since, or were choosing where to teleport.
- The dotted line shows where the last shot really went. It isn't a prediction: judging the wind and distance is the game.

## In the code

- `src/core/aim.js`: turning a dragged-to point into an angle and power, and back.
- `src/aiming.js`: this round's aiming (`scene.aim`), dragging, and drawing the line. The aim itself is on the turret, so it carries over between rounds.
- `src/ui/aimPanel.js`: the angle, power and FIRE button.
- `fireAim` in `src/roundFlow.js`: locks in the shot.

Drags are measured in screen pixels, so the camera moving doesn't change the aim. Only the finger that started a drag can move it.
