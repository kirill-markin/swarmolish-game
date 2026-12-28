# Brush and spawning

Use the unit brush in the original *Cossacks* map editor as the interaction reference. A sweep lays down a line of troops. Holding still feeds a continuous column into battle as each soldier runs off and frees the spot.

- Pan with WASD, arrows, the screen edges or a middle-button drag. On touch, tap the four arrows to drag the map. Tap the button again or select a tool to resume drawing. The camera stops at the forest edge and leaves space above the hotbar.
- Tap a hotbar slot or press its digit. Selecting an empty slot puts the wand away and stops the current stroke. The eraser starts on 1, infantry starts selected on 2 and archers unlock on 3. Drag an icon to move it or swap with another. Keep assignments and manual selections across replays and levels.
- Select a new recruit for its first settlement only, using the first free slot if its usual slot is taken. Restore the previous selection at the next settlement unless the player picked a tool.
- Switching tools during a stroke changes subsequent samples. Erasing frees the ground immediately as friendly troops shrink into sparks. It causes no casualties or death effects. Reserves only widens summoning strokes.
- Try to spawn on press. While held, retry at the cursor every simulation tick, even without mouse movement. With Reserves, holding still adds a pair of flanking spawn points after half a second and another pair after a second. Moving resets the width. Stop on release or cancellation.
- Capture the pointer and use intermediate samples when available. Convert samples to world coordinates using the camera at input time. Fill each segment at regular world-space intervals so fast strokes leave no gaps and zoom, mouse polling rate and FPS do not set troop density.
- Check the unit's ground footprint against terrain and nearby units, including those placed earlier in the same tick. Skip occupied spots without moving the spawn elsewhere or banking missed spawns.
- Let new units move on their first tick. If a queue reaches the brush, spawning pauses naturally until space opens.
- The cursor marks protected ground. A live fortified keep protects the entire courtyard from spawning, even after a wall falls.
