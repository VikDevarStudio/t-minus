# Catalog: every checklist item with a stable id
**Phase:** H Report (coverage of the checklists), and t-minus maintenance
**Applies when:** you want to say how many of t-minus's own checks a run gave a status to
**Helper:** `node <skill-dir>/scripts/tminus.mjs catalog [list|stats] [skill-dir]` and `catalog count --ledger <ledger.json>`

Why it matters: "we checked everything" can't be measured while checks are only bullets in Markdown. A catalog gives each bullet an id, so a ledger can say which checks it covered and a run can report "312 of 1,700 checks given a status".

## Manual steps
1. `catalog` (or `catalog list`) prints a JSON index of every line that starts with `- ` under a heading in `references/**/*.md`: id, file, line, heading, text, and the file's "Applies when" line if it has one. The id is `<file slug>.<heading slug>.<6 hex characters of the bullet's SHA-256>`; idea numbers like "(#30)" are left out of the heading slug. The same bullet keeps its id across runs; editing its words makes it a new check.
2. `catalog stats` prints the number of items per reference file. Contributors use it to see where checklists grew.
3. When recording a finding or control, add `"check": "<catalog id>"` (or a list of ids) to it in the ledger. `catalog count --ledger .t-minus/ledger.json` then reports how many catalog items the ledger covers and lists ids that no longer exist (a bullet was edited or moved).
4. It reads the skill folder only (default: this skill), never an app.

## Proving a fix
Not a check on the app. After editing references, run `catalog count` on an old ledger to see which ids changed.

## In the report
Optional: "Checklist coverage: 312 of 1,726 catalog items given a status."
