# AI Diff: What the Last AI Change Quietly Removed
**Phase:** F Proof (after an AI tool changed code; also at the start of diff mode)
**Applies when:** the project is a git repository and an AI tool (or anyone) made a change you have not read line by line
**Helper:** `node <skill-dir>/scripts/tminus.mjs ai-diff <project-dir>` (pick the range with `--from <ref>` and `--to <ref>`; default: last tag, or HEAD against uncommitted changes, or the last commit)

## Why it matters
AI coding tools often "fix" a failing request by deleting the thing that failed: an auth check, an ownership filter, a validation line, a rate limit, a test. The change looks small and the feature works again, so nobody reads the removed lines.
The helper reads only the diff (read-only git: `diff`, `show`, `ls-files`, `rev-parse`) and lists removed safety code, string-built SQL that replaced a parameterized query, skipped or deleted tests, weakened test scripts or CI, new routes without auth, CORS `*`, loosened settings, new dependencies and secrets added to tracked files (values masked).

## Manual steps
1. Run the helper on the range the AI touched. If the change is uncommitted, the default compares HEAD with the working tree, including untracked files.
2. Open every HIGH and MEDIUM lead in the diff itself (`git diff <from> <to> -- <file>`). For "may have moved" leads, find where the check went and confirm it still runs on the same route.
3. For each removed auth, ownership or validation line, write the request that proves it: as user B, read user A's record; send the bad input; repeat the request past the old limit. Run it on a local copy only.
4. For behaviour changes (for example a search placeholder now bound without `%` wildcards), run the feature once with the old and once with the new code and compare results.
5. For deleted or skipped tests, read what they asserted, put them back, and run them. A test that now fails is a regression the AI hid.
6. Read the "Safety added" note too: it shows what the change improved, so the report is fair.

## Proving a fix
Re-run the helper on the same range: the lead is gone or marked "may have moved" with the new location. The restored test passes, and the proof request from step 3 is refused again (401, 403, 404 or 400).

## In the report
One finding per real removal: the file and line, the removed line, the proof request and its result, and the fix. Say which range was compared. A clean helper result is not proof that the change is safe; say what you read by hand.
