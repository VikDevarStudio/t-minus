# Link Reuse: One-Time and Private Links Behave
**Phase:** B Security
**Applies when:** the app sends or shows reset links, email verification, invites, sign-in codes (OTP or magic links), private share links, receipts or invoices
**Helper:** `node <skill-dir>/scripts/tminus.mjs link-reuse --base http://127.0.0.1:PORT --plan plan.json --yes-send` (code leads: `link-reuse --static <project-dir>`)

Why it matters: a reset link that works twice, a sign-in code that works for another phone, or an invoice at `/invoice/1005` is an account takeover or a data leak with no hacking skill needed.
These flows are rarely tested past the happy path.

## Steps
1. Run `link-reuse --static <project-dir>`. Open each lead: tokens from `Math.random`, `Date.now`, `random.randint`, md5 of an email or an id; token tables with no expiry column; handlers that look a token up but never delete it or mark it used; codes looked up without their account; codes in the response or in logs; verify routes with no attempt limit.
2. List every flow from the code: what issues the token, where it goes (mail, SMS, response, log), what uses it, and whether it must be one-time or private.
3. Start a local copy. Make two throwaway accounts through the app's own sign-up. Find where your local copy prints mails or codes (its own console output into a log file you started); never read `.env`.
4. Write `plan.json` (see `link-reuse --help`): one flow per link type, with `issue`, `use`, `useOther` (B signed in, or B's email/phone in the body) and the tests that fit. One-time flows: twice, newer, other-account, attempts, guess, expiry. Private links: other-account, signed-out, guess. Keep the account's password the same in a reset flow so later steps still log in.
5. Run without `--yes-send` first to see what it would send, then with `--yes-send`. Requests are capped at 80. A 429 stops a flow: restart the local copy and run it with `--only`.
6. Confirm every finding by hand with curl and a read-only look at the token table (rows left after use, expiry column, many codes per account).
7. Expiry: if the server states one (`expires_in`), check that the use step enforces it in code, or use an old token from the table after that time.

## How to prove a fix
Re-run the same plan: second use, older token, other account and signed-out all refused, a limit shows after wrong tries, and guess reports long random tokens. Re-run `--static`: leads gone.

## Report
One finding per flow and test with the curl that proves it and what the table showed. Severity: token in the response or code valid for another account = CRITICAL; reuse, guessable token, no attempt limit on a short code, private page open signed out = HIGH; older token still valid = MEDIUM. List flows you could not test and why.
