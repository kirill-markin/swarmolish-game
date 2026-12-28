# Rendering

- Use a fixed-angle view with [pre-rendered directional sprites](https://www.ageofempires.com/news/age-empires-definitive-edition-3d-2d-game/). Export idle, run, attack and death animations from Blender in 16 directions. Vary stride phases and time attack frames to match hits.
- Give each unit type two [idle gestures](../src/rendering/idle.ts). Keep the feet planted and vary the timing by ground position so a crowd can wait without moving in unison. Movement and combat interrupt the gesture immediately.
- Pack frames into texture atlases. Draw visible units in batches with WebGL 2 instancing. Order sprites by their feet on the ground so troops pass correctly in front of and behind buildings.
- Animate a passing pair on opposite semicircles for five ticks. A lone archer runs straight through the ranks with duration based on distance. Use the same animated position for the sprite and its depth. Recover the path from the destination, facing, distance and start tick in one snapshot.
- Light the field from the upper left. Bake small scenery shadows into the terrain and draw [pixel shadows](../src/rendering/shadows.ts) for moving and destructible objects beneath the sprites. Keep the darkest overlapping shadow, leave gate openings clear and use the projectile height to place its shadow. Check the result in [the visibility scene](../tests/occlusion.html).
- Tint only the parts of units, projectiles and impacts hidden by solid structures. Use the same team colors behind keeps, towers, outposts, walls and gateposts. Leave openings, rubble and shadows clear. Draw health bars and attack warnings above the scenery.
- Show a keep, tower or outpost's health bar for 2.5 seconds of game time after each hit or repair. Hidden bars leave room for nearby guard bars.
- At 75%, 50% and 25% health, keeps, bombard towers and [outposts](../src/rendering/outposts.ts) show progressively broken masonry. Repairs restore the corresponding silhouette. Side flames mark critical damage. Only the bright central flame signals Fire arrows.
- Stone chips and collapses follow simulation ticks, continuing through the victory reveal. Reduced motion skips debris and shows settled rubble and steady flames.
- [Battle sounds](../src/audio.ts) start after user input and stop on pause or replay. The gear menu mutes them across levels. Compare impact counters across snapshots to group volleys and prioritize destruction. Fire damage stays quiet until collapse. Shuffle [synthesized variations](../src/impacts.ts) by weapon and material and reuse each buffer across levels.
- Paint the ground once per level in world coordinates. Pan the cached bitmap and project sprites from the same camera origin. Keep off-screen battles active.
- Profile before introducing WebGPU or WebAssembly.
