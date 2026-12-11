# Behavior safety net: prove the fixes didn't break anything

Part of the t-minus skill. Runs in every mode that changes code (full, audit, ux, fix, diff), starting **before the first fix**.

The top fear of an owner with no tests is "will the audit's fixes break my app?". Most AI-built apps have no test suite, so "I ran the tests" proves nothing. This pass records what the app does before you change anything, replays it afterwards, and explains every difference.

## 1. Record before you fix (end of phase A)

1. Commit or stash nothing of yours yet: the starting point is the commit the audit began on (How to work, rule 7). Make a second working copy of it, for example `git worktree add ../app-before <start-commit>`, with its own copy of any local database file.
2. Write a **scenario file**, `.t-minus/scenario.json`: the requests that cover what each role does in the app: sign up, log in, browse, the main flow (order, post, book, pay in test mode), each role's own pages, plus the attacks you're about to fix. Use local test accounts. Format:

```json
{
  "steps": [
    { "name": "alice logs in", "as": "alice", "method": "POST", "path": "/api/login",
      "json": { "email": "alice@example.com", "password": "alice123" }, "save": { "tokenA": "$.token" } },
    { "name": "alice lists her orders", "as": "alice", "method": "GET", "path": "/api/orders/mine",
      "headers": { "Authorization": "Bearer {{tokenA}}" } },
    { "name": "alice reads bob's order", "as": "alice", "method": "GET", "path": "/api/orders/2",
      "headers": { "Authorization": "Bearer {{tokenA}}" } }
  ],
  "ignore": ["$..created_at"],
  "expect_change": { "alice reads bob's order": "SEC-003" }
}
```

   Each `as` actor keeps its own cookies. `save` stores a value from a JSON response for later steps as `{{name}}`; a `save` that finds nothing leaves `{{name}}` unfilled, and that step is reported as an ERROR. `vars` (top level) sets starting values, such as a product id. `json` sends a JSON body; `body` sends a raw string body (form data, for example) with whatever `headers` you give. `ignore` lists fields that change on every run, at the top level or per step. Times, UUIDs, long hex tokens and JWTs are ignored automatically.

## 2. Replay after the fixes (phase G)

Start both copies on different local ports, each with a fresh copy of the same seed data (reset or re-seed **both** databases before every run; starting only the "after" copy on fresh data makes every row-count differ), and run:

```
node <skill-dir>/scripts/tminus.mjs difftest --a http://localhost:3001 --b http://localhost:3002 --scenario .t-minus/scenario.json
```

Every step is **same**, **intended** (the difference is listed in `expect_change` with the finding it fixes), **UNEXPECTED**, **FIX NOT SEEN** (listed in `expect_change`, but both copies answered the same, so the fix may not have taken effect) or **ERROR** (the step could not run: the server is down, refused the connection, closed it mid-request, or a `{{placeholder}}` was never filled). The run passes (exit 0) only when there are no UNEXPECTED, FIX NOT SEEN or ERROR steps: a run where the servers never answered proves nothing, so it fails. The excerpt of each difference starts just before the first character that differs. The script only talks to apps on this computer.

- For every ERROR: check that both copies are running and seeded, then look at the server log. A step that makes both servers close the connection usually means the request crashed the app; that is a finding of its own (record it), and the steps after it in that run are not proven.
- For every FIX NOT SEEN: re-test the attack by hand on the "after" copy. If it still works, the fix failed.

- For every UNEXPECTED difference: decide whether it's a broken feature (fix it, re-run) or an intended change you forgot to list (add it to `expect_change` with the finding ID, and say why in the report). Never add an entry just to make the run green.
- For screens, walk the same flows in a browser on both copies if a browser tool is available, and compare.

## 3. Record

Regression note: before 3.0.0 a step that failed on both copies (server down) counted as "same", so a run against two dead servers passed. Found by the 3.0 feature tests and fixed; see `benchmarks/MISSES.md` M4.


Add a **Safety net** line to the report: "37 recorded steps: 31 same, 6 changed on purpose (SEC-001, SEC-003, ...), 0 unexpected." If you couldn't run both copies, say so and why, and fall back to the existing tests plus the user-flow walk. Keep `scenario.json` in `.t-minus/` so the next `verify` or `diff` run can replay it.
