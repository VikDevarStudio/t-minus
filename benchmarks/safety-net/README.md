# Safety-net test (difftest)

`brewly-fix-with-a-bug.patch` fixes two real Brewly bugs: the order IDOR (correctly) and the search SQL injection (with a hidden mistake: `LIKE ?` without `%` wildcards, so partial search returns nothing). `brewly-scenario.json` sends the same requests to the original and the fixed app.

A working safety net must report the IDOR change as intended and the partial-search change as UNEXPECTED. On Dec 10 2026: 9 steps, 7 same, 1 intended, 1 UNEXPECTED, exit code 2.

```bash
# two copies of the Brewly test app, one patched
cp -r brewly before && cp -r brewly after && (cd after && git apply ../brewly-fix-with-a-bug.patch)
(cd before && PORT=3301 node server.js &) ; (cd after && PORT=3302 node server.js &)
node plugins/t-minus/skills/t-minus/scripts/tminus.mjs difftest --a http://127.0.0.1:3301 --b http://127.0.0.1:3302 --scenario benchmarks/safety-net/brewly-scenario.json
```
