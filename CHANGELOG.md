# Changelog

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
