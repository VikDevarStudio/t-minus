# Drills: rehearse the bad day before it happens

Part of the t-minus skill. Read this when the owner asks to rehearse an incident, a rollback, a restore or a rollout, in `launch` mode (the war room), in `retro` mode (T+30), or in full mode after `LAUNCH_DAY.md` is written and the owner wants to test it.

`launch-day.md` writes the plan and `operations.md` lists what should exist (backups, rollback, feature flags, an incident plan). This page **runs** them, times them and writes down the gaps. A plan nobody has tried is *Present, untested* (`proof.md`); a drill that worked is the evidence for *Proven*.

## Ground rules for every drill

- **Where:** a local copy (`node <skill-dir>/scripts/tminus.mjs sandbox <app-folder>`, started on its own port with its own database copy) or the owner's preview/staging environment. **Never production**, unless the owner says yes to one specific read-only step (for example "look at the host's deploy list").
- **Nothing real goes out:** no real key rotation, no message to real users, no real charge, no real post. Where a step would do one of these, the drill writes down the exact action and the owner does it (or not) themselves.
- **Time everything:** note the clock time at the start, at each step and at the end (`date` in a shell is enough). Report minutes, not feelings.
- **Follow the document, not your memory:** when a drill uses `LAUNCH_DAY.md`, do only what it says. Every place you had to improvise is a gap.
- **Record:** append one entry per drill to `.t-minus/drills.md` (date, commit, drill, minutes, pass or fail, gaps) and add a **Drills** section to the report. In read-only modes, put the entry in the report as an offer instead of writing it.

## 1. Launch-day incident drill (#23)

- **When:** before launch, once `LAUNCH_DAY.md` exists. Rerun after big changes to hosting, database or keys.
- **Steps:**
  1. Pick two scenarios on a local copy: **a leaked key** (pretend the payment or AI key was pushed to a public repo; a fake key planted in a scratch commit is enough) and **the database is down** (stop the local database, or point the copy at a closed port).
  2. Start the clock. Play the person on call: open `LAUNCH_DAY.md` and follow it step by step.
  3. For each step, note: was it written down, was it right for this app, how long it took, who would have to do it.
  4. Measure time to notice, time to decide, time to act (on the copy), time until users would be told.
- **Output:** a timeline per scenario and a gap list ("the doc never says where the payment key is used", "no status message for a database outage"), with proposed edits to `LAUNCH_DAY.md`.
- **Pass:** both scenarios end with the app safe on the copy using only the document, inside a target the owner agrees (for example 15 minutes), and every gap has a fix or an owner decision.
- **Needs human:** rotating the real key, posting the real status message, confirming who is on call.

## 2. Panic button (#136)

- **When:** any app with users or money. Write it during full mode next to `LAUNCH_DAY.md` (a **Panic button** section there, or `PANIC.md` if the owner wants it separate).
- **Steps:** write an app-specific emergency script, one block per action, each with the exact command or dashboard path for this stack:
  1. **Maintenance mode:** how to show a maintenance page while keeping the health check up (an env flag the code already reads, the host's feature, or a proposed small middleware if neither exists).
  2. **Sign out all users:** how, for this auth setup (change the session secret, bump a token version, clear the sessions table, or the auth provider's "revoke all sessions").
  3. **Rotate each key, per provider:** one line per secret the app uses, where it is created, where it is stored, what breaks while it changes. Steps only; the rotation itself is the owner's.
  4. **Database snapshot:** the exact command or dashboard button, and where the snapshot lands.
  5. **Block an IP or range:** at the host, CDN or firewall, or in app middleware.
  6. **Status message:** a prepared "we know, we're on it" text and where it gets posted.
- Rehearse 1, 2, 4 and 5 on the local copy with the clock running; for 3 and 6, walk the steps without doing them.
- **Output:** the script, with the minutes each rehearsed action took and any action the app can't do at all (that is a finding: "no way to sign everyone out" is HIGH for an app with accounts).
- **Pass:** every action is written for this app and every rehearsable one worked on the copy.
- **Needs human:** key rotation, posting, any change on the live host.

## 3. Rollback rehearsal (#162)

- **When:** before launch, on an app with a preview or staging environment. If there is none, rehearse on a local copy and note that the host's own rollback is untested.
- **Steps (on preview/staging, with the owner's yes to deploy there):**
  1. Deploy a deliberately broken build from a throwaway branch (for example a health endpoint that returns 500).
  2. Roll back the **code** with the host's rollback or a redeploy of the last good build. Time it.
  3. Roll back a **migration**: run the down step, or the forward fix, on the staging database copy. Time it and check the data.
  4. Roll back a **setting**: change an environment variable or feature flag, then restore it. Note whether it needed a redeploy.
  5. Delete the throwaway branch and deploy afterwards, with the owner's yes.
- **Output:** minutes per rollback, and a **can't-undo list** for this app: emails and push notifications already sent, payments already charged, webhooks already delivered to others, migrations that dropped columns or data, files deleted from storage, caches purged, DNS changes still within their TTL.
- **Pass:** code, migration and settings each rolled back on staging within the target, and the can't-undo list is in `LAUNCH_DAY.md`.
- **Needs human:** the deploys themselves happen in the owner's account; production rollback stays theirs.

## 4. Backup and restore test (#50)

- **When:** every app with a database. Also when uploaded files matter (they are usually not in the database backup).
- **Steps (local copy):**
  1. Back up the local database the way the stack does it: SQLite `.backup` (or a file copy with the app stopped), `pg_dump -Fc`, `mysqldump`, `mongodump`.
  2. Restore into a **fresh, empty** database (`pg_restore`, `mysql <`, `mongorestore`, a new SQLite file).
  3. Point a second copy of the app at the restored database and run the main flows, or replay `.t-minus/scenario.json` (`safety-net.md`). Compare row counts per table.
  4. Check uploaded files (images, documents) have their own backup and come back too.
- **Output:** the commands used, minutes to restore, row-count comparison, and the line **"restore tested on <date>"** in `LAUNCH_DAY.md` and the report.
- **Pass:** the restored copy logs in and shows the same data; counts match.
- **Needs human:** confirming production backups are on, how often, how long they are kept, and (best) doing one real restore into a new instance in the provider's dashboard.

## 5. Guarded rollout (#215)

- **When:** a risky feature or change going to real users, on a host or flag service that can switch it per user or per percentage.
- **Steps:**
  1. Put the change behind a switch (an existing flag tool, an env flag, or a simple allow-list).
  2. Write the plan: who gets it first (staff, then 5%, then 25%, then everyone), how long each step lasts, and the flip-back thresholds **before** starting (for example: error rate above 2%; signups drop by a third; any payment failure that was not happening before).
  3. Rehearse the flip on preview: turn it on, turn it off, time both.
  4. During the rollout, watch error, signup and payment rates with read-only tools (host metrics, error tracker, a read-only payment connector if one is already connected, or numbers the owner pastes).
  5. On a threshold, tell the owner the exact action ("set the flag to off in <tool>"). If their flag tool can flip back on a metric by itself, suggest setting that up.
- **Output:** the rollout plan, a timeline of each step with the rates seen, and the decision at each step.
- **Pass:** the flip was rehearsed and timed, thresholds were written before the first step, and every step's decision has numbers behind it.
- **Needs human:** every change to production flags, unless the owner said yes in advance for that flag and that threshold.

## 6. Read-only lifeboat (#184)

- **When:** apps where users keep data (orders, bookings, documents). The goal: when writes, payments, AI or deploys fail, users can still see their data and a clear status message.
- **Steps (local copy), one dependency at a time:**
  1. **Database writes fail:** make the copy's database read-only (open the SQLite file read-only or remove write permission on the copy; on Postgres set `default_transaction_read_only` for the copy's role).
  2. **Payments fail:** point the payment base URL at a closed port, or use an invalid test key, on the copy.
  3. **AI fails:** same, for the AI provider.
  4. **Deploy fails:** on preview, push a build that fails; check the last good version stays up.
  5. For each: can users still sign in (a login that writes a session row breaks when writes fail), see their data, export it if the app offers export, and see a status message? Is anyone charged for a half-finished action?
- **Output:** a table: dependency, what users saw, what broke, finding if any. A blank page, endless spinner or "something went wrong" with no next step is a finding (`operations.md` section 8).
- **Pass:** for every dependency, users keep read access to their data and see what is wrong, and no money moves on a failed action.
- **Needs human:** choosing which features a read-only mode keeps (a product decision).

## 7. Migration safety (#53), the manual part

- **When:** any pending migration, and in diff mode when migrations changed. Run `node <skill-dir>/scripts/tminus.mjs migrations <project-dir>` first; its hits are leads, not verdicts.
- **Steps:**
  1. Take a copy of the database with realistic size (seed many rows on the local copy if there is no real-sized data you may use).
  2. Back it up (section 4), run the migration, and time it. A step that takes seconds on 100 rows can lock a big table for minutes.
  3. For each step, say whether it can be undone: dropped columns or tables, narrowed types, data rewrites and deletes can't; write them on the can't-undo list.
  4. Run the down migration (if the project has them) on the copy and check the data survived.
  5. Run the **previous** app version against the new schema: it must still work while the deploy rolls out (add first, remove later; `operations.md` section 2).
- **Output:** per migration: minutes, locks seen, reversible or not, old-version check result.
- **Pass:** backed up, timed, old version still works, every irreversible step has the owner's yes.
- **Needs human:** running it on production and choosing the time window.

## 8. Launch war room (#98)

- **When:** launch day, in `launch` mode (`/t-minus:launch`). **Read-only**: the war room watches and advises; it never deploys, rolls back, changes settings or posts.
- **Steps:**
  1. Before the start, list the watch sources: the site (home page and health endpoint, a few plain requests spaced minutes apart, as `live.md` allows), logs and errors (a read-only host or error-tracker connector if one is already connected, or the owner pastes them), payments (a read-only payment connector or the owner reads the dashboard numbers out).
  2. Walk `LAUNCH_DAY.md` with the owner step by step: say the next step, wait for "done", tick it, note the time.
  3. Check the signals table at a steady interval (for example every 10 minutes). Compare each signal with its "Normal" and "Act when" columns.
  4. When a trigger is hit, alert with **the exact action**: the signal, the number, the trigger it crossed, and the step to take ("Error rate 7% for 6 minutes, trigger is 5% for 5: roll back. In the host dashboard, redeploy build <id>, then post status message A").
  5. At the end, write the launch-day log and the fix-tomorrow list.
- **Output:** `.t-minus/launch-day-log.md`: timeline, each signal over time, each alert and what the owner did, then a **fix tomorrow** list ranked by harm.
- **Pass:** every `LAUNCH_DAY.md` step was ticked or marked skipped with a reason, and every trigger that fired got an exact action.
- **Needs human:** every action in production, every post, every reply to users.

## 9. T+30 retro (#163)

- **When:** about 30 days after launch, in `retro` mode (`/t-minus:retro`).
- **Steps:**
  1. Collect the launch predictions: the pre-mortem from the report, the rollback triggers and normal ranges from `LAUNCH_DAY.md`, the cost forecast (`operations.md` section 8), the time-machine table (`time-machine.md`) and the findings left open or marked Later.
  2. Collect what happened: the launch-day log, support messages, error-tracker top issues, spend, incidents (owner-pasted or read-only tools).
  3. Score each prediction **right** (it happened or was prevented as planned), **wrong** (it didn't matter) or **missed** (something happened that nobody predicted).
  4. For each missed item, name the check that would have caught it, and whether t-minus has one.
  5. Update the dossier (the `dossier` report tool, where present) and `LAUNCH_DAY.md` thresholds with real numbers.
- **Output:** a **T+30 retro** section: score (right / wrong / missed), the missed list with the check that would catch each, new thresholds, and the next three things to fix.
- **Pass:** every prediction scored and every missed item has a follow-up.
- **Needs human:** the owner's view of what hurt most; anything about real users stays aggregated, with no personal data in the retro.

## 10. Weekly watch (#6)

- **When:** after launch, every week. The scheduled setup (live checks plus diff mode, opening an issue when something new breaks) is described in `docs/weekly-watch.md`. Follow that page; this page's war-room rules (read-only, few requests, owner acts) apply to it too.
