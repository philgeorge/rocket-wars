# Smooth Landscape

Status: implemented. Crater size and fall damage are starting values, still to be tuned by play-testing. See the [feature index](../Features.md).

## Summary

Replace the landscape's 40px wide flat-topped chunks with one ground line: a list of heights, one every 8px, joined by short straight lines. Drawing, collisions, craters and turrets all use that same line, so what you see is exactly what a rocket hits and what a turret stands on.

## Why

| Problem | Cause today |
|---------|-------------|
| Turrets sometimes float | A turret's centre is 25px above its chunk but its base is drawn only 20px below its centre. On top of that, the drawing moves chunk edges up or down by a fixed 5px, however small the height difference, so a chunk 1px higher than its neighbours can be drawn 9px lower. |
| Chunks show on steep slopes | Each chunk is drawn with a 20px nearly flat top, and the whole height change is squeezed into the next 20px, like stairs. |
| Shots don't always land where the ground appears | Rockets collide with the hidden rectangles, not the line on screen. |
| Turrets rarely fall | An impact removes one 40px block from one chunk, however big the explosion looks. Only a hit on the exact chunk under a turret drops it, and the turret shields that chunk from above. Direct hits don't change the ground at all. |

## Goals

- Turrets always sit on the ground, with no gap.
- Slopes look like clean lines, with no visible chunks.
- Craters are round, and digging near a turret can drop it.
- Keep what works: simple vector graphics, smooth camera panning, fast collision checks, and turrets that can be placed almost anywhere.
- Keep the rules in `src/core`, tested and deterministic, ready for online play.

## Non-goals

- Caves, tunnels and overhangs. Each point has only one ground height, as now. The design document mentions caves, but they would need a different and much heavier system.
- Changing how rockets fly.
- Textures or detailed landscape art.

## The ground line

The terrain becomes a plain list of numbers:

```js
/** @typedef {{ heights: number[], spacing: number, width: number, height: number }} Terrain */
// heights[i] is the y of the ground at x = i * spacing. y grows downwards, so smaller is higher.
```

- `spacing` is 8px. A 40px turret base covers exactly five spaces, and the widest world today (six players at the lowest gravity, 4,760px) needs 596 points.
- The ground between two points is the straight line joining them: `groundYAt(terrain, x)`.
- Everything below the line is solid, down to the bottom of the world.
- There are no chunk objects, and no `destroyed` or `animating` flags.

### What replaces chunks

The `TerrainChunk` type goes away completely. The one thing that stays is a 40px grid for **choosing** where a base goes, now called **base slots**. A slot is only a position (`x = (slot + 0.5) * 40`). It holds no terrain, isn't drawn and has no part in collisions. Keeping it means keyboard selection, teleporting and CPU placement still work from a simple list of choices.

## Drawing

Draw one filled shape along the heights, then down to the bottom of the world. No smoothing or offsets are added when drawing. It needs fewer points than now: one every 8px, compared with 14 for every 40px chunk. As today, it is redrawn only while the ground is changing.

Landscape generation keeps its current mountain shapes, worked out every 40px, and fills in the points between them along straight lines. That keeps the angular vector look. If it seems too angular, curving between those points is a small change to the generator only.

## Collisions

There is no search. Since the points are evenly spaced, a rocket's x position gives its place in the list:

1. `i = floor(x / spacing)` finds the point to its left, and `i + 1` is the one to its right.
2. Work out the ground height at the rocket's x, part way between the two.
3. The rocket has hit if its centre is at or below that height, or if it is within its own radius (3px) of a nearby ground line. The second check catches it brushing the side of a steep slope.

Only the two or three lines beside the rocket are checked, so the cost is the same for any world width.

**Fast rockets:** a full-power rocket moves up to about 17px per step, which is more than the 8px spacing, so it could jump over a thin ridge. Check points along each step no more than 4px apart. Chunks were 40px wide, so this wasn't a risk before.

## Craters

An explosion removes a circle of ground centred on the impact. For every point within its radius:

```
dx      = point x - crater x
half    = sqrt(radius² - dx²)          half the circle's height at this point
top     = max(ground y, crater y - half)
removed = max(0, crater y + half - top)
new y   = ground y + removed
```

- On open ground this leaves a round bowl, made of short straight lines like the rest of the landscape.
- When a shot digs into the side of a cliff, the land above the hole drops down to fill it, so there is never an overhang.
- **Size:** start with a crater radius of 30 to 60px depending on impact speed: 40% of the terrain blast radius (75 to 150px). The explosion still looks and hurts as it does now.
- **Direct hits** dig a crater too, 55% of the size the same shot would dig in open ground, because the turret takes most of the blast. A direct hit registers up to 25px from the turret's centre, often above the ground, so its crater is centred on the ground below the impact.
- **Bedrock:** the lowest 15px of the world can't be removed, so there are no bottomless holes. This replaces destroyed chunks and collapse damage.

## Turrets

- **Drawing:** a turret's base touches the ground exactly. `TURRET_HEIGHT_ABOVE_CHUNK` (25px) becomes `TURRET_HEIGHT_ABOVE_GROUND` (21px), matching the drawing including its outline.
- **Pad:** the 40px under a turret is always level. Placing a turret flattens its pad to the average height of the ground there, cutting the high side and filling the low side. This is what allows a base on almost any slope without a gap.
- **Falling:** after a crater, if any of the pad has been dug away, the pad settles to its new average height and the turret drops with it. Using the average means digging away one side always lowers the turret, and no ground is created.
- **Fall damage:** the existing rule stays for now: a quarter of the drop in pixels, up to 10. A turret hit directly drops into its crater but takes no fall damage on top, as it has already taken the hit.
- **On screen:** turrets ride on the ground as it moves, so they never come away from it, even part way through an animation.
- **Spacing:** two bases can't be in slots right next to each other, because their pads would share an edge. This applies to placement and teleports. If two players teleport to neighbouring slots in the same round, the first to lock in gets theirs and the other is blocked, as happens now for the same slot.
- **Preview:** choosing a base shows the turret at its pad height, but the ground is levelled only once the choice is confirmed.

## Round timeline and playback

- The `terrain` event changes from a chunk index to `{ type: 'terrain', first: number, drops: number[] }`: how far each point moves, starting at `first`. The ground takes 500ms to move, as now.
- It stores **changes rather than final heights** because playback overlaps shots, so a later shot can land on screen before an earlier one. Changes add up to the same result in any order.
- Levelling a pad uses the same event, so teleports play back in the same way.
- At the end of a round, the scene copies the resolved heights, as it does now for chunks.

## Changes by file

| File | Change |
|------|--------|
| `src/core/terrain.js` | Rewrite: `groundYAt`, `circleHitsTerrain`, `digCrater`, `levelPad`, slot helpers. Remove chunks. |
| `src/core/landscape.js` | Fill in points every 8px between the existing 40px ones. |
| `src/core/trajectory.js` | Check along each step for terrain. |
| `src/core/rounds.js` | Craters, settling pads, the new terrain event, direct hits that dig. |
| `src/core/players.js`, `src/core/cpu.js` | `chunkIndex` becomes `slot`; CPU base choice reads slot heights and slopes. |
| `src/chunkedLandscape.js` | Replace with a much smaller `src/landscape.js`: draw the line and animate changes. |
| `src/baseSelection.js`, `src/roundFlow.js`, `src/resolutionPlayback.js`, `src/turret.js`, `src/main.js` | Use slots and heights. |
| `tests/core/` | Update terrain, trajectory, round and CPU tests and fixtures. |

Run `npm run update-version` after adding and removing modules.

## Steps

Commit after each step. Steps 1 and 2 add new code beside the old, so the game keeps working. Step 3 is the switch, and has to land in one go.

1. **Ground line in core:** heights, `groundYAt`, collisions and generation, with tests.
2. **Craters and pads in core:** `digCrater` and `levelPad`, with tests.
3. **Switch over:** rounds, CPUs, drawing, base selection and playback use the ground line. Delete the chunk code.
4. **Play-test and tune:** crater size and fall damage.
5. **Tidy up:** mark [DestructibleTerrain.md](DestructibleTerrain.md) as replaced, and update the feature index.

## Results

Measured over the same 25 simulated games with three level 3 CPUs, before and after:

| | Chunks | Ground line |
|---|---|---|
| Time for a CPU to choose a shot | 9.0 to 9.5ms | 8.6 to 8.9ms |
| Turret falls per 100 shots | 1 | 33 |
| Average damage per shot | 6.2 | 6.9 |

## How we'll know it works

- **Unit tests:** ground height between points; hits on flat ground, slopes and cliff sides; full-power rockets never pass through a one-point ridge; crater shape and depth; land above a side hit drops; bedrock holds; changes give the same result in any order; pads are always level; digging one side lowers a turret.
- **Speed:** time a CPU choosing its shot before and after. Aim for no more than 1.5 times the current time.
- **In the browser:** turrets sit flush on flats and steep slopes; no steps show on mountains; explosions happen on the visible ground; craters look right on desktop and phone sizes; panning stays smooth.

## Risks

| Risk | Mitigation |
|------|------------|
| Rounds play differently, as near misses now matter more | Expected, and tuned in step 4 through crater size and fall damage |
| A turret ends up in a pit it can't easily shoot out of | High shots and teleporting are both ways out; limit crater depth if it happens often |
| Weak CPUs, which only consider flat shots, get stuck in pits | Check in play-testing; widen their arcs when the ground beside them is high |
| Hills wear away too quickly in long games | Reduce the crater size |
| Extra collision checks slow down CPU aiming | Measure in step 1, before anything depends on it |

## Decisions

1. **Levelled pads:** turrets stay upright on a flat pad cut into the slope, rather than tilting with it.
2. **Bedrock:** the ground always has a solid bottom, instead of holes that open right through.
3. **No neighbouring bases:** at least one empty slot between any two.
4. **Direct hits dig too:** a smaller crater than a miss, and the turret drops into it without fall damage.
