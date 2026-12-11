# Future failure calendar: what breaks on its own, and when
**Phase:** C Reliability (next to `time-machine.md`)
**Applies when:** always; most apps name a runtime version, and many hold dates, model ids or lifetimes.
**Helper:** `node <skill-dir>/scripts/tminus.mjs expiry <project-dir> [--today YYYY-MM-DD]`

Why it matters: some failures need no bad deploy. A runtime reaches end-of-life, a promo end date passes, a model id is shut down, a certificate expires. The helper turns these into a dated list so the owner can put them on a calendar.

`time-machine.md` moves the clock to test behaviour; this file finds the dates first.

## Steps
1. Run the helper. Use `--today` only to test; the default is the real date. Severity: date passed HIGH, within 90 days MEDIUM, later INFO. A stale copyright year is LOW (it looks unmaintained but breaks nothing).
2. Runtime end-of-life: it reads Docker `FROM` lines, `.nvmrc`/`.node-version`, `engines.node`, CI `node-version`/`python-version`, `.python-version`, `runtime.txt`, `requires-python`, and the Django version in requirements/pyproject. The built-in table is as of 2026-12. Before you report a date, confirm it on nodejs.org/en/about/previous-releases, devguide.python.org/versions or djangoproject.com/download, and check other frameworks the app uses (Next.js, Rails, Laravel, Spring) on their own support pages by hand.
3. Check the platform too: the host's runtime setting (Vercel, Render, Heroku stack, AWS Lambda runtime) can be older than the code says. Ask the user or read the platform config file.
4. Hard-coded dates: the helper lists full dates that sit next to deadline words or comparisons, and years in comparisons. Open each. Seed data, migrations, tests and docs are skipped as data; skim seed data by hand if the app shows it to users.
5. AI model ids: each listed id is retired or scheduled. Look up the date and the replacement on the provider's deprecation page, and check ids that are not on the list the same way if the app depends on them.
6. Certificates: `.pem/.crt/.cer` files in the repo are parsed for their expiry date. Also ask about the domain's renewal date, payment-provider certificates, Apple push certificates and API keys with an expiry (the `live` mode checks the domain).
7. Lifetimes: hard-coded session, cookie, token, OTP and reset-link lifetimes are listed. Long-lived sessions or tokens (30 days or more) get LOW; add each lifetime to the time machine clock table.

## Proving a fix
- Re-run the helper (with the same `--today`): the item is gone or moved to INFO.
- For a runtime upgrade: the app builds and the tests pass on the new version, in CI and in the Docker image.
- For a date moved to config: a unit test with dates on both sides of it.

## In the report
A "Future failure calendar" table sorted by date: date, days from today, what breaks, file:line, owner action. Copy the next 12 months into `LAUNCH_DAY.md` under the first week checks as calendar reminders.
