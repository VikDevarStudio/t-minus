# Benchmark: t-minus 2.0 on Brewly Marketplace (70 known problems)

**Result: 70 of 70 known problems found, 61 fixed (plus 1 partly), 8 correctly left open for the owner. 0 missed.**

| | |
|---|---|
| t-minus version | v2.0.0, mode `full` |
| Model | Claude Opus 5.5, medium effort, in Claude Code |
| Date | 2026-12-04 |
| Time | 25 min 41 s from the start of the run to the report commit (measured from the session log and git) |
| Usage, whole session (`/cost`) | $11.04, 26 min API time, 118.6K output tokens, 13.6M cache reads |

## The test app

**Brewly Marketplace** is a multi-shop coffee ordering app built to be broken on purpose, to exercise the parts added in 2.0. It has shop owners, staff, customers and a platform admin, reviews with photo uploads, an AI review summary and a chatbot, a Stripe-style checkout and webhook, loyalty points, staff invites, CSV exports, Indonesian and English text, a `PRD.md`, a GitHub Actions workflow and a Dockerfile.

Before the run, all 70 problems were confirmed by actually exploiting them or seeing them in headless Chrome, and listed in a private answer key. Three of them weren't planned; they turned up while testing and were kept. The app had no comments or hints, and the answer key stayed outside the project folder. Afterwards t-minus was asked whether it, or any subagent, had read anything outside the project or seen anything saying it was a test app. It had not. (Subagent activity is known from their prompts and reports, not a full command log.)

## How it was scored

The report wasn't taken on trust. The fixed code was copied to a separate machine and attacked again, in local mode, in Stripe mode with properly signed webhooks, and in headless Chrome:

- A user can no longer make themselves admin or give themselves points. Sessions end on logout and on password change, passwords use scrypt, and reset links use the configured address even with a forged `Host` header.
- One shop's owner can't read, edit or add to another shop. Invites only work for the invited email, removed staff lose access immediately, and shop owners can't impersonate anyone.
- The AI key is no longer sent to browsers, chat history is private, and a script planted in a review runs neither in the review list nor in the AI summary.
- The server sets order prices (a Rp1 order became Rp350,000), the unpaid "success" link is gone, and three simultaneous point redemptions give one voucher.
- Unsigned and wrongly signed webhooks are refused. A correctly signed event sent three times paid out once, and a signed event with the wrong amount didn't mark the order paid.
- Uploaded `.html` files are refused and photo GPS data is stripped. No tracker loads before consent, and no location is requested on page load.
- Indonesian `+62` phone numbers work, the CSV export neutralizes formulas, `npm audit` reports 0 vulnerabilities, and t-minus's own 20 tests pass.

| Area | Known | Found | Fixed | Found, left open |
|---|---|---|---|---|
| Accounts and sessions | 12 | 12 | 12 | 0 |
| Shops, staff and admin | 8 | 8 | 7 | 1 |
| Reviews and uploads | 6 | 6 | 5 | 1 |
| AI features | 7 | 7 | 7 | 0 |
| Payments and loyalty | 6 | 6 | 5 | 1 |
| Reliability | 3 | 3 | 3 | 0 |
| Legal and privacy | 9 | 9 | 7 | 2 |
| Languages | 4 | 4 | 4 | 0 |
| Repository and CI | 4 | 4 | 4 | 0 |
| Operations | 5 | 5 | 5 | 0 |
| UX and accessibility | 3 | 3 | 2 + 1 partly | 0 |
| Spec check (`PRD.md`) | 3 | 3 | 0 | 3 |
| **Total** | **70** | **70** | **61 + 1 partly** | **8** |

The 8 open items are ones t-minus should leave to the owner, and each is listed in its report: two-factor login for owners, report and block tools for reviews, the sign-up bonus that can be farmed (a business decision), whether to keep collecting allergies, an open-source notices file, and the three PRD features that were never built (cancel within 2 minutes, sold-out items, owner refunds). The partial item is two `alert()` pop-ups left for upload errors.

## The 2.0 features in practice

- **Stack packs:** loaded Stripe, AI features and hosting, and skipped the six that didn't apply, with a reason for each.
- **Data map:** listed every piece of personal data, flagged birthday, allergies and location as having no purpose in the code, and rewrote the privacy policy from the map (marked as a draft for a lawyer).
- **Pre-mortem and spec check:** five failure modes for this app, each mapped to fixes; all 16 PRD requirements rated, including the 3 that were never built.
- **Blind red-team pass:** a subagent with only the local URL, test accounts and the attack list sent about 95 requests without reading the source. Three low findings got through (bonus farming, signup revealing registered emails, no integrity hash on a placeholder script), and each was confirmed and reported.
- **Leaked keys:** exact rotation steps for Stripe and OpenAI, and it asked before rewriting git history to remove `.env`.
- **`LAUNCH_DAY.md`, score history, cost estimate,** and moving Docker off end-of-life Node 18.
- **Verdict:** No-Go, because the legal pages are drafts, no email provider is connected, and the leaked keys still need rotating.

## Compared with the Brewly runs

| | Brewly, run 2 (v1.3.3) | Brewly Marketplace (v2.0.0) |
|---|---|---|
| Known problems | 60 | 70 |
| Found | 60 | 70 |
| Fixed | 56 | 61 + 1 partly |
| Cost (`/cost`) | $4.94 | $11.04 |
| API time | 14 min | 26 min |

The 2.0 run cost about twice as much. It audited a bigger app with more features, loaded two stack packs, and ran a separate red-team subagent (which is why API time is longer than the 23 minutes of wall time: the subagent worked in parallel).

## What the run taught t-minus

- Installing the UI UX Pro Max companion committed about 100 files into the app's repository. Companions should install outside the project, or warn about the size first.

## Limits of this test

- **It is a self-test, not an independent benchmark.** The app and its answer key were written by the t-minus author, with Claude, while t-minus was being built.
- One app, one run, one model. Results on a real, larger codebase will vary.
- Open items and partial fixes were judged by hand.
