---
description: t-minus resume - continue a stopped t-minus run from its checkpoint, after confirming the code hasn't changed (or re-checking what did)
argument-hint: "[optional notes]"
---

Use the t-minus skill to **resume** the stopped run on this project. Follow "Checkpoints and resume" in `references/run-control.md`: run `node <skill-dir>/scripts/tminus.mjs checkpoint resume <project-dir>`, continue from the step it names if the code is unchanged; if it refuses because code changed, re-open and re-check the changed files first (auth, payments and data-access controls in them drop back to Present, untested) and only then continue with `--accept-changes`; ask the owner if the branch differs or the checkpoint is missing, and keep the same mode, scope, ledger IDs and report.

Notes from the user: $ARGUMENTS
