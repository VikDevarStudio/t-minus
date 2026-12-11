# Mission: a live status page for a long audit
**Phase:** all phases (refreshed after each step of a full or long run)
**Applies when:** the run takes long enough that the owner wants to watch it
**Helper:** `node <skill-dir>/scripts/tminus.mjs mission <project-dir>`

Why it matters: a long audit looks like silence. A page that shows the phase, how much was read and what was found so far keeps the owner informed and lets them stop the run at a sensible point.

## Manual steps
1. At the start of the run, tell the owner they can open `.t-minus/mission.html` in a browser. Run `mission <project-dir>` after each step: it rebuilds the page from `.t-minus/ledger.json` (write the ledger as you go) and `.t-minus/progress.json`.
2. Keep `.t-minus/progress.json` up to date (optional, all fields optional):
   ```json
   { "phase": "C Security", "step": "testing order access with two accounts", "started": "2026-12-11T09:00:00Z",
     "notes": ["recon done: Express + SQLite, 3 roles"], "redteam": { "planned": 12, "tried": 5 } }
   ```
   Red-team attempts can also go in the ledger as `"redteam": [{ "scenario": "...", "result": "blocked" | "got through" | "partly", "control": "CTL-04" }]`.
3. The page shows the phase and step, the gate so far, source files opened, open findings as cards by severity (text shortened; emails and key-like strings hidden), red-team progress and the latest notes. It reloads itself every 15 seconds with a meta refresh. It has no scripts and loads nothing from outside.
4. **Stop and report.** A file page can't send anything to the agent, so the page tells the owner to type `stop and report` in the chat. When they do: finish the current step, save the ledger, and write the report with what was and was not checked.

## Proving a fix
Not a check. Open the page once after the first update and confirm it shows the current phase.

## In the report
Nothing extra; mention that the page was offered.
