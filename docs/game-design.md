# Game design

## The joy of changing the world

Drawing a horde, watching a city fall and reshaping the world are reasons to play in their own right. A player may spend their most powerful spell just to see what happens, even when a conventional siege would win faster or earn more. Judge [world-changing magic](#active-spells) by the pleasure of the impact and the memory it leaves. Hours later, a player should be able to zoom out, point to a lake and remember the three towns they buried there.

Treat the entire map as one continuous world. A tile keeps its terrain and local properties, and a captured settlement stays yours when you pan away. The camera determines which areas need [detailed simulation](simulation.md#simulation). Players never need to enter or activate a battlefield to cast a spell.

## Quality over quantity

**Every upgrade must make an immediately noticeable difference.** Each rank for a unit, spell, passive or settlement must unlock a new mechanic or change an existing value enough to transform play. Reject small increments such as +10% damage. Use doubling as a benchmark. Raise the price when needed to keep each purchase powerful. Compare the same encounter or settlement before and after a single purchase. The player should be able to tell what changed without reading the numbers. Repeat the comparison with every other upgrade unlocked. If a stronger ally or another purchase makes the effect redundant, change it or merge the two.

Protect the fun of drawing an army. Before adding a unit or mechanic, run `npm run --silent units` for a [comparison](../scripts/compare-units.ts) of the actual upgrade trees. Compare the nearest alternatives across **all** factions, since players can mix them. Keep balance values in the [catalog](../src/content/units.ts) and tactics in the [handbook descriptions](../src/content/unit-jobs.ts).

1. Name a battle where the player would change the shape, location or timing of a stroke. What would they lose if we cut this unit? If the same plan still works, improve or merge an existing unit first.
2. Pair every strength of a faction, unit or mechanic with a weakness the opponent can see and exploit. Name a battle where the strength wins and one where the opponent can punish it. Test both in mixed armies too. Show how the unit works with allies, terrain or defenses and when a cheaper troop is still preferable.
3. Check the [silhouette](visual-style.md#units-and-delivery) beside its closest rivals. Span a wide range of sizes, numbers and tactics, from a continuous stream of tiny bodies to a single towering commitment that changes how the army fights.
4. Leave deliberate gaps in each faction. A missing class can make the player solve a problem differently or recruit an ally. Check that the faction can still defeat defenders and demolish every building material before unlocking its colossus. Roster sizes can differ. A building should change target priority, the safe approach or the forces to bring.

Try existing mechanics together before adding a rule. Possible experiments include a concealed ambusher drawn behind an enemy formation and a specialist allowed inside an intact wall. Consider either only when a specific encounter benefits, defenders have a readable response and ordinary scouting or breaching still matters. Normal placement rules apply today.

## Balancing battles

Start with the decision a player makes when drawing a wave. Choose [troop stats](../src/content/units.ts), [building durability](../src/content/building-definitions.ts) and [weapon matchups](../src/content/matchups.ts) together. Count hits to kill, time exposed under fire and how many bodies can reach a target. Include healing, reinforcements, spell damage and repairs. A higher damage number means little if it still takes the same volley to stop a charge.

- **Keep hard counters.** A swarm can surround archers, draw fire and tear through wood. No amount of training, kingdom growth or favorable terrain lets claws break stone. Leave a reason to escort siege troops or spend a spell. Check that either faction can win without a colossus.
- **Separate armor from material.** [Penetration](../src/content/armor.ts) cancels armor point for point on troops and structures. Each remaining point adds one more multiple of base health against that weapon before rounding. Keep ordinary buildings easier to tear down than keeps, gates and walls. Knights and Crushers punish armored troops. Rams specialize in breaching.
- **Reward placement.** A Crusher can sweep a packed approach. A charging Knight can run through a file of light troops. Both leave flanks exposed. Give the player time to read the direction and spread out, split a stroke or attack from behind.
- **Keep native terrain subtle.** Humans favor Grassland and Demons favor Inferno. A mixed army can hold a border with each faction on its preferred side. Apply the same rule to both armies, regardless of ownership. Show the advantage in the [Bestiary](../src/bestiary.ts) and its live status on inspection.
- **Let power compound.** Growing a [kingdom](../src/kingdom-army.ts) raises troop limits, survivability and offensive power together. Revisit an early target after major purchases. A former challenge should fall almost immediately to the right army. Keep the world’s defenses independent of player strength.
- **Measure by encounter.** Run `node scripts/balance.ts` to compare [repeatable attacks](../scripts/balance.ts) on the same seed. Early farmsteads should fall in a short session of drawing and adjusting waves. Add `--siege` to follow a mixed army through a Metropolis. Let successive breaches, counterattacks and target choices sustain a long siege. Avoid stretching easy fights with extra HP. Compare frontal and split attacks, casualties and time to capture, then check [crowd performance](performance.md#crowd-stress-test).

## Every faction fields a horde

Give every faction a cheap swarm from its first brush. Only the starter is unlimited (Peasant or Imp). Even a faction known for powerful mages should fill the screen with long, continuous waves alongside its strongest units. Every recruit from the second onward has its own [worldwide limit](brush.md#summon-limits). Start low enough that placement matters and let players invest in larger groups of their favorites. Keep each [colossus](#colossi) unique at every rank.

**Prioritize the scale of battle and the character of each faction over perfect pathfinding for every soldier.** Use the CPU time saved by [sharing movement decisions](simulation.md#horde-movement) to field larger armies and make each faction's tactics visible in the way it moves. Soldiers acting on local information may take a detour, miss an open route or get stuck. Players can recall them and summon replacements elsewhere. Accept these mistakes as long as drawing and directing the horde stays responsive and fun.

Start a redesign by naming a tactic missing from the battlefield. Explore beyond the current roster and beyond fantasy while keeping one [visual style](visual-style.md#units-and-delivery).

## Upgrade tree

Use the *Path of Exile 2* passive skill tree as inspiration for exploring a dense, connected map at several zoom levels. Keep Swarmolish's own layout, art and progression rules.

### One circle with asymmetric branches

Put the wizard at the center. Space Move to Point, Recall and Recall All evenly around the first ring among the [shared passives](#wizard-passives). Connect these starting actions directly to the wizard with learned paths. Across the top, place **Destruction**, **Control** and **[Kingdom](#kingdom-magic)** from left to right. Continue clockwise through Humans, Technocrats, Insects, Undead, Mystics and Demons. Connect every sector directly to the wizard, including Coming soon factions. Keep basic choices close to the center and place colossi and legendary spells near the rim.

Within each branch, place more expensive [main nodes](../src/upgrade-coordinates.ts) farther from the wizard so distance hints at price. Keep direct connections close regardless of cost and group training around its owner.

Make each [faction](#faction-roadmap) recognizable by the shape of its paths even with colors and labels hidden.

| Faction | Branch shape |
|---|---|
| Humans | Orderly ranks of short, evenly spaced chains |
| Demons | Sharp forks with long, uneven spurs |
| Technocrats | Stepped lines with clipped corners like circuit traces |
| Insects | Tight clusters of short chains like honeycomb cells |
| Undead | Curved spines with smaller branches sweeping off like ribs |
| Mystics | Broad, nested arcs that curl back around smaller chains |

Let Destruction and Control paths sweep around their diamonds in open arcs. Shape Kingdom like a golden crown with square corners. Every segment runs parallel or perpendicular to the line from the wizard to Raise Settlement. Vary branch length and density to fit the choices each faction offers. Leave empty space where it helps the eye follow a path. Every line represents a prerequisite. Keep nodes apart and lines clear of unrelated nodes and other paths. Paths may meet only at a shared node.

### Purchase and navigation

- **One purchase per node.** Unlock a recruit at its first [world limit](../src/content/units.ts). Give mass troops long chains of increasingly expensive jumps from a squad to several fronts. Keep siege equipment scarce, starters unlimited and each colossus unique. Pair large armies with [adjustable brush widths](brush.md#controls).
- **Separate training paths.** Keep combat training independent of limits. Prefer one decisive change per stat. Combine related effects when one purchase changes a tactic, such as a longer cleave healing the entire path for longer. Keep each weakness exploitable. See [training tracks](../src/content/training-ids.ts) and [prices](../src/upgrade-trees/definition.ts).
- **Keep the whole network visible.** Center the whole tree when opening Upgrades, including during the Fireball lesson. Opening a pinned goal from the field jumps directly to its node. At overview scale draw every node in view as a simple dot with its connections and purchase state. Label sectors along the rim and let players tap a name to zoom to that branch. Reveal icons, then labels and values as the player zooms in. Keep positions fixed and distant dots cheap to draw.
- **Inspect in place.** Selecting a node highlights its prerequisite path and opens a brief callout anchored to it. Show the effect, price, total cost of the remaining path, missing steps and an **i** button at the upper right for details. Keep the target visible near screen edges. Selecting another node moves the callout. Tapping empty space or pressing Escape dismisses it without spending points.
- **Track one upgrade alongside the starred quest.** Pin an unlearned node with its star or press P while it has focus. Compare the balance with the cost of all unowned steps on the field. Notify the player when the path becomes affordable. Buying the goal clears the pin.
- **Preview future skills.** Show the name, planned effect and connections of each **Coming soon** node. Players can inspect these nodes but cannot buy them. No playable skill requires a preview.

## Faction roadmap

Humans and Demons are [playable](../src/content/races.ts). Add the remaining factions in the order below. Players can still mix factions freely. The tactics are design goals and the mechanics are examples to test.

| Order | Faction | Where it excels and what the player draws | How opponents can exploit it |
|---|---|---|---|
| 1 | Humans | Hold a front under fire. Draw a shield line with archers and siege crews in its cover using [ordinary horde movement](simulation.md#horde-movement). | Attack from two directions. Shields facing one threat leave the crews exposed to the other. |
| 2 | Demons | Turn a brief opening into a rout. Disrupt a flank, then send hunters after exposed or wounded troops. | Stagger reinforcements. A fresh second line buys time for marks to fade and cuts off the hunters. |
| 3 | Technocrats | Concentrate power across distance. Draw a chain of relay drones to feed shields or heavy weapons at a distant breach. | Break a visible link. Troops beyond the cut lose the power boost until the chain reconnects. |
| 4 | Insects | Grow several fronts at once. Seed small broods on quiet flanks, then reinforce the ones that survive to hatch. | Sweep the broods before they mature. An immediate fight denies them time to multiply. |
| 5 | Undead | Win prolonged fights over the same ground. Draw a second wave of skeletons from fallen enemies, each body usable once. | Pull the fight away from the dead. A fresh front or an undefended wall offers no bodies to raise. |
| 6 | Mystics | Control when enemies reach a fight. Draw a short-lived time field across one approach to split a wave and fight it in parts. | Spread out, bait the field with a small wave and attack elsewhere while the casters recover. |

Give each future faction a named, inactive tree with muted square and circular nodes. Show question marks as the player zooms in. These branches follow the same spacing and connection rules and grant no purchases or troops.

## Human roster

Only the Celestial Judge flies. Archers defend the sky from the ground. Humans must breach walls or lob shots over them.

| Unit | When to draw it | Weakness |
|---|---|---|
| Peasant | Flood gaps with an unlimited swarm and surround wooden buildings to tear them down. | Soldiers cut them down quickly. They cannot damage stone. |
| Shieldbearer | Draw a front rank to intercept arrows aimed at allies behind it. | Slow, low damage and vulnerable from behind. |
| Archer | Shoot light troops and fliers from behind the shields. Upgrade range and learn Fire Arrows to burn wood. | Armor resists arrows. Enemies inside minimum range force a retreat. |
| Lantern Medic | Keep wounded troops fighting through a long siege. | Fragile, unarmed and dependent on cover. |
| Knight | Leave a run-up for a mounted charge through armored troops on a flank. | Crowds and tight gates deny the charge. |
| Battering Ram | Break a gate or stone wall under arrow fire to let the horde in. | Slow, exposed on the sides and helpless against infantry. |
| Catapult | Bombard buildings over an intact wall while the army protects the crew. | Long reload, slow shots and a blind spot at close range. |
| Celestial Judge | Shield a decisive push, strike a line and heal survivors on [sacred ground](#colossi). The Judge can also target fliers. | Landing exposes the Judge to archers. |

Test a narrow gate held by armored troops where Knights cannot charge. A shield line must still leave the flanks exposed.

### Human training

Train a stronger front and concentrate fire behind it. Wider shields intercept shots aimed at adjacent allies. Archers can fire in pairs, Medics can reach a second ally and Catapults can reach farther while scattering stone. Leave space for Knights to gallop and for Rams to reach the wall. See [all effects](../src/locale/en/upgrades.ts).

Keep the [Judge](#humans--celestial-judge) exposed after landing. The blind lasts less than the recovery and leaves distant archers free to shoot. Recall and replacement never trigger death effects.

## Demon roster

Demons can fly over defenses early and sacrifice troops to open a breach. They lack shield lines, dedicated healers and long-range artillery. A stalled attack gives defenders time to regroup.

| Unit | When to draw it | Weakness |
|---|---|---|
| Imp | Flood gaps with an unlimited swarm, surround enemies and tear down wooden buildings. Unlock backstabs through training. | Fragile and weak against armor. |
| Spinecaster | Fire a fan of spines into packed troops or intercept fliers. | Shorter reach than Human archers and poor armor penetration. |
| Hellhound | Release the pack after the first wave wounds defenders. | Struggles against fresh armored troops. |
| Crusher | Crack armor and briefly expose a target to the next wave of Imps. | Slow enough for ranged troops to keep their distance. |
| Harpy | Fly over walls and dive onto exposed archers, healers and artillery. | Vulnerable to arrows, lands to attack and cannot break stone. |
| Demolition Demon | Distract defenders, then send a wave to detonate against walls, gates or buildings, including armored ones. | Each dies on impact. Killing it early greatly reduces the blast. Recall never triggers it. |
| Gorge Maw | Swallow small enemies massed at a choke point. | Large enemies are immune to swallowing. A full Maw is vulnerable while digesting. |
| Lord of the Inferno | [Break a crowded front](#colossi) with fire and feed on nearby enemy deaths. | Grounded, slow to turn and unable to redirect its breath mid-attack. |

**Gorge Maw** stays a regular recruit below the colossus tier. Each small enemy swallowed dies immediately. The belly visibly swells with each meal. At capacity the Maw stops swallowing until digestion ends. Opponents can send cheap troops first, then commit heavy hitters when the belly is full.

Keep the Spinecaster available early for air defense. Test that enough Demolition Demons can reach a defended stone wall to breach it without the colossus.

### Demon training

Time the first rush of Imps to exploit a Crusher’s sweep. Hellhounds can leap past allies to reach wounded prey. Harpies can take flight after a kill. Let the player invest in larger waves of fragile attackers or a few specialists. See [all effects](../src/locale/en/upgrades.ts).

Escort Demolition Demons so each blast counts. Each death puts one [summon slot on cooldown](brush.md#summon-limits). Keep a vulnerable digestion interval for a full Maw. Limit how often the [Lord](#demons--lord-of-the-inferno) opens gates and prevent the resulting wave from sustaining an endless cycle.

Use one poison timer per target and a prepared flight animation with a simple drop trajectory for abductions. Process Blood Harvest on death events and bound the number of visible souls independently of the casualty count.

## Colossi

Allow the wizard [one of each kind worldwide](brush.md#summon-limits), including both in a mixed army. Each Metropolis has one defending colossus of its own faction, or two in a giant city. Producers cannot replace them. Aim for a colossus that can level a small village alone yet fall to well-placed basic troops. Its strongest attack should reveal its weakness. Keep [that moment legible](rendering.md#large-units-and-effects) at both detail levels under the [crowd stress test](performance.md#crowd-stress-test).

Both colossi tower over rooftops and move straight across buildings, walls, water, rough ground and crowds. Keep the usual summon restrictions. Each guardian patrols its own ceremonial square between raids. Place the two squares in separate districts of a giant city. The first enemy guardian hunts the wizard whenever he or any summoned troop is inside its city's [map territory](../src/rendering/territory.ts). It can follow him beyond the border while a single summon remains inside. When both the wizard and all summons leave, it returns home. Re-entry starts a fresh hunt.

A soldier who wounds the guardian draws it into fighting nearby troops for up to 20 seconds. More hits never extend this time. When the time runs out or no eligible troops remain nearby, the guardian pursues the wizard for at least 20 seconds. Only a fresh wound from a soldier after that can distract it again.

During an alarm the second guardian fights the largest concentration of attacking troops in the city. It returns to patrol when the attackers are gone. Surviving guardians keep their roles.

### Humans — Celestial Judge

A hovering seraph with six white wings, a face hidden by gold armor, rotating halos and a towering sword of light. Draw an escort around the Judge to hold ground.

- **Divine Presence** shields nearby allies while the wings are open. With **Heaven's Judgment**, the Judge descends and cleaves troops and structures in a straight line. **Sacred Ground** briefly heals allies in the wake of the blade.
- The long windup gives enemies time to scatter. On landing the wings fold and the shield drops through recovery. Archers outside the strike line can concentrate fire on the grounded Judge. Send infantry to tie them up before the descent.

### Demons — Lord of the Inferno

A ground giant with a crown of horns, black volcanic plates split by glowing fissures, heavy claws and a dragging tail. Draw waves into a crowded breach to keep the giant fighting.

- **Hellfire** breathes sustained flame in a fixed cone and ignites flammable buildings. **Earthquake** knocks back nearby ground troops and cracks walls. **Blood Harvest** restores health from nearby enemy deaths, with a cap on healing over time.
- Each footfall damages enemy buildings and small ground troops underfoot. Allies are safe. The Lord strides forward as the flames subside.
- The giant turns slowly and commits to one direction throughout its breath. Bait the flames with a small group, spread out and fire from the flanks or air. Isolating it from casualties cuts off healing.

## Buffs and debuffs

- Give each faction a way to earn an advantage through play. Pick effects for individual troops and introduce them gradually. Keep the first swarm easy to understand.
- Prefer effects that change a decision. A shield that intercepts arrows gives the player a reason to draw allies behind it. Extra armor alone leaves the stroke unchanged.
- Show the trigger, affected area or troops, and end of the effect in the crowd. Give the opponent a visible way to prevent, interrupt or escape it. A relay chain should visibly go dark beyond a broken link.
- Let compatible effects work across factions. A Human shield can cover a drone. Check that flanking still works when the two fight together.
- Cap the strength and duration of stacking effects. Define what another hit refreshes. Prevent self-sustaining loops. Recall and replacement never earn death rewards, and raised troops cannot supply an endless chain of resurrections.
- Keep effects cheap at [horde scale](simulation.md#horde-movement). Use combat events for hits and deaths, nearby cells for auras and periodic checks for persistent conditions. Avoid scanning every troop for each effect on every tick.

## Active spells

The wizard shares one spellbook across factions. The [spell paths](../src/upgrade-trees/army.ts) open directly from the wizard. Make their effects visible in a crowded battle. Give each cast a distinct purpose, a recognizable shape and a visible consequence. Keep cheap, precise casts worth using after the player can destroy a city.

Offer every active skill through [Army & Skills and hotbar shortcuts](brush.md#controls). Local spells target a point or stroke, world spells target a region or large area, and global skills like Recall All and Divine Conquest need no map target. Allow every spell at any zoom. Passive abilities apply automatically.

Let players aim combat spells anywhere within the [wizard’s reach](brush.md#wizard), including trees, water, empty fields and either side of a border. Even with no enemies or buildings nearby, Arrow Storm rains arrows on the chosen spot. A miss still plays the effect, spends a charge and follows the usual cooldown. Each spell determines what it can affect within its footprint.

Ice Wall pushes ground troops on both sides out of its [drawn path](brush.md#controls). The boulders block movement and intercept enemy shots until they melt or break. Tornado follows the path at its usual speed and spins at the endpoint for the rest of the cast.

Surround each spell diamond with its own training. Keep Fireball available for one point after the first capture. Its independent upgrades change damage, blast radius, burning ground and splitting. Compare an individual upgrade alone and with Magic Reserve and Spell Echo.

Use three tiers. Spend most of the variety on frequent casts and local battles. These are playtest estimates for the total [upgrade path](#endless-progression-between-sessions) and the cooldown of each spell.

- **Common** affects a squad or building. Try 1–3 points and 5–15 seconds.
- **Epic** can decide a battle across a district. Try 5–15 points and 30–90 seconds.
- **Legendary** can erase a city or reshape a region. Try 50–150 points and 5–15 minutes.

See the [spell catalog](../src/content/spells.ts) for targeting, cooldowns and upgrade effects. Arrow Storm reaches scattered fliers that a ground blast misses.

[Spell training](../src/content/training-ids.ts) can change where the player aims or how long they can exploit an opening. A second Shock Wave catches reinforcements, a reinforced Ice Wall holds off more arrows and Resurrection can bring back an entire fallen formation. Keep individual casters, volleys and death rewards bounded in mixed armies.

### Lasting consequences

- Armageddon leaves gaps between individual meteor strikes. Use the same footprints for aiming, land damage and casualties. An enemy or friendly settlement falls when a strike touches a building foundation, tower or defensive wall, including a cliff that closes the perimeter. The empty opening clearing uses its center. Count overlapping hits once per soldier and settlement, including a three-target salvo.
- Black Hole pulls in troops and projectiles. Its outer ring spares buildings. Cataclysm sweeps outward from the center. Apply each cast once to sleeping and unvisited districts. Preview the Moonfall shoreline and affected settlement count before confirmation.

- Show the footprint of legendary spells within [casting range](brush.md#wizard) and require confirmation. Friendly troops can die. The wizard survives his own magic. Preview the [capture reward](#capture-rewards) for enemy sites in the destruction footprint. Resolve additional victories from killing the last defenders at impact.
- Keep permanent changes compact. Store the [impact footprints](../src/generation/scars.ts) with the seed. Rebuild only affected areas. Check warm and cold loads after repeated casts as well as a fresh world. The animation and resulting terrain can gain detail later without changing the saved geometry.
- Make the aftermath playable. A new shoreline cuts roads and changes where armies can cross or deploy. Keep surviving settlements reachable. Save permanent changes with the [seeded world](procedural-generation.md#zoom-across-scales) so the overview, close terrain, settlement state and movement agree after travel and reload.
- Test Moonfall by revisiting the shore after a reload and zooming out to see the same lake across all three sites. Keep [large effects](rendering.md#large-units-and-effects) readable with decoration off. Bound debris and particle counts independently of the destruction area and avoid simulating every fragment or drop of water.

## Passive upgrades

Put each passive beside what it changes on the [upgrade tree](#upgrade-tree). A large circle near the wizard should open a new way to draw, fight or cast with any faction. Group smaller upgrades around the wizard, a recruit or a [spell](#active-spells). Passives work automatically and take no hotbar slot.

### Visible unit upgrades

Show meaningful upgrades through equipment or attacks where the change reads in a crowd. Aim for two or three visual states per unit across all ranks. A larger shield can signal wider cover. Flaming projectiles can show ignition without another set of Archer poses. Keep the unit recognizable at both detail levels. A stat rank can reuse the same art.

Buying an upgrade or restoring it from a save must require **zero additional asset downloads** for the same roster and zoom. Select a prepared frame from an already loaded [sprite sheet](../src/rendering/unit-sheet.ts). Keep variants within the existing [opening](startup.md#size-budget) and full faction download sizes. Skip a cosmetic change if it requires runtime sprite generation or extra draw calls per soldier.

Compare the same army before and after upgrades with a cold cache and during a live purchase. Check transferred bytes, texture memory and [crowd performance](performance.md#crowd-stress-test). Preserve batched drawing even for the unlimited starter swarm.

### Wizard passives

| Passive | Effect and limits |
|---|---|
| Wide Brush | Unlock wider formations and switch back to a narrow stroke for precision. Respect placement, unit limits and cooldowns. |
| Magical Presence I and II | Each step doubles the [wizard's radius](brush.md#wizard) for spells, summoning and sustaining troops. Intact enemy walls still restrict placement. |
| Vitality | Raise the wizard's maximum health. |
| Regeneration | Speed up the wizard's recovery outside combat. |
| Sappers | Keep the wider breach when a wall breaks. The neighboring sections on the same straight run collapse too. |
| Magic Reserve | Store multiple charges of common spells for a burst of casts. |
| Soul Harvest | A wave of kills restores one missing charge of the most recently cast eligible common spell. |
| Blood Sacrifice | A wave of combat losses restores half the wizard’s maximum health. |
| Spell Echo | A common spell can repeat once at reduced power. An echo cannot trigger another echo. |
| Phoenix | Save the wizard from a fatal hit before [defeat](#wizard-and-defeat) and destroy nearby enemies in a ring of fire. One rescue per campaign, remembered across reloads. |

Use the [death reward rules](#buffs-and-debuffs) for both Soul Harvest and Blood Sacrifice. Count combat deaths once, exclude recalled, replaced and resurrected troops, and show when a reward triggers. Aggregate deaths across districts and give each reward its own cooldown. [Reward rules](../src/simulation/wizard-passives.ts)

See [training tracks](../src/content/training-ids.ts) for individual unit and spell upgrades. A trained trait belongs to its owner even in a mixed army.

## Race references

*Heroes of Might and Magic III* and *Heroes of Might and Magic V* inspire how a race feels like a coherent army. Give each race a recognizable town silhouette, a homeland and a short ladder of increasingly dangerous creatures. Keep Swarmolish’s brush combat and original pixel art.

Each faction has one roster for both armies. [Starting guards](../src/generation/level.ts) and [reinforcements](../src/generation/recruits.ts) use the same [unit definitions](../src/content/units.ts) as the player. Defenders get patrols, home posts and [wartime recruitment](#war-and-peace). Hover over a producer to see its recruit, status and deployed count. Inspect it in the handbook for the full training time. [Faction names](../src/content/races.ts)

## Settlement defenses

Make the target priority readable from the skyline. Give each building one primary job and a distinct silhouette at battle zoom. Concentrate firepower in towers, fortified walls and strongholds. A player who takes out the towers should be able to exploit the gap. Keep cities dense and satisfying to demolish.

Use **wood and stone** for new buildings and fortifications. Wood burns and falls to basic troops. Stone resists fire and ordinary weapons. Use siege attacks or destructive magic against it. Give important stone structures more health. Keep gates, staffed battlements, multiple rings, moats and bridges as separate obstacles with distinct approaches.

### Military buildings

Use the buildings below for ordinary settlements. A small village can have just homes and a few posted defenders.

Giant cities train all seven non-colossal troops of their faction during an alarm. Supplement the regular buildings with [specialized producers](../src/content/building-definitions.ts) using existing building art. Humans add Peasants, Shieldbearers, Medics, Rams and Catapults. Demons add dedicated Imp and Spinecaster production. The two colossi remain unique defenders.

| Humans | Role and weakness |
|---|---|
| Castle | Anchor the defense with heavy volleys. A large, fixed target for protected siege crews. |
| Watchtower | Shoot ground troops and fliers at long range. A limited volley can be overwhelmed. |
| Bombard Tower | Shell dense ground formations right up to the base. Spread out or fly over the blast. |
| Barracks | Train Shieldbearers and Archers. Break through their line to cut off reinforcements. |
| Stables | Launch Knight counterattacks. Block the run-up in narrow streets. |
| Hospital | Heal nearby defenders. Concentrated damage can kill them before healing arrives. |
| Workshop | Repair nearby structures within a finite budget. Focus fire on one target to outpace repairs. |

| Demons | Role and weakness |
|---|---|
| Hell Portal | Feed waves of Imps into battle during an alarm. Siege crews can bring down the source. |
| Evil Eye | Focus a beam on one enemy. Damage builds while it holds the target and resets when it switches. Swarm it. |
| Magma Cannon | Leave temporary lava under ground troops. Fliers can cross safely. |
| Brood Pit | Train Spinecasters and Crushers. Needs other defenses to cover its exit. |
| Hellhound Den | Release Hellhounds to hunt wounded troops. Protect the wounded behind a solid front. |
| Harpy Roost | Send Harpies over the front to dive on exposed crews. Cover the rear with archers. |
| Infernal Forge | Train Demolition Demons. Its destruction can blow up neighboring defenses. |
| Maw Pen | Release a Gorge Maw after a long training time. Strike before it emerges. |

A defending Demolition Demon needs a target even when the attackers bring no buildings. Test it against protected siege equipment and an unsupported swarm.

Keep the eight [civilian designs per faction](../src/content/building-definitions.ts) and reuse huts, houses, mills, manors, abbeys and their Demon equivalents as civilian landmarks. They lack combat tricks, garrisons and recruits. They remain destructible and count toward [capture](#war-and-peace).

### Stronger fortified settlements

Concentrate volleys in [castles and watchtowers](../src/content/building-definitions.ts). [Bombard towers](../src/content/bombard.ts) can fire at their own base. Keep the impact point fixed throughout the flight. Preserve the Catapult’s separate close-range weakness.

- Compare a dense frontal rush, a split assault and escorted siege on the same map. Test both factions without a colossus or legendary magic. Keep the opening village approachable. A fortified city should reward killing the right tower first, and a breach should still be possible under fire.

### Chain reactions

- **Fire** spreads between nearby wooden roofs in visible steps. A single Fireball can ignite a district. Stone buildings and wide streets break the chain so the player can predict where it will stop.
- **Explosions** from a destroyed Infernal Forge or the powder store in a Human Bombard Tower can damage nearby buildings, ignite wood and set off the next explosive site. Mark volatile stores clearly on existing structures. Each can detonate only once. Leave gaps so one hit cannot routinely erase a fortress.
- **Collapsing towers** can crush troops on either side. Show where the tower will fall before impact.

Use nearby targets and staggered events for [large battles](performance.md#crowd-stress-test). Limit decorative debris and smoke independently of damage. Preserve active fires and pending impacts across reloads without repeating hits or advancing offline.

## Creatures

Ranged troops back away inside minimum range. A bow unit can slip through up to three ranks to an open firing position. Bows give way to advancing infantry. Both soldiers pause their attacks while swapping places. Follow the [handbook tactics](../src/content/unit-jobs.ts) when balancing individual abilities.

### Adding a unit

Give each unit, building, biome and ground type an unused opaque numeric ID within its catalog. Treat it like a UUID. Assign it once, keep it through renames and reordering, and reserve it after retirement.

Keep numeric purchase IDs unique across factions. Give each training step a stable key including its owner, track and rank. Check the [save codec](../src/campaign-codec.ts) before assigning new keys.

Add a unit to its faction’s [catalog](../src/content/units.ts) with a free faction-local runtime slot, an art recipe, ordered powers and [summon rules](brush.md#summon-limits). For a player recruit, set its prerequisite and unlock rank in the catalog and connect it to the [faction tree](../src/upgrade-trees/index.ts).

Select starting defenders by tier in the faction’s `guards` list. Set each [producer’s recruit schedule](../src/content/building-definitions.ts) by unit content ID and defense tier. A unit’s `post` pairs equivalent recruit roles across factions so a [producer exit and post](../src/generation/recruits.ts) leave room for both body sizes.

When retiring a unit, reserve its ID, update recruitment and prerequisites, remove unused art and arrange [save compatibility](procedural-generation.md#checkpoint-recovery).

## Sessions

[Campaign](../src/game-mode.ts) is the only mode in the UI. Skipping lessons leaves the Peasant raid and [western village](procedural-generation.md#campaign-settlements) in place. Free Play is available only in code and starts in a peaceful, owned clearing.

Draw on the same map across neighboring settlements. Units choose targets, move and fight automatically. Troops can attack across settlement boundaries. Only a breach or a temporary Portal permits [drawing](brush.md) behind a closed enemy perimeter.

Claiming the last enemy settlement wins the campaign. Count the whole map, including islands, ruins and rebuilt towns. Ordinary captures and legendary spells use the same rule. Pause for the [victory screen](../src/campaign-victory.ts) and campaign totals. Continue playing keeps the kingdom. New game requires reset confirmation. Restoring a completed map never awards another victory.

## War and peace

- Ownership determines allies and enemies across all factions. Both sides share residents, patrols, alarms, recruitment and repairs. Friendly guards inherit the wizard’s training for their unit type. Garrisons skirmish with nearby opposing guards and return to their posts even when the wizard, summoned troops and camera are elsewhere. They never join the brush army or use its summon limits.
- Each settlement starts at peace. Patrols walk the streets and gates stand open. An attacker entering local defense range or engaging in combat raises the [alarm](../src/simulation/defenses.ts). A distant pursuit alone leaves the settlement at peace. Gates close as their thresholds clear.
- An alarm calls the [garrison](../src/simulation/guards.ts), including new recruits, to fight attackers anywhere in the settlement, including the outskirts. Guards can pass through their own closed gates in both directions. They return when they lose their targets. The wider response range does not trigger the alarm. Enemy [guardians](#colossi) respond to their own territory independently of the alarm.
- Each surviving producer trains continuously during war with no population cap. Each deployment starts the next cooldown immediately. A ready recruit waits for room to step out. Destroying the site stops training. Deployed troops fight on.
- After **120 seconds of active simulation** without local threats or combat, peace returns. Lingering fire damage delays it. Intact gates open, training resets and recruits stand down without kill credit. Surviving guards still away from their posts or patrols return immediately with their current HP. If the destination and nearby ground are occupied, they keep walking. Independent guardian hunts continue. Every two seconds, surviving buildings, walls and doors regain 1% of maximum HP rounded up. Ruins and breaches persist for the rest of the encounter.
- Claim the enemy settlement as soon as every building is down and no deployed defenders remain. Recheck on dismissal if recruits were the last defenders. Civilians, walls, gates and recruits still in training never block victory. Destroying the keep collapses its own defenses. Capture collapses the remaining perimeter.

## Battle guidance

- On a phone’s first visit, recommend a larger screen and let the player continue with **OK**. Skip the notice on tablets, computers, return visits and campaign resets.
- **Settings → Advanced → Onboardings** lists the [ordered lessons](../src/onboarding.ts). Each hint slides up and fades in with an empty checkbox and a looping demonstration. Save completion immediately. Animate the checkmark when the hint is visible, then slide the hint down as it fades out. Pause briefly and reveal the next hint before enabling its controls. With reduced motion, use only fades and show static demonstrations and checkmarks. Finishing a lesson or switching it off skips it on subsequent loads. Full reset turns all lessons on.
- Start the [clearing](../src/world.ts) just inside [close zoom](rendering.md#close-zoom) when the arena fits between the controls. Keep the existing fit on smaller screens and any closer view on larger ones.
- Keep the camera within the opening view through the first Fireball cast. Allow zooming in and local panning. Home and full zoom-out restore the opening view. Allow travel if the player needs another capture to earn points.
- Start with the [wizard](brush.md#wizard) in the upper-left grove, visible to the player but screened from the clearing by trees. Keep the clearing centered. Loop the drawing demonstration until the player drags a [line](../src/lesson.ts) and fields at least 40 soldiers across one or more strokes.
- Point one curved arrow at the button highlighted by the current lesson. Start just right of center for targets on the left and just left of center for targets on the right. Follow the tool’s [hotbar slot](brush.md) when it moves. If the tool is off the bar, highlight and point to **Army & Skills**, then to the tool inside. Throughout the Home lesson, highlight Home and point to it from the left regardless of [map movement](procedural-generation.md#zoom-across-scales).
- Highlight Recall whenever it is unselected during its lesson. Count 20 actual brush removals across strokes. Keep drawing, recalling and simulation live. Keep Recall progress with the saved army.
- After the Recall transition, 50 Human Peasants run in from beyond the left edge, following the bends of the western trail in a loose crowd. Give the player time to see the raid before the army charges. Leave Recall selected and highlight the starter unit until the player selects a soldier. The usual 20 survivors need reinforcements. A player who drew extra soldiers earlier can win with that army.
- After capture, point to the glowing points shortcut, then Fireball, then Buy. Guide players back to the Upgrades tab if they switch away. Let players explore the entire tree and select other upgrades alongside Fireball. Keep Buy active. If Fireball is missing, explain the requirement and keep the selection and points intact. Limit this requirement and the restriction on attacking other settlements to the purchase lesson. Skip it when Fireball is already learned.
- After buying Fireball, highlight **×** and wait for the player to close the Journal. Guide the player to select Fireball, then cast it inside the wizard’s range. On the overview, point them to zoom in or open Army & Skills to find Fireball. Warn that allies take damage too. Any accepted shot counts, even a miss. Cancelling aim or reloading brings back the selection prompt until the player aims again.
- Unlock free panning for the movement lesson. Earlier pans do not count. Keep the opening scale as the widest view until the zoom lesson, then allow free movement and zoom together. The zoom bar follows the current scale in both directions. Reaching the full world overview through a zoom gesture or control completes zoom. The Home button or keyboard shortcut starts the return flight and completes **Return home**.
- For **Move your wizard**, frame the wizard and the western village. Mark a [reachable spot](../src/generation/wizard-route.ts) halfway between them horizontally and slightly above the village. Dragging or using [Move to Point](brush.md#wizard) inside the highlighted area sends him to its center. Complete the lesson on arrival inside the area.
- After the wizard arrives, guide the player to open the Journal, star the first quest and close the Journal. If they leave before starring, guide them back. Skip starring an already tracked or completed quest. Both closing lessons accept **×**, **J**, Escape or a backdrop click.
- The [Journal](../src/journal.ts) next to Settings pauses play and opens on **Quests** with a click or **J**. All four tabs are available from the start. Only while points remain, show a glowing up arrow and the balance to its left. Selecting the arrow opens **Upgrades** directly. Keep unconfirmed selections across tab changes and discard them on close.
- The [ten campaign chapters](../src/quests.ts) start with the [western village](procedural-generation.md#campaign-settlements). Each main quest opens the next chapter. Scale the additional conquests geometrically to the map size. Count all earlier captures beyond the clearing. The finale includes every site and shares the campaign victory rule.
- Keep optional quests available across chapters. Each awards one upgrade point once. Use original settlement types and factions even after rebuilding. Count enemies and buildings from battle statistics. Keep invasion quests hidden until enemy invasions exist.
- List the newest chapter first and keep completed quests. Save one starred quest per campaign. Leave the first quest for the player to star. When a new chapter opens, star its main quest unless the player is still tracking an unfinished quest. Show its progress on the field.
- Mark the suggested target until unstarred or completed. Skip stone targets until the player unlocks a [troop or spell that breaks stone](../src/stone-counters.ts). Leave the marker hidden when no suitable target remains. All captures still count.
- Select the tracked quest title to center the target at battle zoom or open the Journal for a combat counter. Its star appears on hover or stays visible on touchscreens. Select it to stop tracking. Indent tracked subtasks with progress checkboxes and keep instructions in the Journal.
- Keep the [Bestiary](../src/bestiary.ts) browsable without unlocks. Use short descriptions and share facts and illustrations with the field handbook.
- Show the bottom panel only during an active onboarding lesson. The cursor suggests free ground over enemies, protected enclosures and water.
- Show recruitment status at producer exits and healing and repairs on support buildings. Keep the wizard’s circle visible. Show defensive and support building ranges only when **Show ranges** is enabled in Debug.
- Open the paused handbook with the **i** button on the selected tool, a troop or active skill in **Army & Skills**. On desktop, right-click a tool, troop icon or learned spell. Inspect the world at any zoom, even while paused. Pick the wizard, soldiers, residents, buildings, defenses, settlements, scenery, terrain and active spells. Right-click while aiming cancels the cast. Defense cards show section HP, door state where applicable and whether the enclosure still blocks drawing. Troop cards show direct damage by armor and material before shields, overkill and situational effects. Inspecting a soldier shows their current HP and, for fliers, whether they are airborne. Defender damage uses the local troop’s stats. Spell cards show the active time or the cooldown remaining.
- Open **My Kingdom** in the Journal at any zoom. Show captured settlements and living troops across the whole map, including distant troops and open-ground summons. Expand all-time summons, losses, hits, enemies defeated and buildings destroyed by type. Restoring troops never counts as summoning them. Full reset clears the totals.

## Kingdom magic

Use one level scale for both sides. Rate enemy sites by their original buildings, garrisons, guards, recruitment posts and fortifications. The clearing and western village start at levels 1 and 2. Capture leaves owned ruins at level 0 until rebuilt. Show the current level and [local growth ceiling](procedural-generation.md#campaign-settlements) on owned sites.

The wizard draws the attacking army and shapes whole settlements through magic. Leave building placement to the generator. Unlock [Kingdom skills](../src/upgrade-trees/army.ts) in Upgrades. [My Kingdom](../src/town-dialog.ts) shows each settlement’s benefits and offers shortcuts that return to the map with the spell selected.

[Aim](../src/input/kingdom-aim.ts) Raise Settlement, Transfiguration, Capital, Alliance and Teleport on the map. Highlight the region under the pointer and anchor the preview or reason a cast is blocked below its settlement. Move the preview above when space is tight. Choose an unlocked faction when founding, converting or forming an alliance. Before spending points, show the cost, level change and benefits and require confirmation. Reveal the rebuilt settlement in a flash of light for Humans or flame for Demons at the player’s current zoom.

Show all [faction icons](../src/faction-icons.ts) when choosing a faction, including for Divine Conquest. Explain why unavailable factions are locked. Start with no selection. Selecting the same icon again clears it. Enable **Cast** only with an explicit choice, including **Off** for Divine Conquest.

- **Raise Settlement** spends upgrade points to found a level 1 settlement of any [unlocked faction](#endless-progression-between-sessions). Cast again to double its level up to the local ceiling. Great Architect quadruples it instead. Growth costs more as the settlement expands. Prosperity halves that cost, rounded up.
- **Reconstruction** starts a settlement at half the original enemy level, rounded down to at least 1 and capped locally. Activate **Divine Conquest** to choose a faction for free automatic founding on capture or turn it off. Show the current choice on the skill. Apply Reconstruction to free settlements too. Permanent craters and lakes stay empty.
- **Transfiguration** changes faction without losing levels or spending points. Instant Transfiguration removes its shared cooldown. **Alliance** shares the full [army bonuses](../src/kingdom.ts) with a second unlocked faction. Military Empire doubles the bonus to troop limits and Blessed Lands doubles the health bonus. Keep starter swarms unlimited and summoned colossi unique.
- **Capital** triples one settlement’s army bonuses and its contribution to kingdom development. Choose it independently of the starting clearing. Moving the capital transfers the bonuses. The capital can also save the [wizard](#wizard-and-defeat).
- Manage settlements within the wizard’s own radius until **Omnipresence** allows remote management. **Teleport** moves only the wizard between developed settlements. **Return Home** allows departure from anywhere. Apply [summoning and spell range](brush.md#wizard) independently of travel and management.

## Wizard and defeat

- Once [wizard movement](brush.md#wizard) unlocks, enemy defenders target the wizard like a light ground unit. He slowly regains health outside combat. Hide his [HP bar](rendering.md) at full health.
- On a lethal hit, use [Phoenix](#wizard-passives) first if available. Otherwise **Second Life** revives the wizard at the chosen capital and reduces it to owned ruins. This sacrifice earns no capture reward and never triggers Divine Conquest. Naming a capital again enables another rescue, with no campaign limit.
- If neither rescue applies, freeze the battle and save defeat immediately. [Focus on the falling wizard](../src/rendering/defeat.ts) as the world fades to black, then show **You lost** after two seconds. Reloads go straight to the message until **Start over** resets progress and begins the tutorial on a new map.

## Endless progression between sessions

- The wizard has no faction. A faction is unlocked when at least one of its troops is unlocked, regardless of hotbar assignments. Start with only the Imp unlocked and selected. Spend one point on the Peasant to open the Human branch. Mix troops from any faction in one battle. Debug swaps matching troop slots, limits and common stat tracks between rosters. Unique traits stay with their owners. Spells and shortcuts remain available. Roads suggest routes. With onboarding off, the wizard can lead the first attack at any settlement.
- On [capture](#war-and-peace), keep the camera in place and award [points](#capture-rewards) once per settlement. Waiting earns no points. Keep siege specialists in the upgrade tree.
- [Upgrades](#upgrade-tree) share one point balance. No purchase permanently closes another path. A player with enough points can own the entire tree. Calibrate total available rewards separately from prerequisites.
- Recall, Recall All and Move to Point are free wizard skills. Select upgrades to preview the result. **Buy** applies the selection. Closing the tree discards pending choices. Unspent points carry forward.
- Save the campaign when progress changes. [Resume saved fights](procedural-generation.md#checkpoint-recovery) with survivors, cooldowns, damage and ruins intact. Time away never advances combat or repairs. Confirm **Reset all progress** to start with a fresh seed and tutorial.
- The roster and tree overhaul resets earlier campaigns once. Preserve saves written under the new rules, including permanent landscape changes and Phoenix use.

### Capture rewards

- Reward difficult sieges enough to make returning with a stronger army worthwhile. Small wooden settlements should fund early recruits and a route to siege troops. A metropolis should pay for a major upgrade or a substantial part of a legendary recruit. When changing [rewards](../src/kingdom-army.ts) or [prices](../src/upgrade-trees/definition.ts), check the balance after five captures and the Fireball purchase. Compare large assaults with clearing nearby villages, both with and without a developed kingdom.
- Use the original enemy level and the interpolated assault curve for ordinary victories, including those assisted by regular spells. Show the next assault reward on map labels and at drawing scale. Captures caused by a legendary strike use the lower of the assault reward and the square-root limit, once per site even across overlapping impacts.
- Cap the kingdom bonus at half of each site's applicable base reward, rounded down. The opening clearing gives two points regardless of development. Add the [one-time fifth capture point](../src/progression.ts) after calculating the reward, including during a multi-site strike.

## Future modes

Defer invasions, loss and recapture of territory and autonomous enemy development. Preview generated outposts and settlement defenses in Kingdom alongside army transport, two-way portals and astral projection. Keep the Control spell Portal available for drawing inside intact enemy walls.

Procedurally generated bosses and ways to keep late-game play varied are open design questions.

Convoys that can be intercepted and permanent site-controlled terrain effects are future options for settlement defenses.
