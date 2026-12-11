# Checkpoint: carry on after a usage limit or a new session
**Phase:** all phases (save after each step of a long run)
**Applies when:** the audit may not finish in one session (large app, full mode, usage limits)
**Helper:** `node <skill-dir>/scripts/tminus.mjs checkpoint save <project-dir> --step "<done>" --next "<next>"` and `checkpoint resume <project-dir>`

Why it matters: a run that hits a limit halfway loses its place, and a new session either repeats work or trusts results for code that has since changed.

## Manual steps
1. After each step, save: `checkpoint save <dir> --step "phase C: order access tested" --next "phase C: payments webhook"`. It writes `.t-minus/checkpoint.json` with the time, the commit, a SHA-256 of the working tree (git status, staged and unstaged changes and the content of new files, leaving out t-minus's own output; without git, every file's hash), the list of steps done and the findings count from the ledger.
2. In a new session, run `checkpoint resume <dir>` before anything else. It prints the steps done, the next step and the findings count then and now.
3. **If the code changed since the checkpoint,** resume refuses (exit 2) and says what changed: a new commit and its files, or different uncommitted changes. A commit that only adds t-minus's own files (report, ledger) does not count. Earlier findings and Proven controls may no longer hold: re-check the changed files first (diff mode), and controls in auth, payments or data access in those files drop back to Present, untested.
4. Only pass `--accept-changes` when the changes are known and outside the audited areas; it prints a warning and carries on.

## Proving a fix
Not a check. `resume` returns 0 on unchanged code and 2 after any code change.

## In the report
If the run was resumed, say from which step, and list any changes accepted with `--accept-changes`.
