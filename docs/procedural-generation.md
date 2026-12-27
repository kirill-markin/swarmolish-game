# Procedural generation

## First generated sessions

- Start with four dimensions — map size, building count, building positions and building health. Use the same generator for the opening level and every later session.
- Configure the first level to fit entirely on one screen with one destructible building and no defenders. Teach the brush first. Keep WASD movement, zoom and the minimap off. Introduce them as larger maps require them.
- Follow with several buildings. Have units automatically pick another reachable target after each destruction. Offer the next generated session on victory.

## Adding a dimension

- Register each independently tunable property as a typed TypeScript definition with a stable ID, category, allowed values or range, introduction conditions and compatibility rules. Support toggles, discrete choices and continuous values.
- Give each dimension separate curves for how often it appears, how strong or numerous it can be and how much difficulty its chosen value contributes. Interpolate between configurable control points so each curve can be tuned independently.
- Keep the generation loop independent of individual mechanics. Add ordinary variations through data. When a new mechanic needs behavior or visuals, implement those in its own simulation and rendering modules. Avoid a custom scripting language or plugin framework.
- Express interactions through shared properties where possible. Rain can increase ground wetness, which can amplify lightning damage. Keep explicit combination rules separate and account for their joint effect on difficulty.

## Generating a session

1. Have the difficulty director set targets between sessions. Progression determines what is available, difficulty determines how hard it should be to win, and complexity limits how many mechanics the player must understand at once. Allow an easy late session with advanced units.
2. Select eligible dimensions using their curves, the player's available forces and recent level history. Introduce mechanics gradually. Give new unlocks a chance to shine before raising the challenge again. Keep the rules stable during play.
3. Design the tactical puzzle first. Choose targets and their relationships, then place them on the terrain, define where the brush can spawn troops and add decoration last.
4. Evaluate the resulting layout and interactions against separate difficulty, complexity and browser performance budgets. Reject layouts with insufficient spawning space, unreachable targets or defenses the available army cannot overcome.
5. Save the seed, generator version and resolved session configuration. Make generation deterministic for identical inputs so a level can be replayed and debugged even after the player progresses.
6. On victory, let the reward generator offer improvements to a favorite strategy, complementary abilities and unexpected alternatives. Carry the player's choice into future sessions.

## Later calibration

- Compare otherwise identical simulations with one dimension varied. Measure completion time, losses, viable army compositions and runtime cost. Use player results to refine the curves and check for combinations that make a session unwinnable.
- Defer automated balancing, personalized difficulty and a visual curve editor until the basic generator is playable.
