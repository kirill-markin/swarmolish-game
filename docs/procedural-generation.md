# Procedural generation

## World map

The capital, village, town, city and castle form one winding road. The castle opens multiple routes. Beyond it, [seeded regions](../src/generation/settlement-regions.ts) put market towns and villages near riverbanks, forts at mountain passes, and small farms in quieter districts. The terrain and regional profile set settlement density and scale. Distance and local variation set battle difficulty independently. A site keeps its difficulty, biome and defenders regardless of conquest order.

The [regional road network](../src/generation/regional-roads.ts) connects each district with a minimum spanning tree and occasional loops. One crossing links each pair of neighboring districts. Routes prefer dry passes and bridge rivers. Site and road queries take world bounds, so the detailed view and terrain tiles generate only nearby regions. Distant views can sample terrain directly.

Near the grassland–inferno boundary, riverbanks, lake shores, rock and forest influence where the biome changes. [Kingdom borders](../src/rendering/atlas-borders.ts) follow terrain features between the shared edges of neighboring settlements' territories.

### Zoom across scales

Use the campaign seed and saved layout version for both the atlas and the settlement preview. Carry the main terrain features and road crossings across the sides and corners of the close view. Let the battlefield generator fill in buildings and local detail. Preview owned, reachable and distant settlements from the same inputs that describe their battles. [Atlas terrain](../src/rendering/atlas-ground.ts) · [Settlement surroundings](../src/rendering/preview-surroundings.ts) · [Preview worker](../src/rendering/settlement-preview.worker.ts) · [Rendering guide](rendering.md#pseudo-3d-terrain)

## Battle difficulty

- Difficulty 1 teaches the brush on a lone hut. Difficulty 2 adds a guard and a housing site. Difficulty 3 introduces a manor with a watchtower, a guarded gate and breachable walls. At difficulty 5 the main stronghold becomes a castle and secondary strongholds can be manors, abbeys or castles.
- Difficulty 4 puts a bombard tower between two manors with no standing guards. Players can draw around it inside its minimum range. Difficulty 5 combines artillery with a guarded fort. The first five settlements keep every required structure wooden, including their artillery. The gate gives access even when the rampart needs siege damage. Difficulty 6 drops the fortifications and artillery for a breather.
- Difficulty 7 introduces a hospital and a partial moat with a bridge and a dry flank. Difficulty 8 adds barracks, and difficulty 9 pairs a workshop with artillery. Difficulty 10 combines a fully moated fort, artillery, an arsenal and another support building.
- Later five-level waves vary the fort, moat and production mix. Settlement difficulty sets [recruit ranks and structure materials](../src/content/buildings.ts). Some larger settlements trade a housing site for a specialist producer. Each [placement role](../src/content/building-placement.ts) can offer several buildings or be omitted where optional. Keep retired buildings in the [definition catalog](../src/content/building-definitions.ts) for recorded layouts. Specialist producers are tried in placement order. Place support buildings within reach of a target they can help.
- Place [outskirts buildings](../src/generation/outskirts.ts) around the strongholds. Give each producer a [clear exit and a nearby post](../src/generation/recruits.ts). Leave attack space around the buildings and keep roads open.
- Keep the central lane clear of courtyards, walls and water so both sides of each outpost remain open to the brush. Leave room beyond the gate for defenders, deployment and drawing.

### Adding a building

Add a [faction definition](../src/content/building-definitions.ts) with a [permanent ID](game-design.md#adding-a-unit), footprint, art and material schedule. Set any garrison, support, production plots and faction-local recruit IDs. Add it to the faction’s [placement choices](../src/content/building-placement.ts) where it should spawn. Keep its definition and historical aliases when removing it from placement so saved arenas can still draw it.

Run the sprite build and check generation at the difficulty where the building first appears. For producers and support buildings, inspect the recruit exit, standing post and support radius. The sprite build checks clearance and positive health for difficulty-one layouts and includes every active hut choice for the capital’s defending faction in its opening sheet.

## Defenders and land

Campaign battles take the defending faction and biome from the settlement. For standalone generator calls, Humans defend grassland on difficulties 1–2 and 6–8. Demons defend the inferno on difficulties 3–5. From difficulty 9 the seed chooses the occupants, with a one-in-five chance of fighting on the other faction's land. Later waves can open with a small secondary hut.

[Biome profiles](../src/content/biomes.ts) supply the world climate bands, settlement names and default occupants. The world map uses the same climate classifier as settlements. A biome selects battlefield landmarks, ground types and art recipes. Grassland uses lakes and the Inferno uses channels. A moat follows the land, while walls and gateposts follow the occupants.

Register a new biome with a [permanent ID](game-design.md#adding-a-unit), climate cutoff, settlement names, default occupant and both atlas and battlefield art choices. Reuse [ground profiles](../src/content/ground.ts) with the intended movement and sketch traits or register new ones with their own permanent IDs. Ground definitions assign movement independently of art. Water and lava share the same obstruction rule, as do trees and basalt needles. Keep saved IDs resolvable and check both campaign layouts in the distant and close previews.

## Battlefield

Generate the [landscape](../src/generation/terrain.ts) after placing the defenses. [Main roads](../src/generation/battle-roads.ts) follow campaign road bearings from the map edge and connect the strongholds, including the gate and bridge where present. Narrow footpaths connect outposts and link recruit exits to their posts. Keep the network clear of terrain obstacles. A shared woodland field shapes the trees inside and outside the playable edge, with open verges along the approaches.

Use the [hill contour](../src/contour.ts) to separate walkable plateau from exposed rock. A hidden drop blocks movement between high and low ground except through the slope. Flood from a keep to check access to the other sites and close isolated pockets to spawning.

Place [production plots and patrols](../src/generation/settlement-ground.ts) on the finished terrain. Mills can have walkable field plots for Humans or cinder beds for Demons if a patch fits clear of roads, paths, posts and recruit exits. From difficulty 5, some guards get a short, clear patrol on the local road or footpath network. Keep the main gate guard and reserves at dedicated posts. An unfortified settlement with a lone starting guard and an Abbey can move that guard to a clear post in ward range.

The [battlefield generator](../src/generation/level.ts) emits version 14 layouts from the seed, difficulty, defender settings and road bearings. Screen size and orientation affect the camera. When a battle starts, the [campaign save](../src/campaign-save.ts) stores the resolved arena alongside its settlement coordinates. Older saves generate the arena from their saved world layout on the first successful resume.

The [arena format](../src/battle-checkpoint.ts) keeps exact road and path coordinates and compresses terrain cells into runs. It records placements, structure footprints, materials, garrisons, posts and reserve links. Keep published [fort geometry profiles](../src/fort.ts) immutable. A new profile with different wall dimensions needs matching wall art. Restored arenas use their recorded profile and generated health and damage. A sweep also keeps its recorded radius. A saved reserve can use the current training time for its producer, with the recorded time available when production is removed.

Keep building definitions used by recorded arenas addressable by ID when removing them from placement. A unit tombstone can name a compatible active defender in the same faction through `arenaReplacement`. The saved arena keeps the original ID. If the defender is unavailable, the player can use the campaign map and keep the arena until they withdraw or enter another battle.

## Inspecting battles

Use Debug to change the difficulty by 1, 5 or 10, or enter a number and press Enter. **Regenerate** changes the battle seed. **Defenders** and **Land** override individual settings. **Replay** restarts that battlefield. Map selections use the original generated settings. Record the seed, difficulty, defenders and land when reporting a layout.

**Force win** and **Force loss** open the corresponding results screen. Adjust unspent upgrade points by one or five on the battlefield or world map.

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
6. After accepting the result, return to the world map. Choosing the next battle opens the [faction's upgrade tree](game-design.md#endless-progression-between-sessions).

## Later calibration

- Compare otherwise identical simulations with one dimension varied. Measure completion time, losses, viable army compositions and runtime cost. Use player results to refine the curves and check for combinations that make a session unwinnable.
- Defer automated balancing, personalized difficulty and a visual curve editor until the basic generator is playable.
