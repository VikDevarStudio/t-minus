# Summary: five lines for a cofounder
**Phase:** H Report (top of the report, or as the chat reply)
**Applies when:** always
**Helper:** `node <skill-dir>/scripts/tminus.mjs summary <project-dir>`

Why it matters: a busy cofounder reads five lines, not a report. They need to know if they can launch, what could hurt them, roughly how much work is left, and what they must decide.

## Manual steps
1. Run `summary <project-dir>`. It prints exactly five lines:
   - **Can we launch?** the gate's verdict (or the ledger's own `verdict` if stricter).
   - **Top risks:** the three most severe open findings, in their `plain` wording if the ledger has it, otherwise the title.
   - **Effort to fix:** the sum of each open finding's optional `effort` field (hours as a number, or "30m", "2h", "1d" where a day is 8 hours), or "not estimated".
   - **Decisions this week:** open findings marked Needs human or with a `decision` field.
   - **Next step:** the first blocker to fix, the gate reason to clear, the decision to make, or "seal, deploy, live check".
2. Rewrite any line that reads like jargon. Never make it sound better than the report.

## Proving a fix
Not a check; it changes when the ledger changes.

## In the report
The five lines at the very top, above the detailed summary.
