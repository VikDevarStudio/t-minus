# Double Submit: the Impatient User Test
**Phase:** C Reliability and edge cases
**Applies when:** the app has any action that creates or spends something: orders, payments, bookings, sign-ups, reviews, points, vouchers, invites
**Helper:** `node <skill-dir>/scripts/tminus.mjs double-submit --base http://127.0.0.1:PORT --path <path> --body '<json>' --cookie '<session>' --check-url <path> --yes-send`

Why it matters: people double-click, tap twice on slow networks, and browsers retry. Without a server-side guard that becomes two orders, two charges or a one-time promo used twice.
A disabled button is not enough; two requests at the same moment must still take effect once.

## Steps
1. Start a local copy with throwaway data and sign in as a normal user. Never a deployed site; the helper refuses anything but localhost and 127.x and sends nothing without `--yes-send`.
2. List the actions that create or spend (from the routes and the UI). For each, pick an effect probe:
   - `--check-url` a GET that lists the user's records (array length) or shows a number (`--check-field points`);
   - or `--db <sqlite file> --table <name> --where "user_id = N"` to count rows, or `--query "SELECT points FROM users WHERE id = N"` for one value. The database is opened read-only.
   Use `--per-request -100` when one request should move the number by -100.
3. Run with the default `--count 2` (both rounds: at once, then 60 ms apart). Use up to 5 only for money or limits.
4. Read the verdict per round. "created N times" at once means a race (check then write without a lock); in a row it means no idempotency at all.
5. Decide per action whether repeats are allowed (a second review may be fine; a second payment, booking or redeemed voucher is not).
6. Confirm each duplicate in the database yourself (same user, same payload, same timestamp second) and check the side effects too: charges, points, emails, stock, voucher counters.
7. A request with no reply or a 500 is a crash: read the server log.
8. Check the UI too: the button shows a loading state and can't be pressed again until the reply comes (`polish-and-flows.md`).

## How to prove a fix
Re-run the same command: both rounds say "created once" (extra requests get the same result back or a clear 409). Add a test that fires two requests with `Promise.all` and expects one record.

## Report
For each action: requests sent, status codes, effect before and after, verdict, the database rows that prove it, and the fix (idempotency key, unique constraint, conditional update in one transaction).
