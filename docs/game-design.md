# Game design

## Core principle: variety within each faction

Every new unit and building must feel unmistakably different from the others in its faction. Factions can share familiar roles or mechanics. Within one faction, each addition needs a distinct battlefield role and a different way to combine with allies, defenses or terrain.

Make each addition surprising enough to change how the player fights. A new unit should change what the player draws, where they draw it or when they commit it. A new building should change which target comes first, which approach is safe or which forces the player brings. Different art or stronger stats alone are insufficient. Before adding anything, name the battle decision it changes and the combination that makes the player want to try it.

## Race references

*Heroes of Might and Magic III* and *Heroes of Might and Magic V* inspire how a race feels like a coherent army. Give each race a recognizable town silhouette, a homeland and a short ladder of increasingly dangerous creatures. Keep Swarmolish’s brush combat and original pixel art.

Each faction has one roster for both armies. The player chooses which faction to summon. The defending settlement fields its own faction's troops from starting posts and production sites. Hover over a site to see its local name and, where it trains a unit, its recruit and status. The gear menu lists the defending race, land and creature types. [Unit catalog](../src/content/units.ts) · [Faction names](../src/content/races.ts)

## Creatures

Players can add infantry and ranged troops with veteran and elite ranks to their worker swarms, then recruit medics, engineers, fast troops and fliers. Ranged troops back away inside their minimum range. Longbows extend their reach against structures. A bow unit just out of range can slip through up to three ranks to an open firing position. Bows give way to infantry pushing through the ranks. Both soldiers pause their attacks while swapping places. Ranged troops move to shoot through gates and gaps. Armored greatsword units commit to a direction as they wind up and hit the marked circle in front. Attack from behind during the windup. Losing every soldier leaves the brush available for reinforcements.

Higher greatsword ranks pursue faster, recover sooner and sweep a wider circle. At the same tier, demons close faster than humans but take longer between swings.

For future opponents and player builds, generate compatible combinations of species, body, movement, behavior, abilities and modifiers across both factions. Allow multiple attacks per creature, each with its own range, shape and damage types.

### Adding a unit

Give each unit, building, biome and ground type an unused opaque numeric ID within its catalog. Treat it like a UUID. Assign it once, keep it through renames and reordering, and reserve it after retirement.

Units, abilities, spells and training upgrades share a purchase ID namespace across factions. Check active IDs, retained unit IDs and retired purchase keys in the [save codec](../src/campaign-codec.ts) before assigning a new ID. The sprite build validates the registry.

Add a unit to its faction’s [catalog](../src/content/units.ts) with a free faction-local runtime slot, an art recipe, ordered powers and a summon cooldown. For a player recruit, set its prerequisite and unlock rank in the catalog and check its place in the [progression tree](../src/progression.ts).

Select starting defenders by tier in the faction’s `guards` list. Set each [producer’s recruit schedule](../src/content/building-definitions.ts) by unit content ID and difficulty. A unit’s `post` pairs equivalent recruit roles across factions so a [producer exit and post](../src/generation/recruits.ts) leave room for both body sizes.

To retire a unit, retain its ID in the faction’s retired list, update recruit schedules and prerequisites, and check the [replacement or refund](../src/campaign-codec.ts) for paid unlocks. See [battlefield restore rules](procedural-generation.md#battlefield) for recorded defenders.

## Sessions

- Treat each session as a tactical puzzle on one generated map. Win by demolishing every building and defeating every deployed defender.
- Infantry approaching a fortified keep use a nearby gate or gap, or chip away at a wall on a dry approach. Wedgewrights and Slag Augers specialize in breaching. The Human Bridge Bell rams walls, and the Demon Gorge Maw sweeps crowded approaches. Sappers can bring down neighboring wall sections on the same side. Destroying the keep collapses its remaining walls.
- Buildings and fortifications share a material ladder. Each role has its own schedule for wood, brick and stone. Ramparts can upgrade before their gateposts. The gate remains an open passage. Heavier materials increase durability for the same role. Fire arrows ignite buildings, with fewer and weaker burn pulses on brick and stone. [Structure catalog](../src/content/buildings.ts)
- Buildings and ramparts shoot back at troops in range. One garrison arrow can kill an ordinary soldier. Huts and village houses shoot slowly, while castles loose whole volleys. Arrows lead runners, so troops that change course can dodge.
- Watchtowers have the longest garrison bow range. Take them down first to open a safer approach.
- [Bombard towers](../src/content/bombard.ts) lob shells over walls at the nearest troop between the white and red rings. The marked ground takes splash damage even if the target moves. Draw infantry inside the white ring to destroy a tower before massing archers, or attack a keep from beyond the tower’s reach. Towers survive the loss of nearby keeps and must be destroyed.
- Each production site trains one defender at a time and begins training a replacement after a loss. The roof meter fills until the recruit is ready. A clear exit lets the recruit march to its post. Destroy the site to stop training. A deployed defender fights on.
- Barracks train infantry and strengthen nearby defenders' attacks. Watchtowers add ranged defenders as settlements grow. Houses and mills field workers. Stables, aviaries and menageries field fast troops, fliers and legendary units respectively.
- Hospitals heal locally and train medics who can follow wounded allies. Each defender can recover at most one full health bar per life across all sources. Workshops train engineers and repair nearby buildings against a shared allowance for each structure. Arsenals shorten recovery between attacks.
- Give settlements fewer defenders backed by their starting posts, garrison fire and building support.
- Let the player solve the puzzle by choosing what to spawn, where to draw each stroke and when to concentrate or split the horde. Units choose targets, move and fight automatically.

## Battle guidance

- First teach one gesture: draw a line. Loop a short demonstration and keep it on screen through fights and levels, ahead of tactical hints, until the player draws a [long enough line](../src/lesson.ts). Clicking or holding still does not finish the lesson. Remember completion for the campaign.
- After the lesson, show one [tactical hint](../src/guidance.ts) while the field is empty. Choose it from the surviving defenses and unlocked troops. Hide it while troops fight. The cursor suggests free ground over enemies, courtyards and water.
- Match the symbols on outposts to hints and the gear menu. A helmet marks training, deployment and the barracks attack boost. A green cross marks healing, a hammer marks a repair and double chevrons mark a defender in arsenal range. Bombard towers show minimum and maximum range rings.
- Keep counts in the gear menu. Track bombard towers separately and group mills with houses. Each deployed reserve counts toward the remaining defenders until defeated.

## Settlement difficulty

- Give every settlement a fixed battle and difficulty. The world extends beyond the visible territory. Use constrained randomness to vary the layout, mix and placement of strongholds, guard towers, fortifications, defenders and patrols.
- Increase difficulty with the shortest route from the capital. Keep the peaks and easier battles of the [difficulty director](../src/generation/dimensions.ts) available on different roads.
- Increase strategic complexity independently of map size. Later levels can add more points of interest and connections between them, such as trade routes that make the order of attacks matter.

## Endless progression between sessions

- Choose Humans or Demons before the capital battle. Draw Peasants or Imps to capture it. Players can scout the world immediately. Capture the capital to unlock its neighbor, then expand along roads and island crossings. See [world generation](procedural-generation.md#world-map).
- Winning or withdrawing opens the battle results with stats and the upgrade-point reward. **Accept victory** claims the settlement and reward. **Accept defeat** returns to the world map with the same territory and balance. **Replay** starts the same battle from the beginning with the current army and discards the pending result.
- First capture awards two upgrade points at the capital and one elsewhere. Unspent points carry forward. Open Upgrades from the map or by selecting a destination. Each plan requires a front-line recruit and then a ranged recruit before the first expedition opens. The first purchase locks the faction. Both factions use the same brush controls.
- Each node or training rank costs one point. One rank unlocks its children. Both plans offer recruitment, infantry training, ranged training, army training and spells. The factions order abilities differently and have different spells. Spell cooldowns run in simulation time and reset for each battle. Select upgrades and tap again to deselect. **Buy** applies the selection and keeps the tree open. **Start battle** deploys the current army once the selection is clear. Closing Upgrades discards unpurchased selections. **Replay** restarts the most recent victory with the current army. [Faction plans](../src/progression.ts)
- Save the campaign after progress changes. Seed and settlement coordinates reconstruct the kingdom. The save tracks faction, player color, purchases, unspent points, territory, last victory, the battle checkpoint and tutorial completion. Reloading on the map returns there. Reloading during a battle or before accepting its result restarts that settlement with the saved faction and army. From the map or battlefield, **Reset all progress** in the gear menu asks for confirmation before replacing the campaign with a fresh seed, faction choice and tutorial.
- Campaign purchases use permanent content IDs. Loading preserves earned purchases across changes to prerequisites, along with the faction lock and expedition access. When content retires, the [save codec](../src/campaign-codec.ts) applies its replacement or refund policy.
- The [IndexedDB save](../src/campaign-save.ts) stores the layout version with the seed. Layout 3 uses the shared world plan. Map older captures in conquest order onto connected sites starting at the capital. The last victory and pending battle follow their mapped addresses. A kingdom larger than the new map owns all sites and any excess addresses resolve to the last site. Save new coordinates on the next progress change. The v1 migration credits the extra capital point once. It adds the front-line recruit for players who bought the ranged recruit and adds an unspent point for players who captured the capital without buying troops. An untouched v1 Human opening preserves its seed and offers the faction choice.

## Future modes

The player currently controls the attacking army with the brush and learned spells. Buildings and fortifications belong to the defending settlement. Player-controlled defense of captured tiles and a temporary siege building mode are deferred.

Procedurally generated bosses and ways to keep late-game play varied are open design questions.
