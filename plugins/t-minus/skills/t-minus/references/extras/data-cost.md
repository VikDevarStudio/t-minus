# Data Cost: What One Visit Costs on a Prepaid Phone Plan
**Phase:** C UX and flows, performance (with `polish-and-flows.md` slow-network checks and `live.md` page weight)
**Applies when:** the app has public or customer-facing web pages, especially for markets where many people pay for mobile data per GB
**Helper:** `node <skill-dir>/scripts/tminus.mjs data-cost <project-dir>` (add `--price-per-gb <amount> --currency <code>` for money)

Why it matters: a 6 MB landing page is slow on a weak connection and costs the visitor real money on a prepaid plan. Turning megabytes into the local price makes the cost concrete for the owner.

## What the helper does
- Weighs the main entry pages from files on disk: the HTML (including a Django/Jinja parent template) plus the scripts, styles, images and fonts it references, and the fonts and images those stylesheets pull in. It reports MB on disk and an estimate over the wire with text compressed, and the biggest files.
- Flags images over 300 KB, script files over 300 KB, and fonts that are not woff2, across all static and built files.
- Converts to money only when you pass a price. It has no built-in prices.

## Manual steps
1. Build the app first (`npm run build`), so the helper weighs what users really download. Without a build it weighs the source files and says so.
2. Look up the current price of prepaid mobile data in the owner's main market (a common operator's package page), note the date and the source, and pass it as `--price-per-gb` and `--currency`. Never invent or remember a price.
3. Confirm on the running local copy: browser network panel, cache disabled, a slow mobile throttle profile. Lazy-loaded chunks, API data and third-party scripts are not counted by the helper; add them from the network panel.
4. Fix the biggest files first (images are usually most of the weight).

## Proving a fix
Re-run the helper and the network panel: MB per first visit and the cost per 1000 visits both fall, and no file is flagged.

## In the report
A line per main page: "about X MB per first visit = Y <currency> per visit, Z per 1000 visits (price from <source>, <date>)", the five biggest files, and the flagged assets with their fix.
