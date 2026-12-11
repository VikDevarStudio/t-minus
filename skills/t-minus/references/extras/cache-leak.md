# Cache Leak: One User's Pages Served to Another
**Phase:** B Security
**Applies when:** the app has sign-in and shows personal pages or API answers (account, orders, invoices, /api/me), or puts a CDN, proxy, page cache or app memory cache in front of them
**Helper:** `node <skill-dir>/scripts/tminus.mjs cache-leak --base http://127.0.0.1:PORT --paths /api/me,/account --as-a a.json --as-b b.json` (code leads: `cache-leak --static <project-dir>`)

Why it matters: a cache that keys a personal page by URL alone hands user A's account, orders or address to the next visitor.
It rarely shows in development (no CDN, one user), so it ships unseen and leaks at scale on launch day.

## Steps
1. Run `cache-leak --static <project-dir>`. Open every lead: a module variable holding the current user, a cache key with no user id inside a handler that reads the user, `revalidate` / `force-static` on a Next.js page that reads cookies, `cache_page` or `lru_cache` on a Django view that reads `request.user`, a service worker caching `/api/`, `Cache-Control: public` in a signed-in handler. Mark each true or false.
2. Start a local copy with throwaway data. Make two accounts through the app's own sign-up. Give A something only A has (an order note, a name) and pass it with `--marker` if it isn't in A's JSON answers.
3. List the personal paths: account and settings pages, `/api/me`, order and invoice pages, exports. Run the live mode with `--as-a` and `--as-b`. It fetches as A, anonymous, B, then A again (GET only).
4. Read the result kinds. CRITICAL = A's data reached someone else and a cache-busting query made it go away (a real cache). HIGH = A's data reached someone else even with the cache-busting query: a missing ownership check, not a cache; report it under access control. MEDIUM = the headers would let a shared cache store the answer, or a 304 came back for A's validators.
5. Check what sits in front of the real deployment (CDN, reverse proxy, host page cache) and its rules: does it cache anything with a cookie or `Authorization`, and does it respect `Cache-Control: private`? Put the config lines in the report.
6. Check sign-out on a shared device: after sign-out, does the back button or the service worker still show the personal page? Is any in-memory user cache cleared on sign-out, password change and role change (the LOW lead)?

## How to prove a fix
Re-run the same live command: no CRITICAL, and every personal path shows `cache-control: private, no-store` (or `private, no-cache`). Re-run `--static`: the lead is gone or marked false. For a CDN, show the rule that skips cookies or private answers.

## Report
One finding per path: the evidence (which visitor saw which marker, or the header line), the cache that caused it, and the fix. Put HIGH "not a cache" hits under access control. Name the paths you tested and the CDN or proxy rules you could not see.
