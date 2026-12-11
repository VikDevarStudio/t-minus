---
description: t-minus lite diff mode - audit only what changed since the last audit (or a commit you name), then fix it; fast enough to run before every release
argument-hint: "[optional: starting commit or tag, or 'review only']"
---

Use the t-minus-lite skill in **diff** mode on this project. Find the starting point (the last audit's commit, or the ref below), read the changes since then, and apply only the checklist items and attack scenarios those changes touch. Fix issues following How to work, unless the user says review only. Append a "Diff audit since <ref>" section to `LAUNCH_AUDIT_REPORT.md` and a line to `T-MINUS-HISTORY.md`.

Starting point or notes from the user: $ARGUMENTS
