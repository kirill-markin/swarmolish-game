# Rendering

- Use a fixed-angle view with [pre-rendered directional sprites](https://www.ageofempires.com/news/age-empires-definitive-edition-3d-2d-game/). Export idle, run, attack and death animations from Blender in 16 directions. Vary stride phases and time attack frames to match hits.
- Pack frames into texture atlases. Draw visible units in batches with WebGL 2 instancing. Order sprites by their feet on the ground so troops pass correctly in front of and behind buildings.
- Split terrain into chunks. Cull chunks and sprites outside the camera view while keeping off-screen battles active. At distant zoom levels, simplify shadows, animation and effects without changing combat.
- Profile before introducing WebGPU or WebAssembly.
