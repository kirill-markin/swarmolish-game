# Drawing Swarmolish units

Use the [2:1 camera and lighting](visual-style.md) for all figures, sketches and comparisons. Take references from the actual [atlas inputs](../scripts/unit-atlas.ts). Each recruit uses one transparent strip in `art/units/` named for the faction and catalog entry, for example `humans-battering-ram.png`. Use [the same projected and contact shadows](rendering.md) as the game when previewing grounded actors.

## Making another unit

1. Pick a current southeast pose and the matching hotbar portrait for each character. Use an existing isometric pose sheet as the camera and palette reference. Specify proportions, equipment and actions.
2. Use ImageGen with those references. Keep batches to three characters. Start with a square proof and review it at play size and enlarged. A useful prompt is below.
3. Feed the approved proof back as the character reference for each additional sheet. Ask for the complementary front stride, rear passing step and rear strike in a second square. Use wide six-column sheets for the straight views, opposite steps, anticipation and fall. Keep one subject per cell, padding around every tip and identical camera height. Inspect handedness, feet, horns, bows and mounted riders across the row. Regenerate or correct individual bad poses before packing.
4. Remove the matte and any painted shadow. Check the cutouts on a contrasting color, especially the greens in the Archer’s hat and cloak. Split connected silhouettes, remove loose effects and align the body mass and soles across poses. Match apparent body size before fitting long equipment. Keep transparent pixels around the silhouette. Use a shared limited palette without dithering. For north and south runs, keep the full drawing intact. See the [stride comparison](#optional-comparison-of-two-runs) for alternatives. Mirroring a cut at the boots can disconnect a knee. A single mixed-character generation for alternate feet also put boots on creatures with paws.
5. Use 33 square cells per recruit. At 160 px per cell, center on x = 80, with soles at y = 128 and a typical standing height of 104. Use the same proportions for larger cells. Put the 40 px hotbar portrait at its [figure index](../src/rendering/portrait-size.ts) in the faction face strip. Match it with a 320 px drawing in the same column of the [upgrade portrait strip](../scripts/portrait-atlas.ts).

Put 24 action cells first, followed by nine idle cells. Choose the [cell size](#sizing-a-pose) for the largest pose. Use current field poses as references and split the largest figures into two 12-pose action studies and one nine-pose rest study so the generator has room for fine detail. Align each cutout to the corresponding reference bounds before applying the shared palette. Check the actual pixel dimensions of the generated poses.

> Draw exactly three rows and three columns of hand-drawn isometric pixel art. Repeat one character per row, matching the reference face, silhouette, colors and gear. Use an orthographic camera 30° above the ground. A ground diagonal runs two pixels across for every pixel up or down. Keep verticals upright. Show the crown, shoulders and staggered feet. Left column ready facing down-right. Middle running away up-right. Right striking down-left. Keep every figure and weapon inside its own cell with clear margins. Use chunky dark outlines, broad base colors, one shade per material and tiny glints. Solid grass green background. No text, grid, scenery, particles or cast shadows.

Check troops, mounts and residents against a 2:1 ground diamond at the soles. A level circular rim such as a halo should be twice as wide as it is deep. Keep raised limbs and sloping weapons free of the grid. The [renderer](../src/rendering/unit-sheet.ts) projects travel and lunges once and selects the nearest drawn bearing on screen. Keep the drawings upright at both resolutions.

| Columns, starting at 1 | Drawings from left to right |
|---|---|
| 1–3 | Southeast ready, northeast stride, southwest contact |
| 4–6 | Southeast stride, northeast ready, northeast contact |
| 7–12 | South ready and contact, north ready and contact, east stride and contact |
| 13–18 | South and north steps, east passing and opposite step, southeast and northeast opposite steps |
| 19–24 | Windup facing southeast, northeast, south, north and east, then fallen |

For the ram and catapult, align wheel centers across the ready and stride columns. The [wheel animation](../scripts/siege-wheels.ts) turns the spokes inside the rims and rolls the tread joints in edge-on views. Keep the chassis and wheel contacts fixed during the attack. Show the pullback, release and recoil in the windup, contact and standing columns (25–29 for recoil). Use the ready drawing while parked and leave recognizable wreckage in the fallen cell.

## Player wizard

Use the approved southeast wizard as the reference for all 16 headings. Keep the pointed hat, beard, teal cape and short wand recognizable at battle size. Draw north through east to south in the [wizard layout](../src/rendering/wizard-frame.ts). Bake both resolutions and mirror bodies before projecting shadows so light stays on the upper left.

Hold the standing pose while idle. [Bake each cast](../scripts/wizard-cast.ts) from full drawings so the shoulders, hat and cape follow the wand. Keep the standing boots planted until the wizard turns. Keep the [release flash](../src/rendering/scene.ts) at the wand tip and [hold the heading](../src/input/wand.ts) through small aim changes near a turn.

For defeat, turn southeast and switch to the [separate fall poses](../scripts/wizard-atlas.ts) anchored at the same feet. Keep the wizard above the fading world. With reduced motion, cut to the resting pose.

## Residents

Draw Human (`art/units/humans-civilian.png`) and Demon (`art/units/demons-civilian.png`) residents in the same style as the troops. Use one row per [resident pose](../src/rendering/residents.ts) and follow the [atlas view order](../scripts/unit-atlas.ts). Reflect the complete figure for the three western views. Match the sole line to the [civilian frame](../src/rendering/unit-sheet.ts). Keep the basket in front of the body and leave the mallet visible from behind. Check the transition from walking to fleeing at both resolutions.

## Sizing a pose

Start with the [standing height in game pixels](../src/rendering/unit-sheet.ts). The [atlas builder](../scripts/unit-atlas.ts) converts it to a square cell using the standard 160/104 framing and rounds to an even width. Multiply by the detail scale for all 33 poses. For example, a 23 px Archer uses a 36 px cell at normal zoom and 144 px at 4×.

Run `npm run sprites` to check both resolutions. The [atlas builder](../scripts/unit-atlas.ts) allows at most 20% enlargement per axis. Prefer splitting a study into fewer poses per generation over shrinking a character or changing its foot anchor to pass the check.

## Standing and resting

Use the approved action drawings as ImageGen references, up to three characters per batch. Ask for a five-column turnaround with both feet planted, then a separate four-column rest study. Keep the same raised camera, palette and equipment. Let horses graze or kneel with their riders, animals curl up and machines fold down. Resting characters should still look alive. Remove the green matte and align the lowest supporting edge to the same line as the action drawings.

Columns 25–29 face south, southeast, east, northeast and north. Columns 30–31 sit facing southeast and northeast. Columns 32–33 recline in the same two views. The builder reflects these to cover eight standing and four resting directions. The fallen pose remains separate. For [parked siege engines](../scripts/siege-idle.ts), move the loaded arm, ram or pennant within the ready drawing. Preserve the chassis and wheel contacts across idle poses.

To check proportions, line up the four running frames, standing, sitting and reclining at the same zoom and ground line. Repeat facing southeast and northeast, then compare the other standing views with their runs. Look for changes in head size, shoulder width, gear and mount size. Counting opaque pixels without the shadow helps spot jumps. A folded wing or a tucked leg naturally changes the silhouette. Match the body size and sole line in each source cell before packing the strip.

An optional contact check is to lay out one row per unit on grass. Use the southeast passing, stride and impact frames, south and northeast standing, southeast seated, southwest reclining and south fallen. For each [frame](../src/rendering/unit-sheet.ts), draw its shadow strip at the same left edge and `shadowOffset` below the top, then the body. Restore the [trimmed margins](rendering.md#close-zoom) for close frames. Check the near and far boots, paws, hooves and low body edge at normal and close sizes. A weapon tip can extend lower than the feet. Check that the shadow still joins the body and stays flat where silhouettes overlap.

## Checking the result

Run `npm run build`. Compare the starter, normal, close and handbook images in `src/generated/`. Inspect the full stride, the windup, the exact [action tick](../src/content/battle-rules.ts), recovery, standing, sitting, reclining, erasure and fall. Check the mirrored views too. Zoom through the [detail transition](rendering.md#close-zoom) during a crowded fight. Feet and shadows should stay attached, and the first frame should fit the [startup budget](startup.md#size-budget).

For the Celestial Judge’s north and south wingbeats, keep the raised wings in the standing and ready drawings aligned. The [wing masks](../scripts/judge-wings.ts) use the ready drawing for the intermediate poses. The standing drawing supplies the top of the beat without adding a row to the atlas.

## Optional comparison of two runs

A useful way to investigate flicker is to replay the same runner from two builds. The [study script](../scripts/run-study.ts) makes a standalone [viewer](../scripts/run-study.html) outside the game. It reads both builds' eight-view close sheets and catalogs. Use a trusted local revision because the script imports its code.

Use a separate trusted checkout with the baseline's matching [restored originals](art-deployment.md). Run `npm run sprites` there and in the current checkout. Pass the baseline directory to `node scripts/run-study.ts /path/to/baseline > /tmp/swarmolish-runs.html`. Open the resulting HTML locally.

Check the feet, equipment, shadows and heading through both strides and the wrap back to the first passing pose. The [atlas builder](../scripts/unit-atlas.ts) reflects whole north and south strides for symmetric creatures and shifts armed figures to keep their weapon hand consistent. Keep both diagonal strides facing right. For the Harpy’s straight downstrokes, take the spread wings from her dive. Check movement timing against the [simulation](../tests/combat.test.mjs).
