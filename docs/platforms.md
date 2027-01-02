# Platforms and localization

## Builds

The [website build](../scripts/build-website.ts) serves the landing page at `/` and the game at `/play` on the same origin. Check for an existing campaign without opening it for play. Preserve player storage, [attribution and privacy choices](analytics.md) across both. Keep website files outside the game entry and portal packages.

All public pages include [link previews](../website/html.ts) in the initial HTML. Keep the promotional image and its alternative text together in the [page locale](../src/locale/en/page.json). Use each page’s own title, description and URL without tracking parameters.

List all public pages, including `/play`, in the [sitemap](../scripts/sitemap.ts). Cloudflare builds reuse dates from the deployed sitemap for unchanged pages. Local builds start with fresh dates. Describe the game on the homepage and the Bestiary hierarchy on each guide page with static JSON-LD.

For SEO, publish the entire [Bestiary](../website/bestiary.ts) as linked static HTML at [`/bestiary/`](https://swarmolish.com/bestiary/). Generate it and the sitemap during each website build from the [in-game entries](../src/bestiary.ts), using base stats and upgrade effects. Keep links stable when renaming entries. Leave upcoming factions in the index until playable. All content must be readable without JavaScript.

Add a target to the [platform table](../src/platforms.ts). [Vite](../vite.config.mjs) selects capabilities at build time. Game code checks the capability it needs. Keep host APIs and SDKs outside the simulation and out of builds that do not use them. Check [analytics](analytics.md) and the server schema before enabling a new origin.

[Portal packages](art-deployment.md) include all game assets. The standalone build must play, save and reload without external network access. Serve it over local HTTP from a stable origin so module workers and browser storage work. See the [package audit](../scripts/portal-files.ts) and [offline save test](../tests/battle-checkpoint.test.mjs).

## Progress and identity

- Keep transferable state in the [campaign and battle snapshots](save-files.md) and [local kingdom statistics](../src/kingdom-stats.ts). Device preferences and analytics identities stay separate. Replace the [campaign](../src/campaign-storage.ts) and [counter](../src/stats-storage.ts) storage implementations when a host needs another backend.
- Record facts where the action succeeds. Local totals, captured sites and unlocked rewards must remain available when analytics is off. Analytics observes deltas only. Future achievements can read these facts locally.
- Preserve unit and building `contentId` values, spell keys, training and upgrade IDs and [mode keys](../src/game-mode.ts) across releases. Never recycle them. [Counter conversion](../src/stat-content.ts) accepts old names and merges mixed keys. Original catalog names are fixed aliases for v1 files and analytics. Rename objects in the locale layer.

## Controls

Translate device input to [control commands](../src/input/commands.ts), [brush commands](brush.md) and [simulation commands](../src/simulation/worker-protocol.ts). Route another input device through the same handlers for selection, pause, aiming and combat. Keep DOM events and translated labels out of game rules.

## Text

Ship one locale per build. English is the only one today. Put player-facing text in [English locale modules](../src/locale/en/), with complete phrases for dynamic values and a separate module for each lazy screen. Use [content helpers](../src/locale/en/content.ts) for labels. Keep visual assets free of text and allow room for longer strings.

Import from `./locale/en/…` or `../locale/en/…` in game code. Use sibling imports inside a locale. For first paint and load failures use [page entries](../src/locale/en/page.json) in [HTML](../index.html) as `{{key}}` or `{{js.key}}` for a complete script string literal. Keep translations trusted and reviewed wherever markup uses them.

To add a locale, mirror the English exports and page keys under its language tag. Build with `SWARM_LOCALE=<tag>` and the usual build command. Verify font coverage, layout, accessible labels, number and date formatting, lazy screens, offline packaging and [startup size](startup.md) for each language.

## Player feedback

Enable `feedback` separately from analytics in the [platform table](../src/platforms.ts). The website and itch.io include the [form](../src/feedback.ts) even when statistics are off. Only the website accepts an optional reply address (`feedbackEmail`). Keep the error screen able to load the form independently. Disabled builds must contain no form, screenshot code or feedback endpoint. Recheck host rules before adding a target.

The [Worker](../worker/feedback.ts) accepts submissions on production only from the listed origins. itch.io shares game origins across projects, so keep rate limits and server validation in place. Store submissions in [a separate D1 table](../migrations/0007_feedback.sql) without analytics identifiers. Attach only game canvases after an explicit preview and confirmation. A fixed-address email links to the [private inbox](analytics-reports.md#private-dashboard) without player content. Keep the sender domain `notify.swarmolish.com` enabled in Cloudflare Email Sending. The scheduled job retries pending notifications as one reminder.
