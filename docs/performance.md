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

### Extreme zoom playtest

- In a mixed crowd, zoom onto a runner with the wheel, then repeat with a pinch and the center buttons. Check through a transparent gap, on an overlapping defender and on open-country troops. Move the wheel anchor over another part of the isolated figure while the art blends. Reverse during a download, then repeat after six seconds. Check cancellations, texture reuse, the return of brush input and the first resumed tick.
- At 2048×, follow one eye through a blink. During a stride, start with a small, deliberate drag of at least five pixels and check that the eye only moves by the drag distance. Pan to a paw, let go and check the next stride. Try a stationary attack recovery and reduced motion. Pan beyond the figure with the edge controls, stop at a tile boundary and wait for the ground to settle. Pan past the original battle crop and check a frozen troop behind a building or tree. Check that neither live nor static roofs attract focus to hidden ground marks. Exit at 26× over empty country, check texture release, then return with Home.
- [Focus tests](../tests/inspection.test.mjs) cover delayed and off-screen landmarks, occlusion, packed crowd picking and frozen pans across district layers. A 1280 × 720 native Canvas check with seed 417 exercised the scene snapshots, real generated sprites and terrain, controlled camera input and delayed loads. One 2048× viewport used 30 detail and nine backup tiles. Repeating the range 100 times queued no more work. This check excludes browser compositing, GPU uploads, actual worker scheduling and end-to-end frame times.

## Settlement sieges

Use the [world fixtures](../tests/world.test.mjs) in a disposable campaign. Record the seed, site ID, faction and zoom. Compare cold and warm runs with the same viewport and inputs. Report median, p95 and worst frame intervals alongside worker tick times. Animation callbacks alone cannot measure displayed FPS.

- On seed 417, follow the roads into Upper Stonefall, the moated citadel at site 175876. Inspect a side gate before and during the alarm. Check its HP, doors and drawing protection. Breach the perimeter, draw inside, then breach the keep separately. Repeat with both factions through capture, including suburban houses and deployed defenders.
- Block a producer exit, let recruits out and destroy the site. Watch patrols, civilian flight and repairs. Withdraw and check [peace and dismissal](game-design.md#war-and-peace). During a second siege, pan away and back, zoom out to icons and back in, then switch tabs. Compare the resumed fight with a [checkpoint reload](procedural-generation.md#checkpoint-recovery).
- Check gate lamps and street furniture in East Ashridge (site 170928) on the same seed. Repeat rapid zoom and pan at South Stonehold (seed 0, site 637160) and West Wolfwatch (seed 8, site 127488). Check road joins, bridge access, foreground cover and retained damage. Include a pre-street save and check both sides of the recorded district boundary.

### Buying during consecutive captures

Exercise the [production Upgrades dialog](../src/main.ts) on a disposable local build. The [worker tests](../tests/combat.test.mjs) cover combat. Here, inject only the capture IDs and delay delivery to the real client.

Use a fresh origin per run. Before opening the game, seed IndexedDB `swarmolish` version 4, store `campaign`, key `current`, with this record.

```json
{
  "version":4, "catalogVersion":1, "runId":"purchase", "revision":4, "seed":417, "layout":3,
  "race":14373, "playerColor":"#f6ddad", "points":2, "openingMilestone":0, "rewards":[],
  "lineDrawn":true, "onboardings":{"erase":false,"capture":false,"zoom":false,"pan":false,"upgrade":false,"switch":false},
  "owned":[{"col":0,"row":0},{"col":-1,"row":0},{"col":182,"row":122},{"col":186,"row":118}],
  "lastVictory":{"col":0,"row":0}, "battle":{"col":122,"row":174}
}
```

1. At 2,000 × 1,154 and 0.48×, wrap the [simulation worker](../src/simulation/worker-client.ts)'s `onmessage`. Hold two consecutive frames for district 175876 with neighbors. On holding the first, post `{type: 'recycle'}` once without its buffer and suppress its later buffered recycle. Set the first frame's `captures` to `[175876]` and the second's to `[second.neighbors[0].id]`. Queue all later replies, including `drained`, behind the second.
2. Start timers when both frames are ready. Click `#upgrades` at 50 ms. Deliver the first frame at 400 ms in one run and immediately in another. At 1,000 ms deliver the second and flush the queue in order. Verify the dialog waits for both captures and `#upgrade-points` shows **4**.
3. Select Cinderblade (`[data-node="unit-0"]`) and click `#buy-upgrades` for one point. Inspect the raw save **before reload** because loading can repair the milestone. Expect six owned sites, the neighbor as the last victory, **3** points, `openingMilestone: 2` and exactly one each of Slag Auger (32273) and Cinderblade (2172). Reload without injection and verify the same progress.
4. Repeat both timings with `openingMilestone: 2` and `rewards: [2172, 9467]`. Buy Clinker Mauler (`[data-node="unit-3"]`) instead. Expect the same balance and captures, both original recruits, one Slag Auger and one Mauler (38723) before and after reload.

## Crowd stress test

Start with an unlimited infantry brush, a durable castle and narrow gates.

- Provide repeatable loads of 1,000, 10,000, 50,000 and 100,000 units. Report active and visible counts separately, FPS, simulation time, render time and brush latency. Record the device, browser, resolution and zoom with results.
- Test a fast sweep, a stationary stream and a gate packed back to the cursor. Break the wall mid-battle. Verify that troops spread into the breach, the brush resumes as space clears and camera movement stays smooth.
