# Proof: every green is tested, current and complete

Part of the t-minus skill. This file changes what "OK" means in a t-minus report. It applies to every mode that gives a verdict.

Most audit tools mark a control OK because they *found it in the code*. A row-level policy that exists but blocks nothing, an ownership check that is defined but never called, alt text that exists but says nothing: all of these pass a reading. A t-minus green has to be earned by a test.

## 1. Three statuses for every control

A **control** is anything that is supposed to stop something bad: a login check, an ownership check, a role check, a row-level policy, a rate limit, a webhook signature check, a price recalculated on the server, CSRF protection, an upload rule, a deletion job, a consent gate, a form label, a focus order. Each control in the report gets exactly one status:

| Status | Meaning | How you earn it |
|---|---|---|
| **Proven** | A real attempt to break it failed | You (or the red-team) ran the attack or the check against the running app, it was blocked, and the request and response are recorded. For UX and accessibility controls: you walked it in a browser or ran the checker and it worked. |
| **Present, untested** | The code is there, but nobody tried to break it | You read it. You could not run the app, or ran out of budget, or the attack needs a production-only service. Say which. |
| **Missing** | Not there, or there but broken | A finding, with severity. |

Rules:
- **"Already OK" by reading is gone.** An item you only read is *Present, untested*, never Proven. Checklist items that are not controls (a sitemap exists, a favicon exists) keep the old statuses.
- **Auth, payments and data access need Proven for a Go.** If the app has login, any money flow, or data that belongs to one user or one shop, every control in those three areas must be Proven. A Present-untested control in those areas means No-Go, with the reason "not proven", and the report says exactly which test would prove it.
- **Proven needs evidence.** Name the test file and test name, or the exact request and the response status, in the report. "I checked it" isn't evidence.
- **The red-team counts.** An attack the blind red-team tried and failed proves the control it targeted. Record which control each red-team scenario proved.

## 2. Proof tests that stay in the repo

Every control you mark Proven in auth, payments or data access gets a small **proof test** that runs the attack and expects it to fail, so the protection survives the next AI edit.

- Put them in the project's existing test setup if it has one; otherwise create `tests/t-minus/proof.test.*` using the language's built-in test runner (`node --test`, `pytest`, `go test`), with no new dependency.
- Each test starts with a one-line plain-language **invariant** in a comment, for example `// INV-03: a customer can only read their own orders`. Write the same lines into `INVARIANTS.md` at the repo root: the app's must-always-hold rules, in words the owner can read.
- Tests run against a local server (`BASE_URL`, default `http://localhost:<port>`) with local test accounts. Never point them at production.
- Before your fix, the test must **fail** (the attack works); after, it must **pass**. Run it both ways and record both results. A proof test that never failed proves nothing.
- Offer a CI job that runs them on every pull request (`.github/workflows/t-minus-proof.yml` or the project's CI). Adding CI changes the repo's workflow, so it's a product decision: propose it, add it on a yes.

## 3. The ledger

Write `.t-minus/ledger.json` at the end of every run (create `.t-minus/` and add it to the report's "Where the fixes are"). Other runs, `verify`, `diff` and the helper script read it.

```json
{
  "version": 1,
  "tminus": "3.2.1",
  "mode": "full",
  "commit": "abc1234",
  "date": "2026-12-11",
  "opened": ["server.js", "db.js", "lib/payments.js"],
  "findings": [
    { "id": "SEC-001", "title": "Any user can read any order", "area": "security", "severity": "CRITICAL",
      "status": "Fixed", "files": ["server.js:112"], "seen_by": ["audit", "red-team"], "stability": "stable", "control": "CTL-04" }
  ],
  "controls": [
    { "id": "CTL-04", "area": "data-access", "claim": "a customer can only read their own orders",
      "status": "Proven", "evidence": "tests/t-minus/proof.test.mjs INV-03 (failed before fix, passes after)" }
  ]
}
```

- **IDs are stable.** Reuse an earlier run's ID for the same problem. Never renumber.
- **`opened`** lists every file you actually read (not files you only searched). Be honest: the coverage number is built from it.
- **`seen_by`** lists which passes found it (`audit`, `red-team`, `second-pass`, `scanner`). **`stability`** is `stable` when two independent passes found it, `one-off` when only one did. One-off findings stay in the report; they get a second look before you call them false alarms or real.
- `area` for controls is one of `auth`, `payments`, `data-access`, `admin-roles`, `uploads`, `privacy`, `reliability`, `ux`, `accessibility`.

## 4. Coverage: a clean report has to say how much was examined

A finding can't exist in a file nobody opened, so a short report on an unread codebase looks exactly like a clean one. Every report gets a **Coverage** line near the top:

> Coverage: 14 of 14 security-sensitive files opened (100%), 23 of 23 routes tested, 9 of 9 tables mapped, 6 of 6 user flows walked.

- **Any security-sensitive file never opened (auth, payments, data access, admin, uploads) means No-Go**, with the list of files. Open them and finish the audit instead.
- If the mode is partial (diff, quick, a single area), say what the coverage covers and that the rest wasn't examined.

## 5. The helper script (optional, recommended)

The skill ships a zero-dependency Node script, `scripts/tminus.mjs` (in the skill folder, next to `SKILL.md`). It reads files and the ledger; it changes nothing. If Node 18+ is available, run:

- `node <skill-dir>/scripts/tminus.mjs coverage <project-dir>`: which security-sensitive files exist and which the ledger says were never opened. Its file list comes from keyword matching, so it can include a file that isn't really sensitive; open it anyway or say why it doesn't count.
- `node <skill-dir>/scripts/tminus.mjs gate <project-dir>`: the strictest verdict the ledger allows. It says No-Go when a Blocker, CRITICAL or HIGH item is open in any area (a HIGH privacy leak or broken admin check blocks a Go as much as an auth bug), when an auth, payments or data-access control is not Proven or has no evidence, or when a sensitive file was never opened. For a pass that checks one area or feature (promises, timetravel, effects, a single checklist), run it with `--scope <areas>` (for example `--scope privacy` or `--scope auth,payments`): it judges only those areas and labels the result a scoped check, not a launch verdict. Without `--scope` it always judges the whole launch, so a single-feature run will say No-Go. **Your verdict can be stricter than the gate, never looser.** Paste its output into the report.
- `node <skill-dir>/scripts/tminus.mjs ledger-diff <old> <new>`: in verify and diff modes, compare the previous ledger with the new one. Every earlier finding must still be accounted for; a finding that disappeared without a status, or a Fixed item that is open again, is called out.

If Node isn't available, do the same checks by hand and say so.

## 6. Current: a Go has a date and a commit

- The verdict names the commit it applies to and the date. If the fixes are on a branch, the verdict applies to that branch only.
- In `verify` and `diff` mode, if the code changed since the ledger's commit in an auth, payments or data-access file, those controls drop back to *Present, untested* until their proof tests run again.
- When live checks run (`live.md`), compare what you can see of production with the audited commit (for example, a fix that should add a header, or a route that should now return 401). If production still shows the old behavior, say "the fixes are not deployed" next to the verdict.
