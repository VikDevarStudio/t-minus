# Sample report: t-minus on a live realtime web app

This is a shortened, sanitized `LAUNCH_AUDIT_REPORT.md` from running t-minus on a **live, realtime research simulator**: participants join in the browser, answer a quiz, play a short game, and top scorers win small cash prizes paid manually. Deployment details (URLs, database names, keys) were removed before publishing.

It is a very different app from the [first sample](sample-report.md): no user accounts, no payments, a NoSQL database and realtime messaging. t-minus mapped its checklist to that, and marked what didn't apply as Not applicable.

---

## How it was run safely

- The live code was audited as-is. Fixes went into a **separate worktree and branch** (`t-minus-audit`).
- Local tests used a **separate test database and a throwaway admin key**. The live service, the real database and the real admin key were never touched.

## Detected stack

| Area | Found | Effect on the checklist |
|---|---|---|
| Server | Node.js, Express 4, Socket.io 4 | Realtime checks apply |
| Database | MongoDB Atlas | Row-level-security items mapped to server-side checks |
| Auth | No accounts; random browser ID for participants; one shared admin key | Password, OTP, email and OAuth items Not applicable |
| Hosting | Railway (HTTPS) | |
| Money | No checkout; prizes paid manually to numbers collected in the app | Business-logic items applied to the prize leaderboard |
| Browser third parties | Google Fonts, cdnjs (three.js, pdf.js) | CDN integrity and font items apply |

---

## Security findings

| # | Severity | Finding | Status |
|---|---|---|---|
| S1 | Critical | **Real secrets in public git history.** A file with the database connection string and the admin key was committed and later deleted, but stays readable in the public repo's history. | Needs human: confirm both were rotated (or rotate now). Removing the old file from the repository is optional and comes after rotating. |
| S2 | Critical | **Anyone could crash the whole server with one message.** Socket handlers assumed the acknowledgement argument was always a function; sending a string instead threw an error and stopped the process, disconnecting every participant. No login needed. | **Fixed:** the callback is checked in all 9 handlers, plus process-level error logging. Re-tested with 189 malformed messages; the server stayed up. |
| S3 | High | **The prize leaderboard trusted the browser's score.** One console command took first place and the cash prize. | **Fixed (mitigated):** the total must match the real number of items, and a realistic minimum time is required. Residual risk: a plausible fake score; admins verify the top three before paying. |
| S4 | High | **No security headers**, so the admin panel could be framed. | **Fixed:** CSP (no inline scripts, `frame-ancestors 'none'`), X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS. Admin inline script moved to its own file. Everything re-checked in the browser with no console errors. |
| S5 | Medium | Admin key guessing was only limited per connection, so reconnecting reset it; export endpoints had no limit. | **Fixed:** shared per-IP lockout for sockets and HTTP, kept loose because many real users share one network IP. |
| S6 | Medium | CDN scripts loaded without integrity hashes. | **Fixed:** SRI on three.js and pdf.js; the pdf.js worker is limited by CSP. |
| S7 | Medium | Socket connections accepted from any website. | **Fixed:** foreign `Origin` rejected (tested: other site 403, own site 200). |
| S8 | Medium | Unlimited participant creation could fill the database. | **Fixed:** per-IP cap on new participants. |

The crash (S2) was found by the Cloudflare security-audit skill, run as a companion second review during the audit.

## Bugs and UX

| # | Severity | Finding | Status |
|---|---|---|---|
| B1 | Major | Page loaded three script files that don't exist: 6 console errors on every load. | Fixed |
| B2 | Major | Unresolved git merge-conflict markers in the stylesheet; the browser dropped the rule after them. | Fixed |
| B3 | Major | Submitting an incomplete quiz didn't say which questions were missing. | Fixed: names them, marks the cards with text, scrolls and focuses the first |
| B4 | Major | Admin phase buttons gave no success feedback or timeout. | Fixed |
| B5 | Major | Prize number errors didn't say what was wrong. | Fixed: specific messages (characters to remove, wrong prefix, digits missing) |
| B6–B12 | Minor / Polish | Score wrapping, same tab title on every screen, screens popping in, sticky hover on phones, wording, leftover debug code, no friendly 404. | Fixed |

## Attack scenarios (highlights)

Blocked: typing `/admin`, changing IDs, finding keys in the browser, script in a name (tested with `<b>` and an apostrophe), NoSQL injection (operator payload tested), `.git` download, path traversal, open redirect, invisible frame. **Failed:** secrets in git history (S1, needs human). Login, email, payment, upload and AI scenarios: Not applicable.

## Decisions for the owner (not changed)

1. Rotate and confirm the leaked secrets; optionally rewrite the repository afterwards to remove the old file.
2. Verify prize winners before paying, or move the game to server-driven rounds.
3. Add informed consent before data collection.
4. Finish the draft privacy notice (written by t-minus, marked as a draft) and have it reviewed.
5. Self-host fonts (low priority).

## Verdict

- **Live version: No-Go.** One message could take the whole session offline (S2), and the leaked secrets were unconfirmed (S1).
- **Audit branch: Go**, once the secrets are confirmed rotated. All critical and high code issues fixed and re-tested.
