# Swarmolish visual style

**All Swarmolish art uses one elevated isometric camera.** This applies to every faction, unit, mount, building, tree, terrain tile, prop, ruin, animation frame and handbook figure at every zoom. Only symbolic UI icons and portraits may use a flat view. Prefer an isometric view there too when it reads clearly.

Use the [standing wizard](unit-art.md#player-wizard) as the primary style reference for new and redesigned units, buildings and effects. Keep the playful storybook proportions, expressive silhouettes and restrained highlights. Avoid anime faces, oversized eyes and glossy plastic surfaces. Use hand-directed pixel art. Give each material a broad base color, one shadow and a small lit plane. Reserve bright glints for polished edges and eyes. Keep roof courses, leaves and ground marks in quiet clusters. At close zoom add character through shapes, expressions and equipment. Avoid bands of highlights around every rounded surface.

A player should recognize a building’s job, a unit’s role and a wall opening at normal battle zoom, even in a crowd.

## One camera and one pixel grid

Use this camera direction in every world art brief.

> Orthographic pixel art, camera 30° above level ground. Align square footprints to a 2:1 diamond. Each 45° ground axis runs two pixels across per pixel up or down (±26.565° on screen). Keep verticals upright, parallel edges parallel, and level circles twice as wide as deep. Light from the upper left.

- Align foundations, horizontal eaves and ridges with the same diamond in wood and stone. Roof pitches, slopes and free paths have their own angles. Round the contact edge of trunks, columns and rocks within the frame. Check inside corners, rims and shadows at native size and 4×.
- **Outlines signal interaction.** Give units, buildings and destructible structures a distinct dark silhouette. Leave terrain, vegetation, rocks and decorative props unoutlined by default. Use local shadows and material edges for depth. Make exceptions rarely, for a specific readability need.
- Follow sloping foundations to their corners. Mark low hanging signs and beams in the [shadow generator](../scripts/structure-shadows.ts) to keep them clear of the contact shadow.
- Match building outlines to the Human Village house across both factions and all materials. The [sprite build](../scripts/building-outline.ts) adjusts the projected silhouette before damage, shadows and downsampling.
- **Use one apparent pixel size across the world.** Aim for roughly 1–2.5 CSS pixels per art pixel. Keep the chunky pixel-art look as the camera moves. Switch ground, vegetation, props, structures and troops together across [detail levels](rendering.md#zoom-and-detail-levels). Allow visible differences only during brief transitions. Compare silhouette steps as well as interior details. UI and map symbols have their own sizes.
- Project walls, gates, bridges and furrows onto the same ground. Round the banks at bends. Put the walkway and guards on the courtyard side of the crenellations. Check both slopes of the [city wall](../src/rendering/city-art.ts) and [keep](../src/fort.ts), including joins with [straight spans](../src/rendering/rampart.ts) at recessed corners. Distinguish plain spans from firing posts. Show the road through an open gate, wooden doors between the posts when closed and a low gap through the rubble after a breach.
- Keep approach roads clear and let them bend with the land. Group full-size fields around a windmill, with space for its sails and entrance. Leave gaps where a whole field will not fit. Vary row direction and ripeness.

### Choose the source resolution before drawing

Use the Imp, Peasant and ordinary Archers as the reference for pixel size. A figure twice as tall needs twice as many drawn pixels in each dimension to keep the same detail. Compare the visible silhouettes at the same camera setting. Extra padding or enlarging an existing PNG adds no detail.

For each world object, find its largest drawing in each supported atlas or terrain pass, including pose adjustments. Aim for at least one original pixel per output pixel on both axes at the most detailed pass. Camera magnification shared by the whole scene is already accounted for when choosing that pass. Keep the highest quality originals and derive each smaller version directly from them.

The [sprite build](../scripts/sprites.ts) checks [unit scaling](unit-art.md#sizing-a-pose) and requires [building, wall and prop sheets](../scripts/art.ts) to match their 4× frames exactly. Draw procedural terrain and details on the grid of the pass that uses them. Compare contours, facial features and material highlights beside a small unit at battle and closest zoom. Dimensions alone cannot catch coarse pixels baked into a large file. UI portraits and icons have their own sizes.

### Projectiles

Give every flying projectile its own transparent sprite artwork (`art/projectiles.png`), including alternate ammunition and animation frames. Use bold silhouettes, contrasting fletching and bright metal or fire highlights that read at battle size. [Bake](../scripts/battle-art.ts) every bearing and detail level from the original images, as for units. During play, select the prepared frame. Reserve procedural drawing for surfaces, shadows and geometric indicators such as range rings.

## Make the settlement feel inhabited

Give each model a distinctive outline, one readable trade sign and a few props that belong there. Hang signs from visible brackets, set sacks by the mill door and place a target beside the barracks. Carry the same idea into the other faction with its own architecture, such as a cauldron over embers or a shrine fed by souls.

Guide the eye from gate lamps and signs to wells and market stalls. Leave room for carts, fences and yard tools beside the houses. Keep these details clear of junctions, fields, doorways and guard routes.

Keep transparent 4× originals for each faction in `art/architecture/`. Measure anchors in world pixels from the top left of each frame.

| Sheet | Frame at 4× | Order and alignment |
|---|---:|---|
| Sites | 576 × 608 | Keep followed by [authored sites](../src/content/building-art.ts) present in the [faction catalog](../src/content/building-definitions.ts), one column per [material](../src/content/materials.ts). Ground point (72, 115). |
| Civilian | 288 × 304 | One row in civilian site order. Ground point (36, 59). |
| Ruins | 512 × 256 | Four columns. [Wood piles](../scripts/ruins.ts) follow the keep and all site recipes, then stone piles follow the keep and authored sites. Reserve absent faction slots. Keep a recognizable part of each building. |
| Destruction | 384 × 288 | Three phases per row in the [shared sheet](../scripts/damage-effects.ts). Rows show stone collapse, stone hits, chimney smoke, wood collapse and wood hits. |
| Props | 128 × 144 | One row in [street prop order](../src/rendering/prop-layout.ts). Ground point (16, 28). |
| Sculptures | 128 × 152 | Twelve [stone figures](../scripts/sculptures.ts) anchored at (16, 32). |
| Gateposts | 72 × 176 | Fronts above backs. Human stone, Human wood, Demon stone, Demon wood. Center each round footing on the bottom edge. |
| Walls | 256 × 256 | Four rows of eight per material in [defense frame order](../scripts/defense-art.ts). The three door panels occupy columns 5–7 in row 5. |

Keep the Human mill hub at the [rotating sail anchor](../src/rendering/sheet.ts). Align [smoke offsets](../src/rendering/outposts.ts) with the chimney tops across materials. Mark explosive sites with red powder kegs bearing gold stars. Check each opening with its gate shut, open and breached. Inspect damage, debris and shadows on grass and ash.

Give [residents](unit-art.md#residents) baskets and a distinct silhouette, with a linen cap for Humans and horns for Demons. Show the difference between sorting goods, walking, running and swinging a repair mallet. A quick step to let a guard pass can happen at peace.

Avoid the generic AI-generated look. Remove stray pixels, floating props, impossible joins, repeated flourishes and random texture. Let roofs and wall faces rest between details. Check the silhouette in grayscale before relying on faction colors.

### Building materials

Include the [camera brief](#one-camera-and-one-pixel-grid) and the building's [combat material](../src/content/building-definitions.ts) in every generation or edit prompt for either faction. Civilian buildings use wood.

- **Wood** must show exposed timber and planks down to the ground. No visible stone, brick or masonry anywhere, including foundations, steps, arches, trim, chimneys and ovens. Use timber footings, wooden steps and metal flues or fireboxes.
- **Stone** must show unmistakable masonry courses on the main structure. Keep the blocks readable around corners and openings. A stone step or chimney alone is insufficient.

Check the material without labels at 1× and 4× after generation and atlas packing. Match the intact building, damage stages, impact fragments, collapse and ruins. Apply the same rule to map icons for wood-only settlements.

## Units and delivery

Make every troop visually distinct in the shared pixel art style. Compare it with its closest allies and rivals in a mixed crowd at both detail levels. Hide labels and team colors. A player should still pick it out by proportions, stance, movement and the outline of its equipment. Give the strongest units a striking change of scale or body plan. A recolor, trim or a larger copy alone fails this check.

Even when a unit walks directly left or right, show the top of the head, shoulders, saddle and weapon. Stagger the near and far feet on the ground. Turn the whole figure with the facing direction, including the horse, wings, cloak and equipment. A mirrored side profile cannot represent a turn toward or away from the camera.

Use [current field poses](unit-art.md) for proportions and camera angle. Use portraits for facial details. Keep the Imp crouched, the Peasant’s face visible under the brim and the Hellhound low on four clawed paws. Keep tools clear of the eyes in the resting pose. Carry the same face, headgear, signature weapon and colors through the field sprite, selection portrait and full-body handbook figure. Keep the face large in the selection slot. Check the moving silhouette from the front and back, through a full stride and at weapon contact.

Follow the [unit art workflow](unit-art.md) for reference selection, generation, cleanup and animation. Use the same drawings for the battlefield and handbook. Keep the same foot anchor, framing and pose timing at every resolution. Check the nearest zoom for clipped wing tips, blades, hooves and shadows. Add detail within the existing color ramps and silhouettes.

Face columns and handbook figures follow the [art lookup](../src/rendering/portrait-size.ts). Keep handbook figures separate from starter sheets.
