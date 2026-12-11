# Repository and CI checklist

Part of the t-minus skill. The repo and its automation can leak secrets or let someone change production code. Record each item in the report as Fixed / Already OK / Not applicable (with reason) / Needs human. Settings on the git host are usually **Needs human**: explain exactly where to click.

## Access

- Everyone with write access still needs it. Former teammates and old bots are removed.
- Two-factor authentication is required for every member of the organization or team.
- The repo's visibility is what the user expects: a private project isn't public by mistake, and a public repo contains no internal notes, customer data or real config.

## Protecting the main branch

- The main branch is protected: changes arrive through pull requests, required checks (tests, build) must pass, and force pushes and deletion are blocked.
- *(Growing)* At least one review is required, and a `CODEOWNERS` file covers sensitive paths (auth, payments, infrastructure).

## Secrets

- The git host's **secret scanning and push protection** are on where available, so new keys are blocked before they land. (The full-history scan itself is in `security.md`.)
- CI secrets live in the git host's encrypted secrets or protected environments, never in workflow files, and production secrets are only available to jobs that deploy from the main branch.
- Deploy keys used by CI can do only what the job needs, and belong to the project rather than one person's account.

## CI workflows *(GitHub Actions or similar)*

- Each workflow sets the smallest `permissions:` it needs (for example `contents: read`), not the default broad token.
- Workflows triggered by outside contributors don't run untrusted code with secrets. In GitHub Actions, `pull_request_target` must not check out and run the pull request's code.
- Untrusted text (issue titles, PR titles, branch names, comment bodies) is never pasted directly into `run:` shell scripts; pass it through an environment variable instead. Otherwise a crafted title can run commands. Read every workflow for `${{ github.event.* }}` text used inside `run:` and never mark CI not applicable while the repo has workflows.
- Third-party actions are pinned to a full commit SHA (or at least a tag from a publisher you trust), not a moving branch.
- CI installs from the lockfile (`npm ci`, `pnpm install --frozen-lockfile` or the equivalent), runs the tests and the build on every pull request, and fails when they fail.

## Dependencies over time

- Automated dependency updates and security alerts are on (Dependabot, Renovate or the host's equivalent), so the dependency scan doesn't go stale after launch.
- The runtime and framework versions are still supported and receive security fixes (see `operations.md`).
