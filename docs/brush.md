# Brush and spawning

Use the unit brush in the original *Cossacks* map editor as the interaction reference. A sweep lays down a line of troops. Holding still feeds a continuous column into battle as each soldier runs off and frees the spot.

- Pan with WASD, arrows, the screen edges or a middle-button drag. On touch, tap the four arrows to drag the map. Tap the button again or select a tool to resume drawing. Zoom with the wheel or pinch. When the brushes disappear, dragging pans directly. At drawing scale, strokes can cross from a settlement into open ground.
- Tap a hotbar slot or press `1`–`9` or `0`. The eraser starts on `1` and the selected Peasant or Imp starts on `2`. New recruits fill the first free slots. Drag icons to rearrange them. Open **Army** (`B`) to select any unlocked troop, including those without a slot. Selecting an empty slot puts the wand away and stops the stroke. Assignments and manual selections carry across battles in the same page session.
- When a battle first shows recruits in the current page session, select the last new recruit in roster order. This lasts until the player selects a tool or changes settlements. Reloading starts a fresh page session, so already unlocked recruits can be selected this way.
- A greatsword or legendary summon starts a cooldown for that troop type after successful placement. The hotbar and Army picker show time remaining. Switching tools or erasing troops leaves the timer running in battle time. Restarting the battle makes every troop ready again.
- Switching tools during a stroke changes subsequent samples. Erasing frees the ground immediately as friendly troops shrink into sparks. It causes no casualties or death effects. Reserves only widens summoning strokes.
- Try to spawn on press. While held, retry at the cursor every simulation tick, even without mouse movement. With Reserves, holding still adds a pair of flanking spawn points after half a second and another pair after a second. Moving resets the width. Stop on release or cancellation.
- Capture the pointer and use intermediate samples when available. Convert samples to world coordinates using the camera at input time. Fill each segment at regular world-space intervals so fast strokes leave no gaps and zoom, mouse polling rate and FPS do not set troop density.
- Check the unit's ground footprint against terrain and nearby ground units, including those placed earlier in the same tick. Skip occupied spots without moving the spawn elsewhere or banking missed spawns.
- Let new units move on their first tick. If a queue reaches the brush, spawning pauses naturally until space opens.
- The cursor marks protected ground. A live fortified keep protects the entire courtyard from spawning, even after a wall falls.
