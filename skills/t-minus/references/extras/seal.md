# Seal: tie the report to the code it audited
**Phase:** H Report (after the ledger and the gate); also at the start of verify and diff modes
**Applies when:** always, once a report exists
**Helper:** `node <skill-dir>/scripts/tminus.mjs seal <project-dir>` and `node <skill-dir>/scripts/tminus.mjs seal <project-dir> --verify`

Why it matters: a Go is only true for the code that was audited. Weeks later the report still says Go while the code has changed, and nobody can tell. The seal makes that visible.

## Manual steps
1. **Seal at the end of the run**, after `LAUNCH_AUDIT_REPORT.md` and `.t-minus/ledger.json` are written: run `seal <project-dir>`. It writes `.t-minus/seal.json` with the SHA-256 of the report, the ledger and every app file (with git, the file list follows `.gitignore` and uncommitted changes are included; without git, databases, logs and upload folders are skipped). It writes nothing else.
2. **Paste the seal line into the report** under "Where the fixes are": the report hash, the file count and the git commit if there is one.
3. **Tell the user what it is and isn't.** It shows changes, it doesn't prove who wrote the report: anyone who can edit the files can also rewrite `seal.json`. To make a rewrite visible too, the user commits `.t-minus/seal.json` with the report, or publishes the report hash where others can see it (a release note, a signed tag).
4. **At the start of verify and diff modes, and before repeating an old verdict,** run `seal <project-dir> --verify`. Intact (exit 0) means the report and code are as sealed. Broken (exit 2) lists what changed: an edited report, a changed ledger, or app files changed, added or deleted. A broken seal means the old verdict no longer counts: re-check the changed files (diff mode) before saying Go again.
5. **Never seal a report you didn't finish**, and never re-seal to make a broken seal pass without re-checking what changed.

Committing only the report and `seal.json` later doesn't break the seal; changing any app file does.
