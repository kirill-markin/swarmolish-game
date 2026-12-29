# Swarmolish

Build a browser strategy game where the player draws hordes of friendly minions onto a map to demolish buildings and complete missions. Make drawing an army and watching it surge toward a target fun even in a sandbox with no rewards.

Players choose Humans or Demons and draw Peasants or Imps to capture the capital. They recruit from their faction’s shared roster and draw armies to destroy every building and defeat every defender, then replay or expand their kingdom along roads on a generated world map. Basic troops are unlimited and greatsword and legendary summons have cooldowns. Each settlement has its own battle difficulty. The first battlefield fits a desktop screen. A camera shows part of the same seeded battlefield on smaller screens.

**Keep the seeded world explorable at every scale.** Use one world seed for the distant overview and for close views of individual buildings. Preserve responsive panning and seamless zoom in both directions when adding content. See [world map generation](docs/procedural-generation.md#zoom-across-scales) and [zoom playtests](docs/performance.md#world-map-zoom).

Use TypeScript and Vite. Keep the simulation runnable without a canvas and the renderer testable with recorded world snapshots. Add or extend tests only for critical behavior, using the smallest set that covers it.

When adding or changing a mechanic, decide what state must survive a reload, keep older saves loadable, and write compact saves only when durable progress changes. After a reload in the same browser profile, restore campaign progress and use the saved checkpoint to restart the same unfinished battle from the beginning. Keep the live battle in memory, pause it when the player switches away from the game tab or window, and automatically resume from the same moment when they return. Clear saved progress on a full reset.

**Keep the first battle instant.** Before the first frame, load only what the first battle needs. Every screen prepares the next likely one in the background. Paint battle sprites at build time and detailed terrain in a worker, never on the main thread, and never let a transition block it. Reserve space for late content so nothing shifts. Measure startup before and after changes to loading.

## Subsystem guides

Before editing, read the guides relevant to your change. Keep subsystem details in the corresponding guide and link new guides here.

| Guide | Read when changing | Source area (current or planned) |
|---|---|---|
| [Game design](docs/game-design.md) | Session goals, unit and building balance, difficulty and progression | `src/content/` |
| [Procedural generation](docs/procedural-generation.md) | Maps, missions, dimension registry, curves, constraints, difficulty director, validation and rewards | `src/generation/`, `src/content/` |
| [Brush and spawning](docs/brush.md) | Pointer input, camera controls, stroke density and spawn placement | `src/input/`, `src/simulation/` |
| [Simulation and horde movement](docs/simulation.md) | World state, worker ticks, navigation, spacing, combat and destruction | `src/simulation/` |
| [Visual style](docs/visual-style.md) | Isometric pixel art, silhouettes, details, buildings, fields, units and portraits | `art/`, `src/rendering/` |
| [Rendering](docs/rendering.md) | WebGL 2, terrain, sprites, animation and effects | `src/rendering/` |
| [Performance and playtests](docs/performance.md) | Frame rate, latency, crowd limits and repeatable stress tests | `src/benchmarks/` |
| [Startup](docs/startup.md) | Loading order, preloads, background warm-up, startup size and measurement | `index.html`, `src/main.ts`, `src/lazy.ts`, `src/warm-up.ts`, `scripts/` |
