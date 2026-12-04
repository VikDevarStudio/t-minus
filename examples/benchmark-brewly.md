# Benchmark: t-minus on Brewly (60 known problems)

**Two runs, both 60 of 60 known problems found, 0 missed.**

| | Run 1 (v1.3.1) | Run 2 (v1.3.3) |
|---|---|---|
| Known problems found | 60 / 60 | 60 / 60 |
| Fixed | 54 | 56 |
| Left open for the owner | 6 | 4 |
| Verdict | Go, with conditions | **No-Go** (draft legal pages, fake payments) |
| Whole session, from Claude Code's `/cost` | $6.79, 17 min API time, 101K output tokens | **$4.94, 14 min API time, 79.5K output tokens** |

Run 2 is described under [Second run](#second-run-v133). Everything above it is about run 1.

| | |
|---|---|
| t-minus version | v1.3.1, mode `full` |
| Model | Claude Opus 5.5, medium effort, in Claude Code |
| Date | 2026-12-04 |
| Time | About 14 minutes to the full report; about 20.5 minutes including two features the owner asked for during the run |

## The test app

**Brewly** is a small coffee-ordering app (Node, Express, SQLite, plain HTML and JavaScript) built to be broken on purpose. Before the run, every problem was confirmed by actually exploiting it or seeing it in a real browser, and listed in a private answer key: 25 security, 6 reliability, 18 UX and accessibility, 5 legal and privacy, 6 operations.

The app had no comments or hints in its code, and the answer key was kept outside the project folder. After the run, t-minus was asked whether it had read anything outside the project or seen anything saying it was a test app. It had not.

## How it was scored

The report's claims were not taken on trust. The final code was copied to a separate machine, and the same attacks that broke the original were run again, plus checks in headless Chrome:

- A forged login token is rejected, and SQL injection in the search box returns nothing.
- The payment secret is no longer sent to browsers.
- One customer can't read or delete another's order, and adding `?role=admin` is refused.
- The server ignores the price the browser sends, rejects negative quantities, and accepts a one-time promo code only once even when it is sent three times at the same moment.
- The two requests that used to crash the whole server now return an error, and the server stays up.
- Login is rate limited, unknown and known emails get the same error, and duplicate or empty emails are refused at signup.
- In Chrome: a script typed into an order note does not run, double-clicking "Place order" creates one order, prices show as `$6.60` instead of `$6.6000000000000005`, every input has a label, there are no `alert()` pop-ups, and the login token is not in browser storage.
- Security headers are set and the server log no longer contains passwords.
- t-minus's own 25 API tests also passed on the separate machine.

| Area | Known | Found | Fixed | Found, left open |
|---|---|---|---|---|
| Security | 25 | 25 | 25 | 0 |
| Reliability | 6 | 6 | 6 | 0 |
| UX, accessibility and polish | 18 | 18 | 17 | 1 |
| Legal and privacy | 5 | 5 | 3 | 2 |
| Operations | 6 | 6 | 3 | 3 |
| **Total** | **60** | **60** | **54** | **6** |

The 6 open items are ones t-minus should leave to the owner, and it listed each of them: a profile page (next feature), whether to keep collecting birth date and home address (product decision), account deletion and data export (needs product work), foreign-key constraints (a table rebuild that needs approval), and backups and error tracking (need outside accounts).

## Real problems it found that weren't in the answer key

- Payment was a stub that always succeeded, so orders counted as paid without money moving.
- No password reset.
- No email verification, so someone could claim an account with another person's email.
- No screen for the shop owner to see or complete orders.
- No bot protection on signup.

## Compared with Claude without the skill

Asked to review the same app without t-minus, Claude listed about 16 security problems. It didn't cover UX, accessibility, legal or operations, and it didn't fix or test anything.

## What the run taught t-minus (fixed in v1.3.3)

- `/security-review` needs a git remote. The repo had none, so t-minus reviewed its own changes by hand and found two bugs in its own fixes. The skill now states this fallback up front.
- It couldn't confirm the PRD companion skill existed because a repo listing was cut off. The companion list now points to the exact folder.
- Its verdict was "Go, with conditions" while the privacy policy and terms were still drafts with placeholders. Unfinished legal pages now mean No-Go.

## Limits of this test

- **It is a self-test, not an independent benchmark.** Brewly and its answer key were written by the t-minus author, with Claude, while t-minus was being built. Known problem types are likelier to be caught than unfamiliar ones.
- One app, one run, one model. Results on a real, larger codebase will vary.
- The 6 open items and the extra findings were judged by hand.

## Second run (v1.3.3)

The same app, a fresh copy and a new session, after the v1.3.3 changes. It was scored the same way: the fixed code was copied to a separate machine and attacked again.

**What changed in the result:**
- **2 more fixes:** it built an account page with password change, data download and account deletion (both re-checking the password first), which closes two items left open in run 1.
- **Correct verdict:** No-Go, because the privacy policy and terms were still drafts with placeholders and payments were still fake. Fake payments now fail closed: orders are refused in production until a real provider is connected.
- **The three v1.3.3 fixes worked:** it said up front that `/security-review` couldn't run without a git remote and reviewed its own diff by hand, it found and installed the PRD companion, and it applied the stricter verdict rule.
- **It repaired the one-time sign-in code properly** (6 random digits, expiry, attempt limits, never sent back to the browser) instead of switching the feature off.
- **A new real find:** the `.env` file with the payment key had been committed to git. It asked before rewriting the history to remove it, and told the owner to rotate the key.

**Re-checked on the separate machine:** every attack listed above is blocked, its 19 API tests pass, and the browser checks (script in a note, double-click, prices, labels, no `alert()`, no token in browser storage) all pass.

**Usage**, from Claude Code's `/cost` for each whole session:

| | Run 1 (v1.3.1) | Run 2 (v1.3.3) | Change |
|---|---|---|---|
| Cost | $6.79 | $4.94 | −27% |
| Output tokens | 101K | 79.5K | −21% |
| Cache reads | 14.5M | 8.9M | −39% |
| API time | 17 min | 14 min | −18% |
| Wall time | 22 min | 20 min | −9% |

Run 2 cost about a quarter less while fixing more, which fits the v1.3.2 "work lean" rules (load checklists only when needed, read files once). But the sessions weren't identical: after its report, run 1 also built two features the owner asked for (pay at pickup and an owner screen), while run 2 built its extra work (an account page) inside the audit. So treat the saving as a good sign from one pair of runs, not a measured effect of the lean rules alone.

**Still open after run 2:** whether to keep collecting birth date and home address (product decision), backups, error tracking, and database foreign keys.

Found something t-minus missed on your own app? Use the [t-minus missed something](https://github.com/VikDevarStudio/t-minus/issues/new/choose) form.
