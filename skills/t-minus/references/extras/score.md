# Score: a Launch Readiness Score from 0 to 100
**Phase:** H Report (after the ledger and the gate)
**Applies when:** always, once `.t-minus/ledger.json` exists
**Helper:** `node <skill-dir>/scripts/tminus.mjs score <project-dir>` (`--save` adds the score to `T-MINUS-HISTORY.md`)

Why it matters: owners ask "how close are we?" and a list of 30 findings doesn't answer that. One number that moves as fixes land shows progress between runs. The gate still decides Go or No-Go; the score only summarises.

## The formula (so anyone gets the same number)
Start at 100 and subtract three penalties. Round each penalty to a whole number.

1. **Open findings, at most 60.** Add 25 for each open CRITICAL (or Blocker), 12 for each open HIGH, 4 for each MEDIUM, 1 for each LOW, 0 for INFO. "Open" means any status except Fixed, Already OK, Not applicable and Accepted (the gate's rule). If the sum is over 60, use 60.
2. **Proof, at most 25.** Take the controls whose area is `auth`, `payments` or `data-access`. Penalty = 25 x (1 - proven / total), where "proven" means status Proven and an `evidence` entry. If the gate says the app has one of those areas but the ledger lists no control for it, the penalty is the full 25. With no such controls and no such code, it is 0.
3. **Coverage, at most 15.** Penalty = 15 x (1 - opened / total), where total is the app's source files (code files, not tests, bundles or `node_modules`, the same rule as the `coverage` helper) and opened is how many of them the ledger's `opened` list names. No source files means 0.

Score = 100 - (1) - (2) - (3), never below 0. **Cap:** while any CRITICAL or HIGH is open, or the gate says No-Go, the score is at most 49. Bands: 90-100 ready, 70-89 nearly ready, 50-69 work needed, 0-49 not ready.

## Manual steps
1. Run the gate first and fix the ledger if it is incomplete (missing `opened`, controls without evidence). The score is only as honest as the ledger.
2. Run `score <project-dir>`. Put the score line and its three penalties in the report summary, next to the gate verdict, never instead of it.
3. With the user's agreement to keep history, run it with `--save`. It appends one dated line under "Launch Readiness Score history" in `T-MINUS-HISTORY.md` (created if missing), with a small text trend of the last 20 scores (`_` lowest to `#` highest). It writes nothing else.
4. Never edit the ledger to raise the score. A finding closes when its fix is proven, not when it is renamed.

## Proving a fix
Re-run the score after the fixes and verify mode: the open-findings penalty drops only for findings the ledger now marks Fixed, and the proof penalty drops only for controls with recorded evidence.

## In the report
"Launch Readiness Score: 62/100 (work needed): open findings -16, proof -12, coverage -10." If capped, say why ("capped at 49: 1 open HIGH").
