# Brush and spawning

Use the unit brush in the original *Cossacks* map editor as the interaction reference. A sweep lays down a line of troops. Holding still feeds a continuous column into battle as each soldier runs off and frees the spot.

- Tap a hotbar slot or press its digit. Infantry starts on 1, archers unlock on 2 and the eraser starts on 0. Drag an icon to move it or swap with another. Keep assignments and selection across replays and levels. Select each new recruit on unlock, using the first free slot if its usual slot is taken.
- Switching tools during a stroke changes subsequent samples. Erasing removes friendly troops without casualties or death effects. Reserves only widens summoning strokes.
- Try to spawn on press. While held, retry at the cursor every simulation tick, even without mouse movement. With Reserves, holding still adds a pair of flanking spawn points after half a second and another pair after a second. Moving resets the width. Stop on release or cancellation.
- Capture the pointer and use intermediate samples when available. Convert samples to world coordinates using the camera at input time. Fill each segment at regular world-space intervals so fast strokes leave no gaps and zoom, mouse polling rate and FPS do not set troop density.
- Check the unit's ground footprint against terrain and nearby units, including those placed earlier in the same tick. Skip occupied spots without moving the spawn elsewhere or banking missed spawns.
- Let new units move on their first tick. If a queue reaches the brush, spawning pauses naturally until space opens.
- A live fortified keep protects the entire courtyard from spawning, even after a breach. Draw outside an intact section, less than 40 units from its centerline, to order a breach. This leaves room for infantry behind three packed archer ranks. Draw farther out or opposite the gate to send troops toward ordinary targets. The cursor marks protected ground and breach strokes.
