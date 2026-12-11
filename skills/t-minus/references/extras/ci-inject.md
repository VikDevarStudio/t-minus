# CI injection: untrusted text and pull request code in workflows
**Phase:** B Security (repo and CI, see `repo-and-ci.md`)
**Applies when:** the repo has GitHub Actions workflows (`.github/workflows/*.yml`) or composite actions (`action.yml`).
**Helper:** `node <skill-dir>/scripts/tminus.mjs ci-inject <project-dir>`

Why it matters: a workflow that pastes a pull request title into a shell script lets anyone who opens a pull request run commands in your CI. A workflow on `pull_request_target` that checks out and runs the pull request's code gives a stranger your secrets and a token that can push. These are the most common ways open repos lose their keys. Earlier benchmark runs missed the title injection in one of three runs, so the helper now finds it.

## Manual steps
1. Run the helper. It reports:
   - untrusted event text (`github.event.pull_request.title` and body, issue and comment bodies, `github.head_ref`, commit messages, workflow_run branch names) used directly inside `run:` or a `script:` block
   - `pull_request_target` or `workflow_run` workflows that check out the pull request's own code, and what runs after it
   - `permissions: write-all`, or no permissions block on those triggers
   - secrets passed to steps that run the pull request's code
2. Never mark CI "not applicable" while the repo has workflows. Each CRITICAL, HIGH or MEDIUM hit gets a status in the report.
3. Read each flagged workflow yourself. Check which events trigger it and whether forks can trigger it.
4. Other CI systems (GitLab, Bitbucket, CircleCI) are not parsed; read their scripts for the same patterns.
5. Unpinned actions and `npm install` in CI come from the `supply-chain` helper; don't report them twice.

## Proving a fix
- Re-run the helper: no hits left.
- Show the fixed lines. Untrusted text reaches the script only through `env:` and is used as `"$VAR"`, in double quotes. Tests on pull requests run on `pull_request`, not `pull_request_target`. Permissions are `contents: read` unless a job needs more. No secrets reach steps that run pull request code.
- Don't open a real malicious pull request against the repo to prove it. A local copy of the workflow and the helper output are enough. If the workflow already ran on outside pull requests, rotating the exposed secrets is the owner's decision (**Needs human**).

## In the report
One finding per hit under repo and CI, with file and line. Mark secret rotation as **Needs human** when the workflow may already have run on an outside pull request.
