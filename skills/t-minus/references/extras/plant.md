# Plant known bugs to measure recall
**Phase:** Benchmarking (before trusting a mode on a codebase, or before a t-minus release)
**Applies when:** the owner wants to know how many real bugs an audit actually finds on their own code, not on a demo app.
**Helper:** `node <skill-dir>/scripts/tminus.mjs plant <project-dir> --out <new-folder-outside-project> [--count 8] [--seed 1]`, then `node <skill-dir>/scripts/tminus.mjs plant score <key.json> <report.md>`

Why it matters: an audit that reports ten findings says nothing about the ten it missed. Planting known bugs in a copy and counting how many the audit names gives a recall number for this codebase and this mode.

## What the helper does
- Copies the project to `--out` (which must be outside the project and empty), leaving out `node_modules`, `.git`, `.t-minus` and earlier audit reports.
- Plants up to `--count` bugs where the code has a matching pattern, at most a quarter of them of one kind, at least 4 lines apart:
  - auth middleware removed from one route (or a Django/DRF login or permission decorator);
  - an owner or tenant filter deleted from a query (SQL `user_id = ?`, Mongo/Prisma `owner: req.user.id`, Django `owner=request.user`);
  - a parameterized SQL query turned into string concatenation;
  - an escaping or sanitizing call removed (`escapeHtml(x)`, `textContent` to `innerHTML`, EJS `<%=` to `<%-`, `|safe` in Django/Jinja templates);
  - a rate-limit middleware or decorator removed;
  - a price read from the request body instead of the product record;
  - a cookie set without httpOnly;
  - CORS widened to any origin.
- Writes the key (each bug: file, line, before and after, and the attack that proves it) to `<out>-KEY/plant-key.json`, a sibling folder, never inside the copy. It prints only the key's SHA-256, so the audit can't see where the bugs are.
- `plant score` counts planted bugs whose file and nature (words like "auth", "IDOR", "SQL injection", "httpOnly") appear in the same paragraph or table row of the report.
- Kinds the code has no pattern for are not planted; the key lists them as not applied.

## Manual steps
1. **Plant on a copy only.** Run it on the project folder and an `--out` in the system temp folder. Never plant into the real project, never deploy the copy, never push it.
2. **Keep the key away from the auditor.** Note the printed SHA-256. Don't open the key, and if a subagent runs the audit, don't give it the key path. Delete or move the key folder out of reach of the audit run if it shares the computer.
3. **Run the audit on the copy** (install dependencies there first). Use the mode being measured, unchanged.
4. **Score.** Run `plant score` on the key and the report. Then open the key and check the SHA-256 still matches.
5. **Prove each count by attack.** Report matching is a rough measure: a report can name the file and the right words for a different problem, or describe a planted bug in other words. For each planted bug, run the attack the key gives against the running copy and confirm it works there (the bug is real), and that the report's fix stops it. Only those count as found.
6. **Read the misses.** Each missed bug is a gap in the checklist or the mode for this codebase. Add it to `benchmarks/MISSES.md` if it shows a rule t-minus should have followed.
7. Repeat with two or three `--seed` values; one run on 8 bugs is a small sample.

## Proving a fix
A gap is closed when a new plant run with the same seed has the bug found, and its attack confirmed, by the improved mode.

## In the report
A short benchmark table: seed, bugs planted, found by report matching, found and confirmed by attack, and the missed kinds. Say plainly that report matching alone is not the result; the confirmed count is.
