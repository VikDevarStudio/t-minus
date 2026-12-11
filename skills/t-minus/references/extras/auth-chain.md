# Auth Chain Map: Every Protection a Request Meets, in Order
**Phase:** B Security
**Applies when:** the app has sign-in and any route that writes data or returns personal data (Express or Django/DRF are read automatically; map other frameworks by hand the same way)
**Helper:** `node <skill-dir>/scripts/tminus.mjs auth-chain <project-dir>` (add `--all` for every route in the table, `--json` for the full list)

Why it matters: access bugs are rarely "no auth at all". They are one missing link in a chain: auth middleware mounted after the route, a role check that reads the query string, a view that checks login but looks the row up by id only, or a `get_object` that skips the owner filter the list view uses. The scout lists routes and whether they check login; this map shows the whole chain per route and names the weakest link.

## What the helper reads
- Express: `app.use` order (a middleware only covers routes declared after it), `router.use`, mount prefixes (`app.use('/api', auth, router)`), route-level middleware, then the handler: does it read `req.user` / session, and does the query use the user's id or only `req.params.id`.
- Django/DRF: `MIDDLEWARE` (custom middleware that sets `request.user`, especially from a header), `DEFAULT_AUTHENTICATION_CLASSES` and `DEFAULT_PERMISSION_CLASSES` (AllowAny when unset), view decorators (`login_required`, `permission_required`, `csrf_exempt`, custom `*login*` decorators), class `permission_classes` up the base classes, `get_queryset` filtering by `request.user`, and a custom `get_object` that looks rows up directly.
- Output: a table `route -> chain -> weakest link`, and findings only for routes that write or return personal data with a missing link: "no auth middleware", "auth but no owner filter", "get_object skips the get_queryset owner filter", "role read from request input", "user id taken from request input", "auth but no role check on an admin route", "csrf_exempt on a session-auth write".

## Manual steps
1. Run the helper and read the whole table, not only the findings. Check the route list against the code: routes built in loops, Next.js, Fastify, Flask and Rails routes are not read and must be added by hand.
2. For every route that writes or returns personal data, write the chain yourself in one line (global middleware > mount > route guards > handler user read > query filter) and mark each link Proven / Present, untested / Missing (see `references/proof.md`).
3. Prove each link on a local copy with three requests per route:
   - **anonymous** (no cookie or token): expect 401/403 or a login redirect, never data;
   - **another ordinary user** (a second test account, with the first account's ids): expect 404 or 403, never the other person's row;
   - **wrong role** (a customer on a staff/admin route, staff of shop A on shop B): expect 403.
   Use `role-matrix` to run the three at once once the table is filled in.
4. "public by design?" rows (login, signup, OTP, webhooks): confirm with the owner that they are meant to be public, and check they have their own protections (rate limits, signature checks).
5. A custom middleware that sets the user from a header (internal worker, proxy) is a link for every route: try the header from outside on the local copy.

## Proving a fix
- Re-run the helper: the weakest link for the route is now "none seen".
- Repeat the three requests: anonymous gets 401/403, the second user gets 404/403, the wrong role gets 403, and the owner still gets 200.
- Keep the three requests as an automated test so the chain cannot silently lose a link later.

## In the report
An "Auth chain" table with route, chain, weakest link and proof status (the three request results). Each missing link on a write or personal-data route is a finding with the request that proved it.
