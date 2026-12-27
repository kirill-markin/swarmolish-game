# Game design

## Creatures

All [creatures](../src/content/creatures.ts) share one definition. Infantry attack quickly in melee. Archers fire slower volleys at gaps of 25 to 72 units. Longbows extend the outer limit against structures. Below 25, archers stop firing and back away until the gap reaches 40. An archer just out of range can slip through up to three ranks to an open firing position. The archers ahead keep shooting. They give way to infantry pushing through the ranks. Neither soldier attacks while swapping places. Intact walls block arrows, but archers can target a section directly or shoot through an opening. Armored guards defend their posts with area strikes. Losing every soldier leaves the brush available for reinforcements.

For future opponents and player builds, generate compatible combinations of species, body, movement, behavior, abilities and modifiers across both factions. Allow multiple attacks per creature, each with its own range, shape and damage types.

## Sessions

- Treat each session as a tactical puzzle on one generated map. Win only when every enemy unit, building and fortification on the map has been destroyed.
- A fortified keep offers a choice between funneling troops through its guarded gate and splitting off a group to open a flank. Destroying the keep collapses all remaining sections, so the player never has to hunt down leftover walls.
- [Bombard towers](../src/content/bombard.ts) lob shells over walls at the nearest troop between the white and red rings. The marked ground takes splash damage even if the target moves. Draw infantry inside the white ring to destroy a tower before massing archers, or attack a keep from beyond the tower’s reach. Towers survive the loss of nearby keeps and must be destroyed.
- Give the enemy fewer, stronger units whose main job is to defend. Keep individual player units weaker than their enemy counterparts, even after upgrades and even for the player's largest units.
- Let the player solve the puzzle by choosing what to spawn, where to draw each stroke and when to concentrate or split the horde. Units choose targets, move and fight automatically.

## Endless levels and difficulty

- Generate a new challenge for every session with no final level. Use constrained randomness to vary the layout, mix and placement of strongholds, guard towers, fortifications, defenders and patrols.
- Tune generated sessions to a rising sawtooth difficulty curve. Start easy, increase pressure until the player struggles, then let mastery and upgrades make the next stretch feel easy again. Repeat with higher peaks.
- Increase strategic complexity independently of map size. Later levels can add more points of interest and connections between them, such as trade routes that make the order of attacks matter.

## Endless progression between sessions

Choose one of up to three [upgrades](../src/progression.ts) after victory. Offer both infantry and archer options while available. **Next Level** applies the pick for the rest of the run. **Replay** discards the pending pick and keeps the same offers. Each level number awards one upgrade, even after debug jumps or regeneration.

Ranks stack up to five per upgrade. Once all are mastered, levels continue with the full army. Refreshing starts a new run.

- Reward victories with choices that carry over to future sessions. Generate options to unlock new unit types, improve a favorite attack, weaken an enemy defense, learn a spell or trade one strength for another.
- Make new creature combinations change how the player uses the brush or tackles defenses.
- Let players steer their specialization across sessions. A player might invest in swordsmen, archers or mages, or favor masses of tiny units over fewer bulky ones. Keep offering useful choices for the path they enjoy.

## Open design questions

- Treat the medieval setting as provisional. Demons, insects or multiple playable races are possibilities. Leave race selection and switching undecided.
- Explore whether surviving defenders can repair or rebuild after an incomplete assault, and whether the player can build too.
- Leave procedurally generated bosses and ways to prevent repetitive late-game play open for later design.
