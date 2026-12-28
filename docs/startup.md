# Startup

A new player should be able to draw troops within these times.

| Situation | Target |
|---|---:|
| Laptop on a good connection | 0.5 s |
| Mid-range phone on 4G | 1.5 s |
| Any transition responds | 0.1 s |

## Loading order

1. [The page](../index.html) paints the faction chooser or the predicted screen before the entry script runs. It starts downloading the font and the capital scenery. A capital save also predicts which starter sheet to prefetch.
2. [The entry script](../src/main.ts) checks IndexedDB, starts the simulation worker, and loads the chosen Peasant or Imp sheet. Later battles download scenery and unit sheets for the races on the field. The capital battle needs only an opening road from the campaign generator. The rest of the map loads in the background or when a later campaign resumes. Restoring the world map does not start a battle.
3. The first battle appears over a [plain ground](../src/rendering/sketch.ts). The first frame lets the ground painter, impact synthesis and [warm-up scheduler](../src/warm-up.ts) load. The painted ground fades in when it is ready.
4. Warm-up loads the other screens, sprite sheets and sounds in the background and prepares the likely next battle. The gear and Escape open a native dialog and pause the battle immediately. Its [controls and counters](../src/game-menu.ts) load on demand or after warm-up prepares the likely next screens and battle. The [world map](../src/campaign.ts) fills its reserved area when its module arrives. The [battle results](../src/battle-result.ts) and [upgrade tree](../src/victory.ts) build their dialogs from deferred modules. Battles with tactical hints or learned spells load their [battle UI](../src/later-battle-ui.ts) while textures upload. A cold transition uploads texture strips across frames and switches battles once preparation finishes. Warm-up waits whenever frames slow down.

## Size budget

[The build check](../scripts/budget.ts) counts the page, its styles and font, the entry script and its static imports, the simulation worker, the shared scenery and one starter sheet for each opening. The limit is 135 kB per faction. The startup code includes both factions’ unit rules, combat powers and shared terrain generation. Keep the ground painter, impact synthesis, game menu content, map, upgrades and full unit sheets out of the measured opening.

The hotbar has both starter tooltips from the first frame. Battles with unlocked recruits load their [role descriptions](../src/content/unit-jobs.ts) alongside the art, including capital replays and restored checkpoints. The Army dialog opens and pauses the battle immediately. Its [roster list](../src/input/army-picker.ts) loads during warm-up or on demand.

## Measuring

Timings vary between runs, so no build checks them. Compare medians from the same device before and after a change.

1. Run `npm run build`, then `npm run startup`.
2. Open a printed address. A phone must be on the same Wi-Fi or Tailscale network.
3. Choose a faction, press **Measure** and keep the page in front. It opens the first battle five times per run on a simulated 4G connection.

Each time starts with the request for the page and ends when a stroke can summon troops or when the first battle frame is drawn. The reported duration includes the automated selection delay, shown separately. It leaves out connection setup and the display's own delay. The page has its own browser storage, so campaigns saved at other addresses stay untouched.

For the laptop target, run `npx vite preview` after a build, clear the site data of its address, and record a reload with the cache disabled in the browser's performance tools. Look for the `battle-playable` and `battle-drawn` marks.
