# Rendering

- Use a fixed-angle view with [pre-rendered directional sprites](https://www.ageofempires.com/news/age-empires-definitive-edition-3d-2d-game/). Export idle, run, attack and death animations from Blender in 16 directions. Vary stride phases and time attack frames to match hits.
- Give each unit type two [idle gestures](../src/rendering/idle.ts). Keep the feet planted and vary the timing by ground position so a crowd can wait without moving in unison. Movement and combat interrupt the gesture immediately.
- [`npm run sprites`](../scripts/sprites.ts) paints the sprite sheets, and `npm run dev` and `npm run build` start with it. The capital uses a cut-down scenery sheet and a starter sheet with the chosen Peasant or Imp. Later battles load scenery and unit sheets independently.
- Pack frames into texture atlases. Draw visible units in batches with WebGL 2 instancing.
- **Lower on the screen means closer to the camera.** At every overlap, draw the object with the lower ground contact in front, regardless of type or creation order. Compare feet, trunk roots and building bases, even off screen. A tree inside the northern edge must cover the forest behind it.
- Use the projected ground position for flying objects and impacts. Height changes where the sprite appears. Attached parts and effects share their parent’s depth. Keep the same back-to-front order when blending translucent or obscured sprites.
- Animate a passing pair on opposite semicircles for five ticks. A lone archer runs straight through the ranks with duration based on distance. Use the same animated position for the sprite and its depth. Recover the path from the destination, facing, distance and start tick in one snapshot.
- Light the field from the upper left. Bake small scenery shadows into the terrain and draw [pixel shadows](../src/rendering/shadows.ts) for moving and destructible objects beneath the sprites. Keep the darkest overlapping shadow, leave gate openings clear and use the projectile height to place its shadow. Check the result in [the visibility scene](../tests/occlusion.html).
- Give every upright obstacle a sprite in the scenery depth pass, including [trees, the border forest and mountain peaks](../src/rendering/landscape.ts), buildings, walls and gateposts. Bake only ground details and static shadows into the terrain.
- Dim and tint only the pixels of units, projectiles and impacts behind solid scenery. Use the same team colors everywhere. Leave gaps, openings, rubble and shadows clear. Draw health bars and attack warnings above the scenery.
- For each new obstacle, check a unit behind it, in front of it and partly exposed in the [visibility scene](../tests/occlusion.ts). Also overlap two obstacles in reverse draw order and pan until their bases leave the screen.
- Show [damage numbers](../src/rendering/numbers.ts) at each contact, gold for damage dealt and coral for damage taken. Show whole HP lost after protection and overkill. The smallest hit deals 1 damage. Let numbers overlap as they fan upward from the impact and slow down. Draw newer hits on top. With reduced motion, fade in place.
- Show a building's health bar for 2.5 seconds of game time after each hit or repair. Hidden bars leave room for nearby guard bars.
- Show each building’s job in its art and motion: forge and crane at the workshop, beds at the hospital, weapon racks at the barracks, turning mill sails and chimney smoke. Draw new ones with the [architecture toolkit](../src/rendering/architecture.ts) and register their frames in the [sprite sheet layout](../src/rendering/sheet.ts).
- At 75%, 50% and 25% health, keeps, bombard towers and [other buildings](../src/rendering/outposts.ts) show progressively broken masonry. Repairs restore the corresponding silhouette. Side flames mark critical damage. Only the bright central flame signals Fire arrows.
- Stone chips and collapses follow simulation ticks, continuing through the victory reveal. Reduced motion skips debris and shows settled rubble and steady flames.
- [Battle sounds](../src/audio.ts) start after user input and stop on pause or replay. The gear menu mutes them across levels. Compare impact counters across snapshots to group volleys and prioritize destruction. Fire damage stays quiet until collapse. Shuffle [synthesized variations](../src/impacts.ts) by weapon and material and reuse each buffer across levels.
- Choose [unit frames](../src/rendering/unit-sheet.ts) by each unit’s race and settlement art by the defender’s race and each structure’s material. Apply [infernal architecture](../src/rendering/hellworks.ts) before cutting damage frames. Draw tier-specific heads at their body’s depth. Both scenery sheets carry trees and basalt needles so [the land](../src/rendering/inferno.ts) can change independently.
- Paint the ground once per level in world coordinates, in [a worker](../src/rendering/grounds.ts). Until it is ready, show a [plain ground](../src/rendering/sketch.ts) with every obstacle and road in place, then fade the painted one in over it. Pan the cached bitmap and project sprites from the same camera origin. Keep off-screen battles active.
- Profile before introducing WebGPU or WebAssembly.

## Pseudo-3D terrain

Use *Cossacks: European Wars* as a visual reference for [hills and gorges](https://www.gamewatcher.com/cossacks-european-wars/screens) and [coastlines](https://store.steampowered.com/app/4880/Cossacks_European_Wars/). Keep Swarmolish’s pixel scale, colors and upper-left light.

- Use the battlefield’s fixed viewing angle on the world map. Raise shaded ridges over their foothills and keep roads and settlement bases at ground level. Project the tiles, roads, borders and settlement bases from the same ground coordinates.
- Read the land as a continuous surface. Carry grass over the lip of a plateau, expose rock on the near face and keep the road visible through the slope. A ravine reverses the light pattern, with a far wall that darkens toward the floor.
- Shape [mountains](../src/rendering/ridge.ts) as connected ridges with fine pixel edges, broad sunlit faces, shaded folds and grassy feet. Sort each battle ridge slice at its own foothill. Anchor the world map’s rock pixels in world coordinates so their facets continue across tile seams.
- Use the same tilt and upper-left light for [round tree crowns and tiered pines](../src/rendering/foliage.ts).
- Follow the [shore](../src/rendering/relief.ts) with a broken waterline, pale shallows and darker open water. Keep ripples horizontal and give straight moat banks the same depth cues.
- Bake beveled roads and recessed water into the world tiles. Draw raised bridge decks and conquest highlights over the tiles, and keep settlement art centered on each road junction.
- Paint world tiles in workers and reuse cached tiles while the next scale paints. Overlap tiles with irregular feathered edges. Keep the terrain grid aligned across scales and battle crops.
- Zoom freely around the cursor or pinch center. Replace markers with intact buildings in the close view. Share district paths, plots, moats and vegetation with the battle.
- Mark captured sites with town pennants and routes in the player color. Mark attacks in gold and island crossings with dashes.
- Blend grass into ash and granite into basalt across the same terrain. Keep rivers and lakes continuous across biomes and confine lava to separate basins.
- Check silhouettes at play scale against the [terrain grid](../src/terrain.ts). The brush and troops use the original cells even where the art rounds a corner.
