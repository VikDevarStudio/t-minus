# Silent Failure Hunt
**Phase:** C Reliability and edge cases (with `reliability.md` and `operations.md`)
**Applies when:** the app has a server, background jobs, webhooks, or sends email/SMS/notifications
**Helper:** `node <skill-dir>/scripts/tminus.mjs silent-fail <project-dir>`

Why it matters: the worst bugs are the ones nobody hears about. A swallowed error, an unchecked send or a webhook that answers 200 after failing means lost payments, missing codes and confused users, while the owner sees nothing.
For every place a failure can vanish, decide who should learn about it: the user, the owner, or both.

## Steps
1. Run the helper and open every hit. For each, write two things: what the user and the owner would never learn, and the smallest fix (log with context + alert, retry, or a clear message to the user).
2. Empty catch / `except: pass`: decide whether the failure is truly optional (a cache read, an optional cleanup). If the user's action depends on it, it is a finding.
3. Catch that only logs: a console line is not an alert. Check whether the app has error tracking and whether these errors reach it.
4. Sends: for every email, SMS, WhatsApp, push or webhook call, check the result is awaited and checked, failures are retried or recorded, and the user is told when their code or receipt could not be sent.
5. Webhooks: every failed processing path must answer non-2xx so the provider retries, and log the event id. Cross-check `operations.md` (de-duplication).
6. Jobs (cron, setInterval, queues, Celery): a failure must be logged and alert after repeats; record the last successful run so a stopped job is visible.
7. Client side: after each important action (pay, book, send code, save settings), the page shows success only after checking the reply, and shows the server's error otherwise.
8. Force each failure locally and watch both sides. On a local copy: use a wrong provider key (or turn off the provider's dev mode), stop the database, make the provider time out (point its URL at a closed port), and send a webhook for a record that doesn't exist. For each, note what the user sees on screen and what the owner sees (log, error tracking, alert). "Nothing" on either side is the finding.

## How to prove a fix
Repeat the forced failure: the user sees a clear message, the owner gets a log line with context in error tracking (or an alert), and the provider retries webhooks that failed. Add a test that stubs the sender to fail and expects an error response, not `{ ok: true }`.

## Report
A **Silent failures** table: place, what is lost and for whom, forced-failure result (what the user saw / what the owner saw), fix. Webhooks that lose payments and "sent: true" replies with nothing sent are HIGH.
