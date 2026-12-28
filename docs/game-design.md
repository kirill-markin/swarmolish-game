# Game design

## Race references

*Heroes of Might and Magic III* and *Heroes of Might and Magic V* inspire how a race feels like a coherent army. Give each race a recognizable town silhouette, a homeland and a short ladder of increasingly dangerous creatures. Keep Swarmolish’s brush combat and original pixel art.

Each settlement fights with its own faction's [roster](../src/content/units.ts). The player chooses a faction separately and draws from the same catalog. Hover over a site to see its local name and, where it trains a unit, its recruit and status. The gear menu lists the defending race, land and creature types.

## Creatures

All [creatures](../src/content/creatures.ts) share one definition. Infantry attack quickly in melee. Archers fire slower volleys at gaps of 25 to 72 units. Longbows extend the outer limit against structures. Below 25, archers stop firing and back away until the gap reaches 40. An archer just out of range can slip through up to three ranks to an open firing position. The archers ahead keep shooting. They give way to infantry pushing through the ranks. Neither soldier attacks while swapping places. Archers move to shoot through gates and gaps. Intact walls block arrows. Armored guards commit to a direction as they raise their greatsword. The marked circle in front takes one hit when the blade lands. Attack from behind during the windup. Losing every soldier leaves the brush available for reinforcements.

Higher greatsword ranks pursue faster, recover sooner and sweep a wider circle. At the same tier, demons close faster than humans but take longer between swings.

For future opponents and player builds, generate compatible combinations of species, body, movement, behavior, abilities and modifiers across both factions. Allow multiple attacks per creature, each with its own range, shape and damage types.

## Sessions

- Treat each session as a tactical puzzle on one generated map. Win only when every enemy unit, building and fortification on the map has been destroyed.
- Infantry approaching a fortified keep use a nearby gate or gap. Otherwise they automatically attack the dry wall ahead for a quarter of their normal damage. Reserve fast wall demolition for future siege units. Destroying the keep collapses all remaining sections, so the player never has to hunt down leftover walls.
- Every [building](../src/content/buildings.ts) and wall section shoots back at troops in range. One arrow kills an ordinary soldier, and a shield absorbs one. Huts and village houses shoot slowly, watchtowers and halls about once a second or faster, and castles loose whole volleys. Arrows lead runners, so troops that change course can dodge.
- Buildings take a long time to dismantle. Stone castles hold several times more than wooden houses. A new run opens on a hut. Manors appear at difficulty 3 and castles at difficulty 5.
- Watchtowers ring the strongholds with the longest bow range. Take them down first to open a safer approach.
- [Bombard towers](../src/content/bombard.ts) lob shells over walls at the nearest troop between the white and red rings. The marked ground takes splash damage even if the target moves. Draw infantry inside the white ring to destroy a tower before massing archers, or attack a keep from beyond the tower’s reach. Towers survive the loss of nearby keeps and must be destroyed.
- Each production site trains one defender at a time and begins training a replacement after a loss. The roof meter fills until the recruit is ready. A clear exit lets the recruit march to its post. Destroy the site to stop training. A deployed defender fights on.
- Barracks train infantry and strengthen nearby attacks. Watchtowers add ranged defenders as settlements grow. Houses and mills field workers. Stables, aviaries and menageries field specialists in developed settlements.
- Hospitals heal locally and train medics who can follow wounded allies. Each defender can recover at most one full health bar per life across all sources. Workshops train engineers and repair nearby buildings against a shared allowance for each structure. Arsenals shorten recovery between attacks.
- Give settlements fewer defenders backed by their starting posts, garrison fire and building support.
- Let the player solve the puzzle by choosing what to spawn, where to draw each stroke and when to concentrate or split the horde. Units choose targets, move and fight automatically.

## Battle guidance

- First teach one gesture: draw a line. Loop a short demonstration and keep it on screen through fights and levels, ahead of tactical hints, until the player draws a [long enough line](../src/lesson.ts). Clicking or holding still does not finish the lesson. Remember completion for the campaign.
- After the lesson, show one [tactical hint](../src/guidance.ts) while the field is empty. Choose it from the surviving defenses and unlocked troops. Hide it while troops fight. The cursor suggests free ground over enemies, courtyards and water.
- Match the symbols on outposts to hints and the gear menu. A helmet marks training and deployment, a green cross marks healing, a hammer marks a repair and double chevrons mark a guard in arsenal range. Each symbol flies from the building to whoever it helps. Only bombard towers show targeting rings.
- Keep counts in the gear menu. Count each building type separately from bombard towers, with mills among the houses. Each deployed reserve counts toward the remaining defenders until defeated.

## Settlement difficulty

- Give every settlement a fixed battle and difficulty. The world extends beyond the visible territory. Use constrained randomness to vary the layout, mix and placement of strongholds, guard towers, fortifications, defenders and patrols.
- Increase difficulty with distance from the capital, with local variation. Keep the peaks and easier battles of the [difficulty director](../src/generation/dimensions.ts) available on different roads.
- Increase strategic complexity independently of map size. Later levels can add more points of interest and connections between them, such as trade routes that make the order of attacks matter.

## Endless progression between sessions

- Choose Humans or Demons before the capital battle. Draw Peasants or Imps to capture it. Victory opens the world map. Follow a single road through the fifth victory, then expand from any owned settlement along the roads. See [world generation](procedural-generation.md#world-map).
- Open the [faction tree](../src/progression.ts) from the map or automatically before a new siege. Recruit front-line and ranged troops before the first expedition. The faction can change until the first purchase. Both factions use the same brush controls. Learning a parent once opens its children. Allow switching branches freely and stacking compatible effects. Spell cooldowns run in simulation time and reset for each battle.
- First capture awards two upgrade points at the capital and one elsewhere. Unspent points carry forward. Select any number of affordable upgrades and tap again to deselect. **Buy** spends points immediately and keeps the tree open. **Start battle** deploys the current army once the selection is clear. **Map** discards the selection. **Replay** restarts the most recent conquest with the current army.
- Save the campaign after progress changes. The seed and settlement coordinates reconstruct the kingdom. Reloading on the map returns there. Reloading during a battle restarts that settlement with the saved faction and army. From either screen, **Reset all progress** in the gear menu asks for confirmation before replacing the campaign with a fresh seed, faction choice and tutorial.
- The [v2 save](../src/campaign-save.ts) credits the extra capital point once for v1 saves. It enrolls Infantry for players who had already bought Archers and adds an unspent point for players who had captured the capital without buying Archers. An untouched v1 Human opening preserves its seed and offers the faction choice.

## Open design questions

- Consider player building unlocks and minor seed-based variations that preserve the core paths.
- Explore whether defenders can rebuild after an incomplete assault and whether the player can build too.
- Leave procedurally generated bosses and ways to prevent repetitive late-game play open for later design.
