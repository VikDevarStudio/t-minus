# Other ways to install t-minus

The recommended way for Claude is the plugin (see the README). These options are for other agents or for installing by hand.

**Any agent with the skills CLI** (Claude Code, Cursor, Codex and others)
```bash
npx skills@1.9.1 add VikDevarStudio/t-minus --skill t-minus
```

**Manual**
```bash
git clone https://github.com/VikDevarStudio/t-minus
cp -r t-minus/skills/t-minus ~/.claude/skills/
```
