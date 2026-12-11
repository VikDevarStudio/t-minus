# Click to effect: does every button really do something?

Part of the t-minus skill. Runs in **full** and **ux** modes (phase C, with the user flows).

AI-built apps often have features that look finished: the button shows "Payment successful", "Email sent" or "Saved!", and nothing happened. Fake-code finders search for stubs; this pass presses the button and follows it to a real result.

## 1. List every action

From the UI and the routes, list each thing a user can trigger: forms, buttons, toggles, uploads, payment, email or SMS sends, invites, deletes, exports, settings changes, "contact us". For each, write the **expected effect**: a database row created or changed, a file stored, an email or SMS handed to the provider, a charge or checkout session created, a webhook processed, a job queued.

## 2. Trigger it and look for the effect

For each action, on a local copy (`node <skill-dir>/scripts/tminus.mjs sandbox <app-folder>` makes one; start the app from it):

1. **Snapshot before.** `node <skill-dir>/scripts/tminus.mjs effects snapshot --db app.db --dir uploads --log server.log --out .t-minus/effects/<action>-before.json`. Give a flag once per path, and repeat it for more (`--db a.db --db b.db`). Plain paths work too: a SQLite file is read as a database, a folder is watched for new or changed files, and any other file is read as a log. Name each snapshot after its action so they don't overwrite each other. Start the server with its output going to a log file (`node server.js > server.log 2>&1`) so outgoing calls and console-only mailers show up. For other databases, count the relevant rows with a read-only query.
2. **Trigger it the way a user would:** in a browser if a browser tool is available, otherwise with the same request the UI sends. An action that only exists in the browser (a client-side toggle, a local draft) and can't be triggered without one goes in a "Not tested (needs a browser)" row, not in Real or Potemkin.
3. **Snapshot after** (same flags, `--out .t-minus/effects/<action>-after.json`) and compare: `node <skill-dir>/scripts/tminus.mjs effects diff <before.json> <after.json>`. The diff lists new rows, changed rows with the columns that changed (secret columns stay hidden), new or changed files, and new log lines (secrets in them hidden; a log that was cleared or rewritten by a restart is shown from the top). Also read the code path from the route to the provider call.
4. **Classify:**
   - **Real:** the expected effect happened (row, file, provider call with the right data).
   - **Potemkin:** the UI says it worked, and nothing (or the wrong thing) happened. Examples: the mailer only prints to the console, the payment step marks the order paid with no provider call, "Saved" shows before the request returns and the request fails, the delete button hides the item but the row stays.
   - **Partial:** something happened, but not everything the UI claims (for example the order is saved but the confirmation email is never sent).
   - **Silent failure:** the action failed and the user was told it worked.
   - **Read-only, as expected:** "nothing changed" is the right result for an action that only reads (a view, a search, a CSV export) or saves the value that was already there. Don't call those Potemkin.

## 3. Record

- Potemkin and silent-failure actions on money, email, account or data flows are **Blockers** (users will believe a payment, a booking or a deletion happened). Elsewhere they're Major.
- A partial action takes the severity of the part that is missing: a saved order whose payment never happened is a Blocker, a saved order whose confirmation email never went out is Major.
- A development stub is fine in development. If the app is about to launch, a stub that is still wired up is a finding; note whether a real provider is configured (by environment variable name only, never the value).
- Each action that produced its effect becomes a Proven control in the ledger with area `reliability`, and the evidence names the before/after snapshot.

Add a **Click to effect** table to the report: action, expected effect, observed effect, result. Put the counts on top: "31 actions: 26 real, 3 Potemkin, 1 partial, 1 silent failure".
