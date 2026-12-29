# Drawing Swarmolish units

The [visual style guide](visual-style.md) sets the camera and lighting. The [Human](../art/humans-poses.png) and [Demon](../art/demons-poses.png) sheets hold the approved Version B designs. The [large unit strips](../art/units/) replace the corresponding action and idle rows at every zoom and in the handbook. Building and playing the game require no generation service.

## Choosing the look

Baking a rotating procedural 3D model made the turns consistent, but broad primitives and bands of shading overwhelmed the faces. The Imp lost its mischievous eyes and sweeping ears. The Flint Jackal’s paws and spine merged into spikes. More samples at close zoom made those problems easier to see.

The useful reference was the original 2D silhouette together with the hotbar portrait. We compared two generated sheets of the Imp, Peasant and Flint Jackal. These exercise a low crouch, a face hidden easily by a brim and a quadruped. Version B kept the expressions, large readable shapes and limited shading. Drawing each angle separately let us show the top of the hat while still seeing the Peasant’s eyes.

## Making another unit

1. Start with the [Human figures](../art/humans-figures.png) or [Demon figures](../art/demons-figures.png) and the matching [Human](../art/humans-faces.png) or [Demon](../art/demons-faces.png) portraits. Pick one approved three-row sheet as a camera and palette reference. Specify each character’s name, face, proportions, equipment and attack in row order.
2. Use ImageGen with those references. Keep batches to three characters. Start with a square proof and review it at play size and enlarged. A useful prompt is below.
3. Feed the approved proof back as the character reference for each additional sheet. Ask for the complementary front stride, rear passing step and rear strike in a second square. Use wide six-column sheets for the straight views, opposite steps, anticipation and fall. Keep one subject per cell, padding around every tip and identical camera height. Inspect handedness, feet, horns, bows and mounted riders across the row. Regenerate or correct individual bad poses before packing.
4. Remove the matte and any painted shadow. Check the cutouts on a contrasting color, especially the greens in the Archer’s hat and cloak. Split connected silhouettes, remove loose effects and align the body mass and soles across poses. Match apparent body size before fitting long equipment. Keep transparent pixels around the silhouette. Use a shared limited palette without dithering. For north and south runs, keep the full drawing intact. See the [stride comparison](#optional-comparison-of-two-runs) for alternatives. Mirroring a cut at the boots can disconnect a knee. A single mixed-character generation for alternate feet also put boots on creatures with paws.
5. Put each standard row at its [figure index](../src/rendering/portrait-size.ts). Cells are 160 px square, horizontal center 80, sole line 128, typical standing height 104. Keep the face portrait separate. Use the same proportions for larger cells.

For elite infantry, fast units, fliers, all three greatsword ranks and legendaries, use one transparent strip per race and role with 24 action cells followed by nine idle cells. See [largeCells](../scripts/unit-atlas.ts) for cell sizes. Use the original rows as references and split the largest figures into two 12-pose action studies and one nine-pose rest study so the generator has room for fine detail. Align each cutout to the corresponding reference bounds before applying the shared palette. Check the actual pixel dimensions of the generated poses.

> Draw exactly three rows and three columns of hand-drawn isometric pixel art. Repeat one character per row, matching the reference face, silhouette, colors and gear. Look down at about 40 degrees. Show the crown, shoulders and staggered feet. Left column ready facing down-right. Middle running away up-right. Right striking down-left. Keep every figure and weapon inside its own cell with clear margins. Use chunky dark outlines, broad base colors, one shade per material and tiny glints. Solid grass green background. No text, grid, scenery, particles or cast shadows.

| Columns, starting at 1 | Drawings from left to right |
|---|---|
| 1–3 | Southeast ready, northeast stride, southwest contact |
| 4–6 | Southeast stride, northeast ready, northeast contact |
| 7–12 | South ready and contact, north ready and contact, east stride and contact |
| 13–18 | South and north steps, east passing and opposite step, southeast and northeast opposite steps |
| 19–24 | Windup facing southeast, northeast, south, north and east, then fallen |

## Sizing a pose

Start with the [standing height in game pixels](../src/rendering/unit-sheet.ts). The [atlas builder](../scripts/unit-atlas.ts) converts it to a square cell using the standard 160/104 framing and rounds to an even width. Multiply by the detail scale, then apply the [idle percentage](../scripts/idle-scales.ts) for each resting pose and round to an even width again. For example, a 23 px Archer uses a 36 px action cell, 144 px at 4× and up to 188 px reclining. A 46 px guard needs 288 px at 4× before idle adjustments.

Run `npm run sprites` to check both resolutions. New drawings may enlarge by at most 20% per axis, allowing the Archer's 17.5% variation. The [existing exceptions](../scripts/art-density.ts) list the output and source widths for individual idle columns. Remove the corresponding limit when redrawing one. Prefer splitting a study into fewer poses per generation over shrinking a character or changing its foot anchor to pass the check.

For isolated poses, the [rest study](../art/units/rest.png) supplies larger cells at the same proportions. Its [lookup](../scripts/unit-atlas.ts) uses the one-based idle columns below. Keep the original sheets as references.

## Standing and resting

For the [Human](../art/humans-idle.png) and [Demon](../art/demons-idle.png) sheets we used the approved action drawings as ImageGen references, three characters per batch. We asked for one five-column turnaround with both feet planted, then a separate four-column rest study. Keep the same raised camera, palette and equipment. Let horses graze or kneel with their riders, animals curl up and machines fold down. Resting characters should still look alive. Remove the green matte and align the lowest supporting edge to the same line as the action drawings.

Each row uses the same figure index and cell geometry as the action sheet. Columns 1–5 face south, southeast, east, northeast and north. Columns 6–7 sit facing southeast and northeast. Columns 8–9 recline in the same two views. The builder reflects these to cover eight standing and four resting directions. The fallen pose remains separate.

To check proportions, line up the four running frames, standing, sitting and reclining at the same zoom and ground line. Repeat facing southeast and northeast, then compare the other standing views with their runs. Look for changes in head size, shoulder width, gear and mount size. Counting opaque pixels without the shadow helps spot jumps. A folded wing or a tucked leg naturally changes the silhouette. Adjust the [scale for that source drawing](../scripts/idle-scales.ts) as a percentage of its original size. The builder resizes around the sole line before producing the contact shadow at each resolution.

An optional contact check is to lay out one row per unit on grass. Use the southeast passing, stride and impact frames, south and northeast standing, southeast seated, southwest reclining and south fallen. For each [frame](../src/rendering/unit-sheet.ts), draw its shadow strip at the same left edge and `shadowOffset` below the top, then the body. Restore the [trimmed margins](rendering.md#close-zoom) for close frames. Check the near and far boots, paws, hooves and low body edge at normal and close sizes. A weapon tip can extend lower than the feet. Check that the shadow still joins the body and stays flat where silhouettes overlap.

## Checking the result

Run `npm run build`. Compare the starter, normal, close and handbook images in `src/generated/`. Inspect the full stride, the windup, the exact [action tick](../src/content/battle-rules.ts), recovery, standing, sitting, reclining, erasure and fall. Check the mirrored views too. Zoom through the [detail transition](rendering.md#close-zoom) during a crowded fight. Feet and shadows should stay attached, and the first frame should fit the [startup budget](startup.md#size-budget).

## Optional comparison of two runs

A useful way to investigate flicker is to replay the same runner from two builds. The [study script](../scripts/run-study.ts) makes a standalone [viewer](../scripts/run-study.html) outside the game. It reads both builds' eight-view close sheets and catalogs. Use a trusted local revision because the script imports its code.

From the repo root, with dependencies installed, this reproduces the comparison against the original Version B release. Another compatible commit can replace `7e91070`. Both versions here use the same dependencies.

```sh
study=$(mktemp -d)
mkdir "$study/before"
git archive 7e91070 | tar -x -C "$study/before"
ln -s "$PWD/node_modules" "$study/before/node_modules"
(cd "$study/before" && npm run sprites)
npm run sprites
node scripts/run-study.ts "$study/before" > "$study/runs.html"
open "$study/runs.html"
```

- **Compare travel and timing.** A is the baseline, B is the working tree. Start at 1× in Follow, then use Squad for staggered runners and Fixed camera for travel at a common scale. Same speed gives both sides A's travel speed. Try Road (ground ×1.4) and Haste (×1.5). In place removes scrolling. This replay isolates a straight run, without targeting, collisions or combat.
- **Compare drawings.** Pick the Imp facing southeast and click the fourth column. In A the Imp turns southwest for one pose. Check the Flint Jackal diagonally and the Bridge Warden facing east for similar direction and equipment jumps. Look at both feet, face, weapons and shadow through the wrap from 4 to 1. The bottom grid plays B in all eight directions. A printable alternative is three units per sheet, eight direction rows per unit, four consecutive poses per row, ten sheets for the roster.
- **Check the game clock.** The original GIF held every pose for 100 ms. In A, a 30 Hz simulation advanced one pose per three world units. The Imp at 2.5 units/tick changed poses 25 times/s. Above 3 units/tick it was possible to skip a pose. B advances by distance at each unit's [base cadence](../src/content/units.ts), up to one third of a pose per tick. Reverse travel reverses the sequence. To check a change in the real simulation, record positions and frame indices from successive snapshots as in the [road test](../tests/combat.test.mjs). Count transitions and skipped indices separately. The viewer assumes the four-pose clock and modifiers above.

### How the stride was assembled

For each direction, the atlas plays passing, first stride, passing, opposite stride. Repeating the passing drawing avoids a whole-body compression every other step. The [step pairs](../scripts/run-steps.ts) use zero-based source columns, unlike the table above. Each triple gives the source, horizontal offset and vertical offset. A negative source mirrors that drawing before the offset. Offsets are in quarter world pixels relative to the foot anchor. The atlas rounds once at each resolution and reflects the whole result for western views.

For this study we compared each stride with the corresponding passing pose. We searched translations within about 10% of figure height, matching opaque upper-body colors and silhouette above the lower third, with a penalty for large shifts. We kept a small lift and limited the gap below the lowest grounded pixel to about 4–7% of height. The table stores the reviewed results, so this search never runs during play. Where a reflection would swap equipment, we reused one intact stride with a weight shift. Symmetric runners can alternate mirrored steps. A distinct second drawing is another option when the repeated foot is conspicuous.

For a final check, compare all 30 × 8 × 4 baked close crops to the chosen poses on the same machine. Check starter and normal crops for clipping, then test a crowded approach to a defended structure. At South Wolfrock (seed 417), the Wedgewright reached the keep after 90 ticks at 1.55 units/tick. Its preview speed of 1.42 left the keep out of reach under fire.

## Eye-level inspection

Load [the macro renderer](../src/rendering/macro-unit-cache.ts) dynamically near inspection. Create one `macroUnits(redraw)` per scene. Call `sync(visible, focus)` with prioritized visible `{ race, art }` pairs and the optional inspected type. It keeps up to three types, including the focus, plus one shared parts sheet for inspection. Two fetch/decode jobs may run at once. A failed transfer cancels its partner and holds the slot until both settle. Omitted entries are aborted or closed. Keep the existing close pose until `page(race, art)` resolves on a later draw. Call `dispose()` on exit.

Use `macroPose(page, direction, currentFrame, { elapsedMs, reducedMotion, running })` with the original 16-sector direction and frame. Capture `running` from the movement state that selected the frame. Attack recovery shares frame zero with running and must pass `false`. Pass zero elapsed time for a live snapshot. For the isolated actor, hold those inputs and advance local milliseconds from selection. Only a captured run cycles. Breathing and blinking continue during recovery. Lift tapers from the torso to the fixed soles so that a diagonal lance stays connected. Reduced motion holds the captured pose.

Each landmark is a projected world offset from the same elevation-adjusted feet as the body. Add the offset to those feet for a camera target. Offer only visible points for new locks. An existing lock can follow the corresponding region through an occluded view. The primary eye tracks the near eye, lit visor or furnace slot, or bell boss. In frontal strides `eye`, `mount` and `horn` stay on screen left through reflections. Their partners are `otherEye`, `otherMount` and `otherHorn`. A hidden face can still have visible horns or a visible mount. Head and chest are silhouette guides. The Imp, Jackal, Maw and Demon flier track a specific pad through reflected steps. They follow the left forepaw head-on. From behind, the Jackal and flier follow the right hind paw, the Imp and Maw the left. Other units use the paw as a silhouette guide. The [body guides](../scripts/unit-anatomy.ts) add `shoulder`, `leg`, `back`, `wing`, `haunch` and `tail` where present. The shoulder and leg refer to the near side in profile. Mirrored straight strides use the matching side of the drawing. A tail follows its bend, including a guide behind the body while hidden. These are approximate anatomical regions. Never offer an invisible point for a new lock.

Call `drawMacroUnit(ctx, pose, feet, camera, gaze)` on an unscaled 2D context. Feet and the camera's top-left `x,y` share projected coordinates. Zoom is backing pixels per projected unit. The caller handles clearing, opacity and depth. Omit gaze for intermediate figures and pass `cache.gaze()` only for the inspected subject. The renderer samples visible parts directly without allocating a magnified surface.

The [builder](../scripts/unit-studies.ts) uses the same source cells and registration as the packed 4× bodies. Mark eyes on the [160-square studies](../scripts/unit-features.ts) before mirroring. Register horns and mounts by raw source column, including rear views. Each large strip uses the same normalized coordinates. The [parts sheet](../scripts/unit-gaze.ts) supplies eyelid and glance frames and ivory horns. For focused figures, the [builder](../scripts/unit-ornaments.ts) fits [relief drawings](../scripts/unit-relief.ts) to the material and silhouette of each pose. At higher magnification, visible scanlines sample the [fine surfaces](../scripts/unit-surfaces.ts) in the same parts sheet. Both layers move with the cutout. Neither provides camera locks. After `npm run sprites`, run `node --test tests/unit-art.test.mjs` and inspect the nearest eye, the opposite stride, a mounted rider and a rear view.
