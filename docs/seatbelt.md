# Seatbelt: a hook that asks before a dangerous edit

Seatbelt is an **opt-in** Claude Code hook that ships with t-minus. Before Claude edits or writes a file, it looks at what the edit removes and adds. If the edit looks like one of the classic ways AI-built apps get broken, Claude Code stops and **asks you** to approve or reject that edit, with the reason and a safer alternative. It never blocks on its own and never changes the edit; you decide.

**The t-minus plugin does not turn it on.** Installing t-minus registers no hooks. Seatbelt runs only in projects where you add it to `.claude/settings.json` yourself, as shown below.

## What it catches

| Edit | Why it asks |
|---|---|
| Removes an auth or permission check: Express middleware such as `auth`, `requireAuth`, `isAuthenticated`, `verifyToken`, `passport.authenticate(...)`; Django/DRF `@login_required`, `IsAuthenticated`, `LoginRequiredMixin`; Flask `@login_required`, `@jwt_required`; NestJS `@UseGuards`; ASP.NET `[Authorize]`; Spring `@PreAuthorize`; Rails `before_action :authenticate...`; Laravel `->middleware('auth')` | A route that loses its check is open to everyone |
| Adds `DISABLE ROW LEVEL SECURITY`, `NO FORCE ROW LEVEL SECURITY` or `DROP POLICY` | Opens every row of a table to every user |
| Adds a secret-looking value to a file git does not ignore: `sk_live_...`, `rk_live_...`, `AKIA...` access keys, `-----BEGIN ... PRIVATE KEY-----`, a Supabase `service_role` JWT, or a `NEXT_PUBLIC_` / `VITE_` / `EXPO_PUBLIC_` variable holding a service-role key | Secrets in the repository or the browser bundle leak |
| Reads a price, amount or total from `req.body`, `req.query`, `request.data` (including `const { price } = req.body`) in code that charges or creates orders | Users can pick their own price |
| Skips or empties tests: `it.skip`, `xit`, `describe.skip`, `@pytest.mark.skip`, `@unittest.skip`, commented-out `it(` / `test(` / `def test_` / `expect`, `--passWithNoTests`, or a `"test"` script replaced by `exit 0` / `true` / `echo` | Hides a failing check instead of fixing it |
| Sets CORS to any origin: `Access-Control-Allow-Origin: *`, `origin: '*'`, `origin: true`, a bare `cors()`, `CORS_ALLOW_ALL_ORIGINS = True`, `allow_origins=["*"]` | Lets any website call the app |

It compares counts before and after the edit, so code that already had the pattern isn't flagged again when you edit near it. For `Write`, it reads the current file (if any) to see what the write replaces. The secret check asks `git check-ignore` whether the file is ignored and stays quiet for ignored files (your env files). The auth check only looks at code files.

Seatbelt is a pattern check, not a proof. It will miss dangerous edits written in other ways, and it will sometimes ask about an edit that is fine (for example a route that really should be public). It only sees Edit, Write and MultiEdit: a change Claude makes with a shell command (for example sed, or echo into a file) is not looked at. It is a seatbelt, not the audit: run t-minus before launch either way.

## Turn it on

You need Node 18 or newer. Find where the t-minus plugin lives on your computer (for a plugin install, Claude Code's plugin folder; for a manual install, the folder you cloned). The script is at `skills/t-minus/scripts/seatbelt.mjs` inside the installed plugin folder, or at `plugins/t-minus/skills/t-minus/scripts/seatbelt.mjs` in a clone of this repo.

Add this to the project's `.claude/settings.json` (create the file if it doesn't exist; merge with an existing `hooks` block if there is one):

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|MultiEdit",
        "hooks": [
          {
            "type": "command",
            "command": "node /absolute/path/to/skills/t-minus/scripts/seatbelt.mjs"
          }
        ]
      }
    ]
  }
}
```

Replace `/absolute/path/to/t-minus` with the real path (on Windows, use forward slashes or escaped backslashes inside the JSON string). Use `.claude/settings.local.json` instead if you want it only for yourself and not for everyone who works on the project.

Check it works: ask Claude to remove the auth middleware from one route in a scratch copy. Claude Code should stop and ask you, showing a reason that starts with `t-minus seatbelt`.

You can also test the script directly:

```sh
echo '{"tool_name":"Edit","tool_input":{"file_path":"server.js","old_string":"app.get(\"/a\", requireAuth, h)","new_string":"app.get(\"/a\", h)"}}' | node plugins/t-minus/skills/t-minus/scripts/seatbelt.mjs
```

It prints one line of JSON with `"permissionDecision":"ask"`. For a harmless edit it prints nothing.

## Turn it off

Delete the seatbelt entry from the `PreToolUse` list in `.claude/settings.json` (or `.claude/settings.local.json`), or delete the whole `hooks` block if seatbelt was the only hook. Nothing else needs undoing: seatbelt keeps no state and writes no files.

## What it sends and stores

Nothing. It reads the hook event from standard input and, for `Write`, the file being replaced. It runs `git check-ignore` only when an edit adds a secret-looking value. It makes no network requests and writes no files.
