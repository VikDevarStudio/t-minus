# Blind red-team pass

Part of the t-minus skill. After the fixes, a fresh attacker who hasn't seen them tries to break the app. Whoever wrote the fixes is the worst person to judge them, so this pass is done by someone who only sees the running app.

## How to run it

1. **Start the app locally** (or on a staging copy) with throwaway test data and local test accounts for each role. Never production, never real user data.
2. **If you can start a subagent,** use the plugin's `red-team` agent (`t-minus:red-team`) if it's available, otherwise a general-purpose subagent. Give it only:
   - how to reach the running app (local URL) and the test accounts,
   - the attack scenarios from `security.md` section 2.15, plus the attack items from any stack pack in use,
   - these rules: local or staging only, don't change code or files, don't delete shared data, try each scenario honestly, and report every attempt with the exact request or steps and what happened.

   Do **not** give it your diff, the report, the list of fixes, or hints about what you changed.
3. **If you cannot start a subagent,** do the pass yourself as cleanly as you can: re-read only the attack list, then test the running app from the outside (HTTP requests and a browser) before looking at your own changes again.
4. **Check every reported success yourself.** Reproduce it, fix it following How to work, add a test, and re-run that attack.
5. Record a **Red-team pass** section in the report: who ran it (subagent or self), each scenario tried, result before your re-check, and what was fixed.

## Standalone redteam mode

When the user runs only the red-team pass, do steps 1 to 3 against the current code, change nothing, and write each successful attack into `LAUNCH_AUDIT_REPORT.md` as an Open finding with its severity and steps to reproduce. The verdict covers only what the pass tested.
