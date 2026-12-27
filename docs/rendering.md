# Rendering

- Use a fixed-angle view with [pre-rendered directional sprites](https://www.ageofempires.com/news/age-empires-definitive-edition-3d-2d-game/). Export idle, run, attack and death animations from Blender in 16 directions. Vary stride phases and time attack frames to match hits.
- Give each unit type two [idle gestures](../src/rendering/idle.ts). Keep the feet planted and vary the timing by ground position so a crowd can wait without moving in unison. Movement and combat interrupt the gesture immediately.
- Pack frames into texture atlases. Draw visible units in batches with WebGL 2 instancing. Order sprites by their feet on the ground so troops pass correctly in front of and behind buildings.
- Animate a passing pair on opposite semicircles for five ticks. A lone archer runs straight through the ranks with duration based on distance. Use the same animated position for the sprite and its depth. Recover the path from the destination, facing, distance and start tick in one snapshot.
- Tint only the parts of units, projectiles and impacts hidden by solid structures. Use the same team colors behind keeps, towers, outposts, walls and gateposts. Leave openings, rubble and shadows clear, and keep health bars and attack warnings visible.
- At 75%, 50% and 25% health, keeps, bombard towers and [outposts](../src/rendering/outposts.ts) show progressively broken masonry. Repairs restore the corresponding silhouette. Side flames mark critical damage. Only the bright central flame signals Fire arrows.
- Stone chips and collapses follow simulation ticks, continuing through the victory reveal. Reduced motion skips debris and shows settled rubble and steady flames. [Demolition sounds](../src/audio.ts) start after user input, combine simultaneous hits and stop on pause or replay. The gear menu mutes them across levels.
- Split terrain into chunks. Cull chunks and sprites outside the camera view while keeping off-screen battles active. At distant zoom levels, simplify shadows, animation and effects without changing combat.
- Profile before introducing WebGPU or WebAssembly.
