# Procedural generation

## First generated sessions

- Use the same generator for every one-screen battlefield. Teach the brush with one undefended keep, then introduce one guard on level two.
- Level three introduces one fortified keep. Later layouts vary whether a fort appears, which keep it encloses, the gate flank and section health. Reserve space to draw on every side and post a guard near the entrance.
- Level four introduces a bombard tower between two keeps. Later peaks can cover two pairs of keeps. Leave both sides of each tower accessible from outside the fort.
- Vary field size, keep and guard counts, positions and health, plus guard damage and strike radius. Offer replay or the next level once all keeps, towers and guards fall.

## Inspecting levels

Use the Debug window to jump by 1, 5 or 10 levels or enter a level number and press Enter. Jumps and Replay keep the run seed. Regenerate changes the seed for the current level and subsequent jumps. Record both the seed and level number when reporting a layout.

Drag the title to move the window, use the minus button to collapse it, or press backtick to hide or show it. Set `VITE_DEBUG=false` before starting Vite or building for players to remove the window and its shortcut.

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
