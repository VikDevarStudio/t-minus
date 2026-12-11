# Decisions: Fix, Accept risk or Disagree, saved for the next run
**Phase:** H Report, then fix mode and the next verify or diff run
**Applies when:** the report has open findings the owner needs to decide on
**Helper:** `node <skill-dir>/scripts/tminus.mjs decisions page <project-dir>`, `decisions import <file> <project-dir>`, `decisions due <project-dir>`

Why it matters: a report people can't act on goes stale. Recording each decision, with a reason and an end date for accepted risks, means the next run knows what to fix, what to re-test and what to raise again.

## Manual steps
1. Run `decisions page <project-dir>`. It writes `.t-minus/decisions.html` listing every open finding with **Fix**, **Accept risk** (needs a reason and an expiry date) and **Disagree** (needs a reason). Earlier decisions from `.t-minus/decisions.json` are filled in.
2. The owner opens it, decides, and presses "Save decisions.json". The page sends nothing anywhere; the browser saves the file to their downloads.
3. Run `decisions import <downloaded file> <project-dir>`. It checks every entry (the finding exists in the ledger, the choice is valid, Accept has a reason and a future date, Disagree has a reason) and merges them into `.t-minus/decisions.json`. If anything is wrong it saves nothing and lists the problems. Accepting a CRITICAL is recorded with a warning: the gate never gives a Go with an accepted CRITICAL.
4. **Fix mode** reads `decisions.json` and fixes the findings marked Fix (product decisions still need their own yes).
5. **The next run re-tests every Disagree claim** and records what it saw: if the attack still works, the finding stays open with the new evidence; if not, it moves to the dossier's "Proven false findings" with the evidence.
6. **Expired accepted risks come back as open.** At the start of every verify or diff run, run `decisions due <project-dir>` (exit 2 when any have expired) and treat each listed finding as open again until the owner decides again.

## Proving a fix
`decisions due` returns 0 when no accepted risk has expired. A Disagree is settled only by a test result, never by the reason alone.

## In the report
A "Decisions" table: finding, choice, reason, expiry. Accepted risks are listed again under the verdict.
