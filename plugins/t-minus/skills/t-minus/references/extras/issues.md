# Issues: draft a GitHub issue for each finding left for later
**Phase:** H Report
**Applies when:** findings stay Open or Needs human after the run and the project uses GitHub issues
**Helper:** `node <skill-dir>/scripts/tminus.mjs issues <project-dir>`

Why it matters: findings that stay in a report get forgotten. An issue per finding puts them where the team already plans work.

## Manual steps
1. Run `issues <project-dir>`. For every finding whose status is open (anything but Fixed, Already OK, Not applicable, Accepted) or Needs human, it writes `.t-minus/issues/<id>.md`: why it matters, steps to reproduce on a local copy, how to prove the fix, and suggested labels (`t-minus`, `severity-<level>`, `area-<area>`, `needs-human`). Optional ledger fields fill these in: `why`, `steps` (a list), `proof` (a list). Email addresses, key-like strings and paths to secret files are left out.
2. It prints a `gh issue create --title ... --body-file ...` command per draft, once for bash and once for PowerShell. **It never runs them.**
3. Read each draft. If the repo is public, an issue is public too: no secret values, no exploit details beyond what is needed to fix it, no customer data. For a serious security hole in a public repo, suggest a private security advisory instead.
4. **Create the issues only on the owner's yes,** by running the printed commands (the owner or the agent with the owner's go-ahead). Labels must exist in the repo before `--label` works.

## Proving a fix
Each draft's "How to prove the fix" says which test or request must fail before and pass after. Close the issue when verify mode records the finding as Fixed.

## In the report
List the draft files and whether the owner chose to create the issues.
