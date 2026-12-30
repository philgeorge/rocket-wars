# Zoom

Status: planned. See the [feature index](../Features.md).

Players can zoom out to see more of the landscape while they plan, by pinching on a touch screen or with the keyboard or trackpad on a computer. Aiming feels the same at every zoom level.

## Why

A friend playing on an unfolded folding iPhone tried to pinch to zoom out before anything else. They got used to the normal view and enjoyed several games, so this is worthwhile rather than urgent.

- The world is about 2,800 to 4,200 pixels wide, depending on the number of players, so even a tablet-sized screen shows only part of it.
- The opening sweep and the replay camera already zoom out to 0.6x, so the landscape and bases are already seen at that size.
- It may remove much of the need for the mini-map on the Future list.

Seeing the shooter and target together makes distance easier to judge. That seems acceptable, as players can already pan to see everything.

## How it works for the player

- **Range:** from 1x, today's view, out to 0.6x, which shows about 1.7 times as much in each direction. There is no zooming in past 1x unless players on small phones ask for it.
- **When:** while choosing a base, aiming or choosing where to teleport. The opening sweep and replay keep control of their own camera.
- **It stays where it is put:** each planning phase goes back to the zoom the player last chose. A new game starts at 1x.
- **The panels don't change size,** as they are in their own scene.

| Device | Control |
|---|---|
| Touch screen | Pinch. Moving both fingers together pans. |
| Keyboard | `-` zooms out, and `=` or `+` zooms in, a step at a time. The number pad's `-` and `+` work too. No Ctrl or Cmd. |
| Trackpad | Pinch. |
| Mouse | Ctrl + wheel, which browsers report in the same way as a trackpad pinch. The wheel alone still pans. |

Touch and trackpad zoom keep the point under the fingers or pointer still. Keyboard zoom keeps the centre of the view still.

### Why not Ctrl - and Ctrl =

A page can normally intercept these (Cmd on a Mac) by calling `preventDefault()` on the key press. The game should leave them alone:

- They are how people with low vision enlarge text. The panels don't follow the game's zoom, so taking these keys over would remove an easy way to make them bigger.
- They already do something useful. Browser zoom gives the game a larger or smaller space in CSS pixels, so Ctrl - shows more of the world, but shrinks the panels as well.
- Interception would be incomplete, as the browser's menu would still zoom the page.

Plain `-`, `=` and `+` are the same keys without the modifier, so they are easy to remember, and the game doesn't use them for anything else. Check the character typed (`event.key`) rather than the key code, as the number pad's keys have different codes. That also covers Shift and `=`, and keyboards with `+` somewhere else. The game must ignore them when Ctrl, Cmd or Alt is held.

Trackpad pinch and Ctrl + wheel are different: the game already intercepts them over the canvas, where they pan, so changing them to zoom takes nothing away.

## Aiming

The aiming line stays **the same size on screen** at every zoom level, so the same finger movement always changes the power by the same amount.

| Option | Effect at 0.6x |
|---|---|
| **Constant on screen (chosen)** | Drags feel the same. The line looks longer beside the smaller bases, but it has never been a prediction of the shot. |
| Scales with the world | The line shrinks to 60%, so the same finger movement changes the power about 1.7 times as much, and aiming gets fiddlier. |
| No change to the code | The line shrinks but drags are still measured in screen pixels, so its tip lags behind the finger. The area that can be grabbed shrinks too. |

In `src/aiming.js`, distances that should be constant on screen are divided by the camera's zoom to turn them into world distances:

- the reach of the line, apart from the gun barrel, which belongs to the base and scales with it
- how far a drag has moved, before adding it to the end of the line
- `GRAB_DISTANCE`, and the thickness of the line

`DRAG_THRESHOLD` already compares screen pixels, so it stays as it is. The line is redrawn only when something changes, so zoom has to be part of that check. Angle, power, shot physics and everything else in `src/core` stay the same.

## Touch gestures

- **Tracking two fingers:** Phaser tracks one touch by default and the game doesn't change that, so a second finger is ignored today. Set `input.activePointers` to 2 in `src/main.js`.
- **Replacing the two-finger pan:** the code in `src/input/mouseInput.js` can't run on touch screens today. It also measures either finger's movement from where the second one landed, so the view would jump between them. Work from both fingers instead: the change in distance between them sets the zoom, and their midpoint sets the pan.
- **Pinching over the base:** each round starts centred on the player's base, so the first finger of a pinch can easily pick up the aim. If a second finger lands within about 150 ms, or before the drag has moved, cancel the drag, put the aim back as it was, including whether it had been set this round, and pinch instead. After that, other fingers are still ignored while aiming.
- **Ending a pinch:** lifting one finger must not make the view jump, start momentum, or count as a tap that places a base or teleports.

## Camera

- **Panning:** divide drag, momentum, wheel and keyboard scrolling by the zoom, so the ground stays under the finger and scrolling looks equally fast at any zoom.
- **Keeping within the world:** keep the scroll position within the camera's limits for the current zoom, so there is no dead stretch when dragging back from an edge.
- **Below the ground:** the world is 800 pixels tall, so at 0.6x any screen taller than 480 pixels shows empty space under it. Draw the ground deeper than the world, in `src/landscape.js`. This is only drawing: the terrain and what shots hit don't change.
- **Replay and opening sweep:** both finish by setting the zoom to 1. Keep the player's zoom separately, and return to it smoothly as planning starts. The replay should start from the player's zoom without a jump.
- **Tapping to place a base or teleport:** these use world coordinates, which already allow for zoom, but the distances that tell a tap from a drag should be measured on screen.

## Steps

1. **Zoom and camera:** the player's zoom, its limits, panning at any zoom, the deeper ground, and returning to it after the replay. Add the `-`, `=` and `+` keys, which make this easy to try.
2. **Aiming:** the constant-size line, drags and grab distance.
3. **Trackpad and mouse wheel.** Safari on a Mac reports trackpad pinches with its own gesture events, so it may need separate handling.
4. **Pinch,** including pinching over the base.
5. **Instructions:** add zoom to the Controls page of [How to Play](HowToPlay.md), and update [Aiming](Aiming.md) and the feature index.

## Testing

- **Unit tests:** put the zoom sums (limits, and keeping a point still) in a module without Phaser so they can be tested in Node.
- **In a browser:** at 1x and 0.6x, check that the tip of the line follows the pointer and that the same drag gives the same power. Check phone, unfolded phone and desktop sizes, that `-`, `=` and `+` work from the main keys and the number pad, and that Ctrl - and Ctrl = still zoom the page.
- **On real devices:** pinching, especially over the base, on an iPhone and an Android phone, and on the folding iPhone if possible. Simulated touches won't show whether it feels right.

## To decide by playing

- Whether 0.6x is far enough on a large screen, or too small to tap accurately on a small phone.
- Whether seeing more makes the game too easy.
- Whether the mini-map is still worth building.
