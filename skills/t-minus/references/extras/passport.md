# Passport: a one-page summary you can share, and the badge
**Phase:** H Report (after the seal)
**Applies when:** the owner wants to show the audit to others (investors, a client, users, a README)
**Helper:** `node <skill-dir>/scripts/tminus.mjs passport <project-dir>`

Why it matters: the full report lists every weakness and where it is, so it should stay with the team. Others still want to know the app was checked. The passport says that much and nothing that helps an attacker.

## Manual steps
1. Finish the report, write the ledger, and run `seal <project-dir>` (see `seal.md`).
2. Run `passport <project-dir>`. It writes `.t-minus/PASSPORT.md`: the verdict (the stricter of the gate and the ledger's own `verdict`), the date, the commit, the t-minus version and mode, the score, which areas were checked, how many source files were opened, the control counts and the number of open findings per severity. It holds no finding titles, no file paths and no personal data. Email addresses and key-like strings never appear in it.
3. **Badge.** Only when the verdict is Go and the seal still matches (the sealed commit is the current commit or one of its ancestors, and `seal --verify` is intact) does it print a Markdown badge line, for example `[![checked by t-minus | Go | 2026-12-11](https://img.shields.io/badge/...)](.t-minus/PASSPORT.md)`. It prints the text only and fetches nothing. Otherwise it says why there is no badge and exits 2.
4. Read the passport before anyone shares it. Adding the badge to a README makes it public: that is the owner's choice.

## Proving a fix
After a change to the code, run `passport` again: the badge must disappear until the audit is re-run and re-sealed. That is the point of tying it to the seal.

## In the report
Mention that `.t-minus/PASSPORT.md` exists and whether a badge was offered. Never put a badge on a No-Go or an unsealed report.
