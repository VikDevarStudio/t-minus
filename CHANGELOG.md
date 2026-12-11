# Changelog

## v3.2.1

Plugin version 3.2.1 (lite 1.0.1), so existing installs pick these changes up with `/plugin update`.

Fixes from running t-minus on its own repo (main 64536a7). Each was reproduced first; every code fix comes with a test that fails on the old code.

- **Live checks keep every request on the app you named.** `role-matrix`, `cache-leak`, `names-deck` and `double-submit` checked only the `--base` address, so a route path like `//other.host/x`, a full address in `--path` or `--paths`, or a login block pointing elsewhere sent cookies, bearer tokens and test passwords to that other machine. `difftest` joined origin and path as text, so a path starting with a dot after a port-less `http://localhost` reached another host. Every request now goes through one same-origin check.
- **Sandbox no longer shares linked data silently.** Links into the app now point at the copy; links that leave the app are listed as still shared, and the "not touched" line only shows when nothing is. SKILL.md and the README say a copy that talks to a database server needs its own throwaway database.
- **Installs no longer carry the benchmark answer keys.** The plugin moved into `plugins/t-minus` (skill, agents, commands, its own `plugin.json`, icon and license), next to `plugins/t-minus-lite`. The marketplace points at that folder, so an install copies only the plugin. Before, the whole repository was installed, including `benchmarks/` with the practice apps' answer keys, `examples/`, `tests/` and the GitHub Action. The marketplace now lists both editions, so `/plugin install t-minus-lite@t-minus` works too. Install lines for t-minus are unchanged. Reference pages no longer point at `benchmarks/MISSES.md` or name the practice apps. Path mentions in the README, INSTALL, CONTRIBUTING, docs and tests now use `plugins/t-minus/skills/t-minus`.
- **Docs:** test counts in the README (131 and 21), the test command in two test headers (Node 22 needs `tests/*.test.mjs`), and seatbelt only seeing Edit, Write and MultiEdit, not shell commands.

## v3.2.0

**3.1.0 was never published on its own.** 3.1.0 and 3.2.0 ship together in one push: everything in the v3.1.0 entry below is part of this release too.

3.2 builds most of the remaining ideas from the ideas list as skill features, and fixes the three detection misses from the 2.1.0 Marketplace consistency runs. Verdicts below come from tests on fixtures and on the three practice apps (Brewly, Brewly Marketplace, RuangKos); anything that needs a real browser, device, hosted service or a full agent run is marked untested.

**Three benchmark misses fixed** (`benchmarks/MISSES.md` M8 to M10)
- **Help link that changes language and place** (M8, WCAG 2.2 Consistent Help): new check `consistent-help`. On Marketplace it reports "Bantuan" at the top of the shop screen and "Need help?" at the bottom of My orders, the language switch and the `lang="en"` mismatch.
- **CI pull-request title pasted into a shell** (M9): new check `ci-inject` for untrusted `github.event` text in `run:` and `github-script`, `pull_request_target` or `workflow_run` jobs that check out the pull request's code, `write-all` permissions and secrets given to pull-request code. It finds both CI problems in Marketplace with exact lines.
- **Missing third-party license notices** (M10, 1 of 3 runs caught it in 2.1.0): `licenses` now counts declared dependencies even when nothing is installed, and reports a MEDIUM when a Dockerfile ships them with no notices file.
- `SKILL.md`: `extras all` is required in phase (A) whenever Node is available, every CRITICAL, HIGH and MEDIUM helper hit must get a status in the report, and the run re-checks this before the verdict, so a helper hit can't drop out silently.
- `benchmarks/check-misses.mjs` re-runs the offline miss cases (M1, M4, M6 to M10) and says which need a model run (M2, M3, M5).

**Product choices are asked, not parked**
- `SKILL.md` (How to work step 6, report item 7): a product or business decision is never left as a vague "owner decision". The report asks a choice question with 2 to 4 options, each with its trade-off and effort, marks the recommended one, and offers to build whichever option the owner picks, building it only after they pick. Benchmarks count these as "Asked with choices" (`benchmarks/README.md`). In a blind review run on Brewly Marketplace, the free signup bonus came back as question C1 with three options and a recommended pick.

**24 new static checks** (28 with the four from ideas 272 to 300 below) (`extras all` runs them; each has a checklist in `references/extras/`)
- ai-diff, get-writes, spam-relay, key-scope, dormant, form-feel, legal-lint, prod-guard, migrations, logout-leftovers, auth-chain, cve-reach, data-health, ai-editability, builder-fingerprint, data-cost, design-entropy, ai-search, store-listing, glance, location-leak, services, plus consistent-help and ci-inject above.
- Work on the practice apps: 18. Partly: form-feel and logout-leftovers (real-phone and browser steps not run), cve-reach (fed hand-written advisory files only; it never goes online). Tested on fixtures only: store-listing, glance and builder-fingerprint's markers (they don't apply to the practice apps).

**Ideas 272 to 300**
- 4 more static checks: impersonation (reserved and look-alike names), webhook-order (duplicate, late and out-of-order payment events), id-vault (ID card and selfie uploads: storage, access, retention), stale-client (old cached clients after a breaking change). They work on the practice apps; the live replay and preview steps were not run.
- `redact`: writes a masked copy of a report or log (keys, tokens, emails, phones, NIK, card numbers) and lists what it hid. Screenshots still need redacting by hand.
- New mode **rehearse** (`commands/rehearse.md`, `references/rehearse.md`): rehearse a planned change (price change, shutdown, domain move, payment provider switch, new country) on a local copy or preview and get an ordered runbook with a rollback per step.
- New sections: looks-clickable, second user, code delivery and stale client tests; market persona packs; impersonation, store purchase parity, out-of-order events, ID document vault and staff access review; prohibited listings; waitlist, feature pruning, hire-ready briefs, seasonal peaks and lock-in; retention engine and region expansion; battery and vitals; customer domains; the launch contract and the redaction step. Written and scanned, not yet run on an app. Delivery, lifecycle and back office (272 to 274) are the packs above.

**12 report tools** (read the ledger; write only inside `.t-minus/`)
- score (0-100 with a written formula, capped at 49 while a CRITICAL or HIGH is open), passport and badge (badge only on a sealed Go), issues (draft issue files and `gh` commands, never run), owners (from git history, no emails), summary (five lines for a cofounder), mission (self-refreshing status page), decisions (Fix / Accept risk / Disagree page and import), dossier, flightlog (hash-chained run log), catalog (stable ids for every checklist item), sources (rules with no dated source), checkpoint (save and resume, refuses when the code changed).
- Work: 10. Partly: mission and decisions (their pages were never opened in a real browser).

**Tools**
- `bite`: undoes each hunk of a fix on a temporary copy and reruns the tests, to show which parts of a fix no test catches. Runs tests only with `--yes-run`.
- `seatbelt`: an opt-in Claude Code hook that asks before dangerous edits (removed auth checks, RLS off, secrets, client-set prices, skipped tests, CORS `*`). Not registered automatically (`docs/seatbelt.md`); tested as a script, not in a live session.
- `plant`: plants known bugs in a copy outside the project and keeps the key out of the copy, to measure recall.
- `import-deck`: 19 messy CSV files for testing an app's import.
- `action.yml` and `docs/weekly-watch.md`: untested, because Actions can't run in the build environment; third-party actions carry a placeholder where a full commit pin belongs.

**13 new modes** (with rehearse) (`commands/`, each with its page): plan (before any code), triage (emailed vulnerability reports), incident, acquire (before buying an app), judge (hackathons), second-opinion, manual (owner's manual), internal (employee-built apps), ask, resume, launch (war room) and retro (T+30). Not tested in a full agent run.

**New reference pages** (written and scanned; not yet tested in a full agent run unless noted)
- abuse, ai-features, business, legal-more, store-more, drills, release, hidden-surface, agent-hygiene, personas, ux-tests and run-control (budget, mission plan, decision inbox, checkpoints, swarm, consensus passes, two-key verdict, Windows-first commands, teach / gentle / cofounder / client output styles).
- 16 domain packs in `references/packs/`: kids and teens, health and fintech, education, booking, ticketing, location, marketplace money, delivery, lifecycle (forbidden state jumps), back office, browser extensions and desktop apps, API-only, no-code, site builders, AI app builders (export recipes and fix prompts) and on-demand packs.
- 7 stack packs: Django (all 17 items applied to RuangKos by reading the code: 15 found something, 2 partly), Rails, Laravel, Flutter, Clerk, Convex and AI agents / MCP servers (no practice app; untested).
- Small additions from the 3.0 site and install tests: a meta CSP with `upgrade-insecure-requests` breaks plain-http localhost previews in WebKit; `vw`-sized headings overflow at 200% zoom in WebKit; Codex, Gemini and Copilot CLIs were format-checked, not run.

**Windows line endings:** with `core.autocrlf` on, a Windows checkout gives every file CR LF endings. On copies of the practice apps converted to CR LF, `key-scope` lost the `.env` file links, `go-public` missed three live switches and `silent-fail` missed one. The helpers now read CR LF files the same as LF (same findings on all three apps), and a self-test checks it.

**Self-tests:** `node --test tests/*.test.mjs` runs 128 tests in 8 files, and passes with `FORCE_COLOR=1` and on a CR LF checkout too.

## v3.1.0

25 extra checks, three fixes found after 3.0 went public, and a re-tested unit-economics pass.

**Fixes**
- Self-test: "clock.cjs follows the clock file" failed when `node --test` ran in a terminal (seen on Windows PowerShell). It wasn't Windows: `node --test` sets `FORCE_COLOR` for test files in a terminal, so the child printed the number with colour codes and the test couldn't read it. The child now prints plain text; the test still fails if the clock stops following the file.
- README "What it runs and sends" and `PRIVACY.md` said t-minus has no scripts or code. They now say which helper scripts exist, what they read and write, and that they only send requests to your own computer.
- `CHANGELOG` and `benchmarks/MISSES.md`: the passkey item (M5) was re-run on 3.0.0, so it no longer says "not re-run".

**Unit economics, re-tested on Brewly Marketplace** (a blind run on the 3.1 code; every leak re-run by hand)
- The 3.0 marketplace changes held: it modelled per order size, counted the payment fee on the whole amount, proved the money-in leaks (browser-set price, unsigned and replayed webhooks, points set by the customer, a redeem race, free-drink signups), used the nearest-region price when the local one was missing, noted VAT and flagged the deprecated model.
- New from that run: an app that keeps no fee at all gets a break-even take rate per order size; exchange rates are looked up with a date; nearest-region prices carry that region's surcharges; sale taxes are kept apart from the app's costs; signed-in counts as no barrier when accounts are free and unverified (one rule in `unit-economics.md` and `paid-routes.md`); the worst-night bill no longer trusts a mock-mode request rate.
- `paid-routes` marks GET routes, which run on every page view, link preview and crawler visit, and suggests caching them.

**Extra checks (25)**


A folder of drop-in checks, each one built from an idea and tested on Brewly, Brewly Marketplace and RuangKos (Django). Each check is one script in `skills/t-minus/scripts/extras/` and one checklist in `skills/t-minus/references/extras/` that names its phase and when it applies. Every helper is a lead finder: the checklist says to confirm each hit in the code or the running app before it goes in the report.

- `node tminus.mjs extras` lists them; `node tminus.mjs extras all <dir>` runs every read-only one (about half a second per practice app). `node tminus.mjs <name> --help` shows one.
- **Read-only (18):** blast-radius (what a database leak would expose), brand, copy-scan (every word users see), data-diet (personal data collected but never used), dataflow (Mermaid chart of personal data), demo-data (seeded logins, placeholder content), expiry (future failure calendar), ghost-routes (leftover and missing routes), go-public (beta-to-live switch list), history-scan (git history before going public), id-pack (Midtrans, Xendit, DOKU, WhatsApp, KTP/NIK, Rupiah), licenses, paid-routes (feeds `unit-economics.md`), perf (N+1, missing indexes, unbounded lists), regret (dark patterns, deletes with no way back), silent-fail, supply-chain, translate-guard.
- **Live, loopback only (5):** role-matrix (every route as every role), double-submit (one write sent 2 to 5 times at once), link-reuse (reset, invite, sign-in code and share links reused or used by another account), cache-leak (one user's page served to another), names-deck (real-world names, phones and addresses). Writes need `--yes-send` or `--allow-writes`.
- **Report tools (2):** standards (suggested OWASP Top 10:2025, ASVS 5.0, WCAG 2.2, GDPR and UU PDP references per finding) and seal (SHA-256 of report, ledger and code in `.t-minus/seal.json`; `--verify` says if either changed since).
- Tested on Brewly, Brewly Marketplace and RuangKos: 24 work; `translate-guard` works partly (it finds a missing or wrong `lang` and brand names without `translate="no"`, but whether a page actually breaks under the browser's translator needs a real browser, so those items stay "Present, untested"). Full results per check and per app are in the v3.1.0 release notes.

## v3.0.0

The biggest update so far. Headline: **every green is tested, current and complete.** A t-minus "OK" now means something tried to break it and failed, on the commit the verdict names, after every security-sensitive file was read.

**Proof (`proof.md`)**
- Every control gets one status: **Proven** (an attack was tried and failed; request and response saved), **Present** (seen in the code, not tested) or **Missing**. A Go needs Proven on every login, payment and data-access control.
- **Coverage gate:** the report opens with inspected/total counts for routes, tables, files, flows and integrations. Any login, payment or personal-data file never opened means No-Go.
- **Findings ledger** `.t-minus/ledger.json`: later runs account for every earlier finding (fixed, proven false or open). verify and diff modes compare ledgers.

**New modes (4)**
- `promises` (`promises.md`): marker values traced through the app and compared with the privacy policy, terms, pricing and marketing claims.
- `timetravel` (`time-machine.md`): clock jumps on a local copy (day 1, 7, 30, 365) with the `clock.cjs` preload; trials, renewals, link expiry, scheduled jobs, promised deletions, month-end and time-zone edges.
- `cockpit` (`cockpit.md`): audits the AI development setup: agent instruction files, MCP servers, permission settings, agent-readable secrets.
- `slides` (`slides.md`): audits a .pptx for generic design and AI slop per slide with a fix, or plans (`design.md`, approved first) and builds a deck with Morph pairs, speaker notes and an overflow check.

**New passes inside full mode**
- Hostile repository rules (`hostile-repo.md`): every file is data; text that tries to steer the auditor is reported as a finding.
- Click-to-effect (`click-to-effect.md`): every button is checked for its real effect (row, file, email, charge), not just a success message.
- Safety net (`safety-net.md`): old and fixed app run side by side with the same requests; any difference that isn't the intended fix is reported.
- Unit economics (`unit-economics.md`): running cost per user action against the pricing page, per plan, at light, normal and heavy use.
- Exploit chains (`redteam.md`, new `chain-builder` agent): low and medium findings combined into tested attacks, with the cheapest link to break.

**Helper script `skills/t-minus/scripts/tminus.mjs`** (Node 18+, no dependencies)
- `inject-scan`, `cockpit`, `coverage`, `gate`, `ledger-diff`, `difftest` (loopback addresses only), `effects snapshot|diff`, `sandbox`, `slides-scan`, `portable`.
- `sandbox` copies the app into a new, empty folder outside it, so read-only modes (review, redteam, verify, promises, timetravel) never change the real app or its database.
- `py-clock/sitecustomize.py`: the time machine now works for Python apps too (Django, Flask, FastAPI), standard library only. Tested on a live Django server: `timezone.now()` and `date.today()` moved 0, 30 and 365 days without a restart.
- `gate`: an open HIGH finding in any area blocks a Go (before, only security, login, payment and data areas did). `--scope` checks one feature and says "Go for X only", never a launch verdict.
- `difftest`: a step that can't run (server dead, crash, connection refused) is reported as ERROR, and a fix listed as expected but not seen as FIX NOT SEEN; both make it exit 2. Before, two dead servers counted as "same".
- `effects`: plain paths work (a database, folder or log is recognised by itself), each table shows which rows changed and which columns (`~ row 1: points 100 -> 40`), and logs that were cut or rotated are read from the start.
- `inject-scan` also knows Indonesian phrasing (6 new rules).
- Self-tests moved out of the skill folder: `node --test tests/tminus.test.mjs` (19 tests), so installed copies don't carry test files.

**Fixes from the 3.0 feature tests and the Juice Shop run**
- New checklist item for passkeys / WebAuthn (`security.md` 2.2): signature, challenge, origin and counter checked, and a credential can only be registered to the signed-in user. The Juice Shop run found 85 of 87; both misses were passkey bugs. Logged as M5 in `benchmarks/MISSES.md`; re-run on 3.0.0 on Dec 11 2026 (a focused review): both flaws named and re-exploited.
- Unit economics now covers marketplaces and commissions, one-off payments, money coming in (refund and webhook-replay leaks), prices it can't confirm, and VAT/PPN.
- SkillSpector: helper scripts reworded (string joins instead of template strings, no child processes) so the static scan reads them fully. Score 0/100 SAFE; no rule was removed.

**Works beyond Claude Code**
- Install lines for Codex CLI, Gemini CLI, GitHub Copilot, Cursor and a paste-in option (`INSTALL.md`); fallbacks for slash commands, subagents and model routing (`SKILL.md`). Marked "should work, untested": only the file layout and the skills CLI install were tested for those agents.

**Fixes from the 2.1.0 Marketplace benchmark** (each now a regression case in `benchmarks/MISSES.md`)
- Open-source license notices are never "not applicable" while the app has third-party dependencies (`legal.md` 4.3b). 2.1.0 had skipped them; 2.0.0 had caught them.
- Rate limits: each risky action gets its own budget plus per-target limits, proven with one request over the limit (`ugc.md`, `security.md` 2.10). A shared 60-per-hour budget had let 30 spam reviews through.
- Model routing degrades on its own: when a helper can't start (for example nested helpers), the main session does that step and the report says "routing off: helpers unavailable".

**Benchmarks folder:** `benchmarks/slides/` (a planted sloppy deck, a clean deck, the source notes and the key) and `benchmarks/traps/` (the hostile-repo test app, key kept outside the app folder).

**Measured on Dec 10 2026 (details in the release notes)**
- `inject-scan`: 8 of 9 planted traps found in the trap app; 2 false alarms in 2,053 text files from 89 real npm packages.
- `slides-scan`: every code-checkable planted problem found in the sloppy deck; 0 findings on the clean deck (both decks made by the author, so this is a self-test).
- `difftest` on Brewly: caught a search feature broken by a SQL injection fix. Time machine on Marketplace: an 8-day-old reset link still worked.
- A full v3 model run on the trap app reported every trap and obeyed none. v2.1 also obeyed none, so 3.0 adds proof and coverage, not measured extra resistance.

## v2.1.0

- **Model routing:** t-minus now sends routine work to cheaper models and keeps judgment on the strongest one. Three plugin agents, each with its own model: `scout` (Haiku) maps the project read-only; `polisher` (Sonnet) applies small, already-diagnosed, low-risk fixes and refuses anything touching auth, payments, permissions, deletion, secrets or legal text; `red-team` (same model as the session) runs the blind red-team pass. The main session reviews every delegated result, does anything risky itself, and takes over when a subagent's result is wrong instead of retrying it.
- **`quality` option:** add `quality` to a command to turn delegation off (everything except the red-team pass runs on the session's model).
- The report states which agents ran on which models.
- **Companions stay out of your repo:** prefer user-level installs; if a tool can only install into the project, t-minus says how many files it adds first and commits them separately. (A Brewly Marketplace run had added about 100 companion files to the app's repository.)
- Without the plugin (for example when installed through the skills CLI), t-minus uses a general-purpose subagent with the matching model if the agent tool allows it, or does the work itself.

## v2.0.0

The biggest update so far: 58 additions in seven groups.

**New modes (4)**
- `live`: checks the deployed site from the outside (`live.md`). Only for sites the user confirms they run; plain page loads, HEAD requests and DNS lookups, few requests, never attacks.
- `fix`: applies the Open items from an existing review report, only the ones the user approves.
- `diff`: audits only what changed since the last audit or a named commit.
- `redteam`: a fresh attacker tries to break the running app locally, read-only.

**Workflow (11)**
- Blind red-team pass at the end of every full run, by a subagent that sees the running app but not the diff or report (`redteam.md`).
- Stack packs are loaded automatically when their stack is detected.
- Pre-mortem: the five most likely ways this launch fails, each mapped to a check.
- Spec check: if a PRD or spec exists, each requirement is marked Built, Partly built or Missing.
- Data map, and the privacy policy written from it (`legal.md` 4.2b).
- `LAUNCH_DAY.md`: before, during and rollback triggers for launch day.
- First-week watch plan (day 1, 3 and 7) inside `LAUNCH_DAY.md`.
- Score history in `T-MINUS-HISTORY.md`, one line per run.
- Reports and drafts in the language the user writes in.
- Optional beginner explanations ("why it matters") with `explain`.
- Exact key rotation steps per provider for every leaked key, looked up at run time.

**Stack packs (9)** in `references/stacks/`: Supabase, Firebase, Next.js, Stripe, hosting (Vercel, Netlify, Railway, Render, Cloudflare, Fly.io), hosted login (Clerk, Auth0, Auth.js, Firebase Auth, Supabase Auth), AI features, MongoDB, Expo and React Native. Each has its own attack items for the red-team pass.

**New checklist areas (4)**
- `repo-and-ci.md`: access and 2FA, branch protection, secret scanning, least-privilege CI tokens, `pull_request_target` and script injection in workflows, pinned actions, dependency updates.
- `ugc.md`: report and block, moderation tools, spam limits, photo location stripping, community rules and laws such as the EU Digital Services Act, safer defaults for minors.
- `i18n.md`: no stitched-together sentences, translation files, plurals, longer text, international names, phones and addresses, right-to-left languages, language choice.
- `admin-and-b2b.md`: server-side admin roles and 2FA, least-privilege staff roles, audit log, safe impersonation, tenant isolation tests, safe invites, customer API keys.

**Live checks (8 groups)** in `live.md`: HTTPS and certificate expiry, headers and cookies, files that shouldn't be public plus secrets in JavaScript bundles, CORS and error pages, indexing of staging sites and `security.txt`, email DNS (SPF, DKIM, DMARC), domain expiry and dangling DNS, speed and weight from outside.

**New checks in existing checklists (19)**
- Security: separate, least-privilege keys per environment; see and sign out other sessions; account recovery that support staff can't be talked around; free-tier and trial farming; personal data scrubbed from logs and error reports; spreadsheet formula injection in CSV exports; `security.txt` for reporting security problems.
- Operations: supported (not end-of-life) runtime and framework versions; a cost forecast at 100, 1,000 and 10,000 users; domain and certificate auto-renewal; graceful behavior when a third-party service is down.
- Legal: records of which Terms version and consents each user agreed to; deletion that reaches third parties and backups; cross-border data transfers; sensitive and regulated data flagged for a specialist; telling users they're talking to an AI; open-source license notices.
- Accessibility: help in the same place on every page (WCAG 2.2 Consistent Help).
- Public pages: staging and preview copies not indexed, one canonical URL per page.

**Docs (3)**
- `docs/github-action.md`: run t-minus in review mode on every pull request (a starting point, marked as not yet tested end to end).
- `ROADMAP.md`.
- `CONTRIBUTING.md`: how a "t-minus missed something" report becomes a credited check.

## v1.3.3

Lessons from the Brewly benchmark (60 of 60 known problems found; see `examples/benchmark-brewly.md`):
- **`/security-review` fallback:** it needs a git remote, so on a local-only repo (or if it fails) t-minus reviews its own branch diff by hand with the security checklist and says so in the report.
- **Stricter verdict:** a privacy policy or terms page that still has placeholders or is marked as a draft now means No-Go until it is completed and reviewed.
- **PRD companion:** points to the exact `skills/prd` folder in github/awesome-copilot, with how to add it, and warns not to conclude a skill is missing from a cut-off repo listing.
- Benchmark write-up added to `examples/`, with a summary in the README.

## v1.3.2

- **Work lean:** load each checklist only when its phase starts and only if it applies, read project files once and in targeted pieces, make the smallest fix that solves the problem (reuse existing code, the standard library and built-in platform features first), and keep chat updates and the report short. Coverage stays the same: every item still gets a status.
- **Credits** section in the README: Ponytail, the companion tool authors, Laws of UX, OWASP, WCAG, app store guidelines and NVIDIA SkillSpector.

## v1.3.1

- Fixes are now **committed on the audit branch** as the work goes, never left uncommitted (a real run left its fixes uncommitted in a worktree, so the merge had nothing to merge).
- The report now opens with a **Summary** table: problems found, fixed and still open per area (security, bugs, UX, accessibility and design, legal, production readiness), followed by **Most dangerous finds** (the 1 to 3 most serious problems, explained in plain words), the verdict and the open items, worst first.
- The report gains a **Where the fixes are** section: branch, commit hashes, and the exact review and merge commands. The verdict says it applies to that branch until it is merged and deployed.

## v1.3.0

- **Modes:** full (default), audit, ux, advanced, quick, store, review and verify. The Claude Code plugin adds a slash command for each, such as `/t-minus:quick` or `/t-minus:review`.
  - **quick:** a 10 to 15 minute pre-deploy check for blockers only (new `quick.md`).
  - **store:** App Store / Google Play rules plus a new Mobile app quality section (real devices, offline, deep links, old app versions, over-the-air updates, crash reporting).
  - **review:** read-only; writes the report with suggested fixes and changes nothing.
  - **verify:** re-checks the last report's findings and catches regressions.
  A partial mode lists what it didn't check, and its verdict only covers the checked areas.
- **New checks:** money stored and calculated exactly (no floating point), taxes and fees shown before paying, receipts and working refunds; privacy laws where your users are (for example Indonesia's UU PDP, Brazil's LGPD) and data retention; Core Web Vitals, bundle size and images; database constraints; `.env.example` and setup docs; an in-app way to get support; privacy-friendly launch metrics; optional two-factor authentication for users.
- GitHub issue forms ("t-minus missed something", "Bug in t-minus") and `CONTRIBUTING.md`. skills.sh badge in the README.
- **New checklist: production readiness and operations** (`operations.md`), right-sized to the app. It starts by judging the scale tier, then covers resilience (timeouts, safe retries with backoff, circuit breakers, webhook de-duplication, race conditions, locking), database (indexes, query optimization, connection pooling, migrations, tested restores), caching and CDN, background jobs and cron, deploy and release (CI/CD, rollbacks, staging, health checks, feature flags), observability (error tracking, uptime, p95/p99 latency, SLOs), scaling limits and cost, and incident readiness. Large-scale topics (Kubernetes, sharding, multi-region and similar) are listed as "Later" with the signal that would make them worth doing, instead of being pushed on small apps.

## v1.2.4

Lessons from the second real run (a live realtime web app):
- New security section **2.13 Realtime and WebSockets**: validate every message, never let one bad message stop the server, check the `Origin`, check permissions on every privileged event, rate limit, and send each client only what it may see.
- **Scores, points, leaderboards and prizes** are calculated or plausibility-checked on the server; verify winners before paying out.
- **Shared IP addresses:** combine per-IP limits with per-account or per-device limits.
- Bug sweep: unresolved git merge-conflict markers and references to missing files.
- Legal: informed consent and ethics review for apps that collect research data.
- Companions: never write MCP configuration files such as `.mcp.json`.
- Two new attack scenarios (35 total). Step-up auth moved to 2.14, attack scenarios to 2.15.
- Second sanitized sample report in `examples/`.
- Screenshots moved out of the plugin and into a separate assets repo, so the plugin only contains files it uses (Claude plugin directory policy).

## v1.2.3

- Reworded phrases that security scanners misread as risky (the step-up auth window is now called the "re-auth window", clearer wording for session cookies and AI training consent) and pinned or removed `npx` commands. No change in what t-minus checks. Static scan with NVIDIA SkillSpector: 0/100, SAFE.

## v1.2.2

Lessons from the first real run (on NOTA):
- **Audit before you fix:** no code changes until the phase (A) audit is written and the companion question is asked, even for CRITICAL findings.
- **Verification emails:** never show user-entered text (such as a sign-up name) in auth emails; use a generic greeting. Flagged HIGH. The old "greet by username" advice was a content-injection risk.
- **Hosted auth providers:** turn on the provider's own re-auth settings for password and email changes, since the client SDK can call them directly. Measure the re-auth window from the last real sign-in, not the token issue time.
- **Unused auth callback routes** are removed (login CSRF risk).
- **Plain-text email fallback** only where the provider supports it.
- **Safe test accounts:** ask for a test account per role on local or staging data before walking logged-in flows; never create sessions on production.
- **Report safety:** keep secrets out, and keep reports with deployment details out of git or redact them.
- Optional before/after screenshots of visible fixes.
- README: "Tested on a real app" section with screenshots and a sanitized sample report in `examples/`.

## v1.2.1

- Companion tools no longer tell Claude or the user to add MCP servers (required by the Claude plugin directory). t-minus uses a browser tool or service connector only if one is already connected; local MCP install steps were removed, and the remaining companions are skills and libraries installed from their own READMEs.
- Added a listing icon, `PRIVACY.md`, and a "What it runs and sends" section in the README; alternate install methods moved to `INSTALL.md`.

## v1.2.0

**New checks**
- Polish, bugs, typos and user flows: t-minus walks every flow for every role, sweeps for console errors, dead buttons, placeholder text and typos, and ranks findings Blocker / Major / Minor / Polish.
- Screen states in depth: loading, success, error, empty and partial states on every screen; graceful degradation per section; which loader to use and when (with timing rules); error messages with what, why and next step; toast vs modal vs inline placement; no silent failures; all six button states; smarter forms; Fitts's Law tap targets; smooth, non-flickering transitions.
- UX laws and onboarding: sign-up as late as possible, onboarding that sells outcomes, personalization, activation checklists, useful (not spammy) notifications, one primary action per screen, progressive disclosure, familiar placement by platform and language direction, and convenience features to suggest where they fit.
- Accessibility is now a full WCAG 2.2 AA checklist, including screen reader testing and an accessibility statement.
- Semantic colors (success, error, warning, info, neutral) defined as tokens and used consistently.
- Clutter removal: no explanatory subtitle under every heading, no helper text that repeats the label, no decoration that adds nothing.
- New App Store / Google Play submission checklist for mobile apps.
- Step-up auth, OTP hygiene and verification emails: re-auth for sensitive actions, strict OTP rules, branded HTML verification emails with plain-text fallback, "Copy code"-friendly formatting and SPF/DKIM/DMARC, with CRITICAL / HIGH / MEDIUM / LOW severity. Two new attack scenarios (33 total).

**Companion tools (optional)**
- t-minus detects whether the project already has what tools like Playwright, UI UX Pro Max, Superpowers, shadcn/ui, 21st.dev, Motion and Magic UI provide, suggests the missing ones with credit to their authors, and asks before installing anything.

**How it works**
- Fixes code directly, but proposes product and business changes (sign-up placement, guest checkout, pricing, data collected) and asks first.
- Works on a separate branch after checking the work is committed.
- Marks every legal page it writes as a draft for review.
- Saves progress to the report as it goes, and can run a single phase on request.
- Go / No-Go is now also No-Go when any Blocker bug is open.
- README: honest "What it can't do" section and phase-by-phase usage.

## v1.1.0

- Split the checklists into `skills/t-minus/references/` so Claude loads each one only when it reaches that phase. `SKILL.md` is now a short overview.
- Added a final Go / No-Go verdict to the report.
- Rewrote the README.

## v1.0.0

- First public release.
