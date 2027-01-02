# Swarmolish

**Draw an army. Watch it tear down a castle.**

Swarmolish is a free real-time strategy game (RTS). Draw a line of Imps with your mouse or finger. When the guards turn to fight them, draw another line behind them.

**[Play Swarmolish in your browser](https://swarmolish.com/play)** · No download or account needed · [Bestiary](https://swarmolish.com/bestiary/)

[![A wand draws a curved line of Imps as Hellhounds charge the gate and the Lord of the Inferno sets houses ablaze.](https://assets.swarmolish.com/v1-f1b331742d5e0b0f3ab244bacab1dd9da62ba433ecd29560b12dbaf46e29f298.png)](https://swarmolish.com/play)

| ![A winged guardian defends the snowy city of Greenhold behind stone walls and a moat.](https://assets.swarmolish.com/v1-7572c2874c3ce43ef68e1cf679bd39f0b6b71d70e64815742a72e80bd42343e9.png) | ![The upgrade tree branches out from the wizard into troops, spells and kingdom upgrades.](https://assets.swarmolish.com/v1-3bae4baa848a5473d36578a0a64e0bf302d6ffca91b17d98f33ac1f59b940f41.png) |
| --- | --- |
| ![Six rebuilt Demon settlements inside the kingdom’s dashed border.](https://assets.swarmolish.com/v1-711cd5bec4901326873995e7cc3fcb21322494e3e545bb52619dbeb86c258587.png) | ![The world map shows Human and Demon settlements across two landmasses.](https://assets.swarmolish.com/v1-f597c4174650004fda30967cdcbf01c94fc0a7375b4b6b95dbe38593f43c1ee3.png) |

## How to play

- **Lay siege to a castle.** Your troops fight on their own. Draw archers behind a swarm of Imps, then use catapults to breach the wall. Now you can draw troops inside.
- **Build a kingdom.** Defeat every defender and demolish every building to capture a settlement. Rebuild it as a Human or Demon town. Zoom out to watch several battles unfold at once.
- **Reshape the map.** Cast Fireball on a wooden roof and watch the flames spread down the street. Unlock Moonfall to turn an entire region into a permanent lake.

Your browser saves the campaign automatically. Use **Settings → Save file** to [move it to another device](docs/save-files.md). **Settings → Privacy** controls optional [game statistics](docs/analytics.md).

## Run locally

Use Node.js 22.18+ and a browser with WebGL 2 and Canvas 2D.

```sh
git clone https://github.com/kirill-markin/swarmolish-game.git
cd swarmolish-game
npm ci
npm run dev
```

Open the local URL Vite prints to develop the game. Press backtick to toggle the [debug panel](docs/procedural-generation.md#inspecting-battles). Run `npm run build` to type-check and write the production build to `dist/`. Preview the [full website](docs/platforms.md#builds) with `npx vite preview`.

These commands use [published artwork](docs/art-deployment.md) without a Cloudflare login. Follow that guide before editing sprites, running art tests or deploying.

[Game design](docs/game-design.md) · [Controls](docs/brush.md#controls) · [Simulation](docs/simulation.md) · [Rendering](docs/rendering.md)
