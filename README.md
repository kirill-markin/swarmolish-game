# Swarmolish

**Draw an army. Watch it tear down a castle.**

Swarmolish is a real-time strategy game you play with a brush. Drag across the grass and a line of tiny soldiers charges into battle. When a guard turns to face them, draw another line behind him. Reinforcements are unlimited.

**[Play Swarmolish in your browser](https://swarmolish.vercel.app/)** · No download or account needed

[![Blue infantry surround the guard at a castle bridge while green archers rain fire on the village and watchtower.](docs/screenshots/castle-siege.png)](https://swarmolish.vercel.app/)

## Try a circle around the first hut

Draw a loop on open ground with your mouse or finger. Watch the infantry close in from every side. Even the hut shoots back. Hold still on a clear patch to keep sending soldiers as fast as they can run out of the way.

![Two rings of freshly drawn infantry converge on the first hut.](docs/screenshots/first-attack.png)

Your troops pick targets, move and fight on their own. **Destroy every building and defeat every guard** to win. If your whole army falls, keep drawing. Open the gear menu to see what's left.

## Expand your kingdom

The first hut becomes your capital. **Follow the gold road to the castle.** Your fifth victory opens the surrounding roads. After that, attack any settlement connected by road to your territory. Turquoise borders mark your kingdom. Each badge shows the difficulty of that location. Look for easier targets close to home or press deeper into grassland and inferno.

Drag or hold WASD to explore the map. Scroll or pinch to zoom. The crosshair takes you home.

Open **Upgrades** on the map or pick a gold destination to prepare for battle. Choose **Humans** or **Demons** for the run and recruit **Archers** before your first expedition. Try drawing infantry close to the next guard, then sweep a line of archers behind them. Archers back away when enemies get too close, so leave them room.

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

Each newly captured settlement gives you one upgrade point. After Archers, you can save points for later and spend several before a battle. Follow the lines to specialize, or mix branches. Tap any skill to see its cost, effect and requirements. One rank opens the next skill. You can train up to five ranks, one rank per skill in each purchase.

- **Humans** can start with **Shield wall** so each infantry soldier survives one lethal hit. Or take **Fire arrows**, train **Quick draw** and learn **Multishot** to ignite two buildings in one volley.
- **Demons** can start with **Last blast** so fallen infantry explode, or go straight for **Multishot**. Pair **Forced march** with **Siegecraft** to reach buildings faster and hit them harder.
- **Spells** affect the whole army for four seconds. Humans can learn **Haste** and then **Aegis** for protection. Demons can learn **Fury** for double damage and then **Haste**. Each spell recharges in 20 seconds.

Tap an upgrade again to clear its selection. **Buy** spends points and applies the selection. **Start battle** starts the chosen fight with your current army. **Map** discards selections and keeps purchases. **Replay** on the map restarts the last captured battle with your current army. You can leave a siege through the gear menu. The game keeps generating new battles after you've learned every skill.

Your campaign is saved in this browser. If a save is in progress, wait for **Campaign saved** before reloading. Reloading returns you to the world map or restarts your selected battle from the beginning with your upgrades. Clearing this site’s data removes the save. A private window has its own temporary campaign.

## Controls

| Action | Mouse, keyboard or touch |
| --- | --- |
| Summon troops | Drag to draw a line or hold to send a steady stream. |
| Switch tools | Tap a slot or press its number. By default, `1` selects the eraser, `2` infantry and `3` archers once unlocked. |
| Cast a learned spell | Tap its icon below the gear or press `Q` or `E` according to the icon. |
| Remove friendly troops | Drag the eraser over them. They don't count as fallen. |
| Change shortcuts | Drag an icon to another slot. |
| Explore the world | Drag, use WASD or the arrows. Zoom with the wheel, pinch or +/−. Press Home to find your capital. |
| Move around a battlefield | Use WASD, arrow keys, the screen edges or a middle-button drag. On touch, tap the four arrows, drag the map, then select a tool. |
| Open the game menu | Click the gear on the battlefield or world map, or press `Esc`. In battle, the menu pauses the fight and shows its stats. |
| Restart the current battle | Choose **Restart** in the menu or press `R`. |
| Start a fresh campaign | Choose **Reset all progress** in the gear menu and confirm. This erases your territory and upgrades and brings back the tutorial. |

## Run locally

Use Node.js 22.18+ and a browser with WebGL 2 and Canvas 2D.

```sh
git clone https://github.com/kirill-markin/swarmolish-game.git
cd swarmolish-game
npm ci
npm run dev
```

Open the local URL Vite prints. Press backtick to toggle the [debug panel](docs/procedural-generation.md#inspecting-battles). Run `npm run build` to type-check and write the production build to `dist/`.

The [simulation](docs/simulation.md) runs in a Web Worker. The [renderer](docs/rendering.md) draws snapshots of the battle. See [game design](docs/game-design.md) and [brush controls](docs/brush.md) for the rules behind each stroke.
