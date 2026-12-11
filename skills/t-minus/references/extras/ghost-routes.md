# Ghost endpoint hunt
**Phase:** B (Critical security)
**Applies when:** the app has its own server routes (Express, Django or DRF, Flask, FastAPI, Next.js api routes, or similar)
**Helper:** `node <skill-dir>/scripts/tminus.mjs ghost-routes <project-dir>` (add `--all` for the full route list)

Routes that no screen calls still answer requests. Old debug, seed, export, admin and v1 endpoints are often the least protected code in the app, and nobody tests them because nobody sees them.
Client calls to routes that don't exist are broken buttons that only show up as a 404 in the network tab.

## Steps
1. Run the helper. It lists every server route it can read and matches it against the paths the shipped client uses (fetch, axios, XHR, form actions, links, redirects, Django `{% url %}` names, links inside email text). Read `--all` once so you know the full surface.
2. Add the routes the helper can't see: other frameworks, routes built in loops, GraphQL resolvers, server actions, RPC handlers, mobile-app-only calls. Write them into the inventory by hand.
3. For each **leftover** route (no caller), open the handler and decide what it is for. Then test it on the running app:
   - anonymous (no cookie, no token);
   - as a normal user, against another user's ids;
   - as a low role against a higher role's action (staff, owner, admin).
   Record what each call returned. A leftover that works for the wrong person is a security finding at its real severity, not a cleanup item.
4. For each leftover with a debug, test, seed, dev, internal, old, export, admin, sandbox or old-version name, check it is switched off in production (a setting, not a comment) or protected by a role check on the server.
5. Webhooks and callbacks show as INFO: confirm they check the provider signature or a shared secret before acting.
6. Routes that serve files from disk (media, uploads) show as INFO: try to open a private file (ID photo, invoice) by URL while logged out.
7. For each **missing route** (client calls a path or method that no route serves), click the feature and watch the network tab. Fix the path or method, or add the route.
8. Linked `.html` pages that don't exist (often in emails: reset links, invites) are broken flows. Follow the flow end to end.
9. Offer the user a list of leftovers to remove. Remove only the ones they approve; for the rest, add the missing auth and write down who calls each one.

## Proving a fix
- A removed route returns 404 (or 405) on the running app, and the client still works (walk the flows that used nearby routes).
- A protected route returns 401/403 for anonymous and wrong-user calls and still works for the right role. Keep that request as a proof test.
- Re-run the helper: the route is gone from the leftover list, or it now has a caller.

## Report
- A table of every route: method, path, caller (or "none"), who may call it, tested result.
- Each confirmed problem as a finding with the request you sent and the response you got.
- Leftovers the user chose to keep, with the reason.
- Note that matching is by path shape: a route used only by a mobile app, cron job or other service can look unused.
