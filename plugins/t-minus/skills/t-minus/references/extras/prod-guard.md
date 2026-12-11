# Prod Guard: Development and Tests Must Not Touch Production
**Phase:** C Reliability and edge cases (with `operations.md`)
**Applies when:** the app has env files for several environments, seed or reset scripts, tests that use a database, or CI that runs tests
**Helper:** `node <skill-dir>/scripts/tminus.mjs prod-guard <project-dir>`

## Why it matters
The most common AI-era disaster is a reset, seed or test run against the production database or a live payment account, because the development or test settings point there. One `db:reset` and the customers' data is gone.
The helper reads env files by kind (template, test, development, default; production files are skipped) and lists remote database hosts and live payment keys outside production, live switches turned on, real SMTP or messaging keys in development, code that falls back to a live credential or remote database, reset or drop scripts with no environment guard, tests that use the main database, and CI test jobs that receive production-looking secrets. Values are masked.

## Manual steps
1. For each remote host in a test or development file, ask the owner which database it is. If it might be production, stop and treat it as critical.
2. Read each reset, seed and migration script: does it refuse to run when `NODE_ENV` or `DJANGO_SETTINGS_MODULE` points at production, or when the host is not local?
3. Check CI: test jobs should get test or sandbox secrets only, named clearly (for example `STRIPE_TEST_KEY`).
4. Never run a reset to "see what happens". Prove guards on a local copy with a fake production URL.

## Proving a fix
Run the reset script with a fake production URL on a local copy: it refuses with a clear message. Re-run the helper: no CRITICAL or HIGH. The test env file points to localhost or a container.

## In the report
One finding per path to production: the file and line, which system it reaches, and the guard added. Rotating a live key that sat in a development file is Needs human.
