# AI app builders: hand-off and fix prompts

Part of the t-minus skill. Read this when the app was made in an AI app builder (a chat-to-app tool that hosts the code and database for the owner). The `builder-fingerprint` helper, if present, suggests which builder made it. These tools change quickly, so describe steps in general terms and check the builder's current docs.

## 1. Get the app out for the audit (#14)

- **Code.** Use the builder's git sync or code export so the audit runs on a real copy. Proof: the copy builds and runs locally, or the report says which parts only run on the builder.
- **Settings, names only.** Ask the owner for the list of environment variable names (never the values) and which services they point to.
- **Database rules.** If the builder uses a hosted database behind the scenes (often Supabase or Firebase), export its schema and access rules, or ask for screenshots, and load the matching stack pack.
- **Auth settings.** Screenshots of sign-in methods, redirect URLs and email templates.
- **Live URL.** The deployed address, for `../live.md` if the owner confirms they run it.
- **What can't be exported** (hosting config, platform-managed auth) is listed as Present, untested or Needs human.

## 2. Fix prompts (#111)

The owner often applies fixes through the builder's chat, not in code. For each finding, write a **fix prompt** the owner can paste:

- **Scope:** the screen, table or function to change, and nothing else.
- **The change:** what must be true afterwards, in plain words ("only the order's owner can read it; others get an error").
- **Leave alone:** what must not change (layout, other tables, the sign-in flow).
- **Done when:** the check below passes.

Then a **click-through check** the owner can do in a minute: two test accounts, the exact steps, and what they should see if the fix worked and if it didn't.

- **Proof after the builder's change.** Builders often rewrite more than asked. Re-export the code, run `diff` mode on it, and re-run the proof tests and the attack replay library (`../abuse.md` 4). Proof: the finding's test passes and nothing else regressed.
