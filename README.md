# Melvor 2 Wiki

Website: https://melvor2wiki.github.io/

Unofficial Melvor Idle 2 community wiki: items, recipes, sources, uses, skills, monsters and training guides.

Suggest an edit: https://melvor2wiki.github.io/#/suggest

Save Analyzer: https://melvor2wiki.github.io/#/save

Import a Melvor Idle 2 save (format versions 31 through 34) as a `.sav` or `.bak` file, or paste its exported save string, to compare training and gold routes, view account progress and inspect recorded loot. The file is decoded in the browser, which remembers only the latest import locally until you use Clear save or remove site data. The analysis page loads the same Brotli decoder for every user and sends no save-derived requests. Its binary layout is adapted from [melvor2sim](https://github.com/jtwilli/melvor2sim). Decoder and parser license notices are in `overrides/save-vendor/`.

Combat Simulator: https://melvor2wiki.github.io/#/combat-simulator (legacy links still work)

Compare two setups, compare compatible or owned weapons, and rank targets by XP, kills, loot or sampled deaths. The browser runs seeded normal-hit trials from full health. Fixed-duration single-monster trips carry health between fights and stop at the first death. Armour and timers reset per encounter; regeneration and finite supplies are not modeled. Advanced encounters use labeled benchmarks, and dungeon and Slayer totals combine component rates. See the separate Can I Idle? tool for worst-case checks.

Game data currently matches Steam build 27559172 (v0.11.9-alpha). The verified archives in `release/game-26886380.zip`, `release/game-27079290.zip` and `release/game-27559172.zip` update the original static release with extracted game data, refreshed artwork and updated registry-derived guide and monster tables.

Visitors submit directly without an account. Suggestions enter a private Supabase inbox through a write-only endpoint. One daily email digest is scheduled for 12:00 Europe/Rome, including daylight saving time. The digest is also sent when there are zero new suggestions, with the complete-history count and private inbox link. No email address, provider endpoint or private API key is published.

## GitHub Pages

This repository publishes through GitHub Actions. `python3 build.py` validates and reconstructs the static release into `public/`. The workflow connects the suggestion form to this repository using `GITHUB_REPOSITORY`, then publishes only the static website. No private API keys or personal save data are included. The CSP permits feedback requests only to the dedicated Supabase project; all game assets remain local.

## Inspect or preview

Run `python3 build.py`, then `python3 -m http.server --directory public 8787`. The release is split into base64 text parts for transport through the GitHub connector. `release-manifest.json` records its SHA-256 integrity. The complete client source is reconstructed in `public/`.

Training guides contain base action comparisons and selected-mechanic simulations. They are not a full account simulator or proof of globally optimal loadouts.

Game names and artwork belong to their respective owners. This is an unofficial community wiki. PT Serif is provided under its included OFL license.


Feedback UI sources: `overrides/public-suggest.js` and `overrides/suggest.css`. `feedback-config.json` contains the public submission endpoint. The form validates input, preserves text after an error, prevents accidental duplicate sends and includes a honeypot. The public endpoint enforces atomic rolling limits (5 per network identifier/10 minutes, 20 per identifier/24 hours, 100 globally/hour, 500 globally/24 hours) and deduplicates matching messages. Network identifiers are HMAC pseudonyms; no raw IP is stored in the inbox. Global limits and notification limits remain effective independently of client identifiers.

Database access is denied to anonymous and ordinary authenticated API roles. Maintainer access uses the project dashboard. Server code and SQL are in `backend/`; provider settings are stored privately in the database, never in this repository. New accepted suggestions trigger individual emails immediately after database commit via `backend/instant-mail.sql`. The previous daily digest is disabled; its records are preserved. Private delivery status is reconciled every minute; ambiguous outcomes are not automatically resent. The inbox retains all messages even when mail fails.

Reader-facing page sources are in `overrides/wiki-format.*`, `overrides/entity-pages.*` and `overrides/training-guides.*` and `overrides/training-reader.*`. Training tables cover levels 1Ã¢â‚¬â€œ99. Thirteen skills have calculated base XP/s, including Thieving success, stages and stuns. Other guides show actual unlocks and state when a full-cycle rate depends on additional systems. Boosters are grouped by XP, Action Time, Success and Accuracy, Action Progress, Resources and Other Bonuses on guide and skill pages. One-source upgrade comparisons use the supported formulas rather than editorial scores. See research/training-models.json for source hashes and Monte Carlo checks.

## SEO preview (isolated branch)

The static preview reuses the site's renderer to write HTML for the home, curated
guides, tools, categories and supported game reference pages. Clean directory URLs serve
complete HTML before JavaScript. Previous flat .html addresses redirect to the
new directories, retaining their query and fragment. The same browser app still handles saves, filters,
simulations and stateful fragment URLs. Legacy bookmarks switch to clean addresses before the game data loads, without a second page load.
Detail records have direct HTML addresses, including combat effects and recipe records. Supplemental
reference records are intentionally noindex and do not inflate the curated sitemap. Filtered and
interactive views without a dedicated page use a non-indexable view. Search text and personal view
settings stay in browser history instead of being sent as URL parameters.
A legacy bookmark retains its original state when opened; a copy of the clean
address by itself does not carry browser-only state.

Use Node 24, Python 3 and Playwright's Chromium. From this checkout:

```sh
npm ci
npx playwright install chromium --only-shell
python3 build.py
npm run prerender
npm run test:seo
```

For an isolated copy, rebuild from a clean output and run
`npm run prerender -- --preview`. It marks pages noindex and omits the public
feedback endpoint, analytics configuration, AdSense tag and Search Console
verification file. Serve the result over HTTP, not as file URLs. The opt-in
`CHROMIUM_PATH` overrides the executable for development. The branch workflow
uploads a test artifact only; it does not deploy to GitHub Pages.

The Pages deployment only runs from main and validates the production-format
artifact before releasing it. Verify old bookmarks, save imports, the sitemap
and live URL inspection after deployment. Never use the preview configuration
for the public site.
