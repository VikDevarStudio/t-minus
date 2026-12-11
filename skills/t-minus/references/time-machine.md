# Time machine: what breaks on day 7, 30 and 365?

Part of the t-minus skill. Runs in **full** mode (phase C, with reliability) and in **timetravel** mode.

Some bugs only appear weeks after launch, exactly when the owner thinks the audit is done: trials that never end, reset links that work forever, renewals that charge twice, data the policy promises to delete that is still there a year later, a job that was supposed to run every night and never did. Billing test clocks exist for subscriptions only. This pass fast-forwards the whole app on a local copy.

**Local copy only.** Never move the clock of a production or shared server.

## 1. Find everything that depends on time

Search the code for: expiry and TTL values (`expires`, `maxAge`, `ttl`, `exp`, `valid_until`), trials and grace periods, subscription renewal and cancellation, scheduled jobs (cron files, `setInterval`, queue schedulers, platform cron config such as `vercel.json` or `netlify.toml`), date math (`+ 30 days`, month arithmetic, `getMonth() + 1`), "deleted_at" and retention rules, rate-limit windows, OTP and reset-link lifetimes, session lifetime, coupon and promo end dates, time zones and the business's opening hours.

Write a short **clock table**: each time-based behavior, where it lives, and what should happen at day 1, 7, 30 and 365.

## 2. Move the clock

- **Node apps:** start a second local copy with the helper preload: `node --require <skill-dir>/scripts/clock.cjs server.js` (add it to the existing start command). The app's time is shifted by the number of days in `.t-minus/clock` (create it with `0`). Change the number while the app runs to jump forward; sessions and caches stay in memory, like a server that stayed up. Already-scheduled timers don't jump, so run scheduled jobs by hand after each jump.
- **Python apps (Django, Flask, FastAPI, workers):** start a second local copy with the Python preload on its path: `PYTHONPATH=<skill-dir>/scripts/py-clock python manage.py runserver 8001` (PowerShell: `$env:PYTHONPATH="<skill-dir>\scripts\py-clock"`). It reads the same `.t-minus/clock` file and shifts `time.time()`, `datetime.now()`, `date.today()` and Django's `timezone.now()` on the live server, with no extra package. If the app already ships its own `sitecustomize.py`, the preload isn't loaded (the start-up notice is missing): use the stack's test tools instead.
- **Two copies at once** (for example before/after at different times): give each its own clock file with `TMINUS_CLOCK_FILE=/path/to/clock-b` and its own database copy. A missing, empty or mistyped clock file means no shift; the start-up notice says so, so read it.
- **What doesn't move:** time inside the database (SQLite `datetime('now')`, Postgres `NOW()`), the HTTP `Date` header, `Intl.DateTimeFormat().format()` with no date in Node, timers already scheduled, and other processes. Check database-side time separately.
- **Other stacks:** use the stack's own way (for example `Timecop` in Ruby, faking the clock in the test framework, or `libfaketime` where it's already installed). If none is available, test the time-based logic by calling it with explicit dates in a unit test.
- **The database has its own clock.** SQL `NOW()` or `CURRENT_TIMESTAMP` in Postgres or MySQL doesn't move with the app. Check those queries separately, or note the limit.
- **Subscriptions with a payment provider:** use the provider's test clock in test mode if the app is set up for it (for example Stripe test clocks). Never on live keys.

## 3. The checks at each stop

At day 0 create the state (a user on a trial, a reset link, an OTP, a session, a scheduled deletion, an order). Then jump and check:

| When | Check |
|---|---|
| +1 hour | OTPs and reset links have expired; magic links are single-use |
| +1 day | Sessions follow the documented lifetime; "remember me" behaves as promised; daily jobs ran |
| +7 days | Trials end at the right moment and access changes; reminder emails would go out once, not every run |
| +31 days | Monthly renewal charges once, at the right amount; month-end dates (Jan 31 + 1 month) are handled; usage counters reset |
| +365 days | Annual plans renew or expire; data the policy promises to delete is gone (run the deletion job); old tokens and invites no longer work; certificates and keys the code checks are still valid |
| Edges | Feb 29, daylight-saving changes in the business's time zone, midnight in the user's time zone vs the server's (UTC), a date shown to users in the right zone |

## 4. Record

Each check is a control (see `proof.md`): **Proven** when you jumped and it behaved, **Missing** with a finding when it didn't, **Present, untested** when you could only read it. Add a **Time machine** section to the report with the clock table and each result. A reset link that still works after 30 days is a HIGH security finding; a trial that never ends is a business finding for the owner; a retention promise not kept is a Broken promise (`promises.md`).
