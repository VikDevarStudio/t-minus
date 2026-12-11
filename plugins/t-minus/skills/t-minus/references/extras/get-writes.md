# GET Writes: Links That Change Things When Opened
**Phase:** B Security
**Applies when:** the app has its own server routes, sends email links (verify, unsubscribe, invite, magic sign-in, reset) or has a payment success page
**Helper:** `node <skill-dir>/scripts/tminus.mjs get-writes <project-dir>`

## Why it matters
Mail scanners, link previews in chat apps, browser prefetch and crawlers open links with GET. If opening a link verifies an account, accepts an invite, unsubscribes, signs someone in or marks an order paid, a bot can do it before the person does, and an attacker can trigger it with an image tag. GET routes that write also skip CSRF protection in most frameworks.
The helper lists GET, HEAD and any-method handlers (Express, Koa, Fastify, Next.js, Flask, FastAPI, Django and DRF) whose GET path writes to the database, sends mail or SMS, signs in or signs out, with one level of helper functions followed.

## Manual steps
1. Run the helper and open each lead. Mark it true or false: does the GET path really change state, or is the write in a POST-only branch the helper missed?
2. For email links (HIGH): on a local copy, request the link, then open it with a plain `curl` (no cookies). If the action happens, any scanner can do it.
3. For money (HIGH): open the success URL directly with a made-up or unpaid session id. The order must stay unpaid; only the provider webhook (with its signature checked) may mark it paid.
4. For sign-in by link (HIGH): open it twice and from a second browser. A link should work once, expire, and ideally need a button press.
5. For sign-out over GET (LOW): an `<img src="/logout">` on another site signs the user out; usually a nuisance, not a breach.

## Proving a fix
The GET now shows a page with a button that sends a POST (with CSRF protection) and only that POST changes state. `curl` on the link changes nothing. Re-run the helper: the lead is gone.

## In the report
One finding per route: method and path, what it changes, the curl proof and the fix. Payment success pages that mark orders paid go under payments, not here.
