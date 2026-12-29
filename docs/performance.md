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

- Finish or disable onboarding, then scroll out from the first field. Verify the ground and troops shrink together, brushes hide as damage stops and isolated troops clear when settlement icons appear. Start a siege, then visit a distant enemy site and draw there. Revisit both and verify damage and positions persist. Check the point under the cursor or pinch stays fixed except at map bounds.
- Repeat on a cold load with a riverside or island settlement. The camera should keep moving while the worker paints. Check that the close view settles at one pixel scale across the viewport and that water and main roads still line up with the atlas.
- Zoom in and out across 2.8× and 5×, then inspect one moving rider at maximum zoom. Pan over a tile boundary and back during the first load. Check the feet, front and rear poses, canopy depth, damage, right-click targeting and the absence of gaps or flashing tiles. Repeat with a mixed crowd and record frame times and memory after zooming out.
- Keep terrain work bounded by the viewport as the visible world grows. Record the browser, viewport size and frame times during the transition when changing camera input, terrain generation or preview rendering. [Atlas tile levels](../src/rendering/atlas-tiles.ts) · [Camera controls](../src/input/atlas.ts)

## Settlement sieges

Use the [world fixtures](../tests/world.test.mjs) in a disposable campaign. Record the seed, site ID, faction and zoom. Compare cold and warm runs with the same viewport and inputs. Report median, p95 and worst frame intervals alongside worker tick times. Animation callbacks alone cannot measure displayed FPS.

- On seed 417, follow the roads into Upper Stonefall, the moated citadel at site 175876. Inspect a side gate before and during the alarm. Check its HP, doors and drawing protection. Breach the perimeter, draw inside, then breach the keep separately. Repeat with both factions through capture, including suburban houses and deployed defenders.
- Block a producer exit, let recruits out and destroy the site. Watch patrols, civilian flight and repairs. Withdraw and check [peace and dismissal](game-design.md#war-and-peace). During a second siege, pan away and back, zoom out to icons and back in, then switch tabs. Compare the resumed fight with a [checkpoint reload](procedural-generation.md#checkpoint-recovery).
- Check gate lamps and street furniture in East Ashridge (site 170928) on the same seed. Repeat rapid zoom and pan at South Stonehold (seed 0, site 637160) and West Wolfwatch (seed 8, site 127488). Check road joins, bridge access, foreground cover and retained damage. Include a pre-street save and check both sides of the recorded district boundary.

## Crowd stress test

Start with an unlimited infantry brush, a durable castle and narrow gates.

- Provide repeatable loads of 1,000, 10,000, 50,000 and 100,000 units. Report active and visible counts separately, FPS, simulation time, render time and brush latency. Record the device, browser, resolution and zoom with results.
- Test a fast sweep, a stationary stream and a gate packed back to the cursor. Break the wall mid-battle. Verify that troops spread into the breach, the brush resumes as space clears and camera movement stays smooth.
