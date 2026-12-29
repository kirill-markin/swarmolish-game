# Drawing Swarmolish units

The [visual style guide](visual-style.md) sets the camera and lighting. The [Human](../art/humans-poses.png) and [Demon](../art/demons-poses.png) sheets are the approved Version B designs and their animation drawings. They are the editable sources for the game. Building and playing the game require no generation service.

## Choosing the look

Baking a rotating procedural 3D model made the turns consistent, but broad primitives and bands of shading overwhelmed the faces. The Imp lost its mischievous eyes and sweeping ears. The Flint Jackal’s paws and spine merged into spikes. More samples at close zoom made those problems easier to see.

The useful reference was the original 2D silhouette together with the hotbar portrait. We compared two generated sheets of the Imp, Peasant and Flint Jackal. These exercise a low crouch, a face hidden easily by a brim and a quadruped. Version B kept the expressions, large readable shapes and limited shading. Drawing each angle separately let us show the top of the hat while still seeing the Peasant’s eyes.

## Making another unit

1. Start with the [Human figures](../art/humans-figures.png) or [Demon figures](../art/demons-figures.png) and the matching [Human](../art/humans-faces.png) or [Demon](../art/demons-faces.png) portraits. Pick one approved three-row sheet as a camera and palette reference. Specify each character’s name, face, proportions, equipment and attack in row order.
2. Use ImageGen with those references. Keep batches to three characters. Start with a square proof and review it at play size and enlarged. A useful prompt is below.
3. Feed the approved proof back as the character reference for each additional sheet. Ask for the complementary front stride, rear passing step and rear strike in a second square. Use wide six-column sheets for the straight views, opposite steps, anticipation and fall. Keep one subject per cell, padding around every tip and identical camera height. Inspect handedness, feet, horns, bows and mounted riders across the row. Regenerate or correct individual bad poses before packing.
4. Remove the matte and any painted shadow. Check the cutouts on a contrasting color, especially the greens in the Archer’s hat and cloak. Split connected silhouettes, remove loose effects and align the body mass and soles across poses. Match apparent body size before fitting long equipment. Keep transparent pixels around the silhouette. Use a shared limited palette without dithering. For north and south runs, keep the full drawing intact and shift the weight between steps. Mirroring a cut at the boots can disconnect a knee. A single mixed-character generation for alternate feet also put boots on creatures with paws.
5. Put each row at its [figure index](../src/rendering/portrait-size.ts). Cells are 160 px square, horizontal center 80, sole line 128, typical standing height 104. Keep the face portrait separate. The [atlas builder](../scripts/unit-atlas.ts) controls how these drawings become animation frames.

> Draw exactly three rows and three columns of hand-drawn isometric pixel art. Repeat one character per row, matching the reference face, silhouette, colors and gear. Look down at about 40 degrees. Show the crown, shoulders and staggered feet. Left column ready facing down-right. Middle running away up-right. Right striking down-left. Keep every figure and weapon inside its own cell with clear margins. Use chunky dark outlines, broad base colors, one shade per material and tiny glints. Solid grass green background. No text, grid, scenery, particles or cast shadows.

| Columns, starting at 1 | Drawings from left to right |
|---|---|
| 1–3 | Southeast ready, northeast stride, southwest contact |
| 4–6 | Southeast stride, northeast ready, northeast contact |
| 7–12 | South ready and contact, north ready and contact, east stride and contact |
| 13–18 | South and north steps, east passing and opposite step, southeast and northeast opposite steps |
| 19–24 | Windup facing southeast, northeast, south, north and east, then fallen |

## Checking the result

Run `npm run build`. Compare the starter, normal, close and handbook images in `src/generated/`. Inspect the full stride, the windup, the exact [action tick](../src/content/battle-rules.ts), recovery, both idle gestures, erasure and fall. Check the mirrored views too. Zoom through the [detail transition](rendering.md#close-zoom) during a crowded fight. Feet and shadows should stay attached, and the first frame should fit the [startup budget](startup.md#size-budget).
