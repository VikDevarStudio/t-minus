# Other ways to install t-minus

The recommended way for Claude is the plugin (see the README). These options are for other agents or for installing by hand.

**Any agent with the skills CLI** (Claude Code, Cursor, Codex and others)
```bash
npx skills@1.9.1 add VikDevarStudio/t-minus --skill t-minus
```

**Manual**
```bash
git clone https://github.com/VikDevarStudio/t-minus
cp -r t-minus/plugins/t-minus/skills/t-minus ~/.claude/skills/
```

## Use t-minus in other agents

t-minus is a standard Agent Skill: one folder, `plugins/t-minus/skills/t-minus`, with a `SKILL.md` and its `references/` and `scripts/`. Any agent that reads Agent Skills can load it. Get the folder once:

```bash
git clone https://github.com/VikDevarStudio/t-minus
```

Then copy `t-minus/plugins/t-minus/skills/t-minus` to the folder your agent reads. Personal folders make it available in every project; project folders share it with your team through the repo.

| Agent | Personal folder | Project folder | Status |
|---|---|---|---|
| Claude Code | `~/.claude/skills/` (or the plugin, see README) | `.claude/skills/` | tested |
| Codex CLI | `~/.agents/skills/` | `.agents/skills/` | finds the skill; format-checked, not run |
| Gemini CLI | `~/.gemini/skills/` or `~/.agents/skills/` | `.gemini/skills/` or `.agents/skills/` | finds the skill; format-checked, not run |
| GitHub Copilot (cloud agent, CLI, VS Code agent mode) | `~/.copilot/skills/` or `~/.agents/skills/` | `.github/skills/` or `.agents/skills/` | finds the skill; format-checked, not run |
| Cursor | `~/.cursor/skills/` or `~/.agents/skills/` | `.cursor/skills/` or `.agents/skills/` | format-checked, not run (not installable in the test) |

`~/.agents/skills/` is read by Codex, Gemini CLI and Copilot, so one copy there covers all three.

**macOS / Linux**
```bash
mkdir -p ~/.agents/skills && cp -r t-minus/plugins/t-minus/skills/t-minus ~/.agents/skills/
```

**Windows PowerShell**
```powershell
New-Item -ItemType Directory -Force "$HOME\.agents\skills" | Out-Null
Copy-Item -Recurse -Force .\t-minus\skills\t-minus "$HOME\.agents\skills\"
```

**skills CLI, one command for many agents** (pick agents with `-a`, or `'*'` for all it knows)
```bash
npx skills@1.9.1 add VikDevarStudio/t-minus --skill t-minus -g -a codex
```

**Gemini CLI, built-in installer** (it asks you to confirm)
```bash
gemini skills install https://github.com/VikDevarStudio/t-minus.git --path plugins/t-minus/skills/t-minus
```

**Any agent without skill support:** paste the contents of `plugins/t-minus/skills/t-minus/SKILL.md` into the chat, say which mode you want, and keep the `references/` folder in the project so the agent can open each checklist when it reaches that phase.

### How to start it outside Claude Code

There are no `/t-minus:...` commands in other agents. Ask by name instead:

- "Use the t-minus skill in quick mode on this repo."
- "Run t-minus slides on deck.pptx." / "t-minus full audit, then the red-team pass."
- Codex: `$t-minus quick` or pick it from `/skills`. Gemini CLI: it asks to activate the skill; say yes.

Subagents and per-task model choice are Claude Code features. Elsewhere t-minus does those steps itself, runs the red-team pass in a fresh chat where it can, and says in the report what ran differently (see "Running outside Claude Code" in `SKILL.md`). The helper script `plugins/t-minus/skills/t-minus/scripts/tminus.mjs` needs Node.js 18 or newer and has no dependencies.

**Honest status:** only Claude Code has been run end to end. What was tested for the others on Dec 10 2026: the folder passes the Agent Skills format check (`node plugins/t-minus/skills/t-minus/scripts/tminus.mjs portable`), and `npx skills@1.9.1 add ... -a '*' -g --copy` installed an identical copy into 55 agent folders, from which the helper script runs. Loading and running the skill inside each agent was not tested. The other paths above come from each agent's own skills documentation (Cursor's from a third-party guide, because its docs page redirected elsewhere when checked on Dec 10 2026). If you try one, please open an issue saying what worked.

In a later test (Dec 11 2026), Codex CLI, Gemini CLI and Copilot CLI each found the installed skill but stopped at their own sign-in, so the skill was format-checked there, not run. Cursor couldn't be installed in the test environment. Codex CLI's default sandbox is read-only with no network, so fix-mode steps that edit files or install packages need your approval there each time.
