# Extra checks

Each file in this folder is one extra check. It starts with three lines:

- **Phase:** the audit phase it belongs to (A to H in SKILL.md).
- **Applies when:** what the app must have for the check to matter. Skip the file when that isn't true, and say so in the report.
- **Helper:** the helper command that does the mechanical part (`node <skill-dir>/scripts/tminus.mjs <name> <project-dir>`), or "none".

At phase (A), list this folder once and note which extra checks apply to this app. Read each applying file when its phase starts, like any other checklist, and give every item a status in the report.

The helpers are zero-dependency Node scripts in `scripts/extras/`. `node <skill-dir>/scripts/tminus.mjs extras` lists them and `node <skill-dir>/scripts/tminus.mjs extras all <project-dir>` runs every read-only one at once. Their output is a lead list, never a verdict: open each hit, confirm it in the code or the running app, and record only what you confirmed. A helper that finds nothing doesn't prove the area is fine; the file's manual steps still apply.

Live helpers send requests only to an app running on this computer (localhost or 127.x), never to a deployed site. Some helpers are tools for the report rather than checks (kind `report` or `tool`; `extras all` never runs them): `standards`, `score`, `summary`, `owners` and `catalog` only read; `seal`, `passport`, `issues`, `mission`, `decisions`, `dossier`, `flightlog` and `checkpoint` write only inside `.t-minus/` (and `score --save` adds a line to `T-MINUS-HISTORY.md`). `redact` writes a masked copy of a report or log for sharing and never edits the original. Four tools run or copy code and say so before they act: `bite` (runs the project's tests on a temporary copy, only with `--yes-run`), `plant` (plants known bugs in a copy outside the project), `import-deck` (writes messy import files) and the opt-in `seatbelt` hook (`docs/seatbelt.md`).
