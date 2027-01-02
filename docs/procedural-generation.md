# Procedural generation

## World map

### Zoom across scales

Keep the seed and [map layout](../src/generation/campaign-base.ts) together across saves, planning, preview and battles. Preserve the bounds, addresses, terrain and settlement geometry of layouts 3–12 so unfinished battles in those campaigns still match their defenders and buildings.

New campaigns use layout 13. Free Play uses layout 12. Shift the [world bounds](../src/generation/world-grid.ts) so the capital lies between 25% and 75% along each axis. The [campaign opening](../src/generation/campaign-start.ts) requires a large connected landmass after lakes form. Keep this rule separate from general terrain generation so other modes can allow island starts.

The [relief generator](../src/generation/world-relief.ts) varies landform scale, fragmentation, sea level, relief and rainfall continuously by seed. Keep the outer ocean, let drainage follow the terrain, and derive biomes and inhabitants from local conditions. Avoid map templates. Only the giant cities have a guaranteed count per faction. Regional clustering varies independently of local site suitability. Compare density per unit of dry land across seeds.

The [opening clearing](../src/generation/opening-level.ts) can start before the planner finishes. Share its trail and groves with the planner. Keep the western trail and its shoulders clear for the [Peasant raid](game-design.md#battle-guidance). All settlements are playable regardless of road connections.

Keep both wizard starts in one glade behind the treeline, with space to walk out. Blend the small trees into the surrounding forest along an uneven, seeded edge. Preserve the grove recorded in older checkpoints. The [world planner](../src/generation/wizard-route.ts) routes the wizard through the same terrain in small batches, including at overview zoom. Prefer bridges but allow magical water crossings so islands remain reachable. End on open land outside buildings and fortifications.

Zoom and pan continuously across [detail levels](rendering.md#zoom-and-detail-levels). The first [tile level with individual buildings](../src/rendering/atlas-tiles.ts) shows animated troops and enables troop brushes. [Combat](simulation.md#simulation) continues across this threshold. Once [zoom unlocks](game-design.md#battle-guidance), Home centers the wizard at the closest settlement-icon zoom. Zooming in slightly reveals troops.

On reload, restore the tab’s [camera position and zoom](../src/input/camera-save.ts) within current tutorial and screen limits. If the view is missing, invalid or from another campaign, use the Home destination without completing the Home lesson. The battle checkpoint is independent of the camera.

Outside its lesson, pulse Home briefly only after the player pans or zooms rapidly back and forth for several seconds. Stop when movement slows or stops. Leave a long pause between reminders.

The [world plan](../src/generation/world-network.ts) links a coast and drainage network to biomes, ridge footprints and settlements. Roads route around lake shores, lava and ridge bases. The [atlas painter](../src/rendering/world-ground.ts) and [settlement district](../src/generation/world-settlements.ts) use the same seeded scenery. Mountain silhouettes rise above the movement plane, and their foothills supply the depth order in battle.

The planner builds the drainage graph and roads once, then prepares battle grids for visible settlements on demand. The planner sends the terrain and path vertices directly to atlas workers, which rebuild their local road indexes. Districts take a cropped copy of the same lake samples and river segments into battle. Keep visual sampling on the [world-aligned grid](../src/rendering/world-samples.ts) so palette changes, brush marks and peaks stay in place when a tile or battle uses a different origin. Reserve impassable terrain in the generator before placing roads and buildings. Screen-space details such as blades of grass need no simulation cells.

| Landscape | Conditions that can produce it |
|---|---|
| Archipelagos and open sea | Broken shallow shelves next to deeper ocean, with enough variation in local relief to leave smaller islands in some areas. [Factorio terrain postmortem](https://www.factorio.com/blog/post/fff-401) |
| Forested river valleys and coastal plains | Runoff from higher land converges in valleys. Moist low ground near outlets supports floodplains, estuaries and marshes. [NOAA estuaries](https://oceanservice.noaa.gov/education/tutorial_estuaries/est04_geology.html) |
| Lake districts and wet meadows | Low relief, a wet climate and closely spaced depressions. These can occur inland as well as near a coast. [EPA prairie potholes](https://www.epa.gov/wetlands/prairie-potholes) |
| Dry basins and rocky ranges | Dry climate in enclosed lowlands separated by ranges. Closed basins can also hold lakes. [USGS Basin and Range](https://pubs.usgs.gov/ha/ha730/ch_b/B-text2.html) |
| Alpine slopes, snowfields and cold coasts | Elevation lowers temperature and separates forest from exposed high ground. Steep valleys meeting the sea are also a reference for future fjord terrain. [NPS glacial valleys and fjords](https://www.nps.gov/articles/ushapedvalleysfjordshangingvalleys.htm) |
| Karst plateaus and springs | A future geology layer can put sinkholes, disappearing streams and springs in the same limestone country. [USGS karst landscapes](https://pubs.usgs.gov/publication/sir20205030) |

## Campaign settlements

Keep the capital clearing and the village at the end of its western trail fixed. In new campaigns, reserve one Human Metropolis nearby and a Farmstead in the opposite direction. The city is a goal to return to later. Its ordinary defenses repel the starting army. Players can attempt the siege at any time under the usual attack rules.

From Campaign layout 13, reserve two more nearby Villages. Leave them unwalled to fit [different building counts](../src/generation/level.ts). Across the map, keep Farmsteads and Villages entirely wooden for both factions, including after rebuilding. Stone can appear from Town scale onward, independent of the player's upgrades.

Before placing ordinary sites, [reserve a giant Metropolis](../src/generation/capitals.ts) in each faction’s home biome. A seed can add one more. Keep these cities well apart and outside the opening area. Each occupies one district, with one alarm and capture objective, and [two guardians](game-design.md#colossi).

Elsewhere, [rank sites](../src/generation/settlement-rank.ts) by road connections, dry land, relief, spacing and seeded variation. Widely spaced citadels favor well-connected sites. Larger neighbors are more likely near them. The [defense tier](../src/generation/settlement-size.ts) depends on local size and seed. The planner [scores the occupied district](../src/generation/world-settlements.ts) for overview landmarks in the background and for other sites on demand. Use the recorded layout for a saved battle. Keep patrols, live damage and reinforcements out of the rating.

After ranking, [reserve local landforms](../src/generation/settlement-land.ts) without moving campaign sites. A tributary joins an existing river where roads can reach the home bank. A cross-river district has one bridge shared by the atlas, roads and collision grid. Keep lots and their entrances on the same bank. In high country a pair of ridges can frame a valley. At some castles and strongholds an impassable ridge replaces the northern wall.

[Settlement growth](../src/generation/settlement-growth.ts) varies by seed and scale. Most farmsteads stay compact. Long streets follow a trade route, valley or river. Other plans group lots around two centers or extend a lane to outlying homes and lookouts. A shorter perimeter can protect just the core. Choose these patterns during generation and share the street plan with the atlas.

Metropolises grow on widely spaced road hubs with room for an extended gate district. Layouts through 5 keep their smaller perimeter and 250-building limit. Promote smaller sites along their approaches into separate Outposts with their own alarm, capture and reward. Keep existing cities, fortresses and citadels. Favor both factions when the seed permits.

From layout 10, [survey the approaches](../src/generation/city-wards.ts) before adding outer quarters to giant cities and spacious smaller cities. Fit a peak, lake or lava basin between streets and keep the terrain obstacle in both the atlas and battle. Where a clear [tributary](../src/generation/city-river.ts) can reach the river network, carry the waterfront road across it on a bridge. Vary the directions and lengths of the giant city's outer streets. Distribute occupied lots across the quarters and [group trades](../src/generation/quarters.ts) around local landmarks.

In Campaign, the western village is an exception to the usual building counts. A wooden hut and a [distant windmill](../src/generation/settlement-plan.ts) with grain fields share a small Human guard. Free Play uses the usual village lots.

For [Kingdom](game-design.md#kingdom-magic), derive the [growth ceiling](../src/generation/town.ts) from the original site, terrain and space between neighbors. A small settlement can have room to grow beyond its initial scale. The Metropolis upgrade lets the current capital grow one step further where space allows. A former capital keeps its built level. Reserve Metropolis scale for sites with a Metropolis footprint. A [legendary strike](../src/generation/impact-sites.ts) can cross unbuilt land. Reject a proposed town layout that would put a structure on a permanent crater or lake, and warn the player before charging for it. Earlier lakes keep their original shorelines and growth rules.

On each raise or conversion, regenerate the district from the versioned world seed, site ID, faction and level. Use the same streets, lot and defense generators for both sides. The opening clearing and western village scripts apply only before rebuilding. Preserve the site center, geography and regional roads. Replace local streets, buildings and garrisons together across the atlas, battle and navigation grids. Move the wizard and summoned troops off blocked ground. Save no construction history.

Initial enemy building counts include the central stronghold and suburbs. Terrain and available parcels constrain each roll. Rebuilt settlements use their current level. See the [placement budgets](../src/generation/level.ts).

| Scale | Map labels | Buildings |
|---|---|---:|
| Farm | Farmstead | 1–4 |
| Village | Village | 5–15 |
| Town | Town, Castle, Stronghold, Outpost | 15–35 |
| City | City, Fortress | 35–110 |
| Citadel | Citadel | 80–190 |
| Metropolis | Metropolis | 210–320, 320–520 with a landmark |
| Giant city | Metropolis | 650–850 |

1. [Survey the terrain](../src/generation/settlement-plan.ts). Walls surround castles, strongholds, fortresses and citadels, plus some villages, towns and cities. Walled citadels and some fortresses also enclose the keep, sometimes with a moat. Align the long wall with gentler slopes and inset the plan if necessary for dry ground. Reserve broad frontages before choosing gate positions. [Perimeter geometry](../src/city-wall.ts) mixes diagonal, horizontal and vertical spans with unequal corners and recessed flanks. Full-size citadels can have a stone ward inside a wooden perimeter, with an armored keep. Some divide the outer neighborhoods with two gated walls.
2. [Cut regional roads](../src/generation/settlement-roads.ts) at the district edge. Retain both ends of a through road and its paving alignment. Group approaches by side and favor the best road for the main entrance. One to four exterior gates lead to the plaza, secondary streets and lanes. Bend the lane around a broad frontage and route each avenue through the matching ward gate. Use the same survey for atlas roads and battle terrain.
3. [Lay out parcels](../src/generation/settlement-lots.ts) along streets, leaving gate approaches and attack space clear. Favor interior rows with grouped suburbs outside. Leave room between successive walls for smaller civilian lots. On some maps a winding side lane ends at a mill yard with fields.
4. [Populate the selected lots](../src/generation/outskirts.ts) using the [defense budget](../src/generation/level.ts). Fit support sites near beneficiaries and producers beside a clear [exit and post](../src/generation/recruits.ts). Connect occupied frontages to the streets. Homes remain the most common buildings. Favor markets near the plaza, inns beside gate roads and granaries near mills. Extra civilian buildings add objectives without adding garrisons or recruits.

In a Metropolis every defensive line closes on itself. Give each [guardian](game-design.md#colossi) a separate sun mosaic for Humans or a ring of volcanic runes for Demons. Grow the city toward gentler terrain. Offset the keep and wrap the inner wall around the market. Extend the middle wall and its moat around uneven gate districts. Extend the outer wall farther on one side for a second market. Group specialty buildings around their squares. Detached guard posts along the roads share the city’s alarm and capture objective. Every Metropolis has separate [moats](../src/city-moat.ts) around the armored keep and middle wall with bridges at the gates. Share the same geometry across rendering, pathfinding and [breach access](brush.md). Spread archers along each wall and cover gates with watchtowers and bombard fire.

From layout 11, run a broad [paved avenue](../src/generation/settlement-avenue.ts) inside the outer wall of each Metropolis. Connect parallel residential streets through short side streets. Before placing homes, [reserve towers](../src/generation/city-batteries.ts) inside corners and cover exposed neighborhoods near water and mountains. Cluster barracks at a drill yard. Giant cities have several parade grounds with different troop formations.

From layout 12, reserve two to four parade grounds per ordinary Metropolis and one per non-colossal unit in each giant city. Give each formation a patrolling officer. Reserve [matching training buildings and exits](../src/generation/regiments.ts) before housing in giant cities, including rebuilt ones. Allocate homes along each suburban lane before filling the remaining lots. Leave roads between settlements open.

Each [fortified suburb](../src/generation/outwork.ts) can replace a residential branch on the approach to a fortress, citadel or metropolis. Giant cities can fit up to four. Reserve space before placing homes. Keep through roads clear and connect the drill yard through its own gates. Breaching this perimeter opens only the yard. Its towers, patrol and buildings belong to the parent settlement.

From layout 8, favor occupied lots inside walls. Shift a small parcel toward a bend only if it retains a clear frontage. Prefer watchtowers near separate turns within reach of the gates. Preserve specialized defenses at crossings, outposts and bastions.

Reserve [public squares](../src/generation/settlement-squares.ts) before assigning lots. Cluster shops and stalls at markets, wells and civic buildings at plazas, and [military formations](../src/generation/street-garrison.ts) and military buildings around parade grounds. Keep the route between gates clear.

## Battle difficulty

The campaign starts with the [clearing raid](game-design.md#battle-guidance). The examples below describe the [standalone generator](../src/generation/level.ts). Campaign districts use their [local defense tier](#campaign-settlements) for the generator settings.

- Difficulty 1 has a lone hut. Difficulty 2 adds a guard and a housing site. Difficulty 3 introduces a manor with a watchtower, a guarded gate and breachable walls. At difficulty 5 the main stronghold becomes a castle and secondary strongholds can be manors, abbeys or castles.
- Difficulty 4 puts a bombard tower between two manors with no standing guards. It can shell attackers at its base. Difficulty 5 combines artillery with a guarded fort. Difficulties 1–5 keep every required structure wooden, including artillery. Break the wooden doors even when the rampart needs siege damage. Difficulty 6 drops the fortifications and artillery for a breather.
- Difficulty 7 introduces a faction support or production site and a partial moat with a bridge and a dry flank. Difficulty 8 adds barracks, and difficulty 9 pairs a workshop with artillery. Difficulty 10 combines a fully moated fort, artillery, support and production.
- Later five-level waves vary the fort, moat and production mix. The generator tier sets [recruit ranks and structure materials](../src/content/buildings.ts). Some larger settlements trade a housing site for a specialist producer. Each [placement role](../src/content/building-placement.ts) can offer several buildings or be omitted where optional. Keep retired buildings in the [definition catalog](../src/content/building-definitions.ts) for recorded layouts. Specialist producers are tried in placement order. Place support buildings within reach of a target they can help.
- In the sandbox, keep the central lane clear of courtyards, walls and water. Leave room beyond the gate for defenders, deployment and drawing.

### Adding a building

Add a [faction definition](../src/content/building-definitions.ts) with a [permanent ID](game-design.md#adding-a-unit), footprint, art and material schedule. Set any garrison, support, production plots and faction-local recruit IDs. Add it to the faction’s [placement choices](../src/content/building-placement.ts) where it should spawn. Keep its definition and historical aliases when removing it from placement so saved arenas can still draw it.

Run the sprite build and check generation at the difficulty where the building first appears. For producers and support buildings, inspect the recruit exit, standing post and support radius. The sprite build checks clearance and positive health for difficulty-one layouts. The opening clearing has no structures. Saved battles with buildings load their faction’s scenery sheet.

## Defenders and land

Campaign battles take the defending faction and biome from the settlement. For standalone generator calls, Humans defend grassland on difficulties 1–2 and 6–8. Demons defend the inferno on difficulties 3–5. From difficulty 9 the seed chooses the occupants, with a one-in-five chance of fighting on the other faction's land. Later waves can open with a small secondary hut.

[Biome profiles](../src/content/biomes.ts) supply the world climate bands, settlement names and default occupants. A biome selects battlefield landmarks, ground types and art recipes. A moat follows the land, while walls and gateposts follow the occupants.

Register a new biome with a [permanent ID](game-design.md#adding-a-unit), climate cutoff, settlement names, default occupant and both atlas and battlefield art choices. Reuse [ground profiles](../src/content/ground.ts) with the intended movement and sketch traits or register new ones with their own permanent IDs. Ground definitions assign movement independently of art. Water and lava share the same obstruction rule, as do trees and basalt needles. Keep saved IDs resolvable and check the distant map, close view and playable district.

## Battlefield

Build the [settlement district](../src/generation/world-settlements.ts) around its defenses. Sample world water, lava, ridge bases and bridges in world coordinates. Share streets, paths and moat banks across overlapping districts and reserve buildings, guard posts and routes before placing groves.

The standalone difficulty sandbox uses its own [terrain](../src/generation/terrain.ts) including [hill contours](../src/contour.ts). Retain support for these features when drawing previously recorded arenas.

From layout 9, a [building definition](../src/content/building-definitions.ts) can request a yard. The [lot planner](../src/generation/settlement-lots.ts) favors room between neighbors and can exchange a regular lot for a vacant one without changing the budget. The yard radius keeps groves back without blocking movement. Mills and field cauldrons fill it with staggered [grain fields or cinder beds](../src/generation/yard-plots.ts) after roads, defenses, posts and recruit aisles are fixed. Place only whole beds. They can lie on either side of a wall if they clear it completely.

From defense tier 5, [street garrisons](../src/generation/street-garrison.ts) can cover producers, towers and the keep with fixed posts and [seeded patrols](../src/generation/street-patrol.ts). Mix short watches with longer walks that turn at shared street endpoints and circuits of clear squares. Extend routes after placing the garrison to preserve saved guard slots. From defense tier 7, place infantry pairs on opposite flanks of suitable entrances. Check patrols with gates closed and keep wards and support in reach. Give smaller settlements uneven street lengths and occasional squares. Reserve strips on broad avenues. Place [street furniture and ornaments](../src/generation/neighborhood.ts) after plots and final posts, clear of movement paths.

Grow [small courtyards](../src/generation/courts.ts) around markets, walls and long streets. Mix trade, military, workshop, civic, garden and farm groups according to the town seed. Share placement rules across factions. Choose one [faction motif](../src/content/ornaments.ts) per avenue, park or courtyard. Humans plant trees and Demons erect sculptures. Vary distances and props in the remaining spaces. These decorations never block movement or change the defense budget.

[Groves](../src/generation/world-trees.ts) share their seeded roots, size and species between zoom levels and battles. Dense stands of trees and basalt block continuous patches. The fringe leaves passable gaps between individual roots. Reserve the same clearances for roads, buildings and guards in the atlas and simulation. Keep wild trees outside walls and thin them between neighboring buildings, including unwalled streets and suburbs. Preserve recorded forest cells in saved battles.

### Checkpoint recovery

The [campaign store](../src/campaign-save.ts) starts fresh once when IndexedDB upgrades to version 6. Keep newer saves loadable. Store permanent [terrain impacts](../src/generation/impact-terrain.ts) with campaign progress and record their battle outcomes in the same transaction. Rebuild the spatial index on load. Redraw affected map tiles and keep untouched areas cached.

The [campaign](../src/generation/opening-level.ts) and [standalone](../src/generation/level-recipe.ts) generator versions are separate from world layout 3 and the [arena format](../src/battle-checkpoint.ts). Save one resolved starting arena with the campaign when durable progress changes. Rebuild pursuit grids from the layout. [Battle saves](../src/live-save.ts) track changes separately by settlement. Older checkpoints without battle state start at tick zero. Preserve the original raid direction and grove for saved openings. A checkpoint without an arena uses the migrated site.

Read arena v1 and v2 with their original limits. All formats preserve terrain runs, road samples, fields, building footprints, materials, garrisons, posts, patrols and reserve links. Use v3 for larger layouts, streets or plain city walls. Arena v4 adds four signed corner trims and an optional inner ward with gate indices, material, health and a district split flag. Arena v5 uses the shaped perimeter with a cliff in place of its northern face. Arena v6 records a profile 3 city and an explicit cliff flag. Arena v7 identifies Metropolis defenses and preserves the extended post list and moat layout. Arena v8 records projecting districts. Arena v9 also records the direction of growth. Arena v10 uses it to reconstruct extended outer districts and winding middle defenses. Arena v11 adds a detached perimeter to a recorded city. Arena v12 records multiple perimeters for a Metropolis. Walls before v6 retain profile 2. Verify continuous mountain cells across any missing face. Suppress new landforms at a recorded pre-21 site while preserving the reservations used to generate neighboring sites. Record street endpoints, widths, kinds and surfaces along with perimeter geometry, gate and tower indices and defenses.

[Validate](../src/restore-battle-checkpoint.ts) sizes, clearances and links before accepting a new checkpoint. A rejected write leaves the previous save intact. Keep unreadable saves intact during temporary play. Require explicit confirmation to reset a malformed save and reject unsupported future formats. [Queued writes and resets](../src/campaign-save.ts) check the campaign and revision so a stale tab cannot overwrite a reset.

Restore the recorded layout for battle, atlas, adjacent approaches and open-ground checks. Rebuild decorative world samples for generator versions 16–19. Street layouts replace the regional roads inside their circular cut. Pre-street arenas keep their whole rectangle, including the corners. Respect the original groves and straight western approach for versions 16 and 17 and individual roots for version 16.

Keep published [fort geometry profiles](../src/fort.ts) immutable. Generate both perimeter and keep diagonals with equal world X and Y steps. Check the [2:1 projection](visual-style.md#one-camera-and-one-pixel-grid) for roof clearance and adjacent wall endpoints. Keep bridges, navigation and sight lines in the same profile as the walls. A new profile with different wall dimensions needs matching wall art. Restored arenas use their recorded profile and generated health and damage. A sweep also keeps its recorded radius. A saved reserve can use the current training time for its producer, with the recorded time available when production is removed.

Keep building definitions used by recorded arenas addressable by ID when removing them from placement. A unit tombstone can name a compatible active defender in the same faction through `arenaReplacement`. The saved arena keeps the original ID. If the defender is unavailable, the player can use the campaign map and keep the arena until they draw at a settlement.

## Inspecting battles

Debug follows the settlement nearest the center of the camera at any zoom. Enter an available difficulty or step by 1, 5 or 10 to center the nearest uncaptured settlement of that difficulty. Steps skip gaps in the chosen direction. If all are captured, the closest one is shown. Jumping while the tutorial limits travel or attacks lifts those limits until Debug closes. Copy the world seed and include the settlement name when reporting a layout.

**Show ranges** marks firing, healing and repair distances at battle zoom. Collapse Debug to keep the overlay or close it to clear the overlay.

**Force win** claims the displayed settlement and awards its normal rewards. **Restart** resets only that unfinished battle and makes it the reload checkpoint. Both controls are disabled for captured settlements. Captures and adjustments to unspent upgrade points are saved.

**Skip all onboardings** turns off all remaining [lessons](game-design.md#battle-guidance) and saves the change. It is disabled when no lessons remain.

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

Treat these steps as design goals for future tuning.

1. Have the difficulty director set targets between sessions. Progression determines what is available, difficulty determines how hard it should be to win, and complexity limits how many mechanics the player must understand at once. Allow an easy late session with advanced units.
2. Select eligible dimensions using their curves, the player's available forces and recent level history. Introduce mechanics gradually. Give new unlocks a chance to shine before raising the challenge again. Keep the rules stable during play.
3. Design the tactical puzzle first. Choose targets and their relationships, then place them on the terrain, define where the brush can spawn troops and add decoration last.
4. Evaluate the resulting layout and interactions against separate difficulty, complexity and browser performance budgets. Reject layouts with insufficient spawning space, unreachable targets or defenses the available army cannot overcome.
5. Keep generation deterministic for identical inputs so previews agree with new battles. Record the generator version and resolved settings when debugging a layout.
6. Award points on capture and leave the [wizard’s upgrade tree](game-design.md#endless-progression-between-sessions) available on demand.

## Later calibration

- Compare otherwise identical simulations with one dimension varied. Measure completion time, losses, viable army compositions and runtime cost. Use player results to refine the curves and check for combinations that make a session unwinnable.
- Defer automated balancing, personalized difficulty and a visual curve editor until the basic generator is playable.
