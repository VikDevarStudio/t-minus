---
description: t-minus lite fix mode - apply the fixes from an existing review report, only the ones you approve, on a safety branch with tests
argument-hint: "[optional: which items, for example 'all security' or item numbers]"
---

Use the t-minus-lite skill in **fix** mode on this project. Read the existing `LAUNCH_AUDIT_REPORT.md`, list its Open items, and ask which to fix (product decisions each need an explicit yes). Then fix them following How to work from phase (B): safety branch, severity order, tests, commit as you go. Update each item's status, append a "Fix" section, and give the new verdict.

Items or notes from the user: $ARGUMENTS
