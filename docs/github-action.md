# Run t-minus on every pull request (GitHub Actions)

t-minus can review each pull request before it's merged, using Anthropic's [Claude Code GitHub Action](https://github.com/anthropics/claude-code-action). It runs in **review** mode, so it changes nothing and only comments.

> **Status: a starting point, not yet tested end to end by the t-minus author.** Input names follow the action's v1 documentation at the time of writing. Check the [official GitHub Actions guide](https://code.claude.com/docs/en/github-actions) and the action's [examples](https://github.com/anthropics/claude-code-action/tree/main/examples) before relying on it, and please report what needed changing.

## 1. Add your credentials

In your repository, go to **Settings → Secrets and variables → Actions** and add `ANTHROPIC_API_KEY` (or set up the Claude GitHub app with `/install-github-app` in Claude Code, which can create the secret for you). Never put the key in the workflow file.

Each run uses your Anthropic account, so set a spending limit there first.

## 2. Add the workflow

Create `.github/workflows/t-minus-review.yml`:

```yaml
name: t-minus review
on:
  pull_request:
    types: [opened, synchronize, ready_for_review]

permissions:
  contents: read
  pull-requests: write

jobs:
  review:
    if: github.event.pull_request.draft == false
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          plugin_marketplaces: "https://github.com/VikDevarStudio/t-minus.git"
          plugins: "t-minus@t-minus"
          prompt: |
            Run t-minus in review mode on the changes in pull request #${{ github.event.pull_request.number }} only
            (compare against the base branch). Change no files. Post one comment on the pull request with the
            Summary table, the most dangerous finds and every Open item, using `gh pr comment`.
          claude_args: '--allowedTools "Bash(gh pr comment:*),Bash(gh pr diff:*),Bash(gh pr view:*),Bash(git diff:*),Bash(git log:*)"'
```

## 3. Keep it safe

- The workflow uses `pull_request`, not `pull_request_target`, so pull requests from forks don't get your secrets (see `repo-and-ci.md`).
- `permissions` is limited to reading code and writing pull request comments.
- Consider pinning `anthropics/claude-code-action` to a full commit SHA once you've confirmed a version works.
- Limit which paths trigger it (`paths:`) if reviews on documentation changes waste credits.
