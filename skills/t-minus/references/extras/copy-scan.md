# Every word audit
**Phase:** D UX, flows and copy
**Applies when:** the app has screens, emails or messages that people read (any app with a UI).
**Helper:** `node <skill-dir>/scripts/tminus.mjs copy-scan <project-dir>` (add `--out <file>.csv` for the full sheet, `--all` for every flag)

Why it matters: users judge the app by its words. Raw errors, browser pop-ups and "something went wrong" make a working app feel broken; mixed names and languages make it feel unfinished.

`polish-and-flows.md` lists the copy rules; this file finds the strings to apply them to.

## Steps
1. Run the helper. It extracts visible strings (page and template text, button/label/placeholder/title/alt text, alert/confirm/prompt, toasts, DOM text, API error messages, Django messages and JSON errors, email text) and flags: raw technical errors shown to users, native pop-ups, vague or blaming errors, one thing called by different names, mixed languages, hard-coded strings when an i18n setup exists, and money or dates formatted by hand. It prints counts and the worst 20.
2. Write the sheet with `--out` (outside the project or under `.t-minus/`) and read it top to bottom once, as a user would. Typos, tone and unclear labels are found by reading, not by rules.
3. Open each flagged line. For server errors, follow where the message ends up: an API error shown with alert() is two findings (wording and pop-up).
4. Decide the glossary: one word per concept (cart, sign in, order), in the app's language. List the screens that break it.
5. Mixed languages: check whether both languages show to the same user at the same time. A language switcher that leaves server errors, emails or legal pages untranslated counts.
6. Rewrite the worst errors with the pattern: what happened, why if known, what to do next. Never blame the user, never show stack traces, SQL or "undefined".
7. Money and dates: one formatting helper with the user's locale (Intl.NumberFormat / Intl.DateTimeFormat, Django localization). Check thousands separators, currency position and day/month order on real values.
8. Look at runtime strings the helper can't see: values that can be empty ("Hi, undefined"), plurals ("1 items"), truncated names, and text inside images.

## Proving a fix
- Re-run the helper: the flags are gone or explained.
- Trigger each fixed error in the running app and read the message on screen.

## In the report
A "Copy" table: string, file:line, problem, suggested text, status. Add the glossary, the helper's counts line and which flags were accepted as intended.
