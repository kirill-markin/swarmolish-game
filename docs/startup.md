# Startup

A new player should be able to draw troops within these times.

| Situation | Target |
|---|---:|
| Laptop on a good connection | 0.5 s |
| Mid-range phone on 4G | 1.5 s |
| Any transition responds | 0.1 s |

## Loading order

1. [The page](../index.html) enables Settings and preloads the font, opening scenery and Imp sheet for new players. Saved campaigns can predict another starter sheet. Pass the sheet responses to the entry script to avoid duplicate preloads in Safari. Keep the reload controls inline so they work even when the entry module fails to download.
2. [The entry script](../src/main.ts) checks IndexedDB, starts the simulation worker, and loads the chosen Peasant or Imp sheet. Each starter sheet includes the wizard’s idle pose and shadow so he appears on the first frame while the animation loads separately. The capital uses the [opening clearing](../src/generation/opening-level.ts) and its seeded approach road. After the first frame of the Imp drawing lesson, prepare the Peasant sheet for the raid. Restore mixed armies with both sheets ready. Later battles prepare districts in the world planner and load scenery and unit sheets for the races on the field. A recorded arena uses its saved combat layout.
3. Once the opening sheets load, start planning the world in parallel with their GPU uploads. The first battle appears over [plain ground](../src/rendering/sketch.ts) without waiting for the plan. After the first frame start the ground painter and preload the [audio module](../src/audio-start.ts) if effects or ambience are enabled. Unlock audio on user input and warm impact buffers on steady frames. Defer the [score](../src/music.ts) and its worker until 1.5 seconds after audio unlock and active play, or an explicit regeneration. Fetch only the current landscape’s recordings at low priority while music is enabled. The painted ground fades in when it is ready.
4. After the first frame, attach the same ground and actors to the world camera. The planner routes roads while the tile worker sketches the world. The world camera loads battle coordination and field inspection. Load the [gear menu](../src/game-menu.ts), [building, projectile, pulse and defense drawing](../src/later-battle-ui.ts), [simulation defenses](../src/simulation/defenses.ts) and [upgrade tree](../src/victory.ts) on demand or during idle time.

## Optimizations

- Before the first battle, upload textures in short batches and yield to browser tasks between them. A throttled display can delay animation frames during restore. During play, keep uploads paced by frames.
- New campaigns write the [initial record](../src/campaign-format.ts) without loading legacy migration tables. Load the [campaign writer](../src/campaign-writer.ts) and [decoder](../src/campaign-codec.ts) on the first progress update or alongside the battle readers when restoring a save. Load missing readers outside the IndexedDB transaction and reread the record. Always validate stored progress before using it.
- Use native module preloading for the opening, campaign, save restoration and analytics. Keep other JavaScript dependency lists out of the opening scripts. Those screens load their imports on demand or during warm-up. Vite still loads each screen’s CSS before showing it.
- [Warm-up](../src/warm-up.ts) prepares the likely next battle and full sprite sheets in small steps. Each step waits until the game has focus and frames are steady.
- Load only [spell IDs](../src/content/spell-ids.ts) and [unit names](../src/locale/en/units.ts) for opening controls. Defer the full spell catalog, [hotbar limits and cooldowns](../src/input/hotbar-status.ts) and upgrade descriptions until needed.
- Use the small [Recall sheet](../scripts/emblem-atlas.ts) for the opening shortcuts and lesson. Share the full [emblem sheet](../src/emblems.ts) across spells, the upgrade tree and the handbook. Keep [Kingdom symbols](../src/emblem-layout.ts) on a separate page. Load detailed portraits with the upgrade tree.
- [Settlement icons](../src/rendering/atlas-settlements.ts) share one sheet decoded during idle time before the first zoom out. CSS selects each miniature and draws its pennant.

## Safari worker compatibility

Keep worker entry files free of incoming imports in the [emitted chunks](../vite.config.mjs). Affected [WebKit versions](https://bugs.webkit.org/show_bug.cgi?id=324459) run an imported entry twice. Loading defenses can then replace the running battle’s message handler, breaking summons and saves.

## Streaming districts

- Keep damage resolution, alarms, recruitment, residents, siege routes, garrisons and multi-settlement simulation in the lazy defenses module. The opening clearing needs none of them before the raid.
- Keep [planning](../src/generation/world-plan.worker.ts) and detailed terrain off the main thread. At icon scales the atlas needs the road survey. Build parcels, props and movement grids on demand. Send the recorded district to atlas workers too. Load [arena validation](procedural-generation.md#checkpoint-recovery) on restore or when a new extended checkpoint needs checking.
- [World battles](../src/world-battles.ts) prioritize queued input and nearby districts. Stage layouts while faction sheets load so one slow download cannot hold up the whole view. Upload art across frames. Send the simulation one movement grid per added district, retaining local streets for residents and leaving decorative world data out. Keep previous views until their replacement snapshots arrive.

## Size budget

[The build check](../scripts/budget.ts) counts the page, its styles and font, the entry script, the simulation worker, their static imports, the shared scenery and one starter sheet for each opening. The build fails if either opening exceeds the limit.

To recalibrate, measure a fresh Demon opening and repeat with the simulation worker padded to bring the compressed opening to the proposed limit. Keep at least half the measured 4G time margin for device and network variation. Check laptop timing separately. Padding tests transfer cost only, so remeasure when startup work changes.

The startup code includes both factions’ unit rules, combat powers and shared terrain generation. Keep the ground painter, impact synthesis, map, defenses, upgrades and full unit sheets including residents out of the measured opening. Pack only the [clearing art and effects](../scripts/opening-scenery.ts) into the initial scenery sheet. Preserve the native sprite coordinates with nearest sampling and repeat wrapping. Each starter uses one shared palette for its poses, contact shadows and portrait. Full and close sheets retain their own colors. Load the [full sprite URLs](../src/rendering/full-sheets.ts) with the first non-starter request, normally during portrait warm-up. Fetch [inspection sprites](rendering.md#close-zoom) only as the camera approaches close zoom.

Load the capture flag and the pan, zoom, upgrade and Journal demonstrations with the map. Warm the Journal and Bestiary during idle time. Prepare the wizard defeat sequence with its art when the wizard becomes vulnerable.

The hotbar has the starting troop’s tooltip from the first frame. Battles with unlocked recruits load their [role descriptions](../src/content/unit-jobs.ts) alongside the art, including capital replays and restored checkpoints. The **Army & Skills** dialog opens and pauses the battle immediately. Its [troop and skill list](../src/input/army-picker.ts) loads during warm-up or on demand.

## Measuring

Timings vary between runs, so no build checks them. Compare medians from the same device before and after a change.

1. Run `npm run build`, then `npm run startup`.
2. Open a printed address. A phone must be on the same Wi-Fi or Tailscale network.
3. Press **Measure** and keep the page in front. It opens the first field five times with a new Imp brush on a simulated 4G connection.

Each time starts with the request for the page and ends when a stroke can summon troops or when the first battle frame is drawn. It leaves out connection setup and the display's own delay. The page has its own browser storage, so campaigns saved at other addresses stay untouched.

For the laptop target, run `npx vite preview` after a build, open `/play`, clear the site data of its address, and record a reload with the cache disabled in the browser's performance tools. Look for the `battle-playable` and `battle-drawn` marks.
