---
description: t-minus lite redteam mode - a fresh attacker (a subagent where possible) tries to break the running app locally, without seeing the code changes; read-only
argument-hint: "[optional: areas to focus on]"
---

Use the t-minus-lite skill in **redteam** mode on this project. Follow "Standalone redteam mode" in `redteam.md`: run the app locally with throwaway test data, have a subagent (or yourself, cleanly) try every attack scenario without seeing any diff or report, change nothing, and record each attack that got through as an Open finding in `LAUNCH_AUDIT_REPORT.md`.

Focus or notes from the user: $ARGUMENTS
