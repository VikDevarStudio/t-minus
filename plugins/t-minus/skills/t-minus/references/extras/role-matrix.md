# Role Matrix: Every Route as Every Role
**Phase:** B Security
**Applies when:** the app has sign-in and at least two kinds of user (customer, staff, owner, admin, teams or shops)
**Helper:** `node <skill-dir>/scripts/tminus.mjs role-matrix --base http://127.0.0.1:PORT --routes routes.json --roles roles.json` (start with `role-matrix --from-code <project-dir> --out routes.json`)

Why it matters: most real access bugs are one missing check on one route for one role, such as staff of shop A reading shop B, or a role check that reads a value the user controls.
A table of every route against every role shows them all at once instead of one guess at a time.

## Steps
1. Start a local copy of the app with throwaway data. Never a deployed site; the helper refuses anything but localhost and 127.x.
2. Make one account per role through the app's own sign-up, login and invite flows (or seed accounts of the local copy). Add a second account of the same role in another tenant (shop, team, company) to test isolation. Put them in `roles.json`, as a cookie, headers, or a `login` block. `anonymous` is added for you.
3. Run `--from-code` to list the routes. It reads Express `app.get(...)` / `router.post(...)` and Django `urls.py` (with `include()` and DRF routers). Check it against the code: routers mounted under a prefix, Next.js, Flask, Rails and others must be added by hand.
4. Fill each path parameter with a real id, and add one row per tenant for tenant-scoped routes (`/shops/1/orders` and `/shops/2/orders`). Add rows with the query fields the code reads (`?user_id=`, `?role=`).
5. Write the expectation for every cell from the product rules (PRD, role names, what each screen is for), not from what the code does today. Leave `?` only where the product really has no rule, and list those as questions.
6. Remove GET routes that change data (payment success pages, logout, verify links) before running, or the run will trigger them.
7. Run it. Read the whole table, not only the flags: a 404 for one role and 200 for another, or a redirect to an unexpected page, are leads too.
8. Writes: pass `--allow-writes` to also send POST, PATCH, PUT and DELETE rows (with a `body`) to the local copy only. Do this for admin actions such as impersonation, role changes, refunds and deletes.
9. Confirm every flagged cell by hand with curl and look at the body: a 200 with an empty list may still mean the check is missing (try a row id that has data).

## How to prove a fix
Re-run the same command with the same files: the flagged cells now match, and no other cell changed. Keep `routes.json` and `roles.json` as a regression test.

## Report
Paste the table (or its mismatched rows), each confirmed mismatch as a finding with the curl command that proves it (HIGH for deny-expected-but-allowed, MEDIUM for allow-expected-but-denied), the routes you could not test and why, and the `?` cells as questions for the owner.
