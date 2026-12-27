# Swarmolish

Build a browser strategy game where the player draws hordes of friendly minions onto a map to demolish buildings and complete missions. Make drawing an army and watching it surge toward a target fun even in a sandbox with no rewards.

Use the unit brush in the original *Cossacks* map editor as the interaction reference. A sweep lays down a line of troops. Holding still feeds a continuous column into battle as each soldier runs off and frees the spot.

## Game design

These principles guide future development. The current sandbox uses one soldier type and an indestructible keep to test the brush and crowd movement.

### Sessions

- Treat each session as a tactical puzzle on one generated map. Win only when every enemy unit, building and fortification on the map has been destroyed.
- Give the enemy fewer, stronger units whose main job is to defend. Keep individual player units weaker than their enemy counterparts, even after upgrades and even for the player's largest units.
- Let the player solve the puzzle by choosing what to spawn, where to draw each stroke and when to concentrate or split the horde. Units choose targets, move and fight automatically.

### Endless levels and difficulty

- Generate a new challenge for every session with no final level. Use constrained randomness to vary the layout, mix and placement of strongholds, guard towers, fortifications, defenders and patrols.
- Tune generated sessions to a rising sawtooth difficulty curve. Start easy, increase pressure until the player struggles, then let mastery and upgrades make the next stretch feel easy again. Repeat with higher peaks.
- Increase strategic complexity independently of map size. Later levels can add more points of interest and connections between them, such as trade routes that make the order of attacks matter.

### Endless progression between sessions

- Reward victories with choices that carry over to future sessions. Generate options to unlock new unit types, improve a favorite attack, weaken an enemy defense, learn a spell or trade one strength for another.
- Keep generating new units as well as upgrades. Combine a finite set of compatible classes, sizes, traits, attacks and abilities into enough distinct play styles that a player cannot realistically exhaust them. Make combinations change how the player uses the brush or tackles defenses.
- Let players steer their specialization across sessions. A player might invest in swordsmen, archers or mages, or favor masses of tiny units over fewer bulky ones. Keep offering useful choices for the path they enjoy.

### Open design questions

- Treat the medieval setting as provisional. Demons, insects or multiple playable races are possibilities. Leave race selection and switching undecided.
- Explore whether surviving defenders can repair or rebuild after an incomplete assault, and whether the player can build too.
- Leave procedurally generated bosses and ways to prevent repetitive late-game play open for later design.

## Procedural generation

### First generated sessions

- Start with four dimensions — map size, building count, building positions and building health. Use the same generator for the opening level and every later session.
- Configure the first level to fit entirely on one screen with one destructible building and no defenders. Teach the brush first. Keep WASD movement, zoom and the minimap off. Introduce them as larger maps require them.
- Follow with several buildings. Have units automatically pick another reachable target after each destruction. Offer the next generated session on victory.

### Adding a dimension

- Register each independently tunable property as a typed TypeScript definition with a stable ID, category, allowed values or range, introduction conditions and compatibility rules. Support toggles, discrete choices and continuous values.
- Give each dimension separate curves for how often it appears, how strong or numerous it can be and how much difficulty its chosen value contributes. Interpolate between configurable control points so each curve can be tuned independently.
- Keep the generation loop independent of individual mechanics. Add ordinary variations through data. When a new mechanic needs behavior or visuals, implement those in its own simulation and rendering modules. Avoid a custom scripting language or plugin framework.
- Express interactions through shared properties where possible. Rain can increase ground wetness, which can amplify lightning damage. Keep explicit combination rules separate and account for their joint effect on difficulty.

### Generating a session

1. Have the difficulty director set targets between sessions. Progression determines what is available, difficulty determines how hard it should be to win, and complexity limits how many mechanics the player must understand at once. Allow an easy late session with advanced units.
2. Select eligible dimensions using their curves, the player's available forces and recent level history. Introduce mechanics gradually. Give new unlocks a chance to shine before raising the challenge again. Keep the rules stable during play.
3. Design the tactical puzzle first. Choose targets and their relationships, then place them on the terrain, define where the brush can spawn troops and add decoration last.
4. Evaluate the resulting layout and interactions against separate difficulty, complexity and browser performance budgets. Reject layouts with insufficient spawning space, unreachable targets or defenses the available army cannot overcome.
5. Save the seed, generator version and resolved session configuration. Make generation deterministic for identical inputs so a level can be replayed and debugged even after the player progresses.
6. On victory, let the reward generator offer improvements to a favorite strategy, complementary abilities and unexpected alternatives. Carry the player's choice into future sessions.

### Later calibration

- Compare otherwise identical simulations with one dimension varied. Measure completion time, losses, viable army compositions and runtime cost. Use player results to refine the curves and check for combinations that make a session unwinnable.
- Defer automated balancing, personalized difficulty and a visual curve editor until the basic generator is playable.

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
| `src/generation/` | Dimension registry, curves, constraints, difficulty director, level generation, validation and rewards |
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
