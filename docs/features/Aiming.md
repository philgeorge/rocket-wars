# Aiming

Status: implemented. See the [feature index](../Features.md).

Players set an aim, adjust it as often as they like, then fire as a separate step. Letting go of the mouse or lifting a finger never fires.

## How it works for the player

- The aiming line is there from the start of each round, where it was last left.
- **Drag** from the base or anywhere along the line to move the aim. The end of the line moves as far as the pointer does, so grabbing its tip makes it follow the pointer. Letting go leaves it in place, so running out of space only means dragging again.
- **While dragging,** the angle and power show in large numbers near the top of the screen, as a hand on a touch screen can cover the panel at the bottom.
- **Drag anywhere else** to look around the landscape between adjustments.
- **Click or tap the base** without dragging to go back to the last shot's aim.
- **FIRE**, in the panel at the bottom, locks in the shot. The panel also shows the angle and power, and has a TELEPORT button for the other thing a player can do with their round. While choosing where to teleport, it offers CANCEL instead.
- **Keyboard:** Enter starts aiming, the arrow keys adjust the aim, and Enter again fires. After dragging, the arrow keys fine-tune the aim straight away and Enter fires it. Escape stops aiming, and the arrow keys go back to moving the camera.
- **Out of time:** the aim is fired if the player aimed at all this round. It isn't if they left it alone, pressed Escape since, or were choosing where to teleport.
- The dotted line shows where the last shot really went. It isn't a prediction: judging the wind and distance is the game.

## In the code

- `src/core/aim.js`: turning a dragged-to point into an angle and power, and back.
- `src/aiming.js`: this round's aiming (`scene.aim`), dragging, and drawing the line. The aim itself is on the base, so it carries over between rounds.
- `src/ui/actionPanel.js`: the angle and power, and the FIRE, TELEPORT and CANCEL buttons.
- `src/ui/aimReadout.js`: the large angle and power shown while dragging.
- `fireAim` in `src/roundFlow.js`: locks in the shot.

Drags are measured in screen pixels, so the camera moving doesn't change the aim, and the line is the same size on screen however far out the camera is (see [Zoom to fit](Zoom.md)). Only the finger that started a drag can move it.
