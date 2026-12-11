# Go-public switch: beta to live
**Phase:** H Report and launch (feeds `LAUNCH_DAY.md` "Before launch"; fix code items in phase B)
**Applies when:** the app is about to move from local, beta or staging to a public launch.
**Helper:** `node <skill-dir>/scripts/tminus.mjs go-public <project-dir>`

Why it matters: beta builds run with switches set for testing: debug on, test payment keys, noindex, a sandbox route that marks orders paid. Each is fine in beta and a serious problem on launch day, and they are easy to forget because nothing looks broken.

`security.md` already asks for debug off and production settings checked; this file turns that into a flip list with a confirm step for each item.

## Steps
1. Run the helper. Each finding says what to flip and how to confirm after launch. It covers: debug defaults (DEBUG=True, env defaults to True, Flask debug, NODE_ENV falling back to development), debug fields in responses (`debug_code`, `debug_otp`), test/sandbox payment keys and hosts, live switches that default to off, feature switches that fall back to a fake path, noindex (meta, header, robots.txt `Disallow: /`), localhost/tunnel/staging URLs, wildcard ALLOWED_HOSTS and CORS, seeded admin accounts, test/dev routes, development servers in the start command, Django serving media itself, cookies without Secure, missing Django production switches, beta/invite/maintenance gates and basic-auth gates, and secret keys with a fallback value in code.
2. Open every hit. A test route that returns 404 when a production flag is set still counts if that flag defaults to off.
3. The code cannot show the host's environment. Write the list of variables the live host must have (from the helper's switches plus `.env.example`), and ask the user to confirm each is set; mark the rest **Needs human**.
4. For Django run `python manage.py check --deploy` with production settings. For Node check the host sets `NODE_ENV=production`.
5. Seeded accounts: find every seed or data migration that runs in production and list the accounts it creates. Demo customers with known passwords are a finding too, not only admins.
6. Keys found in code (test or live) are in git history: they need rotation, not only removal (see `security.md`).
7. Put each confirmed item in `LAUNCH_DAY.md` "Before launch" as a one-line flip plus its confirm step, in the order it must happen (keys and payments before DNS).

## Proving a fix
- Re-run the helper: the finding is gone.
- Start the app with production settings and no optional variables: debug is off, it refuses to start without required secrets, test routes return 404.
- After launch: do each confirm step from the finding on the live site.

## In the report
A "Go-public switch list" table: switch, file:line, what to flip, confirm step, status. Items that live only in a dashboard or host setting are **Needs human** with where to click.
