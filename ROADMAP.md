# Roadmap

What's planned for t-minus, roughly in order. Want something moved up, or want to build one? Open an issue.

## Next

- **A second playground on the most common AI-built stack:** a deliberately broken Next.js + Supabase + Stripe app with a verified answer key, to test the stack packs the way Brewly tested the core checklists. Every planted problem will be confirmed working before it goes in the key.
- **Benchmarks on real open-source apps** (with their maintainers' permission), not just test apps.
- **A small local load test recipe** that needs no downloads: a short script that simulates a few dozen users on the main flow of a local copy, to catch crashes and race conditions.

## Later

- **More stack packs:** PlanetScale and Neon (Django, Rails, Laravel, Flutter, Clerk and Convex landed in 3.2).
- **Regional legal packs** with more depth: Indonesia (UU PDP and its implementing rules), the EU, US state privacy laws.
- **An HTML version of the report** that is easier to share with non-developers.
- **Rules tests for Supabase and Firebase:** ready-made test templates that check row-level security and security rules.
- **Translations of t-minus itself.**

## Maybe

- A comparison mode that runs the same checks on two branches and shows what got better or worse.

## Done in 3.2.0

Ships together with 3.1.0 in one push. 24 new static checks, 12 report tools, `bite`, `seatbelt`, `plant` and `import-deck`, fixes for the three 2.1.0 benchmark misses (help link, CI title, license notices), 12 new modes, abuse / AI-feature / business / legal / store / drills / release / hidden-surface / persona / UX-test pages, 16 domain packs and 7 stack packs. See `CHANGELOG.md`.

### Known gaps in 3.2.0

- **Most new pages and modes have not been through a full agent run yet.** The scripts are tested on fixtures and the three practice apps; the pages are written and scanned.
- **Browser and device steps** (persona tests, state gallery, form feel on a real phone, mission and decisions pages) need a real browser or device and are marked untested.
- **`action.yml` and the weekly watch** can't run in the build environment; pin each third-party action to a full commit before use.
- **Rails, Laravel, Flutter, Clerk, Convex and AI-agent packs** have no practice app yet.

## Done in 3.1.0

25 extra checks (18 read-only, 5 live on your own computer, `standards` and `seal`), the terminal colour fix for the self-tests, accurate "What it runs and sends" and privacy pages, and unit-economics rules for zero-fee marketplaces, currencies and mock-mode request rates. See `CHANGELOG.md`.

### Known gaps in 3.1.0

- **`translate-guard` works partly:** whether a page crashes or freezes under the browser's translator needs a real browser; without one those items are reported "Present, untested".
- **Extra checks tested on three practice apps only** (two Node, one Django). Flask, FastAPI, Xendit, DOKU and WhatsApp rules were tested on small fixtures.
- **Unit economics** is still a model with written assumptions, not a bill. Real dollar cost per t-minus run and model routing were not measured in this environment.

## Done in 3.0.0

Proven / Present / Missing statuses, the coverage gate, the findings ledger, hostile-repo rules and scanner, promises, time machine, cockpit and slides modes, click-to-effect, safety net, unit economics, exploit chains, helper self-tests and install paths for other agents. See `CHANGELOG.md`.

## Next after 3.0

- **Run t-minus inside Codex CLI, Gemini CLI, Copilot and Cursor** and replace "should work, untested" with real results.
- **Sealed benchmarks with false-alarm scoring:** publish a hash of each answer key before a run, and add clean, well-built apps so false alarms are counted next to recall.
- **Slides judgment tests by other people:** decks made by someone other than the t-minus author, scored against their own key.

### Known gaps in 3.0.0

- **Passkeys / WebAuthn:** re-run on 3.0.0 on Dec 11 2026 (a focused review, not a full Juice Shop sweep): both flaws named and re-exploited.
- **Prompt-injection scanner languages:** `inject-scan` knows English and Indonesian. Other languages rely on the model reading the text.
- **Races that crash the app:** a double-redeem race can still crash a test server; it now crashes the sandbox copy, not the real app, and is reported, but t-minus can't always tell a crash from a refusal without reading the server log.
- **Unit economics** is a model with assumptions written down, not a bill. It needs the owner's real prices and traffic to be exact.

## Done in 2.0.0

Live mode, fix mode, diff mode, redteam mode, stack packs, the blind red-team pass, data map, pre-mortem, spec check, launch-day runbook, score history, report language, beginner explanations, repository and CI checks, user-posted content, languages and countries, admin and business customers, and the GitHub Action recipe. See `CHANGELOG.md`.
