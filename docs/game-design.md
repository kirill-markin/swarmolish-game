# Game design

## The joy of changing the world

Drawing a horde, watching a city fall and reshaping the world are reasons to play in their own right. A player may spend their most powerful spell just to see what happens, even when a conventional siege would win faster or earn more. Judge [world-changing magic](#planned-active-spells) by the pleasure of the impact and the memory it leaves. Hours later, a player should be able to zoom out, point to a lake and remember the three towns they buried there.

## Quality over quantity

Protect the fun of drawing an army. Before adding a unit or mechanic, run `npm run --silent units` for a [comparison](../scripts/compare-units.ts) of the actual upgrade trees. Compare the nearest alternatives across **all** factions, since players can mix them. Keep balance values in the [catalog](../src/content/units.ts) and tactics in the [handbook descriptions](../src/content/unit-jobs.ts).

1. Name a battle where the player would change the shape, location or timing of a stroke. What would they lose if we cut this unit? If the same plan still works, improve or merge an existing unit first.
2. Pair every strength of a faction, unit or mechanic with a weakness the opponent can see and exploit. Name a battle where the strength wins and one where the opponent can punish it. Test both in mixed armies too. Show how the unit works with allies, terrain or defenses and when a cheaper troop is still preferable.
3. Check the [silhouette](visual-style.md#units-and-delivery) beside its closest rivals. Span a wide range of sizes, numbers and tactics, from a continuous stream of tiny bodies to a single towering commitment that changes how the army fights.
4. Leave deliberate gaps in each faction. A missing class can make the player solve a problem differently or recruit an ally. Check that the faction can still defeat defenders and demolish every building material before unlocking its colossus. Roster sizes can differ. A building should change target priority, the safe approach or the forces to bring.

Try existing mechanics together before adding a rule. Possible experiments include a concealed ambusher drawn behind an enemy formation and a specialist allowed inside an intact wall. Consider either only when a specific encounter benefits, defenders have a readable response and ordinary scouting or breaching still matters. Normal placement rules apply today.

## Every faction fields a horde

Give every faction a cheap swarm from its first brush. In the planned rosters only the starter is unlimited (Peasant or Imp). Even a faction known for powerful mages should fill the screen with long, continuous waves alongside its strongest units. Every recruit from the second onward has its own [worldwide limit](brush.md#summon-limits). Start low enough that placement matters and let players invest in larger groups of their favorites. Keep each [colossus](#planned-colossi) unique at every rank.

Start a redesign by naming a tactic missing from the battlefield. Explore beyond the current roster and beyond fantasy while keeping one [visual style](visual-style.md#units-and-delivery).

## Planned upgrade tree

Use the *Path of Exile 2* passive skill tree as inspiration for exploring a dense, connected map at several zoom levels. Keep Swarmolish's own layout, art and progression rules.

### One circle with asymmetric branches

Put the wizard at the center, surrounded by [shared passives](#wizard-passives). Give the [shared spellbook](#planned-active-spells) the two sectors at the top, Destruction on the left and Support and Control on the right. Both start at the wizard and require no recruits. Continue clockwise from the upper right through Humans, Technocrats, Insects, Undead, Magical Creatures and Demons. Keep basic choices close to the center and place colossi and legendary spells near the rim.

Make each [faction](#faction-roadmap) recognizable by the shape of its paths even with colors and labels hidden.

| Faction | Branch shape |
|---|---|
| Humans | Orderly ranks of short, evenly spaced chains |
| Demons | Sharp forks with long, uneven spurs |
| Technocrats | Stepped lines with clipped corners like circuit traces |
| Insects | Tight clusters of short chains like honeycomb cells |
| Undead | Curved spines with smaller branches sweeping off like ribs |
| Magical Creatures | Broad, nested arcs that curl back around smaller chains |

Let spell paths sweep around their diamonds in open arcs. Vary branch length and density to fit the choices each faction offers. Leave empty space where it helps the eye follow a path. Every line represents a prerequisite. Keep nodes apart and lines clear of unrelated nodes and other paths. Paths may meet only at a shared node.

### Purchase and navigation

- **One purchase per node.** The unit square unlocks the recruit at the first limit in the [Human](#planned-human-training) or [Demon](#planned-demon-training) table. Give each further increase its own circle in a chain. Each step requires the preceding one. For the Archer, start at 20 and add 10, 15, 20 and 25 to reach 90. Try costs of **1, 2, 3 and 5 points** (11 beyond unlock). Unlimited starters and unique colossi have no limit chain.
- **Separate training paths.** Each unit has three to five [upgrades](#visible-unit-upgrades) independent of its cap. Give each stat its own chain of three to five small circles and each unique trait one larger node. Apply the same one-node-per-step rule to spells and passives. Preserve the unit's weakness at full training.
- **Keep the whole network visible.** At overview scale draw every node in view as a simple dot with its connections and purchase state. Label sectors along the rim and let players tap a name to zoom to that branch. Reveal icons, then labels and values as the player zooms in. Keep positions fixed and distant dots cheap to draw.
- **Inspect in place.** Selecting a node highlights its prerequisite path and opens a brief callout anchored to it. Show the effect, cost, missing steps and an **i** button at the upper right for details. Keep the target visible near screen edges. Selecting another node moves the callout. Tapping empty space or pressing Escape dismisses it without spending points.

## Faction roadmap

Humans and Demons are [playable](../src/content/races.ts). Add the remaining factions in the order below. Players can still mix factions freely. The tactics are design goals and the mechanics are examples to test.

| Order | Faction | Where it excels and what the player draws | How opponents can exploit it |
|---|---|---|---|
| 1 | Humans | Hold a front under fire. Draw a shield line with archers and siege crews in its cover using [ordinary horde movement](simulation.md#horde-movement). | Attack from two directions. Shields facing one threat leave the crews exposed to the other. |
| 2 | Demons | Turn a brief opening into a rout. Disrupt a flank, then send hunters after exposed or wounded troops. | Stagger reinforcements. A fresh second line buys time for marks to fade and cuts off the hunters. |
| 3 | Technocrats | Concentrate power across distance. Draw a chain of relay drones to feed shields or heavy weapons at a distant breach. | Break a visible link. Troops beyond the cut lose the power boost until the chain reconnects. |
| 4 | Insects | Grow several fronts at once. Seed small broods on quiet flanks, then reinforce the ones that survive to hatch. | Sweep the broods before they mature. An immediate fight denies them time to multiply. |
| 5 | Undead | Win prolonged fights over the same ground. Draw a second wave of skeletons from fallen enemies, each body usable once. | Pull the fight away from the dead. A fresh front or an undefended wall offers no bodies to raise. |
| 6 | Magical Creatures | Control when enemies reach a fight. Draw a short-lived time field across one approach to split a wave and fight it in parts. | Spread out, bait the field with a small wave and attack elsewhere while the casters recover. |

Move from the [live upgrade map](#endless-progression-between-sessions) to the [eight-sector layout](#one-circle-with-asymmetric-branches) before adding the Undead. The four future factions have a place on the map, but their rosters and upgrade counts are still open.

## Planned Human roster

Reduce the [current Human tree](../src/upgrade-trees/humans.ts) from fifteen recruits to eight including the colossus. Only the Celestial Judge flies. Archers defend the sky from the ground. Humans must breach walls or lob shots over them, so leave out the Kite Skirmisher, Archangel and proposed griffin rider.

| Unit | When to draw it | Weakness |
|---|---|---|
| Peasant | Flood gaps with an unlimited swarm and surround wooden buildings to tear them down. | Soldiers cut them down quickly. They cannot damage stone. |
| Shieldbearer | Draw a front rank to intercept arrows aimed at allies behind it. | Slow, low damage and vulnerable from behind. |
| Archer | Shoot light troops and fliers from behind the shields. Upgrade range and learn Fire Arrows to burn wood. | Armor resists arrows. Enemies inside minimum range force a retreat. |
| Lantern Medic | Keep wounded troops fighting through a long siege. | Fragile, unarmed and dependent on cover. |
| Knight | Leave a run-up for a mounted charge through armored troops on a flank. | Crowds and tight gates deny the charge. |
| Battering Ram | Break a gate or stone wall under arrow fire to let the horde in. | Slow, exposed on the sides and helpless against infantry. |
| Catapult | Bombard buildings over an intact wall while the army protects the crew. | Long reload, slow shots and a blind spot at close range. |
| Celestial Judge | Shield a decisive push, strike a line and heal survivors on [sacred ground](#planned-colossi). The Judge can also target fliers. | Landing exposes the Judge to archers. |

Merge Infantry, Bridge Warden and Pavise Captain into the Shieldbearer. Fold Yew Longbow into Archer training and Reed Lancer into Knight. Combine Wedgewright and Bridge Bell in the Ram. Retire the Squire and Tower Arbalist.

Test a narrow gate held by armored troops where Knights cannot charge. Until the [two-material redesign](#planned-settlement-defenses) ships, the Ram and Catapult must also handle armored structures.

### Planned Human training

| Unit | Limit by rank | Stat upgrades | One-time traits |
|---|---|---|---|
| Peasant | Unlimited | Axe damage against wood, health | Torches ignite wooden buildings. |
| Shieldbearer | 50 → 75 → 110 → 150 → 200 | Shield durability, health, width of cover | Survive one lethal hit. |
| Archer | 20 → 30 → 45 → 65 → 90 | Range, firing rate | Fire Arrows ignite wood. Sky Hunter adds damage against fliers. |
| Lantern Medic | 5 → 8 → 12 → 16 → 20 | Healing amount, reach | Heal a second ally. Release a healing pulse on death. |
| Knight | 3 → 5 → 8 → 12 → 16 | Riding speed, health, charge damage | Knock light troops aside on a charge. Pierce several enemies in line with a running lance strike. |
| Battering Ram | 2 → 3 → 4 → 6 → 8 | Damage to gates and walls, health | A roof reduces arrow damage. A hit briefly silences the struck tower or castle. |
| Catapult | 1 → 2 → 3 → 4 → 5 | Structural damage, range, reload speed | Stone fragments damage adjacent buildings. Burning shots ignite nearby wood. |
| Celestial Judge | 1 | — | Wings of light extend cover. The sword cleaves farther. Sacred Ground lasts longer. Landing briefly blinds nearby enemies. Death calls down a pillar of light on enemies. |

Keep the [Judge](#humans--celestial-judge) exposed after landing. The blind lasts less than the recovery and leaves distant archers free to shoot. Recall and replacement never trigger death effects.

## Planned Demon roster

Reduce the [current Demon tree](../src/upgrade-trees/demons.ts) from fifteen recruits to eight including the colossus. Demons can fly over defenses early and sacrifice troops to open a breach. They lack shield lines, dedicated healers and long-range artillery. A stalled attack gives defenders time to regroup.

| Unit | When to draw it | Weakness |
|---|---|---|
| Imp | Flood gaps with an unlimited swarm, surround enemies and tear down wooden buildings. Unlock backstabs through training. | Fragile and weak against armor. |
| Spinecaster | Fire a fan of spines into packed troops or intercept fliers. | Shorter reach than Human archers and poor armor penetration. |
| Hellhound | Release the pack after the first wave wounds defenders. | Struggles against fresh armored troops. |
| Crusher | Crack armor and briefly expose a target to the next wave of Imps. | Slow enough for ranged troops to keep their distance. |
| Harpy | Fly over walls and dive onto exposed archers, healers and artillery. | Vulnerable to arrows, lands to attack and cannot break stone. |
| Demolition Demon | Distract defenders, then send a wave to detonate against walls, gates or buildings, including armored ones. | Each dies on impact. Killing it early greatly reduces the blast. Recall never triggers it. |
| Gorge Maw | Swallow small enemies massed at a choke point. | Large enemies are immune to swallowing. A full Maw is vulnerable while digesting. |
| Lord of the Inferno | [Break a crowded front](#planned-colossi) with fire and feed on nearby enemy deaths. | Grounded, slow to turn and unable to redirect its breath mid-attack. |

**Gorge Maw** stays a regular recruit below the colossus tier. Replace its slowing bite with devouring. Each small enemy swallowed dies immediately. The belly visibly swells with each meal. At capacity the Maw stops swallowing until digestion ends. Opponents can send cheap troops first, then commit heavy hitters when the belly is full.

Fold Cinderblade into Imp training. Combine Clinker Mauler, Kiln Breaker and Pit Sovereign into the Crusher. Rework Flint Jackal as the Hellhound, Hookwing as the Harpy and Slag Auger as the Demolition Demon. Retire Ashbow, Ember Stitcher, Crucible Spitter, Horn Squire and Hellguard.

Keep the Spinecaster available early for air defense. Test that enough Demolition Demons can reach a defended stone wall to breach it without the colossus.

### Planned Demon training

| Unit | Limit by rank | Stat upgrades | One-time traits |
|---|---|---|---|
| Imp | Unlimited | Claw damage, speed | Backstabs deal double damage to troops. |
| Spinecaster | 30 → 45 → 70 → 100 → 150 | Spine damage, firing rate | Add spines to each fan. Poison living targets over time. |
| Hellhound | 15 → 25 → 40 → 60 → 90 | Running speed, bite damage | Sprint after wounded prey. Deal triple damage below 25% target health. |
| Crusher | 8 → 12 → 18 → 25 → 35 | Health, damage against armor, exposure duration | Interrupt an enemy's windup. A heavy swing also hits adjacent enemies. |
| Harpy | 5 → 8 → 12 → 18 → 25 | Flight speed, claw damage | Strengthen the first hit after landing. Lift and drop a light ground troop. |
| Demolition Demon | 5 → 8 → 12 → 16 → 20 | Blast damage, health, blast radius | Ignite nearby wooden buildings. Direct impacts hit stone walls and gates harder. |
| Gorge Maw | 2 → 3 → 4 → 5 → 7 | Health, stomach capacity, digestion speed | Swallow several small troops in one bite. Heal for each enemy digested. |
| Lord of the Inferno | 1 | — | Widen and lengthen Hellfire. Leave burning ground in its wake. Extend Blood Harvest's reach. Open flaming fissures with Earthquake. Mass enemy deaths open temporary gates that release Imps. |

Test repeated Demolition Demon waves because each detonation immediately frees a place. Add a short [summon cooldown](brush.md#summon-limits) only if the cap alone fails to pace the assault. Keep a vulnerable digestion interval for a full Maw. Limit how often the [Lord](#demons--lord-of-the-inferno) opens gates and prevent the resulting wave from sustaining an endless cycle.

Use one poison timer per target and a prepared flight animation with a simple drop trajectory for abductions. Process Blood Harvest on death events and bound the number of visible souls independently of the casualty count.

## Planned colossi

Allow the wizard [one of each kind worldwide](brush.md#summon-limits), including both in a mixed army. Aim for a colossus that can level a small village alone yet fall to well-placed basic troops. Its strongest attack should reveal its weakness. Keep [that moment legible](rendering.md#large-units-and-effects) at both detail levels under the [crowd stress test](performance.md#crowd-stress-test).

### Humans — Celestial Judge

A hovering seraph with six white wings, a face hidden by gold armor, rotating halos and a towering sword of light. Draw an escort around the Judge to hold ground.

- **Divine Presence** shields nearby allies while the wings are open. **Heaven's Judgment** marks a long line, then the Judge descends and cleaves troops and structures along it. **Sacred Ground** briefly heals allies in the wake of the blade.
- The long windup gives enemies time to scatter. On landing the wings fold and the shield drops through recovery. Archers outside the strike line can concentrate fire on the grounded Judge. Send infantry to tie them up before the descent.

### Demons — Lord of the Inferno

A ground giant with a crown of horns, black volcanic plates split by glowing fissures, heavy claws and a dragging tail. Draw waves into a crowded breach to keep the giant fighting.

- **Hellfire** breathes sustained flame in a fixed cone and ignites flammable buildings. **Earthquake** knocks back nearby ground troops and cracks walls. **Blood Harvest** restores health from nearby enemy deaths, with a cap on healing over time.
- The giant turns slowly and commits to one direction throughout its breath. Bait the flames with a small group, spread out and fire from the flanks or air. Isolating it from casualties cuts off healing.

## Buffs and debuffs

- Give each faction a way to earn an advantage through play. Pick effects for individual troops and introduce them gradually. Keep the first swarm easy to understand.
- Prefer effects that change a decision. A shield that intercepts arrows gives the player a reason to draw allies behind it. Extra armor alone leaves the stroke unchanged.
- Show the trigger, affected area or troops, and end of the effect in the crowd. Give the opponent a visible way to prevent, interrupt or escape it. A relay chain should visibly go dark beyond a broken link.
- Let compatible effects work across factions. A Human shield can cover a drone. Check that flanking still works when the two fight together.
- Cap the strength and duration of stacking effects. Define what another hit refreshes. Prevent self-sustaining loops. Recall and replacement never earn death rewards, and raised troops cannot supply an endless chain of resurrections.
- Keep effects cheap at [horde scale](simulation.md#horde-movement). Use combat events for hits and deaths, nearby cells for auras and periodic checks for persistent conditions. Avoid scanning every troop for each effect on every tick.

## Planned active spells

The wizard shares one spellbook across factions. Replace Haste, Fury and Aegis in the [live Army tree](../src/upgrade-trees/army.ts) with spells whose effects players can see in a crowded battle. Give each cast a distinct purpose, a recognizable shape and a visible consequence. Leave small percentage bonuses to passive upgrades. Keep cheap, precise casts worth using after the player can destroy a city.

Surround each large spell diamond with small round upgrades specific to that spell. Let players change how a spell behaves as well as its power. For Fireball, try five ranks each of damage and blast radius, three of shorter cooldown, plus burning ground and a split into three smaller fireballs on impact.

Use three tiers. Spend most of the variety on frequent casts and local battles. These are playtest estimates for the total [upgrade path](#endless-progression-between-sessions) and the cooldown of each spell.

- **Common** affects a squad or building. Try 1–3 points and 5–15 seconds.
- **Epic** can decide a battle across a district. Try 5–15 points and 30–90 seconds.
- **Legendary** can erase a city or reshape a region. Try 50–150 points and 5–15 minutes.

Candidates in increasing order of power. Keep Arrow Storm only if hitting a spread of fliers gives it a distinct use alongside Fireball.

| Spell | Tier | What the player sees and does | Upgrade ideas |
|---|---|---|---|
| Fireball | Common | Blast a tight group and set wooden buildings alight. | See the example above |
| Healing | Common | Send a green wave through wounded allies to restore health. | Radius, healing |
| Shock Wave | Common | Scatter enemies around a point and stun them on landing. | Radius, knockback |
| Arrow Storm | Common | Rain arrows across scattered troops on the ground and in the air. | Density, area |
| Giant's Fist | Common | Drop a huge stone fist on one heavy enemy or building. | Damage, size |
| Ice Wall | Common | Draw a temporary barrier that blocks both armies on the ground. | Length, strength, duration |
| Protective Dome | Epic | Cover a push with a hemisphere that stops incoming projectiles. | Radius, strength |
| Tornado | Epic | Aim a moving vortex that lifts troops and tears through wooden buildings. | Size, travel distance |
| Earthquake | Epic | Crack the ground beneath stone walls and towers while leaving troops largely unharmed. | Area, structural damage |
| Portal | Epic | Open a brief window to draw troops behind intact enemy walls. | Summoning radius, duration |
| Resurrection | Epic | Raise the recent dead of both armies to fight for the wizard, [once per body](#buffs-and-debuffs). | Radius, count, lifetime |
| Time Stop | Epic | Freeze enemies, towers and projectiles in a district while allied troops keep fighting. | Radius, duration |
| Armageddon | Legendary | Darken the sky and rain meteors across a city, leaving burning ruins and scattered craters. | Meteor count, area |
| Black Hole | Legendary | Pull armies, trees and buildings inward before the vortex collapses. | Reach, duration |
| Cataclysm | Legendary | A flash, a shock front and a towering mushroom cloud leave one vast, permanent crater in place of a city. | Destruction radius |
| Moonfall | Legendary | Drop a moon across a region large enough to engulf three neighboring settlements. The land caves in and water rushes into the basin, leaving a permanent lake. | Basin size |

### Lasting consequences

- Show the footprint before the player commits. Catastrophes can destroy friendly troops too. Test whether a ruined settlement should yield fewer rewards than a conventional capture. Keep ordinary conquest viable without magic.
- Make the aftermath playable. A new shoreline cuts roads and changes where armies can cross or deploy. Keep surviving settlements reachable. Save permanent changes with the [seeded world](procedural-generation.md#zoom-across-scales) so the overview, close terrain, settlement state and movement agree after travel and reload.
- Test Moonfall by revisiting the shore after a reload and zooming out to see the same lake across all three sites. Keep [large effects](rendering.md#large-units-and-effects) readable with decoration off. Bound debris and particle counts independently of the destruction area and avoid simulating every fragment or drop of water.

## Planned passive upgrades

Put each passive beside what it changes on the [planned upgrade tree](#planned-upgrade-tree). A large circle near the wizard should open a new way to draw, fight or cast with any faction. Group smaller upgrades around the wizard, a recruit or a [spell](#planned-active-spells). Passives work automatically and take no hotbar slot.

### Visible unit upgrades

Show meaningful upgrades through equipment or attacks where the change reads in a crowd. Aim for two or three visual states per unit across all ranks. A larger shield can signal wider cover. Flaming projectiles can show ignition without another set of Archer poses. Keep the unit recognizable at both detail levels. A stat rank can reuse the same art.

Buying an upgrade or restoring it from a save must require **zero additional asset downloads** for the same roster and zoom. Select a prepared frame from an already loaded [sprite sheet](../src/rendering/unit-sheet.ts). Keep variants within the existing [opening](startup.md#size-budget) and full faction download sizes. Skip a cosmetic change if it requires runtime sprite generation or extra draw calls per soldier.

Compare the same army before and after upgrades with a cold cache and during a live purchase. Check transferred bytes, texture memory and [crowd performance](performance.md#crowd-stress-test). Preserve batched drawing even for the unlimited starter swarm.

### Wizard passives

| Passive | Effect and limits |
|---|---|
| Wide Brush | Replace Reserves with several rows of troops in one moving stroke. Respect placement, unit limits and cooldowns. |
| Magical Presence | Expand the [wizard's circle](brush.md#wizard) so the player can summon and sustain an army farther away. Intact walls still restrict placement. |
| Vitality | Raise the wizard's maximum health. |
| Regeneration | Speed up the wizard's recovery outside combat. |
| Sappers | Keep the wider breach when a wall breaks. The neighboring sections on the same straight run collapse too. |
| Magic Reserve | Store multiple charges of common spells for a burst of casts. |
| Soul Harvest | Enemy deaths shave time off spell cooldowns. Cap the reduction so one wave cannot instantly recharge a catastrophe. |
| Blood Sacrifice | Heavy losses among summoned allies heal the wizard. Limit healing from a continuous stream of cheap troops. |
| Spell Echo | A common spell can repeat once at reduced power. An echo cannot trigger another echo. |
| Phoenix | Legendary candidate. Save the wizard from a fatal hit before [defeat](#wizard-and-defeat) and destroy nearby enemies in a ring of fire. Test one rescue per campaign, remembered across reloads. |

Use the [death reward rules](#buffs-and-debuffs) for both Soul Harvest and Blood Sacrifice. Count combat deaths once, exclude recalled, replaced and resurrected troops, and show when a reward triggers. Aggregate deaths during large battles.

### Changes to the shared Army tree

Of the thirteen [live passives and training upgrades](../src/progression-labels.ts), keep Sappers and rework Reserves as above. Move five effects to specific recruits and retire six. Preserve paid ranks through [replacement or refund](../src/campaign-codec.ts).

- **[Humans](#planned-human-roster)** — Move Shield Wall to the Shieldbearer so it can survive one lethal hit. Give the Archer Fire Arrows and Longbows as ignition and range upgrades.
- **[Demons](#planned-demon-roster)** — Fold Multishot into the Spinecaster's fan of spines and Last Blast into the Demolition Demon's detonation. Keep the weaker blast on early death.
- **Retire** Deadeye, Siegecraft, Sword Drill, Iron Shields, Quick Draw and Forced March. Tune individual recruits if testing exposes a gap.

## Race references

*Heroes of Might and Magic III* and *Heroes of Might and Magic V* inspire how a race feels like a coherent army. Give each race a recognizable town silhouette, a homeland and a short ladder of increasingly dangerous creatures. Keep Swarmolish’s brush combat and original pixel art.

Each faction has one roster for both armies. [Starting guards](../src/generation/level.ts) and [reinforcements](../src/generation/recruits.ts) use the same [unit definitions](../src/content/units.ts) as the player. Defenders get patrols, home posts and [local training limits](#war-and-peace). Hover over a producer to see its recruit, status and deployed count. Inspect it in the handbook for the full training time. [Faction names](../src/content/races.ts)

## Planned settlement defenses

Make the target priority readable from the skyline. Give each building one primary job and a distinct silhouette at battle zoom. Concentrate firepower in towers, fortified walls and strongholds. A player who takes out the towers should be able to exploit the gap. Keep cities dense and satisfying to demolish.

Use **wood and stone** for new buildings and fortifications. Wood burns and falls to basic troops. Stone resists fire and ordinary weapons. Use siege attacks or destructive magic against it. Give important stone structures more health. Preserve [older materials and building IDs](procedural-generation.md#checkpoint-recovery) for saved battles. Keep gates, wall towers, multiple rings, moats and bridges as separate obstacles with distinct approaches.

### Seven Human and eight Demon buildings

Use only the [planned Human](#planned-human-roster) and [Demon](#planned-demon-roster) recruits below for production. Other roster members can start on guard duty. Keep colossi out of ordinary production. The lists describe the whole faction, so a small village can have just homes and a few posted defenders.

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

Test the Infernal Forge against an attacking army with no buildings. Can the same Demolition Demon threaten a siege engine at the breach? Resolve its targets in the shared unit design before enabling production.

Keep the eight [civilian designs per faction](../src/content/building-definitions.ts) and reuse huts, houses, mills, manors, abbeys and their Demon equivalents as civilian landmarks. Remove their combat tricks, garrisons and recruitment. Keep civilian buildings destructible and part of [capture](#war-and-peace). Retire the Arsenal and Wrath Vault bonuses, Human flier and Bell production, and Demon healing and repair sites.

### Stronger fortified settlements

Castles fall too quickly and closing on a [bombard](../src/simulation/bombard.ts) bypasses its shells. Strengthen dedicated defenses as civilian garrisons disappear. Test these starting values separately against the live [garrisons](../src/content/building-definitions.ts) and [artillery](../src/content/bombard.ts) before combining them.

- Give the Castle about 50% more health and shorten volley intervals from 1 to 0.8 seconds. Test 25% more tower health and Watchtower volleys every 0.6 seconds instead of 0.8. Keep overlapping fields of fire escapable.
- Remove the Bombard Tower's minimum range and inner safe ring. Allow shells against attackers touching the tower. Try a 1.4-second reload instead of 1.8. Keep the impact point fixed and marked for the full 0.6-second flight, even at point-blank range. Preserve the Catapult's separate close-range weakness.
- Compare a dense frontal rush, a split assault and escorted siege on the same map. Test both factions without a colossus or legendary magic. Keep the opening village approachable. A fortified city should reward killing the right tower first, and a breach should still be possible under fire.

### Chain reactions

- **Fire** spreads between nearby wooden roofs in visible steps. A single Fireball can ignite a district. Stone buildings and wide streets break the chain so the player can predict where it will stop.
- **Explosions** from a destroyed Infernal Forge or a Human powder store can damage nearby buildings, ignite wood and set off the next explosive site. Mark volatile stores clearly on existing structures. Each can detonate only once. Leave gaps so one hit cannot routinely erase a fortress.
- **Collapsing towers** can crush troops on either side. Show where the tower will fall before impact.

Use nearby targets and staggered events for [large battles](performance.md#crowd-stress-test). Limit decorative debris and smoke independently of damage. Preserve active fires and pending impacts across reloads without repeating hits or advancing offline.

## Creatures

The [live catalog](../src/content/units.ts) still includes veteran and elite infantry and archers, medics, engineers, fast troops and fliers in both factions. Ranged troops back away inside their minimum range. Longbows extend their reach against structures. A bow unit just out of range can slip through up to three ranks to an open firing position. Bows give way to infantry pushing through the ranks. Both soldiers pause their attacks while swapping places. Ranged troops move to shoot through gates and gaps. Troops with a forward sweep commit to the marked circle during windup. Draw from behind to escape the blow. Losing every soldier leaves the brush available for reinforcements.

The Human Squire sweeps a broad circle in front on foot. The mounted Knight reaches farther ahead and does more damage to enemies that are already attacking. The Archangel flies over the front line to strike a single target. Its light body takes full damage from ordinary bows. The Demon Horn Squire sweeps through packed light troops. The Hellguard reaches farther with a narrower sweep that doubles damage against enemies already attacking. The Pit Sovereign takes a long windup to strike one grounded target and is strongest against armor. Read the [troop roles](../src/content/unit-jobs.ts) for conditions such as the Pavise Captain’s arrow cover and the Kiln Breaker’s exposure mark.

For future opponents and player builds, generate compatible combinations of species, body, movement, behavior, abilities and modifiers across factions. Allow multiple attacks per creature, each with its own range, shape and damage types.

### Adding a unit

Give each unit, building, biome and ground type an unused opaque numeric ID within its catalog. Treat it like a UUID. Assign it once, keep it through renames and reordering, and reserve it after retirement.

Units, abilities, spells and training upgrades share a purchase ID namespace across factions. Check active IDs, retained unit IDs and retired purchase keys in the [save codec](../src/campaign-codec.ts) before assigning a new ID. The sprite build validates the registry.

Add a unit to its faction’s [catalog](../src/content/units.ts) with a free faction-local runtime slot, an art recipe, ordered powers and [summon rules](brush.md#summon-limits). For a player recruit, set its prerequisite and unlock rank in the catalog and connect it to the [faction tree](../src/upgrade-trees/index.ts).

Select starting defenders by tier in the faction’s `guards` list. Set each [producer’s recruit schedule](../src/content/building-definitions.ts) by unit content ID and defense tier. A unit’s `post` pairs equivalent recruit roles across factions so a [producer exit and post](../src/generation/recruits.ts) leave room for both body sizes.

To retire a unit, retain its ID in the faction’s retired list, update recruit schedules and prerequisites, and check the [replacement or refund](../src/campaign-codec.ts) for paid unlocks. See [battlefield restore rules](procedural-generation.md#checkpoint-recovery) for recorded defenders.

## Sessions

These are the live rules before the [settlement redesign](#planned-settlement-defenses).

[Campaign](../src/game-mode.ts) is the only mode available in the UI. It includes the opening lessons, Peasant raid and [western village](procedural-generation.md#campaign-settlements). Skipping lessons leaves the campaign encounters in place.

Free Play is available only in code. The wizard starts in a peaceful, owned clearing with no bonus points. Movement, zoom and attacks are available immediately. Reload and reset keep the mode. Older saves use Campaign.

- Fight across neighboring settlements on one map. Each settlement has its own [alarm and defenders](#war-and-peace).
- Infantry can break closed wooden doors or attack a wooden wall on a dry approach. Wedgewrights and Slag Augers breach masonry. The Human Bridge Bell rams walls and suppresses new garrison shots. The Demon Gorge Maw sweeps crowded approaches and slows survivors. Troops that can fly ignore the slow even after landing. Sappers can bring down neighboring sections on the same side of the same ring. A [breach](brush.md) changes where the player can draw.
- Buildings and fortifications share a material ladder. Each role has its own schedule for wood, stone and armored construction. The [material registry](../src/content/materials.ts) maps permanent save IDs and combat recipes to those display names. Keep gateposts can upgrade independently of the ramparts. Only the Metropolis keep has armored doors as strong as its ramparts. All other doors are wooden. Heavier materials increase durability for the same role. Blades damage wood, ordinary arrows need learned Fire Arrows to burn it, and elite bolts can chip it. Siege attacks are effective against stone and armored defenses. [Structure catalog](../src/content/buildings.ts) · [Damage rules](../src/content/matchups.ts)
- Armored troops resist ordinary blades and bows. Breaker strikes and elite bolts are effective against armor, while siege tools deal little damage to light troops and none to armored troops. Ground melee and shell blasts pass beneath airborne troops. Bows, garrisons and the Archangel can hit them.
- Garrisoned buildings, keep ramparts and city wall towers shoot back at troops in range. One garrison arrow can kill an ordinary soldier or a siege crew. Armed huts and village houses shoot slowly, while castles loose whole volleys. Arrows lead runners, so troops that change course can dodge.
- Watchtowers have the longest garrison bow range. Take them down first to open a safer approach.
- [Bombard towers](../src/content/bombard.ts) lob shells over walls at the nearest ground target between the white and red rings. Troops on the ground in the marked area take splash damage at impact, including landed fliers. Draw melee or siege troops inside the white ring, or attack a keep from beyond the tower’s reach. Towers survive the loss of nearby keeps and must be destroyed.
- Barracks train infantry and strengthen nearby defenders' attacks. Watchtowers add ranged defenders as settlements grow. Some houses and mills field workers. Ordinary homes without a garrison or recruit still count toward capture. Stables, aviaries and menageries field fast troops, fliers and legendary units respectively.
- Hospitals and Soul wells heal locally and train medics who can follow wounded allies. Each defender can recover at most one full health bar per life across all sources. Workshops and Ember forges train engineers and repair nearby buildings against a shared allowance for each structure.
- The first arrow that could damage or ignite a Windmill starts a short gust that deflects incoming arrows. Draw beside the mill with a troop that can damage its material, or wait out the gust. A Field cauldron's first damage marks a temporary patch of cinders. Cinders slow troops on the ground, including landed fliers. Slowed troops may fail to clear a Magma cannon's marked impact. Draw on the other flank.
- A Manor or Horn hall warns of an extra garrison volley after its first damaging hit. Ram the building with Bridge Bell to suppress the volley, or bait it with a small force and send the main group once the warning clears. An Abbey or Ash shrine wards a nearby starting defender against one lethal blow. Destroy the shrine first, or spend the ward and follow through.
- An Arsenal or Wrath vault charges one nearby defender when it starts an attack. Double chevrons mark faster recovery for a short window while the defender is in range and the site stands. Delay reinforcements or destroy the source.
- Let the player solve the puzzle by choosing what to spawn, where to draw each stroke and when to concentrate or split the horde. Units choose targets, move and fight automatically.

## War and peace

- Each settlement starts at peace. Patrols walk the streets and gates stand open. An attacker entering local defense range or engaging in combat raises the [alarm](../src/simulation/defenses.ts). A distant pursuit alone leaves the settlement at peace. Gates close as their thresholds clear.
- During an alarm, [guards and recruits](../src/simulation/guards.ts) leave their posts to fight nearby attackers across the settlement. They return when they lose their targets. The wider response range does not trigger the alarm.
- On alarm, each surviving [producer](../src/simulation/guards.ts) starts training. It can field **up to six living recruits** in addition to the standing guards. Each deployment starts the next cooldown immediately. Losing a recruit frees a slot without restarting the timer. At capacity or with a crowded exit, one ready recruit waits for a free slot and enough room to step out. Destroying the site stops training. Deployed troops fight on.
- After **120 seconds of active simulation** without local threats or combat, peace returns. Lingering fire damage delays it. Intact gates open, training resets and recruits stand down without kill credit. The remaining starting guards stay on duty. Every two seconds, surviving buildings, walls and doors regain 1% of maximum HP rounded up. Ruins and breaches persist for the rest of the encounter.
- Claim the whole settlement as soon as every building is down and no deployed defenders remain. Recheck on dismissal if recruits were the last defenders. Civilians, walls, gates and recruits still in training never block victory. Destroying the keep collapses its own defenses. Capture collapses the remaining perimeter.

## Battle guidance

- On a phone’s first visit, recommend a larger screen and let the player continue with **OK**. Skip the notice on tablets, computers, return visits and campaign resets.
- **Settings → Advanced → Onboardings** lists the [ordered lessons](../src/onboarding.ts). Each hint slides up and fades in with an empty checkbox and a looping demonstration. Save completion immediately. Animate the checkmark when the hint is visible, then slide the hint down as it fades out. Pause briefly and reveal the next hint before enabling its controls. With reduced motion, use only fades and show static demonstrations and checkmarks. Finishing a lesson or switching it off skips it on subsequent loads. Full reset turns all lessons on. Older campaigns get credit for a recorded line, capture and purchase.
- Start the [clearing](../src/world.ts) just inside [close zoom](rendering.md#close-zoom) when the arena fits between the controls. Keep the existing fit on smaller screens and any closer view on larger ones.
- Keep the camera within the opening view through the first purchase and unit switch. Allow zooming in and local panning. Home and full zoom-out restore the opening view. Allow travel if the player needs another capture to earn points.
- Start with the [wizard](brush.md#wizard) in the upper-left grove, visible to the player but screened from the clearing by trees. Keep the clearing centered. Loop the drawing demonstration until the player drags a [line](../src/lesson.ts) and fields at least 40 soldiers across one or more strokes.
- Point one curved arrow at the button highlighted by the current lesson. Start just right of center for targets on the left and just left of center for targets on the right. Follow the tool’s [hotbar slot](brush.md) when it moves. If the tool is off the bar, highlight and point to **Army & Skills**, then to the tool inside. Throughout the Home lesson, highlight Home and point to it from the left regardless of [map movement](procedural-generation.md#zoom-across-scales).
- Highlight Recall whenever it is unselected during its lesson. Count 20 actual brush removals across strokes. Keep drawing, recalling and simulation live. Keep Recall progress with the saved army.
- After the Recall transition, 50 Human Peasants run in from beyond the left edge, following the bends of the western trail in a loose crowd. Give the player time to see the raid before the army charges. Leave Recall selected and highlight the starter unit until the player selects a soldier. The usual 20 survivors need reinforcements. A player who drew extra soldiers earlier can win with that army.
- After capture, highlight Upgrades at the top right, then all available choices in the tree. Suggest the opening archer when available, otherwise another available recruit. Keep every available choice selectable. Once the player selects an upgrade, move the highlight and arrow to Buy. Until the player buys an upgrade or skips the lesson, allow drawing at home and in open country but prevent attacks near enemy settlements and explain why. If the player spends all points without recruiting, continue to movement and return to unit switching when another point is earned. Only a deliberate change to another troop finishes unit switching.
- Unlock free panning for the movement lesson. Earlier pans do not count. Keep the opening scale as the widest view until the zoom lesson, then allow free movement and zoom together. The zoom bar follows the current scale in both directions. Reaching the full world overview through a zoom gesture or control completes zoom. The Home button or keyboard shortcut starts the return flight and completes **Return home**.
- For **Move your wizard**, frame the wizard and the western village. Mark a [reachable spot](../src/generation/wizard-route.ts) halfway between them horizontally and slightly above the village. Dropping inside the highlighted area sends him to its center. Complete the lesson on arrival inside the area. Older saves with Home finished or disabled keep wizard movement.
- Finish with **Capture the village**. Only the [western village](procedural-generation.md#campaign-settlements) counts, even if captured earlier. Older saves with wizard movement finished or disabled skip this lesson.
- Show the bottom panel only during an active onboarding lesson. The cursor suggests free ground over enemies, protected enclosures and water.
- On outposts, a helmet marks training, deployment and the barracks attack boost. A green cross marks healing, a hammer marks a repair and double chevrons mark an active arsenal charge. Bombard towers show minimum and maximum range rings.
- Open the paused handbook with the **i** button on the selected tool, a troop or active skill in **Army & Skills**. On desktop, right-click a tool, troop icon, learned spell, visible soldier, building, gate or wall. Defense cards show section HP, door state where applicable and whether the enclosure still blocks drawing. Troop cards show direct damage by body class or material before shields, overkill and situational effects. Inspecting a soldier shows their current HP and, for fliers, whether they are airborne. Defender damage uses the local troop’s stats. Spell cards show the active time or the cooldown remaining.
- Open **My Kingdom** with the crown at any zoom. Show captured settlements and living troops across the whole map, including distant troops and open-ground summons. Expand all-time summons, losses, hits, enemies defeated and buildings destroyed by type. Restoring troops never counts as summoning them. Full reset clears the totals.

## Settlement difficulty

Geography sets [settlement size](procedural-generation.md#campaign-settlements). The map rates each settlement by its original buildings, garrisons, guards, recruitment posts and fortifications. The clearing and western village keep ratings 1 and 2. Distance from the capital has no effect on strength or rating.

## Wizard and defeat

- Once [wizard movement](brush.md#wizard) unlocks, defenders target the wizard like a light ground unit. Keep his HP bar visible at drawing scale. He slowly regains health outside combat.
- Death freezes the battle and saves defeat immediately. [Focus on the falling wizard](../src/rendering/defeat.ts) as the world fades to black, then show **You lost** after two seconds. Reloads go straight to the message until **Start over** resets progress and begins the tutorial on a new map.

## Endless progression between sessions

- Start with only the Imp unlocked and selected. Spend one point on the Peasant to open the Human branch. Campaigns that started with both workers keep them. Mix troops from any faction in one battle. Debug swaps matching troop slots between rosters and preserves learned spells and shortcuts. Roads suggest routes. With onboarding off, the wizard can lead the first attack at any settlement.
- On [capture](#war-and-peace), keep the camera in place. Award two points at the capital and one elsewhere, once per settlement.
- The fifth capture grants the starting faction’s engineer for free.
- The [live upgrade map](../src/upgrade-layout.ts) surrounds the standing wizard with five equal 72° sectors defined by the branches alone. Use large squares for units, circles for passive upgrades and diamonds for active spells. The Demon and Human sectors unlock their own troops. The Army sector above the wizard holds shared abilities, training and spells. Each applies to all eligible troops across factions. Reserve two sectors for future factions.
- Show Recall and Recall All as learned diamonds beside the wizard. Both skills belong to the wizard and cost no points in either faction.
- Each [sector](../src/upgrade-trees/index.ts) has its own prerequisites and draws from one shared point balance. [Layout tests](../tests/upgrade-layout.test.mjs) check sector boundaries, purchase coverage and clear paths. Mouse hover or keyboard focus shows effects and prerequisites. One tap shows details and toggles the choice if available. Open **i** for the handbook without losing pending choices.
- The live tree charges one point per purchase. A troop starts at rank one on unlock, including free recruits. Further ranks on the same square raise only its [world limit](brush.md#summon-limits). Saves store each rank as one occurrence of its permanent unit ID. Preserve those purchases when migrating to [individual nodes](#planned-upgrade-tree).
- Start with a choice of basic recruits, army bonuses and a spell. On [converging routes](../src/upgrade-draft.ts), one rank in either parent is enough. **Buy** applies the selection. Unspent points carry forward and closing Upgrades discards pending selections.
- Save the campaign when progress changes, including wizard health and position on arrival. Preserve live encounters in memory while navigating. On reload, [resume saved fights](procedural-generation.md#checkpoint-recovery) with survivors, cooldowns, damage and ruins intact. Time away never advances combat or repairs. Confirm **Reset all progress** to start with a fresh seed and tutorial.
- Loading preserves earned purchases across changes to prerequisites, along with the starting faction and expedition access. When content retires, the [save codec](../src/campaign-codec.ts) applies its replacement or refund policy.
- The [IndexedDB save](../src/campaign-save.ts) stores the layout version with the seed. Layout 3 uses the shared world plan. Map older captures in conquest order onto connected sites starting at the capital. The last victory and pending battle follow their mapped addresses. A kingdom larger than the new map owns all sites and any excess addresses resolve to the last site. Save new coordinates on the next progress change. The v1 migration credits the extra capital point once. It adds the front-line recruit for players who bought the ranged recruit and adds an unspent point for players who captured the capital without buying troops. An untouched v1 Human opening preserves its seed and opens directly on the map.

## Future modes

Buildings and fortifications belong to the defending settlement. Player-controlled defense of captured tiles and a temporary siege building mode are deferred.

Procedurally generated bosses and ways to keep late-game play varied are open design questions.

Convoys that can be intercepted and permanent site-controlled terrain effects are future options for settlement defenses.
