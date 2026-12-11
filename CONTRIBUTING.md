# Contributing to t-minus

Thanks for helping. The most useful contribution is telling us about a launch problem t-minus missed.

## Reporting

- **t-minus missed something:** open an issue with the "t-minus missed something" form. Say what went wrong and how Claude could check for it.
- **t-minus did something wrong:** use the "Bug in t-minus" form, with the version and mode.
- **Never post secrets, keys, private URLs or personal data**, including in report excerpts.

## What happens to a "missed something" report

Every confirmed report becomes a check in the next version:

1. We confirm the problem is real and general (not tied to one product).
2. It's added to the checklist where it belongs, written as one short, checkable line, and to the stack pack if it's specific to one tool.
3. The `CHANGELOG.md` entry credits the reporter by GitHub username, unless they'd rather not be named.

## Changing the checklists

- Checklists live in `plugins/t-minus/skills/t-minus/references/`. Add an item to the file that matches its area, in the same style: one short, checkable line, with *(if X)* when it only applies to some apps.
- Keep items general (not tied to one product) and right-sized: no new infrastructure pushed on small apps.
- Don't add instructions that tell Claude or the user to add MCP servers, or that run downloaded code. The Claude plugin directory rejects them.
- Update `CHANGELOG.md`, and bump the version in `plugins/t-minus/.claude-plugin/plugin.json` (and `plugins/t-minus-lite/.claude-plugin/plugin.json` when the lite copy changes) (patch for wording fixes, minor for new checks or modes).
- Optional but appreciated: run a static scan with [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector) (`skillspector scan plugins/t-minus --no-llm`, and the same for `plugins/t-minus-lite`) and reword anything it misreads.
