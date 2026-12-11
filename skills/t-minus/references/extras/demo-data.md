# Demo data that would ship
**Phase:** C (Auth, UX and polish)
**Applies when:** always (any app with pages, seed scripts, migrations or a committed database)
**Helper:** `node <skill-dir>/scripts/tminus.mjs demo-data <project-dir>`

Demo content looks fine in development and embarrassing or dangerous in production: seeded admin logins with known passwords, fake reviews shown as real, example.com contact links, lorem ipsum.
Seed code often runs on every start or in a migration, so it reaches the live database without anyone choosing to ship it.

## Steps
1. Run the helper. It reads shipped files (pages, components, seed and setup code, migrations, fixtures) and samples SQLite files read-only. It skips tests, docs and `placeholder="..."` hints.
2. For each **seeded account** hit, find when the seed runs: every start, only when the table is empty, in a migration, or only in development. If it can run in production, log in on the running app with that email and password to prove it. A working admin login is a security finding (phase B), not polish.
3. For each **seeded review or rating**, check whether it would appear on public pages and in averages. Fake reviews in production can break consumer law and store rules.
4. For each **placeholder domain** (example.com, `.example`, `.test`), decide what it is: a contact address nobody reads, a script that never loads, a link that goes nowhere. Ask the user for the real address; don't invent one.
5. For **lorem ipsum, "coming soon", template company names, placeholder images, test card numbers and sample prices**, open the page in the running app and confirm it is visible.
6. If the project commits a database file, list what demo rows it holds and whether the deploy copies it.
7. Walk every screen once with a fresh account and read it: the helper can't see text built at runtime or loaded from an API.

## Fixing
- Seeds: run demo seeds only when the environment says development; create the first admin with a one-time command that asks for a strong password.
- Remove demo users, reviews and orders from any database that goes live, and keep database files out of the repo and the deploy.
- Replace placeholder copy, images, names and domains with real ones from the user.

## Proving a fix
- Start the app with production settings on an empty database: no demo users, reviews or orders appear, and the old demo login fails.
- Re-run the helper: the seeded-account and review hits are gone or sit behind a development-only check.

## Report
- Each seeded login with where it is created, when it runs, and the login test result.
- Each kind of placeholder content with the page where users would see it.
- Content the user still has to provide (real contact address, copy, images).
