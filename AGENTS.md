# Swarmolish

Build a browser strategy game where the player draws hordes of friendly minions onto a map to demolish buildings and complete missions. Make drawing an army and watching it surge toward a target fun even in a sandbox with no rewards.

## Before any change

- Read the relevant documentation starting with the [subsystem guides](#subsystem-guides).
- Follow established approaches and decisions. If a request conflicts with one, explain the conflict to the user and propose a specific rule change before proceeding.
- Clean up the area you touch. Check parallel work before removing code or artwork from the repository or active sprite inputs. Remove only what you confirm is obsolete and unused. Keep drafts of planned features, platform builds and integrations, save compatibility and [release archives](docs/art-deployment.md#storage-and-delivery) for rollback and open tabs.
- Keep docs brief and current. Record only high-level decisions, approaches and references. Link to code for data and implementation details.

**Before editing artwork, sprite inputs or deployment, read [Artwork and deployment](docs/art-deployment.md).** Restore originals from private R2. Generate and publish locally, then commit the updated release lock with the code. Verify `npm run build:hosted` before pushing. Keep heavy media and credentials out of Git.

**Before generating, drawing or editing any graphics, read [Visual style](docs/visual-style.md).** Use the [same isometric camera and pixel grid](docs/visual-style.md#one-camera-and-one-pixel-grid) for all world art and rendering. Include the full camera brief in every world art prompt (30° elevation, 2:1 ground diamond, ±26.565° on screen).

**Check the projection manually after generation and again after resizing, processing and atlas packing.** Measure only straight, grid-aligned edges, checking foundations, horizontal eaves and ridges independently. Compare each asset with its surroundings in game at 1× and 4×. Fix mismatches and recheck before publishing. Keep projection checks out of the build and CI.

## Gameplay and engineering

Start with the Imp brush selected. The wizard can recruit and summon every faction together. The wizard has no faction. Derive unlocked factions from unlocked troops. Only Debug can swap rosters. The camera moves freely across one seeded world. Keep [simulation](docs/simulation.md) independent of the camera. Battles, wizard travel and spells continue at every zoom, including offscreen garrison fights. Every active skill belongs in [Army & Skills](docs/brush.md#controls). Allow casting at any zoom. Show individual buildings, animated troops and troop brushes together at drawing scale. Troops can pursue targets across settlement boundaries. Destroying every building and defender claims the enemy settlement automatically. Any settlement can be captured in any order. Upgrades and [rebuilding captured land](docs/game-design.md#kingdom-magic) are optional. Share generation and defense rules across owners. Keep the starter swarm unlimited. Stronger troops have individual, upgradable world limits and may also have summon cooldowns. Follow the [quality and variety checks](docs/game-design.md#quality-over-quantity) when designing upgrades or expanding a roster.

**Performance is a core design priority.** Give each feature the resources it needs while minimizing memory, CPU and GPU use. Consider a small loss of detail, precision or functionality when [playtests](docs/performance.md) show substantial savings and the core experience stays intact. Follow the [state restoration rules](docs/performance.md#restoring-game-state) whenever rebuilding part of the world.

**Keep the seeded world explorable at every scale.** Use one world seed for the distant overview and for close views of individual buildings. Preserve responsive panning and seamless zoom in both directions when adding content. See [world map generation](docs/procedural-generation.md#zoom-across-scales) and [zoom playtests](docs/performance.md#world-map-zoom).

Use TypeScript and Vite. Keep the simulation runnable without a canvas and the renderer testable with recorded world snapshots. Add or extend tests only for critical behavior, using the smallest set that covers it.

When adding or changing a mechanic, decide what state must survive a reload, keep saves from the redesigned roster onward loadable (the roster overhaul resets earlier campaigns once), and write compact saves only when durable progress changes. On reload in the same browser profile, restore the campaign, surviving troops and unfinished battles from the latest save. Never advance the simulation offline. Keep the live battle in memory, pause it when the player switches away from the game tab or window, and keep it paused on return until the player presses Play or Space or issues a [gameplay command](docs/brush.md#controls). Clear saved progress on a full reset.

**Keep the first battle instant.** Before the first frame, load only what the first battle needs. Every screen prepares the next likely one in the background. Paint battle sprites at build time and detailed terrain in a worker, never on the main thread, and never let a transition block it. Reserve space for late content so nothing shifts. Measure startup before and after changes to loading.

When adding or changing gameplay, onboarding, economy, loading or save behavior, review the [analytics guide](docs/analytics.md). Record new player actions and outcomes at their authoritative source. Keep the shared schema, reports and documentation including the event catalog current. When the critical path, onboarding or missions change, update the [Overview funnel](docs/analytics-reports.md#progression) and its tests while preserving historical paths.

Use the [read-only tools](docs/analytics-reports.md) to analyze player behavior in D1 (`player_events`, `player_openings` exclude tests) and HTTP traffic in Cloudflare zone analytics. Never infer refusals from the difference.

For all manual and automated tests on [production](https://swarmolish.com/?analytics=off), keep `analytics=off` in the URL from the first request through every navigation and reload. Only when explicitly testing collection, use [persistent test mode](docs/analytics.md#test-traffic).

## Subsystem guides

Put subsystem rules in the relevant guide and link new guides here.

| Guide | Read when changing | Source area (current or planned) |
|---|---|---|
| [Platforms and localization](docs/platforms.md) | Build capabilities, content IDs, local counters, controls and player-facing text | `src/platforms.ts`, `src/locale/`, `src/input/commands.ts` |
| [Game analytics](docs/analytics.md) | Player actions, metrics, privacy, event delivery, D1 and traffic reports | `src/analytics*.ts`, `src/game-metrics.ts`, `worker/`, `scripts/analytics*.ts`, `reports/` |
| [Portable saves](docs/save-files.md) | Campaign persistence, battle checkpoints, import and export | `src/campaign-save.ts`, `src/save-file*.ts`, `src/live-save.ts` |
| [Game design](docs/game-design.md) | Session goals, unit and building balance, difficulty and progression | `src/content/` |
| [UI design](docs/ui-design.md) | Any game interface, including touch controls, HUD, dialogs and layout | `index.html`, `src/*.css`, `src/input/` |
| [Procedural generation](docs/procedural-generation.md) | Maps, missions, dimension registry, curves, constraints, difficulty director, validation and rewards | `src/generation/`, `src/content/` |
| [Brush and spawning](docs/brush.md) | Pointer input, camera controls, stroke density and spawn placement | `src/input/`, `src/simulation/` |
| [Simulation and horde movement](docs/simulation.md) | World state, worker ticks, navigation, spacing, combat and destruction | `src/simulation/` |
| [Artwork and deployment](docs/art-deployment.md) | Source recovery, sprite generation, R2 publishing, preview builds, production and rollback | `scripts/`, `sprites.lock.json`, `wrangler.jsonc` |
| [Visual style](docs/visual-style.md) | Isometric pixel art, silhouettes, details, buildings, fields, units and portraits | `art/`, `src/rendering/` |
| [Rendering](docs/rendering.md) | WebGL 2, terrain, sprites, animation and effects | `src/rendering/` |
| [Performance and playtests](docs/performance.md) | Frame rate, latency, crowd limits and repeatable stress tests | `src/benchmarks/` |
| [Startup](docs/startup.md) | Loading order, preloads, background warm-up, startup size and measurement | `index.html`, `src/main.ts`, `src/lazy.ts`, `src/warm-up.ts`, `scripts/` |
