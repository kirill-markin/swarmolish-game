# Game design

## Race references

*Heroes of Might and Magic III* and *Heroes of Might and Magic V* inspire how a race feels like a coherent army. Give each race a recognizable town silhouette, a homeland and a short ladder of increasingly dangerous creatures. Keep Swarmolish’s brush combat and original pixel art.

The [defending rosters](../src/content/races.ts) are independent of the player’s faction. Both cover every building role. A demon Soul well heals like a human hospital, and the same green cross marks both. Hover over occupied ground to see the local name. The gear menu lists the defending race, land and creature types. The player draws infantry and archers against either army.

## Creatures

All [creatures](../src/content/creatures.ts) share one definition. Infantry attack quickly in melee. Archers fire slower volleys at gaps of 25 to 72 units. Longbows extend the outer limit against structures. Below 25, archers stop firing and back away until the gap reaches 40. An archer just out of range can slip through up to three ranks to an open firing position. The archers ahead keep shooting. They give way to infantry pushing through the ranks. Neither soldier attacks while swapping places. Archers move to shoot through gates and gaps. Intact walls block arrows. Armored guards commit to a direction as they raise their greatsword. The marked circle in front takes one hit when the blade lands. Attack from behind during the windup. Losing every soldier leaves the brush available for reinforcements.

Stronger defenders pursue faster, recover sooner and sweep a wider circle. At the same tier, demons close faster than humans but take longer between swings. All share the same warning time. Barracks send the lowest tier.

For future opponents and player builds, generate compatible combinations of species, body, movement, behavior, abilities and modifiers across both factions. Allow multiple attacks per creature, each with its own range, shape and damage types.

## Sessions

- Treat each session as a tactical puzzle on one generated map. Win only when every enemy unit, building and fortification on the map has been destroyed.
- Infantry approaching a fortified keep use a nearby gate or gap. Otherwise they automatically attack the dry wall ahead for a quarter of their normal damage. Reserve fast wall demolition for future siege units. Destroying the keep collapses all remaining sections, so the player never has to hunt down leftover walls.
- Every [building](../src/content/buildings.ts) and wall section shoots back at troops in range. One arrow kills an ordinary soldier, and a shield absorbs one. Huts and village houses shoot slowly, watchtowers and halls about once a second or faster, and castles loose whole volleys. Arrows lead runners, so troops that change course can dodge.
- Buildings take a long time to dismantle. Stone castles hold several times more than wooden houses. A new run opens on a hut, moves on to manors and reaches castles at level 5.
- Watchtowers ring the strongholds with the longest bow range. Take them down first to open a safer approach.
- [Bombard towers](../src/content/bombard.ts) lob shells over walls at the nearest troop between the white and red rings. The marked ground takes splash damage even if the target moves. Draw infantry inside the white ring to destroy a tower before massing archers, or attack a keep from beyond the tower’s reach. Towers survive the loss of nearby keeps and must be destroyed.
- Support buildings must also fall. Destroying one cuts off its support immediately.
  - Barracks train one guard at a time. Training takes five seconds at the start and after each loss, shown by a meter over the roof. The recruit steps out of the door and marches to its post. Crowd the door to hold it inside. A guard already in the field fights on after demolition.
  - Every two seconds, a hospital heals each wounded guard within 210 units by 64 HP.
  - Every two seconds, a workshop repairs every other surviving building within 210 units. Each pulse restores 3% of the target’s maximum HP (4 to 80 HP), limited by damage and a 25% repair allowance per target per level. Round both the pulse and the allowance to the nearest basic hit. Overlapping workshops share the allowance and their pulses do not stack. Destroy the workshop first to shorten the siege.
  - Arsenals shorten recovery between strikes for guards within 210 units. The warning and impact timing stay the same.
- Give the enemy fewer, stronger units whose main job is to defend. Keep individual player units weaker than their enemy counterparts, even after upgrades and even for the player's largest units.
- Let the player solve the puzzle by choosing what to spawn, where to draw each stroke and when to concentrate or split the horde. Units choose targets, move and fight automatically.

## Battle guidance

- First teach one gesture: draw a line. Loop a short demonstration and keep it on screen through fights and levels, ahead of tactical hints, until the player draws a [long enough line](../src/lesson.ts). Clicking or holding still does not finish the lesson. Remember it in the browser and never repeat it.
- After the lesson, show one [tactical hint](../src/guidance.ts) while the field is empty. Choose it from the surviving defenses and unlocked troops. Hide it while troops fight. The cursor suggests free ground over enemies, courtyards and water.
- Match the symbols on outposts to hints and the gear menu. A helmet marks training and deployment, a green cross marks healing, a hammer marks a repair and double chevrons mark a guard in arsenal range. Each symbol flies from the building to whoever it helps. Only bombard towers show targeting rings.
- Keep counts in the gear menu. Count each building type separately from bombard towers, with mills among the houses. A reserve counts as a guard only while alive, even if its barracks falls.

## Endless levels and difficulty

- Generate a new challenge for every session with no final level. Use constrained randomness to vary the layout, mix and placement of strongholds, guard towers, fortifications, defenders and patrols.
- Tune generated sessions to a rising sawtooth difficulty curve. Start easy, increase pressure until the player struggles, then let mastery and upgrades make the next stretch feel easy again. Repeat with higher peaks.
- Increase strategic complexity independently of map size. Later levels can add more points of interest and connections between them, such as trade routes that make the order of attacks matter.

## Endless progression between sessions

- Start the first battle immediately with infantry. After each victory, choose one of two connected settlements on the world map. Before the second battle, preview the [faction trees](../src/progression.ts), choose Humans or Demons for the run and spend the first point on Archers. The player’s faction sets the paths and spells. Both use the same troop brushes and sprites.
- Show the entire tree after choosing a destination. Each victory point buys one recruit, passive, spell or training rank. Only Archers are required. Save unused points for later battles. Learning a parent once opens its children. Allow switching branches freely and stacking compatible effects. Spell cooldowns run in simulation time and reset for each battle.
- **Battle** confirms the upgrades and destination. **Map** discards tentative picks. **Replay** restarts the cleared battlefield with the same army. Each level number pays once, even across debug jumps and seed changes. A completed tree stays visible and allows advancing without spending. Refreshing starts a new run.

## Open design questions

- Consider player building unlocks and minor seed-based variations that preserve the core paths.
- Explore whether defenders can rebuild after an incomplete assault and whether the player can build too.
- Leave procedurally generated bosses and ways to prevent repetitive late-game play open for later design.
