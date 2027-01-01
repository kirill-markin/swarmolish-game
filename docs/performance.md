# Performance targets and playtests

Test these together in a browser on a modern laptop. Treat them as prototype goals until measured.

| Metric | Target |
|---|---:|
| Active units across the map, including those off screen | 100,000 |
| Animated units visible at once | 30,000 |
| Rendering while panning and zooming | 60 FPS |
| Simulation | 30 fixed ticks per second |
| Press on free ground to first visible unit | ≤ 33 ms |

## Restoring game state

When loading a save, returning to a distant battle or changing zoom, prefer the simplest way to reconstruct the scene that measurably reduces storage, memory or processing time.

- Preserve the results of player decisions exactly, including upgrades, resources, settlement ownership and levels, damage, troop counts by type and summon cooldowns.
- Keep recently viewed fights detailed. For long-unseen battles, approximate movement or resolve combat in groups when that saves measurable work. Once a loss, capture, reward or other outcome affects the campaign, preserve it across zooms and reloads.
- Keep the battle visually and tactically recognizable. Small differences in how the fight unfolds are acceptable. Individual crowd positions and idle poses can vary if the formation holds and nobody crosses a barrier or leaves summoning range as a result.
- Repeat the transition while paused. Check that positions do not drift, time stays frozen and repeated restoration gives no advantage.

## Measurement overhead

- Browser automation can introduce pauses when it polls the page or switches between commands. Keep the tab visible and focused. Record samples in the page and worker throughout the interaction, then read them after it ends.
- If a spike appears, replay the same inputs at the same viewport size in one uninterrupted run with minimal instrumentation and no polling. Check long animation frames and main-thread tasks. Report pauses seen only with the measurement tools separately. Overhead varies, so never subtract a fixed delay.
- Report median, p95 and worst values separately for simulation tick duration, intervals between snapshot arrivals and animation frame intervals. To measure delivery latency, time the same snapshot from worker send to main-thread receipt on a shared clock. Animation callbacks alone cannot measure displayed FPS.

## World map zoom

Check [measurement overhead](#measurement-overhead) before attributing a pause to camera movement.

- At a 2,000 × 1,154 viewport, frame adjacent settlements at 0.7×. Draw through both and check that troops move and deal damage on both sides. Pan across the midpoint and check for jumps or duplicate buildings. Pan far away and return to check that combat progressed. Zoom out to 0.224× and draw near opposite screen edges. Pan across volcanic terrain at this scale. Check that fissures, paving and tree cover stay fixed as a different settlement takes focus, including on the way back. Check both fights still move and deal damage. At 0.223×, check that icons replace buildings, troops and brushes disappear and both fights continue. Zoom back in and check damage, losses and any captures.

- Finish or disable onboarding, then scroll out from the first field. Check the living troop count in My Kingdom before and after zooming out to settlement icons. Zoom back in and verify that idle troops on open ground and survivors at captured sites remain. Set a wizard destination at icon scale. Check that the wizard walks and only troops outside [summoning range](brush.md#wizard) vanish. Pause and resume without moving the camera. Zoom rapidly all the way out and back with an off-center cursor or pinch. Check that the point stays fixed except at map bounds and that uncovered ocean never flashes green at overview scale.
- Cast a local spell at overview scale. Pick a legendary target, zoom in and confirm at close range. Check that the target stays fixed in the world and each cast spends one charge.
- Leave summoned troops in several distant settlements. Teleport between them, raise one and change another’s faction. Cancel one growth confirmation, then cast from the map via My Kingdom. Verify the cost is paid once and the camera stays at the chosen zoom. Check memory after travel, troop counts after reload and agreement between the overview, close view and walkable ground.
- Repeat on a cold load with a riverside or island settlement. The camera should keep moving while the worker paints. Check that the close view settles at one pixel scale across the viewport and that water and main roads still line up with the atlas.
- Zoom in and out across both [close-up thresholds](rendering.md#close-zoom), then inspect one moving rider at maximum zoom. Pan over a tile boundary and back during the first load. Check the feet, front and rear poses, canopy depth, damage, right-click targeting and the absence of gaps or flashing tiles. Repeat with a mixed crowd and record frame times and memory after zooming out.
- Keep terrain work bounded by the viewport as the visible world grows. Record the browser, viewport size and frame times during the transition when changing camera input, terrain generation or preview rendering. [Atlas tile levels](../src/rendering/atlas-tiles.ts) · [Camera controls](../src/input/atlas.ts)

## Settlement sieges

Use the layout 3 [world fixtures](../tests/world.test.mjs) in a disposable campaign. Record the seed, site ID, faction and zoom. Compare cold and warm runs with the same viewport and inputs.

- On seed 417, cross the bridge to the far bank in West Grimhold (site 265688). Check the two wall ends against the ridge in Upper Greenridge (site 127536). Repeat after a reload and zoom out to verify that the river and approaches stay aligned.
- On seed 417, follow the roads into Upper Stonefall, the moated citadel at site 175876. Inspect a side gate before and during the alarm. Check its HP, doors and drawing protection. Breach the perimeter, draw inside, then breach the keep separately. Repeat with both factions through capture, including suburban houses and deployed defenders.
- Block a producer exit, let recruits out and destroy the site. Watch patrols, civilian flight and repairs. Withdraw and check [peace and dismissal](game-design.md#war-and-peace). During a second siege, pan away and back, zoom out to icons and back in, then switch tabs. On return, zoom out and back in. Check that the fight stays paused while selecting a tool, aiming or panning with two fingers. Draw once and check that the first stroke summons troops and resumes the fight. Repeat from a manual pause with Recall, Recall All, a spell cast and a wizard move order. Check that each command takes effect once. Compare the resumed fight with a [checkpoint reload](procedural-generation.md#checkpoint-recovery).
- Leave opposing garrisons fighting away from the wizard and summoned troops. Pan away, wait and return. Check progress, captures and rewards across reload. Compare worker time and memory as peaceful holdings grow with the number of active fights held constant.
- Check gate lamps and street furniture in East Ashridge (site 170928) on the same seed. Repeat rapid zoom and pan at South Stonehold (seed 0, site 637160) and West Wolfwatch (seed 8, site 127488). Check road joins, bridge access, foreground cover and retained damage. Check both sides of the recorded district boundary after a reload.

### Buying during consecutive captures

Exercise the [Journal’s Upgrades tab](../src/main.ts) on a disposable local build. The [worker tests](../tests/combat.test.mjs) cover combat. Here, inject only the capture IDs and delay delivery to the real client.

Start with four captures, two points and no siege specialist. At drawing scale, stage two adjacent victories and open Upgrades while snapshots are in flight. Repeat once with replies held until the worker drains, and once with immediate delivery. Verify both awards are available before buying, the fifth capture grants one extra point and no troop, and purchases, remaining points and both victories survive reload.

## Crowd stress test

Start with an unlimited starter brush, a durable castle and narrow gates.

- Provide repeatable loads of 1,000, 10,000, 50,000 and 100,000 units. Report active and visible counts separately, FPS, simulation time, render time and brush latency. Record the device, browser, resolution and zoom with results.
- Test a fast sweep, a stationary stream and a gate packed back to the cursor. Break the wall mid-battle. Verify that troops spread into the breach, the brush resumes as space clears and camera movement stays smooth.
- When testing [colossi](game-design.md#colossi), replay the same siege with neither, each alone and both attacking together. Pan and zoom through overlapping attacks at both detail levels on a laptop and a lower-end phone. Compare frame times, simulation ticks, brush latency and peak texture memory. With decoration off, verify that attack boundaries and vulnerable poses remain clear and combat results stay identical.
