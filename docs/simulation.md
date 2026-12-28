# Simulation and horde movement

## Simulation

- Run fixed ticks in a Web Worker. Keep camera controls responsive on the main thread. Exchange compact snapshots through reusable buffers and interpolate movement between ticks. Show newly spawned units immediately on receipt.
- Pause the live battle when the tab is hidden, the browser window loses focus, a dialog is open, or the world map is shown. Stop the active brush stroke and battle sounds. Returning to the focused, visible battlefield resumes its worker from the same tick, and a battle loaded while blocked waits at tick zero. A reload or discard restarts an unfinished battle from its campaign checkpoint.
- Store positions, health, type IDs and other per-unit state in dense typed arrays. Reuse freed slots and scratch buffers. Store common stats once per type.
- Share one [archery loop](../src/simulation/archery.ts) between every garrison. Stagger the volleys. An arrow flies to a predicted point and hits the nearest soldier there on landing.
- Resolve the same catalog powers for brush units and settlement defenders. Settlement difficulty sets the strength of the armored starting posts. Production sites deploy their faction's catalog units into fixed guard slots. A destroyed producer stops training immediately and its deployed unit stays in the battle.
- Move units every tick. Stagger routine target checks across ticks, starting at 5–10 checks per second per unit. Resolve simple ranged hits by impact time and draw arrows separately.

## Horde movement

- Share [flow fields](https://www.redblobgames.com/pathfinding/tower-defense/) across units with compatible movement and attack rules. Compute distances outward from valid attack positions. Point each cell toward a closer reachable neighbor so new units can move without a separate path search.
- Use [terrain routes](../src/simulation/navigation.ts) to bypass trees, mountains, water, ravines and cliff faces. Follow a clear line when possible. Crossing a slope connects low and high ground. Both armies move 40% faster on the painted trails.
- The [siege flow fields](../src/simulation/siege.ts) route troops to the courtyard and around water toward other targets. Share each target's route until its grid cell changes. Invalidate routes on a breach or collapse so moving troops can use new openings.
- A [moat](../src/fort.ts) always has a bridge at the gate. A partial moat names its dry flank. Infantry route around water to the bridge or a dry flank. Archers can fire across water through openings, but never target walls. Both armies start on dry ground. Fliers can cross water and walls and need a clear landing before using a power. Destroying the keep frees the courtyard for drawing and leaves the moat and bridge in place.
- Each keep, bombard tower and guard shares one [perimeter flow](../src/simulation/perimeter.ts) across approaching infantry. After guards move and strike, nearby troops steer along occupied arcs toward the nearest opening. Troops in reach keep attacking. A full ring leaves the next ranks queued.
- Measure bow range from the target surface. Retreat at 0.6 units per tick, facing the target. Stagger guard checks even during bow windup. Route cavalry through gaps wide enough for their footprint. Update affected routes when a wall falls or a target disappears.
- On staggered checks, an archer blocked by a bow shooting at the same target tries three positions per rank. Reserve the nearest suitable rank in the grid and pause the runner’s attack until arrival. Check the whole passage for infantry, retreating archers, enemies and walls. Leave room at gates and breaches.
- Keep unit centers at least the sum of their ground radii apart. Use gentle steering before contact and enforce the minimum when resolving movement. Sprites may overlap. Bodies must queue, fan out and fill openings without stacking, jittering or passing through walls.
- When a melee unit finds a firing or retreating archer directly ahead on three consecutive staggered checks, exchange their equal footprints in the grid. Infantry approaching a wall can also pass archers moving toward an opening. Both pause for five ticks. Use the existing collision query and keep released arrows in flight.
- Index units in a spatial grid. Check only cells within the relevant radius for spacing, brush occupancy, enemies, area damage and healing. Avoid all-pairs scans even at crowded gates.
