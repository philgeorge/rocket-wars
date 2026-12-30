# Zoom to fit

Status: planned. See the [feature index](../Features.md).

The camera zooms out by itself so that the full height of the world always fits on the screen. It is worked out again whenever the screen changes size or is rotated. There are no zoom controls.

## Why

- A friend playing on an unfolded folding iPhone tried to pinch to zoom out before anything else.
- On a Pixel 10 held sideways, the view is nicely wide but less than half the world's height fits, so it is hard to see over mountains or judge a shot. Dragging up and down helps, but isn't ideal.

The world is always 800 pixels tall, so the zoom is the screen's height divided by 800, and never more than 1x. For a world 3,480 pixels wide (four players):

| Screen | Typical size | Width seen today | Zoom | Width seen when it fits |
|---|---|---|---|---|
| Phone upright | 412 x 780 | 12% | 0.98x | 12% |
| Phone sideways | 915 x 340 | 26% | 0.43x | 62% |
| Tablet sideways | 1180 x 750 | 34% | 0.94x | 36% |
| Laptop | 1440 x 800 or taller | 41% | 1x | 41% |

So this mostly changes phones held sideways. An upright phone already shows nearly the full height, and rotating it is the way to see more.

## How it works for the player

- **Every phase fits the height:** choosing a base, planning, teleporting and the opening sweep.
- **Rotating or resizing** changes the zoom straight away and keeps the middle of the view where it was. An aim being dragged is let go, staying as it is.
- **Looking around is only sideways,** as there is nothing more to see above or below.
- **The panels don't change size,** as they are in their own scene.
- **High shots still leave the top of the screen.** At 45 degrees they do from about 70% power, and at 60 degrees from about 55%. That is the same on a laptop today.

### Rotate tip

On touch screens, a short tip shows while choosing a base, before the planning clock matters: "Rotate to see more" when held upright, and "Rotate to zoom in" when held sideways. Show it only if rotating would change the width seen by at least half, so it doesn't appear on nearly square screens such as an unfolded phone. It goes away once the player rotates or places their base.

## Panels at the sides

Tried in a browser at 915 x 340: the bases and flat ground end up about 50 pixels from the bottom of the screen, which is **behind the action panel**. A base in the middle of the screen, where each round starts, would be hidden.

So on short, wide screens (wider than tall, and less than about 500 pixels tall) the panels go down the sides and leave the middle clear:

| Side | Panels |
|---|---|
| Left | Round, wind and timer, with the sound button below, as now. In test mode, the bonus buttons go below that |
| Right | Players at the top, as now, and the action panel at the bottom, under a thumb |

- **The action panel becomes two rows:** angle and power above, TELEPORT and FIRE below. That is about 190 x 110 pixels, instead of 316 x 70. It fits under the player panel even with six players (which ends 155 pixels down) on screens at least 300 pixels tall. The buttons stay the same size.
- **The test mode panel becomes a grid.** Its eight bonuses and pause button make three rows of three, about 122 pixels square instead of one row 356 wide. Below the sound button it ends about 285 pixels down, so it fits, and is narrower than the round panel above it. The buttons stay the same size.
- **The panels still sit over the landscape,** rather than the landscape being squeezed between them, which would lose about a third of the width that zooming out gains.
- **Nothing is stuck behind the action panel:** let the camera scroll past the right end of the world by the panel's width, so a base there can be brought into the clear. The start of a round does this by itself.
- **Everything else in the middle** (banners, the large angle and power, base selection, the results) keeps its place, but check that each fits between the sides.
- **Other screens keep today's layout.** Rotating switches between the two.

Panels are already placed again on every resize by `keepPlaced` in `src/ui/uiScene.js`. The action panel and `src/ui/testPanel.js` also need to rearrange what is inside them.

## Aiming

The aiming line stays the same size on screen at every zoom, so the same finger movement always changes the power by the same amount. If it shrank with the world, the same movement on a sideways phone would change the power more than twice as much.

In `src/aiming.js`, divide these by the camera's zoom to turn screen distances into world distances:

- the reach of the line, apart from the gun barrel, which belongs to the base and scales with it
- how far a drag has moved, before adding it to the end of the line
- `GRAB_DISTANCE`, and the thickness of the line

`DRAG_THRESHOLD` already compares screen pixels. The line is redrawn only when something changes, so zoom has to be part of that check. Nothing in the rules in `src/core` changes.

## Camera and drawing

- **One place for the zoom:** a function that gives the fitted zoom for a screen height, without Phaser so it can be tested. Use it where the zoom is set to 1 now: the end of the opening sweep, the end of the playback, and setting up a replay.
- **Resizing:** `handleResize` in `src/main.js` sets the zoom as well as the camera's size.
- **Replay camera:** it goes between 1x and `REPLAY_ZOOM` (0.6x) now. Start and end each flight at the fitted zoom, and go out to 0.6x or the fitted zoom, whichever is further out. On a sideways phone it then stays at the fitted zoom, apart from moving in for balloons and hits. The opening sweep uses the same limit.
- **Panning:** divide drag, momentum, wheel and keyboard scrolling by the zoom, so the ground stays under the finger.
- **Tapping to place a base or teleport:** measure the distances that tell a tap from a drag on screen.
- **Small details:** the dots of the last shot's path and the names in the opening sweep need to stay readable at 0.43x.
- **Taller screens:** draw the ground deeper than the world, in `src/landscape.js`, so there is no empty space below it on screens over 800 pixels tall, or when the replay zooms out. This is only drawing: what shots hit doesn't change.

## Steps

1. **Fitted zoom:** the zoom, resizing and rotating, panning, and the deeper ground.
2. **Aiming and the panels at the sides,** which make it playable on a sideways phone.
3. **Replay and opening sweep.**
4. **Rotate tip.**
5. **Instructions:** update [Aiming](Aiming.md) and the feature index, and remove the two-finger pan from the README, as Phaser tracks one touch by default and it has never worked on touch screens.

## Testing

- **Unit tests:** the fitted zoom, and when to show the rotate tip.
- **In a browser:** the sizes in the table and an unfolded phone, rotating while planning, while dragging the aim and during a replay. Check that the tip of the line follows the finger, and that the player's base is never behind the action panel, with two players and with six, and with test mode on and off.
- **On a real phone:** whether bases and balloons are big enough to see and tap at 0.43x, and whether the replay still feels exciting without moving in and out.

## Deferred: zoom controls

Pinch, trackpad and the `-`, `=` and `+` keys were planned first. Fitting the height solves the main problem without anybody having to find a control, so they wait until players ask for them. If they are built:

- **Pinch** needs `input.activePointers` set to 2, and has to cancel an aim picked up by its first finger, as rounds start centred on the player's base.
- **Keys** should be plain `-`, `=` and `+`, including on the number pad, so check the character typed (`event.key`). Leave Ctrl - and Ctrl = to the browser, as people with low vision use them to enlarge text.
