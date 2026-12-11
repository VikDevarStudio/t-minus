# Owners: who should look at each finding
**Phase:** H Report
**Applies when:** more than one person commits to the repo
**Helper:** `node <skill-dir>/scripts/tminus.mjs owners <project-dir>` (`--all` includes closed findings)

Why it matters: in a team, a finding nobody owns is a finding nobody fixes. The person who last changed the code usually fixes it fastest.

## Manual steps
1. Run `owners <project-dir>`. For each open finding it looks at the files the finding names (`files` in the ledger): with a line number it asks `git blame` who last changed that line, otherwise it takes the author with the most commits to the file. It only reads git history, by author name. It never prints email addresses.
2. Findings whose files have no history (new files, no git) are listed under "no history".
3. Present it as a suggestion. Who changed a line last is not who caused the problem; the team decides who takes each finding.

## Proving a fix
Not a check. Re-run after reassigning to confirm every open finding has someone.

## In the report
An "Owners (suggested)" list grouped by name, only if the owner asked for team mode. Names only, never emails.
