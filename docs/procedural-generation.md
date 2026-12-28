# Procedural generation

## World map

The [campaign generator](../src/generation/campaign.ts) spreads settlements across dry lowlands, leaving room for mountain ranges, rivers and lava channels. The capital, village, town, city and castle form one winding road. The castle opens multiple routes. Farther settlements draw their difficulty from distance and local variation. Each site keeps its difficulty, biome and defenders regardless of conquest order. Settlement ranks show difficulty through the scale and fortifications of their silhouettes. Each defending race has its own architecture, and small details vary with the site seed.

The [road network](../src/generation/roads.ts) compares curved paths against the same terrain used by the [map renderer](../src/rendering/atlas-ground.ts). Connect each district with a minimum spanning tree and occasional loops. Prefer dry passes and bridge river crossings. Cache nearby districts and terrain tiles independently of ownership.

Near the grassland–inferno boundary, riverbanks, lake shores, rock and forest influence where the biome changes. [Kingdom borders](../src/rendering/atlas-borders.ts) follow nearby terrain features between shared territory corners.

## Battle difficulty

- Difficulty 1 teaches the brush on a lone hut. Difficulty 2 adds a guard and a village house. Difficulty 3 introduces a manor with a watchtower, a guarded gate and flank breaches. Castles arrive at difficulty 5.
- Difficulty 4 leaves the bombard between two manors unguarded. Players can draw around it inside its minimum range. Difficulty 5 combines artillery with a guarded fort. Difficulty 6 drops both for a breather.
- Difficulty 7 introduces a bridge and a dry flank. Difficulty 8 adds barracks, and difficulty 9 pairs a workshop with artillery. Difficulty 10 combines a fully moated fort, artillery, an arsenal and another outpost.
- Later five-level waves vary the fort, moat and support mix. Budget one guard slot for each barracks, including its first deployment in the difficulty estimate. Place workshops within reach of a keep and arsenals within reach of an active guard.
- Place [watchtowers, hospitals and village houses](../src/generation/outskirts.ts) last, around the strongholds. Leave two ranks of attack space around each, keep roads and recruit routes open, and never hide one building behind another.
- Keep the central lane clear of courtyards, walls and water so both sides of each outpost remain open to the brush. Leave room beyond the gate for defenders, deployment and drawing.

## Defenders and land

For standalone generator calls without a map location, humans defend grassland on difficulties 1–2 and 6–8. Demons defend the inferno on difficulties 3–5. From difficulty 9 the seed chooses the occupants, with a one-in-five chance of fighting on the other race’s land. Keep these rolls separate from placement so the same settlement can change hands without moving a single post. Later waves open with a small secondary hut.

The [terrain generator](../src/generation/terrain.ts) bends lava into channels where grassland has lakes. Lava and basalt needles use the same movement and brush rules as water and trees. Thin glowing cracks in the ash are walkable. A moat follows the land, while walls and gateposts follow the occupants.

## Battlefield

Generate the [landscape](../src/generation/terrain.ts) after placing the defenses. Reserve room for attacks, guard patrols, bridge approaches and roads. Use the [hill contour](../src/contour.ts) to separate walkable plateau from exposed rock. A hidden drop blocks movement between high and low ground except through the slope. Flood from a keep to check access to the other sites and close isolated pockets to spawning. Each campaign road sets the bearing of one battle approach. A shared woodland field shapes the trees inside and outside the playable edge, with open verges along the approaches. The seed, difficulty and road bearings determine the battlefield layout. Screen size and orientation affect the camera.

## Inspecting battles

Use Debug to change the difficulty by 1, 5 or 10, or enter a number and press Enter. **Regenerate** changes the battle seed. **Defenders** and **Land** override individual settings. **Replay** restarts that battlefield. Map selections use the original generated settings. Record the seed, difficulty, defenders and land when reporting a layout.

**Force win** captures the current settlement and awards its usual first-win point. **Force loss** returns to the map with the same territory and points. Select the capital to retry an opening defeat. Adjust unspent upgrade points by one or five on the battlefield or world map.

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
5. Save the seed, generator version and resolved session configuration. Make generation deterministic for identical inputs so a level can be replayed and debugged even after the player progresses.
6. On victory, return to the world map. Choosing the next battle opens the [upgrade tree](game-design.md#endless-progression-between-sessions). The map seed and defending race do not change its paths.

## Later calibration

- Compare otherwise identical simulations with one dimension varied. Measure completion time, losses, viable army compositions and runtime cost. Use player results to refine the curves and check for combinations that make a session unwinnable.
- Defer automated balancing, personalized difficulty and a visual curve editor until the basic generator is playable.
