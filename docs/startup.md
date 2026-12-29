# Startup

A new player should be able to draw troops within these times.

| Situation | Target |
|---|---:|
| Laptop on a good connection | 0.5 s |
| Mid-range phone on 4G | 1.5 s |
| Any transition responds | 0.1 s |

## Loading order

1. [The page](../index.html) paints the faction chooser or the predicted screen before the entry script runs. It starts downloading the font and the capital scenery. A capital save also predicts which starter sheet to prefetch.
2. [The entry script](../src/main.ts) checks IndexedDB, starts the simulation worker, and loads the chosen Peasant or Imp sheet. The capital uses the shared [difficulty-one recipe](../src/generation/opening-level.ts) and its seeded approach road. Later battles prepare districts in the world planner and load scenery and unit sheets for the races on the field. A recorded arena uses its saved combat layout. Restoring the world map does not start a battle.
3. The first battle appears over a [plain ground](../src/rendering/sketch.ts). The first frame lets the ground painter and impact synthesis start. The painted ground fades in when it is ready.
4. After the first frame, map controls load independently of the world planner. A tile worker sketches the opening region and world from the seed while the planner routes roads. The [warm-up](../src/warm-up.ts) loads other screens, sprite sheets and sounds, paints the victory view and the area around the battlefield, and prepares the likely next battle. It loads optional worker defenses for battles with forts, towers or guards. A direct transition prepares the same module alongside its sprites. The gear and Escape pause the battle immediately. [Menu content](../src/game-menu.ts), [battle controls and guidance](../src/later-battle-ui.ts), [battle results](../src/battle-result.ts) and the [upgrade tree](../src/victory.ts) load when needed. A cold transition uploads texture strips across frames and switches battles once the textures are ready. Warm-up waits whenever frames slow down.

## Size budget

[The build check](../scripts/budget.ts) counts the page, its styles and font, the entry script, the simulation worker, their static imports, the shared scenery and one starter sheet for each opening. The limit is 135 kB per faction. The startup code includes both factions’ unit rules, combat powers and shared terrain generation. Keep the ground painter, impact synthesis, map, upgrades and full unit sheets out of the measured opening.

The hotbar has both starter tooltips from the first frame. Battles with unlocked recruits load their [role descriptions](../src/content/unit-jobs.ts) alongside the art, including capital replays and restored checkpoints. The Army dialog opens and pauses the battle immediately. Its [roster list](../src/input/army-picker.ts) loads during warm-up or on demand.

## Measuring

Timings vary between runs, so no build checks them. Compare medians from the same device before and after a change.

1. Run `npm run build`, then `npm run startup`.
2. Open a printed address. A phone must be on the same Wi-Fi or Tailscale network.
3. Choose a faction, press **Measure** and keep the page in front. It opens the first battle five times per run on a simulated 4G connection.

Each time starts with the request for the page and ends when a stroke can summon troops or when the first battle frame is drawn. The reported duration includes the automated selection delay, shown separately. It leaves out connection setup and the display's own delay. The page has its own browser storage, so campaigns saved at other addresses stay untouched.

For the laptop target, run `npx vite preview` after a build, clear the site data of its address, and record a reload with the cache disabled in the browser's performance tools. Look for the `battle-playable` and `battle-drawn` marks.
