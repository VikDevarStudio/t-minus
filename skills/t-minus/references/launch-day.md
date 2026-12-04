# Launch day and the first week

Part of the t-minus skill. In full mode, write `LAUNCH_DAY.md` in the repo from this template, filled in for this app. Keep it to one page. Mark anything the user must decide or do as **You:**.

## Before launch (day before)

- A fresh backup exists and a restore was tested (or **You:** confirm in the provider dashboard).
- Error tracking and an uptime check on the health endpoint are on, and alerts go to someone who will see them.
- The previous working version can be restored in one step (the host's rollback button, or the exact git commands), and that was tried once.
- Billing alerts are set on every paid service, with numbers from the cost forecast in `operations.md`.
- The support inbox works, and someone is assigned to answer it on launch day.
- The legal pages are final, not drafts.

## During launch (first hours)

A table of the signals to watch, where to watch them, who watches, and the normal range:

| Signal | Where | Who | Normal | Act when |
|---|---|---|---|---|
| Errors per minute | error tracker | | | |
| Signups / orders | admin screen or database | | | |
| Failed payments *(if payments)* | payment dashboard | | | |
| Response time (p95) | host metrics | | | |
| Spend | provider dashboards | | | |

**Rollback triggers:** write concrete thresholds for this app (for example "error rate above 5% for 5 minutes", "checkout failing for anyone", "data shown to the wrong user"). On a trigger: roll back first, investigate second.

**Status message templates:** a short "we know, we're on it" notice and a "fixed, here's what happened" notice, ready to post where users will see them.

## The first week

| When | Check |
|---|---|
| Day 1 | Error trends, every support message, failed payments, anything in the rollback triggers that came close |
| Day 3 | Slow pages and queries, signup or checkout drop-off, spend versus the forecast |
| Day 7 | Top 3 complaints, top 3 errors, backups still running, keys and certificates not near expiry; decide what to fix next |

Then run `diff` mode before each release, and `verify` after fixing anything from this list.
