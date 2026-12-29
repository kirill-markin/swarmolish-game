# Procedural generation

## World map

### Zoom across scales

Layout 3 uses one seed for the entire campaign. The [opening clearing](../src/generation/opening-level.ts) can start before the planner finishes. Reserve its clearing and western approach in the world. All settlements are playable regardless of road connections. Difficulty counts the shortest number of links from the capital plus one.

Zoom and pan continuously across the world. The first [tile level with individual buildings](../src/rendering/atlas-tiles.ts) enables the brush bar, animated troops and live battles together. Home centers the opening location or most recent capture. It pulses below drawing scale or when no owned site is in the central 80% of the view. Before the first capture, use the capital.

The [world plan](../src/generation/world-network.ts) links a coast and drainage network to biomes, ridge footprints and settlements. Roads route around lake shores, lava and ridge bases. The [atlas painter](../src/rendering/world-ground.ts) and [settlement district](../src/generation/world-settlements.ts) use the same seeded scenery. Mountain silhouettes rise above the movement plane, and their foothills supply the depth order in battle.

The planner builds the drainage graph and roads once, then prepares battle grids for visible settlements on demand. The planner sends the terrain and path vertices directly to atlas workers, which rebuild their local road indexes. Districts take a cropped copy of the same lake samples and river segments into battle. Keep visual sampling on the [world-aligned grid](../src/rendering/world-samples.ts) so palette changes, brush marks and peaks stay in place when a tile or battle uses a different origin. Reserve impassable terrain in the generator before placing roads and buildings. Small details such as blades of grass need no simulation cells.

From 12×, [terrain workers](../src/rendering/micro-ground.ts) refine the native surface independently of battle sprite density. Keep settlement art and occlusion on the native backup tiles. Anchor clumps, stones, fissures and ripples in projected world coordinates. Clip the same shapes into neighboring tiles and their aprons. Only visible marks in the tile interior supply magnetic targets to the [camera](../src/rendering/atlas.ts). The seed reconstructs every detail without adding anything to the save.

| Landscape | Conditions that can produce it |
|---|---|
| Archipelagos and open sea | Broken shallow shelves next to deeper ocean, with enough variation in local relief to leave smaller islands in some areas. [Factorio terrain postmortem](https://www.factorio.com/blog/post/fff-401) |
| Forested river valleys and coastal plains | Runoff from higher land converges in valleys. Moist low ground near outlets supports floodplains, estuaries and marshes. [NOAA estuaries](https://oceanservice.noaa.gov/education/tutorial_estuaries/est04_geology.html) |
| Lake districts and wet meadows | Low relief, a wet climate and closely spaced depressions. These can occur inland as well as near a coast. [EPA prairie potholes](https://www.epa.gov/wetlands/prairie-potholes) |
| Dry basins and rocky ranges | Dry climate in enclosed lowlands separated by ranges. Closed basins can also hold lakes. [USGS Basin and Range](https://pubs.usgs.gov/ha/ha730/ch_b/B-text2.html) |
| Alpine slopes, snowfields and cold coasts | Elevation lowers temperature and separates forest from exposed high ground. Steep valleys meeting the sea are also a reference for future fjord terrain. [NPS glacial valleys and fjords](https://www.nps.gov/articles/ushapedvalleysfjordshangingvalleys.htm) |
| Karst plateaus and springs | A future geology layer can put sinkholes, disappearing streams and springs in the same limestone country. [USGS karst landscapes](https://pubs.usgs.gov/publication/sir20205030) |

## Battle difficulty

- The campaign starts with the [clearing raid](game-design.md#battle-guidance). The standalone difficulty-one sandbox has a lone hut. Difficulty 2 adds a guard and a housing site. Difficulty 3 introduces a manor with a watchtower, a guarded gate and breachable walls. At difficulty 5 the main stronghold becomes a castle and secondary strongholds can be manors, abbeys or castles.
- Difficulty 4 puts a bombard tower between two manors with no standing guards. Players can draw around it inside its minimum range. Difficulty 5 combines artillery with a guarded fort. Difficulties 1–5 keep every required structure wooden, including artillery. The gate gives access even when the rampart needs siege damage. Difficulty 6 drops the fortifications and artillery for a breather.
- Difficulty 7 introduces a hospital and a partial moat with a bridge and a dry flank. Difficulty 8 adds barracks, and difficulty 9 pairs a workshop with artillery. Difficulty 10 combines a fully moated fort, artillery, an arsenal and another support building.
- Later five-level waves vary the fort, moat and production mix. Settlement difficulty sets [recruit ranks and structure materials](../src/content/buildings.ts). Some larger settlements trade a housing site for a specialist producer. Each [placement role](../src/content/building-placement.ts) can offer several buildings or be omitted where optional. Keep retired buildings in the [definition catalog](../src/content/building-definitions.ts) for recorded layouts. Specialist producers are tried in placement order. Place support buildings within reach of a target they can help.
- Place [outskirts buildings](../src/generation/outskirts.ts) around the strongholds. Give each producer a [clear exit and a nearby post](../src/generation/recruits.ts). Leave attack space around the buildings and keep roads open.
- Keep the central lane clear of courtyards, walls and water so both sides of each outpost remain open to the brush. Leave room beyond the gate for defenders, deployment and drawing.

### Adding a building

Add a [faction definition](../src/content/building-definitions.ts) with a [permanent ID](game-design.md#adding-a-unit), footprint, art and material schedule. Set any garrison, support, production plots and faction-local recruit IDs. Add it to the faction’s [placement choices](../src/content/building-placement.ts) where it should spawn. Keep its definition and historical aliases when removing it from placement so saved arenas can still draw it.

Run the sprite build and check generation at the difficulty where the building first appears. For producers and support buildings, inspect the recruit exit, standing post and support radius. The sprite build checks clearance and positive health for difficulty-one layouts. The opening clearing has no structures. Saved battles with buildings load their faction’s scenery sheet.

## Defenders and land

Campaign battles take the defending faction and biome from the settlement. For standalone generator calls, Humans defend grassland on difficulties 1–2 and 6–8. Demons defend the inferno on difficulties 3–5. From difficulty 9 the seed chooses the occupants, with a one-in-five chance of fighting on the other faction's land. Later waves can open with a small secondary hut.

[Biome profiles](../src/content/biomes.ts) supply the world climate bands, settlement names and default occupants. A biome selects battlefield landmarks, ground types and art recipes. A moat follows the land, while walls and gateposts follow the occupants.

Register a new biome with a [permanent ID](game-design.md#adding-a-unit), climate cutoff, settlement names, default occupant and both atlas and battlefield art choices. Reuse [ground profiles](../src/content/ground.ts) with the intended movement and sketch traits or register new ones with their own permanent IDs. Ground definitions assign movement independently of art. Water and lava share the same obstruction rule, as do trees and basalt needles. Keep saved IDs resolvable and check the distant map, close view and playable district.

## Battlefield

Build the [settlement district](../src/generation/world-settlements.ts) around its defenses. Sample world water, lava, ridge bases and bridges in world coordinates. [Local paths](../src/generation/battle-roads.ts) connect gates and outposts to nearby road samples. Reserve building footprints, guard posts and paths when placing trees and basalt needles.

The standalone difficulty sandbox uses its own [terrain](../src/generation/terrain.ts) including [hill contours](../src/contour.ts). Retain support for these features when drawing previously recorded arenas.

Place [production plots and patrols](../src/generation/settlement-ground.ts) on the finished terrain. Reserve up to four walkable plots per producer for isometric grain fields or cinder beds. Give each producer a turn and keep roads, paths, defenses, posts and recruit exits clear. From difficulty 5, some guards get a short, clear patrol on the local road or footpath network. Keep the main gate guard and reserves at dedicated posts. An unfortified settlement with a lone starting guard and an Abbey can move that guard to a clear post in ward range.

[Groves](../src/generation/world-trees.ts) share their seeded roots, size and species between zoom levels and battles. Dense stands of trees and basalt block continuous patches. The fringe leaves passable gaps between individual roots. Reserve the same clearances for roads, buildings and guards in the atlas and simulation.

Campaign districts use generation version 18. The first battle and the planner share the [western trail and clearing groves](../src/generation/opening-level.ts). Keep the northern and western raid entrances open. The [standalone generator](../src/generation/level.ts) emits version 14. Screen size and orientation affect the camera. The [campaign save](../src/campaign-save.ts) records the resolved arena alongside its settlement coordinates. Restore the recorded combat layout and reconstruct the decorative world samples for versions 16–18. Versions 16 and 17 retain the original clearing trees and straight western approach in recorded battles. Version 16 uses individual roots throughout. Older checkpoints without an arena start on the migrated site.

The [arena format](../src/battle-checkpoint.ts) keeps exact road and path coordinates and compresses terrain cells into runs. It records placements, structure footprints, materials, garrisons, posts and reserve links. Keep published [fort geometry profiles](../src/fort.ts) immutable. A new profile with different wall dimensions needs matching wall art. Restored arenas use their recorded profile and generated health and damage. A sweep also keeps its recorded radius. A saved reserve can use the current training time for its producer, with the recorded time available when production is removed.

Keep building definitions used by recorded arenas addressable by ID when removing them from placement. A unit tombstone can name a compatible active defender in the same faction through `arenaReplacement`. The saved arena keeps the original ID. If the defender is unavailable, the player can use the campaign map and keep the arena until they draw at a settlement.

## Inspecting battles

Debug follows the settlement nearest the center of the camera at any zoom. Enter a difficulty or step by 1, 5 or 10 to center the nearest uncaptured settlement of that difficulty. If all are captured, the closest one is shown. Jumping while the tutorial limits travel or attacks lifts those limits until Debug closes. Copy the world seed and include the settlement name when reporting a layout.

**Force win** claims the displayed settlement and awards its normal rewards. **Restart** resets only that unfinished battle and makes it the reload checkpoint. Both controls are disabled for captured settlements. Captures and adjustments to unspent upgrade points are saved.

Drag the title to move the window. In development, press backtick to toggle it. Set `VITE_DEBUG=false` to start with the window hidden. Production always starts with it hidden.

<details>
<summary>Hidden Debug shortcut</summary>

On the battlefield or world map, hold **Ctrl + Alt + Shift** and press **D** for **Debug**. Use **Option** for Alt on Mac. Repeat the shortcut or click **×** to close the panel.

</details>

## Adding a dimension

- Register each independently tunable property as a typed TypeScript definition with a stable ID, category, allowed values or range, introduction conditions and compatibility rules. Support toggles, discrete choices and continuous values.
- Give each dimension separate curves for how often it appears, how strong or numerous it can be and how much difficulty its chosen value contributes. Interpolate between configurable control points so each curve can be tuned independently.
- Keep the generation loop independent of individual mechanics. Add ordinary variations through data. When a new mechanic needs behavior or visuals, implement those in its own simulation and rendering modules. Avoid a custom scripting language or plugin framework.
- Express interactions through shared properties where possible. Rain can increase ground wetness, which can amplify lightning damage. Keep explicit combination rules separate and account for their joint effect on difficulty.

## Generating a session

1. Have the difficulty director set targets between sessions. Progression determines what is available, difficulty determines how hard it should be to win, and complexity limits how many mechanics the player must understand at once. Allow an easy late session with advanced units.
2. Select eligible dimensions using their curves, the player's available forces and recent level history. Introduce mechanics gradually. Give new unlocks a chance to shine before raising the challenge again. Keep the rules stable during play.
3. Design the tactical puzzle first. Choose targets and their relationships, then place them on the terrain, define where the brush can spawn troops and add decoration last.
4. Evaluate the resulting layout and interactions against separate difficulty, complexity and browser performance budgets. Reject layouts with insufficient spawning space, unreachable targets or defenses the available army cannot overcome.
5. Keep generation deterministic for identical inputs so previews agree with new battles. Record the generator version and resolved settings when debugging a layout.
6. Award points on capture and leave the [faction's upgrade tree](game-design.md#endless-progression-between-sessions) available on demand.

## Later calibration

- Compare otherwise identical simulations with one dimension varied. Measure completion time, losses, viable army compositions and runtime cost. Use player results to refine the curves and check for combinations that make a session unwinnable.
- Defer automated balancing, personalized difficulty and a visual curve editor until the basic generator is playable.
