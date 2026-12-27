# Swarmolish

Build a browser strategy game where the player draws hordes of friendly minions onto a map to demolish buildings and complete missions. Make drawing an army and watching it surge toward a target fun even in a sandbox with no rewards.

Use the unit brush in the original *Cossacks* map editor as the interaction reference. A sweep lays down a line of troops. Holding still feeds a continuous column into battle as each soldier runs off and frees the spot.

Give the player many weak units against a few strong defenders. Make the choice of infantry, archers or cavalry and the placement of each stroke matter against different targets. Units choose targets, move and fight automatically.

## Performance targets

Test these together in a browser on a modern laptop. Treat them as prototype goals until measured.

| Metric | Target |
|---|---:|
| Active units across the map, including those off screen | 100,000 |
| Animated units visible at once | 30,000 |
| Rendering while panning and zooming | 60 FPS |
| Simulation | 30 fixed ticks per second |
| Press on free ground to first visible unit | ≤ 33 ms |

## Brush

- Try to spawn on press. While held, retry at the cursor every simulation tick, even without mouse movement. Stop on release or cancellation.
- Capture the pointer and use intermediate samples when available. Convert samples to world coordinates using the camera at input time. Fill each segment at regular world-space intervals so fast strokes leave no gaps and zoom, mouse polling rate and FPS do not set troop density.
- Check the unit's ground footprint against terrain and nearby units, including those placed earlier in the same tick. Skip occupied spots without moving the spawn elsewhere or banking missed spawns.
- Let new units move on their first tick. If a queue reaches the brush, spawning pauses naturally until space opens.

## Horde movement

- Share [flow fields](https://www.redblobgames.com/pathfinding/tower-defense/) across units with compatible movement and attack rules. Compute distances outward from valid attack positions. Point each cell toward a closer reachable neighbor so new units can move without a separate path search.
- Spread melee attackers around the building perimeter. Let archers stop in firing range and route cavalry through gaps wide enough for their footprint. Update affected routes when a wall falls or a target disappears.
- Keep unit centers at least the sum of their ground radii apart. Use gentle steering before contact and enforce the minimum when resolving movement. Sprites may overlap. Bodies must queue, fan out and fill openings without stacking, jittering or passing through walls.
- Index units in a spatial grid. Check only cells within the relevant radius for spacing, brush occupancy, enemies, area damage and future healer or standard-bearer effects. Avoid all-pairs scans even at crowded gates.

## Project structure

Start with TypeScript and Vite. Keep the simulation runnable without a canvas and the renderer testable with recorded world snapshots.

| Directory | Responsibility |
|---|---|
| `src/input/` | Brush strokes, camera and timestamped player commands |
| `src/simulation/` | World state, spawning, movement, navigation, spatial grid, combat and destruction |
| `src/rendering/` | WebGL 2, terrain, sprites, animation and effects |
| `src/content/` | Shared unit and building definitions, maps and missions |
| `src/benchmarks/` | Repeatable simulation, rendering and full-game stress tests |

## Simulation

- Run fixed ticks in a Web Worker. Keep camera controls responsive on the main thread. Exchange compact snapshots through reusable buffers and interpolate movement between ticks. Show newly spawned units immediately on receipt.
- Store positions, health, type IDs and other per-unit state in dense typed arrays. Reuse freed slots and scratch buffers. Store common stats once per type.
- Move units every tick. Stagger routine target checks across ticks, starting at 5–10 checks per second per unit. Resolve simple ranged hits by impact time and draw arrows separately.

## Rendering

- Use a fixed-angle view with [pre-rendered directional sprites](https://www.ageofempires.com/news/age-empires-definitive-edition-3d-2d-game/). Export idle, run, attack and death animations from Blender in 16 directions. Vary stride phases and time attack frames to match hits.
- Pack frames into texture atlases. Draw visible units in batches with WebGL 2 instancing. Order sprites by their feet on the ground so troops pass correctly in front of and behind buildings.
- Split terrain into chunks. Cull chunks and sprites outside the camera view while keeping off-screen battles active. At distant zoom levels, simplify shadows, animation and effects without changing combat.
- Profile before introducing WebGPU or WebAssembly.

## First playable test

Start with an unlimited infantry brush, one animated soldier type, a durable castle, a wall with narrow gates and a camera that pans and zooms.

- Provide repeatable loads of 1,000, 10,000, 50,000 and 100,000 units. Report active and visible counts separately, FPS, simulation time, render time and brush latency. Record the device, browser, resolution and zoom with results.
- Test a fast sweep, a stationary stream and a gate packed back to the cursor. Break the wall mid-battle. Verify that troops spread into the breach, the brush resumes as space clears and camera movement stays smooth.
