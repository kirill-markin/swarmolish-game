# Swarmolish

**Draw an army. Watch it tear down a castle.**

Swarmolish is a real-time strategy game you play with a brush. Drag across the grass and a line of tiny soldiers charges into battle. When a guard turns to face them, draw another line behind him. Reinforcements are unlimited.

**[Play Swarmolish in your browser](https://swarmolish.vercel.app/)** · No download or account needed

[![Blue infantry surround the guard at a castle bridge while green archers rain fire on the village and watchtower.](docs/screenshots/castle-siege.png)](https://swarmolish.vercel.app/)

## Try a circle around the first hut

Draw a loop on open ground with your mouse or finger. Watch the infantry close in from every side. Even the hut shoots back. Hold still on a clear patch to keep sending soldiers as fast as they can run out of the way.

![Two rings of freshly drawn infantry converge on the first hut.](docs/screenshots/first-attack.png)

Your troops pick targets, move and fight on their own. **Destroy every building and defeat every guard** to win. If your whole army falls, keep drawing. Open the gear menu to see what's left.

Your first victory unlocks **archers**. Try drawing infantry close to the next guard, then sweep a line of archers behind them. Archers back away when enemies get too close, so leave them room.

## How to crack a fortress

You can't draw inside a defended courtyard. Send infantry across the bridge, or look for a dry flank where they can break through the wall. Archers can fire across water if they have a clear shot through a gate or breach. When the keep falls, the remaining walls come down with it.

| What you see | What to try |
| --- | --- |
| A guard raising his sword | The circle marks where the blow will land. Draw troops on his other side. |
| A watchtower picking off the front line | Surround it first to clear a safer route to the gate. |
| A bombard tower shelling the crowd | Draw infantry inside the white ring, too close for the cannon to aim. |
| Guards coming back or recovering health | Destroy the barracks to stop reinforcements and the hospital to stop healing. |
| Guards striking faster or buildings recovering | Take out the arsenal to slow the guards or the workshop to stop repairs. |

## Build your army between battles

After your second win, choose **Shield wall** to let each infantry soldier survive one lethal hit, or **Fire arrows** to set buildings ablaze.

![The second victory screen with Fire arrows selected alongside Shield wall.](docs/screenshots/upgrade-choice.png)

Later choices stack. Pair **Multishot** with **Fire arrows** to ignite two buildings in one volley, or take **Sappers** so one breach brings down neighboring wall sections. **Reserves** widens the stream of troops when you hold still. With **Last blast**, fallen infantry explode and damage nearby enemies.

From your sixth win, you can also train your army. Each skill has five ranks, covering attack speed, movement, shields and bow range against buildings.

**Next Level** locks in your pick for the rest of the run. **Replay** lets you try the same map again with your previous army and the same reward choices. The game keeps generating new battles even after you've earned every upgrade.

**Refreshing the page starts a new run** with new maps and a fresh army.

## Controls

| Action | Mouse, keyboard or touch |
| --- | --- |
| Summon troops | Drag to draw a line or hold to send a steady stream. |
| Switch tools | Tap a slot or press its number. By default, `1` selects infantry, `2` archers once unlocked, and `0` the eraser. |
| Remove friendly troops | Drag the eraser over them. They don't count as fallen. |
| Change shortcuts | Drag an icon to another slot. |
| Move around a large map | Use WASD, arrow keys, the screen edges or a middle-button drag. On touch, tap the four arrows, drag the map, then select a tool. |
| Pause, check battle stats or mute sounds | Open the gear menu or press `Esc`. |
| Restart the current battle | Choose **Restart** in the menu or press `R`. |

## Run locally

Use Node.js 22.12+ and a browser with WebGL 2 and Canvas 2D.

```sh
git clone https://github.com/kirill-markin/swarmolish-game.git
cd swarmolish-game
npm ci
npm run dev
```

Open the local URL Vite prints. Press the backtick key to hide or show the [debug panel](docs/procedural-generation.md#inspecting-levels). To type-check and build the game without the panel, run `VITE_DEBUG=false npm run build`. Vite writes the result to `dist/`.

The [simulation](docs/simulation.md) runs in a Web Worker. The [renderer](docs/rendering.md) draws snapshots of the battle. See [game design](docs/game-design.md) and [brush controls](docs/brush.md) for the rules behind each stroke.
