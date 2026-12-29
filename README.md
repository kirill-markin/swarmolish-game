# Swarmolish

**Draw an army. Watch it tear down a castle.**

Swarmolish is a real-time strategy game you play with a brush. Drag across open ground and a line of tiny soldiers charges into battle. When a guard turns to face them, draw another line behind him. Basic troops are unlimited.

**[Play Swarmolish in your browser](https://swarmolish.vercel.app/)** · No download or account needed

[![Blue infantry surround the guard at a castle bridge while green archers rain fire on the village and watchtower.](docs/screenshots/castle-siege.png)](https://swarmolish.vercel.app/)

## Try a circle around the first hut

Choose **Humans** to draw **Peasants** or **Demons** to draw **Imps**. With your mouse or finger, draw a loop around the hut and watch your troops close in from every side. Even the hut shoots back. Hold still on a clear patch to keep sending troops as fast as they can run out of the way.

![Two rings of freshly drawn infantry converge on the first hut.](docs/screenshots/first-attack.png)

Your troops pick targets, move and fight on their own. **Destroy every building and defeat every guard** to win. If your whole army falls, keep drawing. Open the gear menu to see what's left or choose **Withdraw**. At the results screen, accept the outcome to return to the map, or choose **Replay** to try the same battle again.

## Expand your kingdom

Accepting your first victory makes the hut your capital. Follow the gold road to the next village. After that, attack neighbors along roads or dashed crossings between islands. Pennants and colored routes mark your territory. Each badge shows the difficulty of that location.

During a battle, scroll out, press **−** or choose **Explore world** in the gear menu to pause and scout. Drag or hold WASD to pan. Scroll or pinch to zoom anywhere from the whole world down to individual buildings. Zoom back in on your battlefield to resume, or use the crosshair or **Home**. Between battles it fits your kingdom on screen, or returns to the first fight if you have yet to win.

![Briarfall seen up close, with towers, houses and roads beside a river.](docs/screenshots/settlement-preview.png)

Capturing the hut gives you two upgrade points. Open **Upgrades** on the map or pick a gold destination. Select **Infantry**, then **Archer**, for Humans, or **Cinderblade**, then **Ashbow**, for Demons. Click **Buy** to recruit both before your first expedition. You can switch factions in Upgrades until your first purchase. In the next battle, draw your front line close to the guard and your ranged troops behind it. Ranged troops back away when enemies get too close, so leave them room.

## How to crack a fortress

Draw outside the defended courtyard. Send infantry across the bridge, or find a dry flank where they can break through a wooden wall. Bring siege troops for brick and stone. The fifth capture grants your faction’s siege specialist. Ranged troops can fire across water at guards through a gate or breach. When the keep falls, the remaining walls come down with it.

| What you see | What to try |
| --- | --- |
| A marked sweep in front of a guard | The circle marks where the blow will land. Draw troops on the other side. |
| A watchtower picking off the front line | Surround it first to clear a safer route to the gate. |
| A bombard tower shelling the crowd | Draw infantry inside the white ring, too close for the cannon to aim. |
| Guards coming back or recovering health | Destroy the sites that train replacements. Take out hospitals and any medics to cut off healing. |
| Guards dealing heavier hits | Destroy the barracks to remove its nearby attack boost. |
| Double chevrons over a guard or a hammer over a building | Take out the arsenal to end its recovery boost or the workshop to stop repairs. |

## Build your army between battles

After the capital, each new capture gives you one upgrade point. Bank points for later or spend several before a battle. Each recruit, ability, spell or training rank costs one point. Tap a node to see its effect and prerequisite. One rank opens the next skill. Training skills have up to five ranks, one rank per skill in each purchase.

- **Humans** can start with **Shield wall** so each infantry soldier survives one lethal hit. Or take **Fire Arrows**, train **Quick draw** and learn **Multishot** to set two wooden buildings alight in one volley. Hitting a burning building refreshes its burn on the same cadence.
- **Demons** can start with **Last blast** so fallen infantry explode, or go straight for **Multishot**. Pair **Forced march** with **Siegecraft** to reach buildings faster and hit them harder.
- **Spells** affect the whole army for four seconds. Humans can learn **Haste** and then **Aegis** for protection. Demons can learn **Fury** for double damage and then **Haste**. Each spell recharges in 20 seconds.
- **Advanced recruits** include veteran and elite infantry and ranged troops, medics, engineers, fast troops and fliers. Follow the infantry ranks through the greatsword line to unlock **Bridge Bell** or **Gorge Maw**. That recruit path costs eight points from the starter. Greatswords take 10, 15 or 20 seconds to recharge after a summon, depending on rank. Legendary units take 35 seconds. The **Army** picker shows which troops are ready.

Tap an upgrade again to clear its selection. **Buy** spends points and applies the selection. **Start battle** starts the chosen fight with your current army once you've bought or cleared the selection. Closing Upgrades discards unpurchased selections. **Replay** on the map restarts your most recent victory with your current army. The game keeps generating new battles after you've learned every skill.

Your campaign is saved in this browser. If a save is in progress, wait for **Campaign saved** before reloading. Reloading returns you to the world map or restarts your selected battle from the beginning with your faction and upgrades. Switching tabs or windows pauses the live fight and resumes it from the same moment when you return. Clearing this site’s data removes the save. A private window has its own temporary campaign.

## Controls

| Action | Mouse, keyboard or touch |
| --- | --- |
| Summon troops | Drag to draw a line or hold to summon as space and cooldowns allow. |
| Switch tools | Tap a slot or press `1`–`9` or `0`. The eraser starts on `1` and the Peasant or Imp on `2`. Your first melee and ranged recruits fill `3` and `4` if you keep the default layout. |
| Open the Army picker | Tap **Army** or press `B` to select any unlocked troop, including those without a numbered slot. |
| Cast a learned spell | Tap its icon below the gear or press `Q` or `E` according to the icon. |
| Inspect a matchup | Use **i** on the selected tool, an Army entry or a learned spell. On desktop, right-click a troop icon, visible soldier or building. The handbook pauses the battle and shows stats and tactics. |
| Remove friendly troops | Drag the eraser over them. They don't count as fallen. |
| Change shortcuts | Drag an icon to another slot. |
| Explore the world | Drag, use WASD or the arrows. Zoom with the wheel, pinch or +/−. Zoom in on the paused battle to resume. Home resumes it from anywhere or fits your kingdom between battles. |
| Move around a battlefield | Use WASD, arrow keys, the screen edges or a middle-button drag. On touch, tap the four arrows, drag the map, then select a tool. |
| Open the game menu | Click the gear on the battlefield or world map, or press `Esc`. In battle, the menu pauses the fight and shows its stats. |
| Restart the current battle | Choose **Restart** in the menu or press `R`. |
| Start a fresh campaign | Choose **Reset all progress** in the gear menu and confirm. This erases your territory and upgrades and brings back faction choice and the tutorial. |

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
