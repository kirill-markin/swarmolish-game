# Performance targets and playtests

Test these together in a browser on a modern laptop. Treat them as prototype goals until measured.

| Metric | Target |
|---|---:|
| Active units across the map, including those off screen | 100,000 |
| Animated units visible at once | 30,000 |
| Rendering while panning and zooming | 60 FPS |
| Simulation | 30 fixed ticks per second |
| Press on free ground to first visible unit | ≤ 33 ms |

## World map zoom

- At a 2,000 × 1,154 viewport, frame adjacent settlements at 0.7×. Draw through both and check that troops move and deal damage on both sides. Pan across the midpoint and check for jumps or duplicate buildings. Pan far away and return to check resumption. Zoom out to 0.224× and draw near opposite screen edges. Check both fights still move and deal damage. At 0.223×, check that icons replace buildings, troops and brushes disappear and both fights pause. Zoom back in and verify they resume together.

- Finish or disable onboarding, then scroll out from the first field. Verify the ground and troops shrink together, brushes hide as damage stops and isolated troops clear when settlement icons appear. Visit a distant site, draw there, then return to the first. Verify both retain damage and positions. Check the point under the cursor or pinch stays fixed except at map bounds.
- Repeat on a cold load with a riverside or island settlement. The camera should keep moving while the worker paints. Check that the close view settles at one pixel scale across the viewport and that water and main roads still line up with the atlas.
- Zoom in and out across 2.8× and 5×, then inspect one moving rider at maximum zoom. Pan over a tile boundary and back during the first load. Check the feet, front and rear poses, canopy depth, damage, right-click targeting and the absence of gaps or flashing tiles. Repeat with a mixed crowd and record frame times and memory after zooming out.
- Keep terrain work bounded by the viewport as the visible world grows. Record the browser, viewport size and frame times during the transition when changing camera input, terrain generation or preview rendering. [Atlas tile levels](../src/rendering/atlas-tiles.ts) · [Camera controls](../src/input/atlas.ts)

## First playable test

Start with an unlimited infantry brush, one animated soldier type, a durable castle, a wall with narrow gates and a camera that pans and zooms.

- Provide repeatable loads of 1,000, 10,000, 50,000 and 100,000 units. Report active and visible counts separately, FPS, simulation time, render time and brush latency. Record the device, browser, resolution and zoom with results.
- Test a fast sweep, a stationary stream and a gate packed back to the cursor. Break the wall mid-battle. Verify that troops spread into the breach, the brush resumes as space clears and camera movement stays smooth.
