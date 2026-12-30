# Zoom to fit

Status: implemented. See the [feature index](../Features.md).

The camera zooms out by itself so that the full height of the world always fits on the screen. It is worked out again whenever the screen changes size or is rotated. There are no zoom controls.

## Why

- A friend playing on an unfolded folding iPhone tried to pinch to zoom out before anything else.
- On a Pixel 10 held sideways, the view is nicely wide but less than half the world's height fits, so it is hard to see over mountains or judge a shot. Dragging up and down helps, but isn't ideal.

The world is always 800 pixels tall, so the zoom is the screen's height divided by 800, and never more than 1x. For a world 3,480 pixels wide (four players):

| Screen | Typical size | Width seen at 1x | Zoom | Width seen when it fits |
|---|---|---|---|---|
| Phone upright | 412 x 780 | 12% | 0.98x | 12% |
| Phone sideways | 915 x 340 | 26% | 0.43x | 62% |
| Tablet sideways | 1180 x 750 | 34% | 0.94x | 36% |
| Laptop | 1440 x 800 or taller | 41% | 1x | 41% |

So this mostly changes phones held sideways. An upright phone already shows nearly the full height, and rotating it is the way to see more.

## How it works for the player

- **Every phase fits the height:** choosing a base, planning, teleporting and the opening sweep.
- **Rotating or resizing** changes the zoom straight away and keeps the player's base in view if it was, or otherwise the middle. An aim being dragged is let go, staying as it is.
- **Looking around is only sideways,** as there is nothing more to see above or below.
- **The panels don't change size,** as they are in their own scene.
- **High shots still leave the top of the screen.** At 45 degrees they do from about 70% power, and at 60 degrees from about 55%. That is the same on a laptop today.

### Rotate tip

On touch screens, the base selection panel has a short tip at the start of the game: "Rotate to see more" when held upright, and "Rotate to zoom in" when held sideways. It shows only if rotating would change the width seen to at least double or half, so it appears on phones but not on tablets or an unfolded phone. It goes away once the player rotates or places their base.

## Panels at the sides

On a 915 x 340 screen, the bases and flat ground end up about 50 pixels from the bottom of the screen, which would be **behind the action panel** in its usual place.

So on short, wide screens (wider than tall, and less than about 500 pixels tall) the panels go down the sides and leave the middle clear:

| Side | Panels |
|---|---|
| Left | Round, wind and timer, with the sound button below, as now. In test mode, the bonus buttons go below that |
| Right | Players at the top, as now, and the action panel at the bottom, under a thumb |

- **The action panel becomes two rows:** angle and power above, TELEPORT and FIRE below. That is about 190 x 110 pixels, instead of 316 x 70. It fits under the player panel even with six players (which ends 155 pixels down) on screens at least 300 pixels tall. The buttons stay the same size.
- **The test mode panel becomes a grid.** Its eight bonuses and pause button make three rows of three, about 122 pixels square instead of one row 356 wide. Below the sound button it ends about 285 pixels down, so it fits, and is narrower than the round panel above it. The buttons stay the same size.
- **The panels still sit over the landscape,** rather than the landscape being squeezed between them, which would lose about a third of the width that zooming out gains.
- **Nothing is stuck behind the panels:** the camera can scroll past each end of the world by the width of the panels on that side, so a base there can be brought into the clear. The start of a round does this by itself.
- **Everything else in the middle** (banners, the large angle and power, base selection, the results) keeps its place. The "Tap to skip" hint goes in the bottom right corner too.
- **Other screens keep today's layout.** Rotating switches between the two.

Panels are already placed again on every resize by `keepPlaced` in `src/ui/uiScene.js`. The action panel and `src/ui/testPanel.js` also rearrange what is inside them.

## Phone cameras and rounded corners

The landscape is drawn right to the edges of the screen, including behind a phone's camera. Only the panels keep clear of it.

- The browser gives the size of the edges to avoid as `env(safe-area-inset-...)` in CSS, which works on Android and iPhones. `src/safeArea.js` reads them.
- The UI scene's camera covers only the rest of the screen, so every panel is placed within it without knowing about the edges.
- The game can scroll past each end of the world by the width of the edge as well, so a base is never stuck behind the camera.

## Aiming

The aiming line stays the same size on screen at every zoom, so the same finger movement always changes the power by the same amount. If it shrank with the world, the same movement on a sideways phone would change the power more than twice as much.

`src/aiming.js` works out the drag in screen pixels, and divides by the camera's zoom only to draw. The same on screen at any zoom are:

- the reach of the line, apart from the gun barrel, which belongs to the base and scales with it
- how far a drag moves the end of the line
- how close a press has to be to pick it up, and the thickness of the line

Nothing in the rules in `src/core` changes.

## Camera and drawing

- **One place for the zoom:** `fittedZoom` gives the zoom for a screen height, without Phaser so it can be tested. It is in `src/view.js`, with the other zooms, where the panels go and the rotate tip. `fitCamera` and `resetZoom` in `src/camera.js` apply it.
- **Replay camera:** each flight starts and ends at the fitted zoom, and goes out to 0.6x or the fitted zoom, whichever is further out. On a sideways phone it stays at the fitted zoom, following shots sideways.
- **Big moments:** the camera still moves in for balloons won, and for hits by or on the player, but no closer than 1.65 times the fitted zoom. That is about 0.7x on a sideways phone, where 1x would lose sight of the ground.
- **Opening sweep:** it moves at a fixed speed, 450 world pixels a second, and only as far as it takes to show the whole landscape. That is about 3 seconds on a sideways phone with four players, and 6 on an upright one. It lasts at least 1.5 seconds, so there is time to take in a landscape that nearly fits.
- **Panning:** drag, momentum, wheel and keyboard scrolling are divided by the zoom, so the ground stays under the finger.
- **Tapping to place a base or teleport:** the distances that tell a tap from a drag are measured on screen.
- **Small details:** the dots of the last shot's path and the names in the opening sweep are sized to stay readable at 0.43x.
- **Taller screens:** `src/landscape.js` draws the ground deeper than the world, so there is no empty space below it on screens over 800 pixels tall, or when the replay zooms out. This is only drawing: what shots hit doesn't change.

## To judge on a real phone

- Whether bases and balloons are big enough to see and tap at 0.43x.
- Whether the replay still feels exciting without moving in and out on every shot. If not, try a gentle move in as each one lands.

## Decided against: zoom controls

Pinch, trackpad and keyboard zooming were planned first, then dropped. Fitting the height solves the main problem without anybody having to find a control, and rotating a phone already switches between a close view and a wide one. That wide view also does the job of a mini-map.
