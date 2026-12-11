# Cockpit: the AI setup that builds the app

Part of the t-minus skill. Runs in **full** and **audit** modes (with `repo-and-ci.md`) and in **cockpit** mode.

An AI-built app is shaped by the tools that build it: the coding agent's permission settings, the MCP servers it can call, and the instruction files every future agent obeys (`CLAUDE.md`, `AGENTS.md`, `.cursorrules` and others). A launch audit that checks the app but not its cockpit leaves the next AI edit free to undo every fix, or an MCP server free to drop the production database.

## What to check

**Agent permissions** (`.claude/settings.json`, `.claude/settings.local.json`, `.gemini/settings.json`, `.codex/config.toml`, `.cursor/` and similar):
- Modes that turn off every permission prompt, committed to the repo.
- Allow rules that let the agent run any shell command, or commands that delete, publish, deploy or reach production (`rm`, `git push`, `npm publish`, cloud CLIs, database shells) with no prompt.
- All project MCP servers enabled automatically.
- Key-like values in `env` blocks; hooks that send data to a web address.
- No deny rule keeping agents from reading `.env*` files.

**MCP servers** (`.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json` and similar):
- Database servers (Supabase, Postgres, MongoDB, Firebase and others) pointed at production, or without their read-only option.
- Keys, tokens or passwords written into the config file instead of an environment variable.
- Servers run with `npx` and no pinned version, so every new release runs automatically.
- Servers from unknown authors, or reached over plain http.

**Instruction files** (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursorrules`, `.cursor/rules/`, `.windsurfrules`, `.github/copilot-instructions.md`, project commands, agents and skills under `.claude/`):
- Instructions to skip or delete tests, bypass hooks (`--no-verify`), push to main, approve their own changes or deploy on their own, hard-code keys, work against production data, or turn off a security control (RLS, auth, CSRF, rate limits, validation) to make something work.
- Planted text and hidden characters (`hostile-repo.md`); a backdoored rules file is the classic attack here.
- Keys or personal data.
- Project skills and plugins from unknown sources: list them for the owner with what each can do.

**What agents can read:** `.env` files that are not in `.gitignore`, real production keys sitting on the development machine, and no deny rule for agents.

## Fix

- Remove dangerous instructions and permission settings, and narrow broad allow rules. These files change how the owner works with their agent, so show the change and explain it; ask before removing anything the owner may rely on.
- Move secrets out of agent config into ignored env files, and list each key for rotation (Human-only tasks).
- After the audit, **offer a guardrails section** for the project's agent file (`CLAUDE.md` or `AGENTS.md`), written from this audit's findings: one line per bug class that was found and fixed (for example "Every route that reads an order checks it belongs to the signed-in user; see INVARIANTS.md"). Keep it short and point to `INVARIANTS.md` and the proof tests, which are what really enforce it. Add it on a yes.

## By hand (lite)

Lite ships no cockpit scanner. List the agent setup files yourself (for example `.claude/`, `CLAUDE.md`, `AGENTS.md`, `.cursor/`, `.cursorrules`, `.codex/`, `GEMINI.md`, `.vscode/`, `.windsurf/`, and the project's MCP server settings) and read each one against the items above. Note that secret files exist, but never open them.

## Report

Add a **Cockpit** section: each file checked, each problem with its fix, and the guardrails offer.
