# Startup

A new player should be able to draw troops within these times.

| Situation | Target |
|---|---:|
| Laptop on a good connection | 0.5 s |
| Mid-range phone on 4G | 1.5 s |
| Any transition responds | 0.1 s |

## Loading order

1. [The page](../index.html) paints the interface before the entry script runs and starts downloading the font and the small first sprite sheet.
2. [The entry script](../src/main.ts) reads the save, then starts the simulation and the ground painter side by side.
3. The first battle appears over a [plain ground](../src/rendering/sketch.ts). The painted one fades in when it is ready.
4. The [warm-up](../src/warm-up.ts) loads the other screens, sprite sheets and sounds in the background and prepares the likely next battle. It waits whenever frames slow down.

## Size budget

`npm run build` ends with [a check](../scripts/budget.ts) of everything a new player downloads before the first battle appears, and fails above the limit. First try to move new code or art to a later step. Raise the limit only when the first battle needs the extra weight.

## Measuring

Timings vary between runs, so no build checks them. Compare medians from the same device before and after a change.

1. Run `npm run build`, then `npm run startup`.
2. Open a printed address. A phone must be on the same Wi-Fi or Tailscale network.
3. Press **Measure** and keep the page in front. It opens the first battle five times on a simulated 4G connection.

Each time starts with the request for the page and ends when a stroke can summon troops or when the first battle frame is drawn. It leaves out connection setup and the screen's own delay. The page has its own browser storage, so campaigns saved at other addresses stay untouched.

For the laptop target, run `npx vite preview` after a build, clear the site data of its address, and record a reload with the cache disabled in the browser's performance tools. Look for the `battle-playable` and `battle-drawn` marks.
