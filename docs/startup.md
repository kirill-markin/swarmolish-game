# Startup

A new player should be able to draw troops within these times.

| Situation | Target |
|---|---:|
| Laptop on a good connection | 0.5 s |
| Mid-range phone on 4G | 1.5 s |
| Any transition responds | 0.1 s |

## Loading order

1. [The page](../index.html) enables Settings and preloads the font, opening scenery and Imp sheet for new players. Saved campaigns can predict another starter sheet.
2. [The entry script](../src/main.ts) checks IndexedDB, starts the simulation worker, and loads the chosen Peasant or Imp sheet. The capital uses the [opening clearing](../src/generation/opening-level.ts) and its seeded approach road. Prepare the Peasant starter sheet and defenses after the first frame so the raid can start in the live battle. Later battles prepare districts in the world planner and load scenery and unit sheets for the races on the field. A recorded arena uses its saved combat layout.
3. The first battle appears over a [plain ground](../src/rendering/sketch.ts). The first frame lets the ground painter and impact synthesis start. The painted ground fades in when it is ready.
4. After the first frame, attach the same ground and actors to the world camera. The planner routes roads while the tile worker sketches the world. The world camera loads [battle coordination](../src/world-battles.ts) and field inspection. The defenses chunk handles garrison archery and multi-settlement simulation. [Warm-up](../src/warm-up.ts) prepares likely next districts and full sprites between frames. Load the [gear menu](../src/game-menu.ts), [guidance](../src/later-battle-ui.ts), defenses and [upgrade tree](../src/victory.ts) on demand or during idle time.

## Size budget

[The build check](../scripts/budget.ts) counts the page, its styles and font, the entry script, the simulation worker, their static imports, the shared scenery and one starter sheet for each opening. The limit is 135 kB per faction. The startup code includes both factions’ unit rules, combat powers and shared terrain generation. Keep the ground painter, impact synthesis, map, upgrades and full unit sheets out of the measured opening. The initial scenery sheet contains only clearing art and effects. Each starter uses one shared palette for its poses, contact shadows and portrait. Full and close sheets retain their own colors. Fetch [inspection sprites](rendering.md#close-zoom) only as the camera approaches close zoom.

The hotbar has both starter tooltips from the first frame. Battles with unlocked recruits load their [role descriptions](../src/content/unit-jobs.ts) alongside the art, including capital replays and restored checkpoints. The **Army & Skills** dialog opens and pauses the battle immediately. Its [troop and skill list](../src/input/army-picker.ts) loads during warm-up or on demand.

## Measuring

Timings vary between runs, so no build checks them. Compare medians from the same device before and after a change.

1. Run `npm run build`, then `npm run startup`.
2. Open a printed address. A phone must be on the same Wi-Fi or Tailscale network.
3. Press **Measure** and keep the page in front. It opens the first field five times as a fresh Demon player on a simulated 4G connection.

Each time starts with the request for the page and ends when a stroke can summon troops or when the first battle frame is drawn. It leaves out connection setup and the display's own delay. The page has its own browser storage, so campaigns saved at other addresses stay untouched.

For the laptop target, run `npx vite preview` after a build, clear the site data of its address, and record a reload with the cache disabled in the browser's performance tools. Look for the `battle-playable` and `battle-drawn` marks.
