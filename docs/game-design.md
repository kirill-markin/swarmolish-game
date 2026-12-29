# Game design

## Core principle: variety within each faction

Every new unit and building must feel unmistakably different from the others in its faction. Factions can share familiar roles or mechanics. Within one faction, each addition needs a distinct battlefield role and a different way to combine with allies, defenses or terrain.

Make each addition surprising enough to change how the player fights. A new unit should change what the player draws, where they draw it or when they commit it. A new building should change which target comes first, which approach is safe or which forces the player brings. Different art or stronger stats alone are insufficient. Before adding anything, name the battle decision it changes and the combination that makes the player want to try it.

## Race references

*Heroes of Might and Magic III* and *Heroes of Might and Magic V* inspire how a race feels like a coherent army. Give each race a recognizable town silhouette, a homeland and a short ladder of increasingly dangerous creatures. Keep Swarmolish’s brush combat and original pixel art.

Each faction has one roster for both armies. The player chooses which faction to summon. The defending settlement fields its own faction's troops from starting posts and production sites. Hover over a site to see its local name and, where it trains a unit, its recruit and status. The gear menu lists the defending race, land and creature types. [Unit catalog](../src/content/units.ts) · [Faction names](../src/content/races.ts)

## Creatures

Players can add infantry and ranged troops with veteran and elite ranks to their worker swarms, then recruit medics, engineers, fast troops and fliers. Ranged troops back away inside their minimum range. Longbows extend their reach against structures. A bow unit just out of range can slip through up to three ranks to an open firing position. Bows give way to infantry pushing through the ranks. Both soldiers pause their attacks while swapping places. Ranged troops move to shoot through gates and gaps. Troops with a forward sweep commit to the marked circle during windup. Draw from behind to escape the blow. Losing every soldier leaves the brush available for reinforcements.

The Human Squire sweeps a broad circle in front on foot. The mounted Knight reaches farther ahead and does more damage to enemies that are already attacking. The Archangel flies over the front line to strike a single target. Its light body takes full damage from ordinary bows. The Demon Horn Squire sweeps through packed light troops. The Hellguard reaches farther with a narrower sweep that doubles damage against enemies already attacking. The Pit Sovereign takes a long windup to strike one grounded target and is strongest against armor. Read the [troop roles](../src/content/unit-jobs.ts) for conditions such as the Pavise Captain’s arrow cover and the Kiln Breaker’s exposure mark.

For future opponents and player builds, generate compatible combinations of species, body, movement, behavior, abilities and modifiers across both factions. Allow multiple attacks per creature, each with its own range, shape and damage types.

### Adding a unit

Give each unit, building, biome and ground type an unused opaque numeric ID within its catalog. Treat it like a UUID. Assign it once, keep it through renames and reordering, and reserve it after retirement.

Units, abilities, spells and training upgrades share a purchase ID namespace across factions. Check active IDs, retained unit IDs and retired purchase keys in the [save codec](../src/campaign-codec.ts) before assigning a new ID. The sprite build validates the registry.

Add a unit to its faction’s [catalog](../src/content/units.ts) with a free faction-local runtime slot, an art recipe, ordered powers and a summon cooldown. For a player recruit, set its prerequisite and unlock rank in the catalog and check its place in the [progression tree](../src/progression.ts).

Select starting defenders by tier in the faction’s `guards` list. Set each [producer’s recruit schedule](../src/content/building-definitions.ts) by unit content ID and difficulty. A unit’s `post` pairs equivalent recruit roles across factions so a [producer exit and post](../src/generation/recruits.ts) leave room for both body sizes.

To retire a unit, retain its ID in the faction’s retired list, update recruit schedules and prerequisites, and check the [replacement or refund](../src/campaign-codec.ts) for paid unlocks. See [battlefield restore rules](procedural-generation.md#battlefield) for recorded defenders.

## Sessions

- Treat each session as a tactical puzzle on one generated map. Win by demolishing every building and defeating every deployed defender.
- Infantry approaching a fortified keep use a nearby gate or gap, or chip away at a wooden wall on a dry approach. Wedgewrights and Slag Augers breach masonry. The Human Bridge Bell rams walls and suppresses new garrison shots. The Demon Gorge Maw sweeps crowded approaches and slows survivors. Troops that can fly ignore the slow even after landing. Sappers can bring down neighboring wall sections on the same side. Destroying the keep collapses its remaining walls.
- Buildings and fortifications share a material ladder. Each role has its own schedule for wood, stone and armored construction. The [material registry](../src/content/materials.ts) maps permanent save IDs and combat recipes to those display names. Ramparts can upgrade before their gateposts. The gate remains an open passage. Heavier materials increase durability for the same role. Blades damage wood, ordinary arrows need learned Fire Arrows to burn it, and elite bolts can chip it. Siege attacks are effective against stone and armored defenses. [Structure catalog](../src/content/buildings.ts) · [Damage rules](../src/content/matchups.ts)
- Armored troops resist ordinary blades and bows. Breaker strikes and elite bolts are effective against armor, while siege tools deal little damage to light troops and none to armored troops. Ground melee and shell blasts pass beneath airborne troops. Bows, garrisons and the Archangel can hit them.
- Buildings and ramparts shoot back at troops in range. One garrison arrow can kill an ordinary soldier or a siege crew. Huts and village houses shoot slowly, while castles loose whole volleys. Arrows lead runners, so troops that change course can dodge.
- Watchtowers have the longest garrison bow range. Take them down first to open a safer approach.
- [Bombard towers](../src/content/bombard.ts) lob shells over walls at the nearest ground target between the white and red rings. Troops on the ground in the marked area take splash damage at impact, including landed fliers. Draw melee or siege troops inside the white ring, or attack a keep from beyond the tower’s reach. Towers survive the loss of nearby keeps and must be destroyed.
- Each production site trains one defender at a time and begins training a replacement after a loss. The roof meter fills until the recruit is ready. A clear exit lets the recruit march to its post. Destroy the site to stop training. A deployed defender fights on.
- Barracks train infantry and strengthen nearby defenders' attacks. Watchtowers add ranged defenders as settlements grow. Houses and mills field workers. Stables, aviaries and menageries field fast troops, fliers and legendary units respectively.
- Hospitals and Soul wells heal locally and train medics who can follow wounded allies. Each defender can recover at most one full health bar per life across all sources. Workshops and Ember forges train engineers and repair nearby buildings against a shared allowance for each structure.
- The first arrow that could damage or ignite a Windmill starts a short gust that deflects incoming arrows. Draw beside the mill with a troop that can damage its material, or wait out the gust. A Field cauldron's first damage marks a temporary patch of cinders. Cinders slow troops on the ground, including landed fliers. Slowed troops may fail to clear a Magma cannon's marked impact. Draw on the other flank. Village houses and Imp nests provide basic worker production.
- A Manor or Horn hall warns of an extra garrison volley after its first damaging hit. Ram the building with Bridge Bell to suppress the volley, or bait it with a small force and send the main group once the warning clears. An Abbey or Ash shrine wards a nearby starting defender against one lethal blow. Destroy the shrine first, or spend the ward and follow through.
- An Arsenal or Wrath vault charges one nearby defender when it starts an attack. Double chevrons mark faster recovery for a short window while the defender is in range and the site stands. Delay reinforcements or destroy the source.
- Give settlements fewer defenders backed by their starting posts, garrison fire and building support.
- Let the player solve the puzzle by choosing what to spawn, where to draw each stroke and when to concentrate or split the horde. Units choose targets, move and fight automatically.

## Battle guidance

- First teach one gesture: draw a line. Loop a short demonstration and keep it on screen through fights and levels, ahead of tactical hints, until the player draws a [long enough line](../src/lesson.ts). Clicking or holding still does not finish the lesson. Remember completion for the campaign.
- After the lesson, show one [tactical hint](../src/guidance.ts) while the field is empty. Choose it from the surviving defenses and unlocked troops. Hide it while troops fight. The cursor suggests free ground over enemies, courtyards and water.
- Match the symbols on outposts to hints and the gear menu. A helmet marks training, deployment and the barracks attack boost. A green cross marks healing, a hammer marks a repair and double chevrons mark an active arsenal charge. Bombard towers show minimum and maximum range rings.
- Open the paused handbook with the **i** button on the selected tool, a troop in **Army**, or a learned spell. On desktop, right-click a troop icon, a visible soldier or a building. Troop cards show direct damage by body class or material before shields, overkill and situational effects. Inspecting a soldier shows their current HP and, for fliers, whether they are airborne. Defender damage uses the local troop’s stats. Spell cards show the active time or the cooldown remaining.
- Upgrades warns when the unlocked army lacks a way to damage a required target in the selected battle. It uses the [same damage rules](../src/battle-readiness.ts) as combat. **Start battle** stays available when the army meets the usual expedition requirements.
- Keep counts in the gear menu. Track bombard towers separately and group mills with houses. Each deployed reserve counts toward the remaining defenders until defeated.

## Settlement difficulty

- Give every settlement a fixed battle and difficulty. The world extends beyond the visible territory. Use constrained randomness to vary the layout, mix and placement of strongholds, guard towers, fortifications, defenders and patrols.
- Increase difficulty with the shortest route from the capital. Keep the peaks and easier battles of the [difficulty director](../src/generation/dimensions.ts) available on different roads.
- Increase strategic complexity independently of map size. Later levels can add more points of interest and connections between them, such as trade routes that make the order of attacks matter.

## Endless progression between sessions

- Choose Humans or Demons before the capital battle. Draw Peasants or Imps to capture it. Players can scout the world immediately. Capture the capital to unlock its neighbor, then expand along roads and island crossings. See [world generation](procedural-generation.md#world-map).
- Winning or withdrawing opens the battle results with stats and the upgrade-point reward. **Accept victory** claims the settlement and reward. **Accept defeat** returns to the world map with the same territory and balance. **Replay** starts the same battle from the beginning with the current army and discards the pending result.
- First capture awards two upgrade points at the capital and one elsewhere. Unspent points carry forward. Open Upgrades from the map or by selecting a destination. Each plan requires a front-line recruit and then a ranged recruit before the first expedition opens. The fifth accepted capture grants the faction’s siege specialist, including when restoring a campaign that has reached that milestone. The first purchase locks the faction. Both factions use the same brush controls.
- Each node or training rank costs one point. One rank unlocks its children. Both plans offer recruitment, infantry training, ranged training, army training and spells. The factions order abilities differently and have different spells. Spell cooldowns run in simulation time and reset for each battle. Select upgrades and tap again to deselect. **Buy** applies the selection and keeps the tree open. **Start battle** deploys the current army once the selection is clear. Closing Upgrades discards unpurchased selections. **Replay** restarts the most recent victory with the current army. [Faction plans](../src/progression.ts)
- Save the campaign after progress changes. Seed and settlement coordinates reconstruct the kingdom. The save tracks faction, player color, purchases, unspent points, territory, last victory, the battle checkpoint and tutorial completion. Reloading on the map returns there. Reloading during a battle or before accepting its result restarts that settlement with the saved faction and army. From the map or battlefield, **Reset all progress** in the gear menu asks for confirmation before replacing the campaign with a fresh seed, faction choice and tutorial.
- Campaign purchases use permanent content IDs. Loading preserves earned purchases across changes to prerequisites, along with the faction lock and expedition access. When content retires, the [save codec](../src/campaign-codec.ts) applies its replacement or refund policy.
- The [IndexedDB save](../src/campaign-save.ts) stores the layout version with the seed. Layout 3 uses the shared world plan. Map older captures in conquest order onto connected sites starting at the capital. The last victory and pending battle follow their mapped addresses. A kingdom larger than the new map owns all sites and any excess addresses resolve to the last site. Save new coordinates on the next progress change. The v1 migration credits the extra capital point once. It adds the front-line recruit for players who bought the ranged recruit and adds an unspent point for players who captured the capital without buying troops. An untouched v1 Human opening preserves its seed and offers the faction choice.

## Future modes

The player currently controls the attacking army with the brush and learned spells. Buildings and fortifications belong to the defending settlement. Player-controlled defense of captured tiles and a temporary siege building mode are deferred.

Procedurally generated bosses and ways to keep late-game play varied are open design questions.

Convoys that can be intercepted and permanent site-controlled terrain effects are future options for settlement defenses.
