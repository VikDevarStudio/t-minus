# Performance and Cost at Scale
**Phase:** C Production readiness (with `operations.md` section on indexes and queries)
**Applies when:** the app has a server and a database (SQL, SQLite, Django ORM, Prisma, Mongo) or serves images
**Helper:** `node <skill-dir>/scripts/tminus.mjs perf <project-dir>`

Why it matters: an app that is fast with 20 test rows can time out at 50,000. Missing indexes, N+1 queries and unbounded lists grow cost and latency with every new user.
The helper finds the usual causes in code; only real data shows how bad each one is.

## Steps
1. Run the helper and open every hit. Confirm it in the code: is the column really filtered on every request? Does the loop really run a query per item? Is the list really unbounded?
2. Missing indexes: check the table and any migration files for an index the helper did not see (created in a migration, an ORM `@@index`, or by the hosting dashboard). A column that is already narrowed by an indexed column in the same WHERE does not need its own index.
3. N+1: for each loop hit, count queries per page. With Django, turn on `django.db.connection.queries` (DEBUG) or the debug toolbar; with Node, log each SQL call for one request.
4. Unbounded lists: decide a page size per list (50 is a fine default) and a server-side maximum. Admin and export screens count too: exports should stream or run as a job.
5. Seed a local copy with realistic volume (for example 10,000 users, 100,000 orders, 50,000 reviews) and time the main pages and API calls before and after each fix. Use the database's query plan (`EXPLAIN QUERY PLAN` in SQLite, `EXPLAIN ANALYZE` in Postgres) on the slowest queries: "SCAN table" on a big table means no index is used.
6. Rows read at scale: where the helper did not give numbers, estimate rows read per request at 1k and 100k users from the seed data (rows per user x users) for the 3 busiest routes.
7. Sync work in handlers: confirm the file or crypto call runs per request (not once at startup). Password hashing should use the async API.
8. Growing caches: check whether the Map/dict is ever trimmed or expires; note that in-memory state breaks with more than one server (`operations.md` section 8).
9. Outbound calls with no timeout: confirm the call happens during a user request; a hung provider ties up workers.
10. Images: check the largest images on the main pages in the browser network tab, and whether user uploads are resized on upload.

## How to prove a fix
Re-run the helper (the hit is gone), and show the before/after timing or query count on the seeded copy, or the query plan switching from a scan to an index search.

## Report
A **Performance at scale** table: hit, confirmed or not, measured effect (time or query count with the seed size), fix. Put unfixed items with the traffic level where they start to hurt.
