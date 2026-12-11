# Tests that bite: undo each fix and see a test fail
**Phase:** F Proof (after fixes, in fix, diff and verify modes)
**Applies when:** the project is a git repository, a fix has been committed, and the project has a test command that passes.
**Helper:** `node <skill-dir>/scripts/tminus.mjs bite <project-dir> --fix <commit-or-range> --test <command words...>` (add `--yes-run` before `--test` to run it)

Why it matters: a fix nobody tests comes undone at the next AI edit. A test suite can be green and still not notice when a fix is removed. This tool undoes each piece of a fix, one at a time, and checks that some test fails. A piece that can be removed with every test still passing is a fix no test protects.

## What the helper does
- Resolves the fix: one commit (compared with its parent) or a range `a..b`.
- Lists the changed hunks in non-test files (test files, docs, lock files and binaries are skipped and listed).
- Without `--yes-run` it stops there and prints the plan: the hunks, the test command and how many runs it would make. Nothing is executed.
- With `--yes-run` it exports the project at the fix commit with `git archive` into a new temporary folder outside the project, links installed dependency folders (`node_modules`, `.venv`) read-only, and runs the test command there with no shell and a timeout:
  1. once on the fix itself (it must pass, or nothing can be measured);
  2. once per hunk, with only that hunk put back to its pre-fix lines;
  3. once with the whole fix undone.
- Prints "N of M fix hunks are caught by a failing test; these are not: ...". The temporary folder is deleted afterwards (`--keep` keeps it).
- It never changes the working tree, the index, branches or the stash of the real project.

## Manual steps
1. **Ask before running.** The test command runs the project's own code M+2 times. Show the owner the plan output and the command, and run with `--yes-run` only after a yes. Never point it at a test command that deploys, sends email, charges cards or talks to production; if the suite needs a database, use a local test database.
2. **Pick the fix.** Use the commit or range that holds the fix for one finding (one finding per run keeps the answer readable). In fix mode, that is the commit the fix branch made for that finding.
3. **Read each hunk that is not caught.** Some are fine to leave: logging, comments, a renamed variable. Hunks that hold the actual control (an auth check, an owner filter, a price lookup, a limit) need a test.
4. **Write the missing test** as a proof test (`proof.md` section 2): it fails with the hunk undone and passes with it. Run bite again until the control's hunks are caught.
5. **If the baseline fails**, the suite doesn't pass from a fresh checkout (missing env vars, a service, generated files). Fix that first; record it as a reliability finding if the project can't be tested from a clean clone.
6. **Windows:** commands like `npm` are `.cmd` files that need a shell; give the real program instead (`node --test`, `node node_modules/jest/bin/jest.js`, `python -m pytest`).

## Proving a fix
- The run shows every hunk that holds a control as caught, and "Whole fix undone at once: a test fails".
- Record the bite line (`N of M caught`) next to the control in the report; a control whose hunks are all caught can keep its Proven status after later edits.

## In the report
Per fix: the commit, `N of M hunks caught`, the hunks not caught with a one-line reason each (needs a test / cosmetic), and the test added. A fix with no caught hunk at all is **Present, untested** however good the code looks.
