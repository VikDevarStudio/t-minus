# Abuse: business-logic misuse and people risks

Part of the t-minus skill. Read this when the app has money, points, reviews, accounts that matter to someone, staff or admins, or users who can see each other. It adds what `security.md` (2.2, 2.6, 2.7, 2.10), `redteam.md`, `ugc.md`, `admin-and-b2b.md` and `stacks/stripe.md` don't already cover; don't repeat their items, link to them.

Rules for every item: test only on a local copy (`node <skill-dir>/scripts/tminus.mjs sandbox <app>`) with local test accounts and the payment provider's test mode or a stub. Each attack below is a test that **must be refused**. Give each item a status from `proof.md` (Proven / Present, untested / Missing). Anything that touches production, real money, real people or real accounts is Needs human or needs the owner's yes.

## 1. Money and points abuse (#30, #76)

- **Refund loops.** Test: pay for an order with a test card, refund it, then check that everything the order gave is taken back: points, vouchers, referral credit, stock, digital access, loyalty tier. Then try to reuse the refunded order's coupon. Proof: a test that refunds and asserts every balance is back to its starting value.
- **Over-refunds.** Test: refund more than was paid; send two full refunds in parallel; send partial refunds that add up to more than the total; refund after the seller was paid out. Only one refund may succeed and the total refunded never exceeds the amount captured. Proof: the parallel test, run 20 times, never refunds twice.
- **Coupon and discount stacking.** Test: send the same code twice in one request, two codes where one is allowed, a code plus a sale price plus points, a code for another shop or plan, an expired code kept in an old cart, and a mix that pushes the total to zero or below. Proof: the server recomputes the total from scratch and a test asserts the minimum total and the one-code rule.
- **Fake reviews and review-for-points.** Test: review with no completed order, review the same order twice, an owner reviewing their own shop, a burst of reviews from fresh accounts, earning points for a review and then deleting it, editing an approved review into spam. Proof: each refused by the server, and points are reversed when the review goes.
- **Scraping.** Decide with the owner what is meant to be public. Test: ask for a page size of 10000, walk 200 sequential IDs quickly, and check whether search or listing responses carry emails, phones or exact addresses. Proof: page size capped, a rate limit refuses the burst, and responses carry only public fields.

## 2. Abuser stories (#131)

- **Evil twin per story.** For each user story in the PRD, README or screens, write its evil twin: the same feature used by someone who wants free value, someone else's data, or to hurt another user. Example: "As a guest I can cancel before check-in for a full refund" becomes "As a cheater I cancel after check-in by sending an older date". Test: run each twin against the local copy. Proof: the twin is refused, and the refusal is a proof test when it guards auth, money or data. Keep a misuse table in the report:

| User story | Evil twin | Test (request or steps) | Result | Control |
|---|---|---|---|---|

- **No story without a twin.** Test: count stories against rows. Proof: every story has a row; a twin that works is a finding, one that is refused proves the control it hit.

## 3. Two red-team personas (#65)

Run the red-team pass (`redteam.md`) twice with different attackers, as separate subagents where subagents exist (same rules: local only, no diff, no report). If there are no subagents, run the two passes one after the other and say so.

- **Bored teenager pass.** Curious, impatient, uses the browser and the UI: huge or negative numbers, emoji and very long names, editing the page, spamming buttons, rude content, a trick shared with friends. Test: the persona writes its own attack list first, then runs it. Proof: every attempt recorded with request and result.
- **Fraud ring pass.** Patient and organised: many accounts, test cards, scripts, coordinated reviews, promo and referral farming, refund and chargeback games, any path that turns credit into cash or goods. Test and proof as above.
- **Merge.** A finding seen by both passes is `stable` in the ledger (`proof.md` 3); one seen by one pass gets a second look.

## 4. Attack replay library (#64)

Save every attack that worked as `.t-minus/attacks/<id>.json`, anonymized (no real tokens, emails, IDs or secrets; describe the shape, not the values):

```json
{ "id": "ATK-007", "finding": "SEC-012", "title": "Refund sent twice in parallel",
  "method": "POST", "path": "/api/orders/:id/refund", "role": "shop-owner",
  "payload_shape": { "amount_cents": "integer, equal to order total" },
  "repeat": "2 parallel requests",
  "expected_refusal": "one 200 and one 409, total refunded equals total paid" }
```

- **Save every success.** Test: after a red-team pass, count successful attacks against files in `.t-minus/attacks/`. Proof: one file each, with no real token, email, ID or secret in it (search the folder for the test accounts' emails).
- **Replay first.** Every red-team pass, and every `verify` or `diff` run, starts by replaying the whole library against the local copy before trying anything new. Proof: each entry ends with its expected refusal; any attack that works again is a regression and goes back to Open.

## 5. Rogue insider (#116)

Play a staff member, a shop owner and an admin who turn bad, each with a local test account (rules for roles and logs are in `admin-and-b2b.md`). Mark each action **blocked**, **possible** (allowed and logged where they can't edit it) or **possible-and-invisible** (allowed with no trace), and write the smallest fix: a narrower role, a second approver, a cap, or a log entry.

- **Bulk export of customers.** Test: export everything the role can reach. Proof: limited to what the role needs, logged.
- **Refund to their own card.** Test: refund an order to a different payment method or for more than its total. Proof: refunds go only to the original method, capped, logged.
- **Self-promotion and self-credit.** Test: feature their own listing, add credit or points to their own or a friend's account. Proof: refused or needs a second person.
- **Deleting records.** Test: delete orders, reviews or audit entries. Proof: soft delete with a log entry; audit entries can't be deleted by that role.
- **Reading private messages.** Test: open users' private messages or chats. Proof: refused, or allowed only with a logged reason the user can see where the business allows.

## 6. Human-side takeover (#115)

List every way into an account that isn't the password, and for each record the proof asked, whether the old address is told, and any waiting period. Basics are in `security.md` 2.2 and 2.14.

- **Reset, email change, phone change.** Test: run each on the local copy. Proof: the old address gets a message with a way to undo, and the change needs re-auth.
- **Lost phone and recycled numbers.** An account recoverable by SMS alone goes to whoever gets the number next. Test: recover with only the phone. Proof: a second factor (the email, a recovery code) is also needed, or a waiting period with notice to the email.
- **Admin "log in as" and staff email edits.** Test: change a user's email from the admin side. Proof: needs a logged reason, tells the old address, and can't be used to sign in as the user in the same step.
- **Support script.** Draft a short script (the questions support asks, what they never do, when to escalate) as a proposal for the owner. Proof: each recovery path above maps to a step in the script.

## 7. Someone close (#270)

A partner or family member often knows the password, shares the phone, or once shared an email. Test with two test accounts on one browser profile.

- **Sessions list and log out everywhere.** Test: sign in on two profiles, end the other from the list. Proof: the other profile's next request is refused.
- **New sign-in alert.** Test: sign in from a new profile. Proof: the account owner gets a message naming the device and time.
- **No silent sharing.** Test: start location or data sharing. Proof: a visible indicator stays on while it lasts, and a reminder comes if it runs long.
- **Family plan visibility.** Test: as one member, open another member's history, purchases or location. Proof: only what the plan says is shared.
- **Recovery through old shared details.** Test: recover using an old email or phone that was replaced. Proof: refused, or the current address must agree.
- **Safe exit.** Test: stop sharing and leave a family plan. Proof: works in a few taps and doesn't notify the other person in a way that could put someone at risk (a product decision to propose).

## 8. Visibility rules (#265)

Make test accounts: private, followers-only, a follower, a stranger, a blocked user and a deleted user. Record a matrix of viewer by surface; each cell is Proven or a finding.

- **Search and feeds.** Test: search for the private and deleted accounts as the stranger and the blocked user. Proof: nothing returned.
- **Notifications and email digests.** Test: trigger activity, then read what the blocked user is sent. Proof: no hidden content or names.
- **Share previews.** Test: fetch the preview page of a private post logged out. Proof: no title, image or text.
- **Counters.** Test: compare like and follower counts as different viewers. Proof: counts don't reveal hidden activity.
- **API, exports and caches.** Test: call the API directly, export data, and repeat after a block or deletion (the `cache-leak` helper finds cache leads). Proof: hidden items gone everywhere, including cached responses.

## 9. Session deep tests (#77)

On top of `security.md` 2.2 and the `link-reuse` helper:
- **Token reuse after logout:** copy the session token, log out, replay it. Must be refused by the server, not only cleared in the browser.
- **Refresh rotation and reuse detection:** use a refresh token twice. The second use fails and ends that whole session family.
- **OAuth state and redirect_uri:** call the app's callback with a missing or wrong `state` and with a changed redirect. Both refused; confirm the provider dashboard has an exact redirect list (Needs human if only the dashboard shows it).
- **Password reset race:** ask for two resets and use the older link; use one link in two parallel requests; use a link after the password changed. Only the newest link works, once.
- **Account-linking takeover:** register the victim's email with a password while it is still unverified, then sign in as the victim with a provider login. The attacker's password must not open the merged account.

## 10. Uploads completion (#62)

On top of `security.md` 2.7:
- **Signed URL expiry and scope:** make a download link with a short lifetime in test config, wait past it, and fetch: refused. Change the path in a signed link to another file: refused. Upload links limit file type, size and folder.
- **Virus-scan hook** *(if users download files other users uploaded)*: a file stays quarantined until a scan passes; use the standard EICAR antivirus test file on the local copy and confirm it never becomes downloadable, and that a scan failure also keeps the file hidden.

## 11. Payments: shields and state (#218, #239)

- **Card-testing shield:** with the payment client stubbed or in test mode, send a burst of small payment attempts from one account and one IP. Proof: a rate limit refuses the burst, a minimum amount is enforced, and a spike in declines raises an alert or a log line someone watches. Radar or provider rules are Needs human (`stacks/stripe.md`).
- **Access matches payment:** drive every subscription state with signed test events on the local copy (trialing, active, past due, unpaid, cancelled, cancel at period end, paused, refunded, disputed, upgrade, downgrade; check the provider's current state names). For each, compare what the app grants with what it should. Proof: a table of state, expected access and actual access, all matching, kept as a test.

## 12. One person, one account (#240)

Try each combination with one test email: password then provider login, provider login then password sign-up, magic link, phone code, a private-relay email (such as Hide My Email), and email variants (case, dots, plus tags). Also change an account's email to one already in use and remove the last sign-in method. Expected: one account, or an explicit link after proof of both, never a silent second account or a silent merge. Proof: a table of combinations and results.

## 13. Fix with least friction (#266)

- **Variants for user-facing fixes.** When a fix changes what users feel (a rate limit, a captcha, a new confirmation step), write 2 or 3 variants. Test each against the attack (it must be refused) and against personas: a normal user, a slow typist, a school sharing one IP, a screen-reader user. Proof: a small table of steps added, time and wrong blocks per variant. The owner picks; it is a product decision (SKILL.md How to work 6).

## 14. Shield pack (#99)

For findings the owner accepts or can't fix before launch, offer three small shields, each tested locally against the saved attack:
- **A narrow block rule** that matches only that attack (method, path, field) in the app or its firewall. Proof: the attack is refused and the normal flow still passes.
- **A canary key:** a fake credential placed where an attacker would look; any use writes an alert. Proof: using it locally produces the alert.
- **A kill switch:** one setting that turns the risky feature off cleanly. Proof: flip it and the feature shows a friendly message, nothing else breaks.
Deploying a rule to a hosted firewall is Needs human.

## 15. Ghost users (#107)

- **Scheduled cross-account check.** Propose, never run unasked: the owner creates two clearly labelled test accounts in production (A and B), and a scheduled check signs in as each and confirms that A can't read B's data on the main routes. Reads only, a few requests, only those accounts, and only after the owner's yes. Test: run the same check against the local copy first, with a planted cross-account leak, and confirm it fails. Proof: it passes locally once the leak is fixed. Running or scheduling it in production is Needs human.

## 16. Browser red-team (#120)

This needs a real browser tool. If none is available, say so, mark these Present, untested, and cover the server side with plain HTTP requests. Run against the local copy and take screenshots.

- **Disabled buttons and hidden menus.** Test: re-enable a disabled button, unhide an admin menu, and use them. Proof: the server refuses the action.
- **Hidden fields and prices.** Test: edit a hidden field or a price in the page before submitting. Proof: the server uses its own value.
- **Role flags in storage.** Test: flip a role or plan flag in localStorage and reload. Proof: no new data or action becomes available from the server.
- **Edited and replayed requests.** Test: copy a request from the network panel, edit it, and replay it. Proof: refused or recomputed on the server.

## 17. Impersonation (#285)

People pretend to be the app, its staff, a well-known seller or another user, to get money, codes or trust. Helper first: `node <skill-dir>/scripts/tminus.mjs impersonation <project-dir>` lists leads (how display names, usernames, shop names, badges and support contacts are handled); treat its output as leads and read `--help` for its options. Test with local test accounts only.

- **Reserved and look-alike names.** Test: sign up or rename to "Admin", "Support", "Official", the app's own name, and look-alikes of them and of a seeded popular seller (a digit for a letter, a letter from another alphabet that looks the same, extra spaces, invisible characters, emoji badges like a check mark). Proof: the server refuses reserved names and normalises look-alikes before comparing (lower-case, Unicode normalisation, confusable characters), and a test covers each.
- **Badges that can't be copied.** Test: put a verified-style check mark or "staff" tag in a name, bio, avatar or message. Proof: real badges are drawn by the app from a server field, in a place users can't type into, and a name containing a badge character is refused or shown plainly.
- **Messages from "support".** Test: as a normal user, send a message or comment that copies the app's support wording and asks for a password, code or payment off the platform. Proof: official messages carry a mark only the system can add, and the app tells users (in the help page and next to codes) that staff never ask for codes or passwords.
- **Seller and profile cloning.** Test: copy a seeded seller's name, photo and description into a new shop. Proof: the duplicate is flagged or held for review, and buyers can see account age, ratings and the verified state.
- **Reporting.** Test: report an impersonator as the victim. Proof: a report path with an "impersonation" reason exists and reaches the moderation queue (`ugc.md`).

## 18. Store purchase parity (#287)

If the same thing can be bought through the App Store, Google Play and the web, each path must give the same access, and take it back the same way.

- **Entitlement table.** Build one table: source (App Store, Play, web checkout) by event (buy, renew, cancel, refund, billing retry or grace period, upgrade, downgrade, restore, family sharing where offered) by what the app should grant. Read the server code that handles each source's notices (Apple's App Store Server Notifications, Google Play's real-time developer notifications, the web provider's webhooks; check each provider's current names and event types).
- **Local test (the agent does this).** Test: drive the server's entitlement code with signed or stubbed notices for every cell of the table on the local copy, and compare granted access with the table. Proof: a test per cell, and the same user ID ends with the same access whichever store sent the event.
- **Cross-platform.** Test: buy on the web, then sign in on the mobile build; buy on one store, then sign in on the other platform. Proof: access follows the account as the terms promise, and "Restore purchases" works on mobile.
- **One purchase, one grant.** Test: send the same store notice twice and a refund notice for a purchase already refunded on another path. Proof: no double credit, no access left after a refund.
- **Price and wording parity.** Compare prices and plan names across the three paths and what the store rules allow the app to say about paying on the web. Store rules on linking to outside payment have changed in some regions; check the current text before relying on any of it.
- **Needs human:** real store sandbox runs (Apple sandbox testers, Google Play license testers and test tracks) need the owner's developer accounts; prepare the steps, the owner runs them or gives a yes for each.

## 19. Out-of-order events (#289)

Payment, store and delivery providers send events late, twice, or in a different order than they happened. Helper first: `node <skill-dir>/scripts/tminus.mjs webhook-order <project-dir>` lists leads (handlers that trust arrival order, missing duplicate checks, state changes with no guard); treat its output as leads and read `--help` for its options.

- **Shuffled replay.** Test: on the local copy, take a realistic event story (order created, payment pending, payment succeeded, refund, dispute; or subscription created, updated, renewed, cancelled) and replay it in order, reversed, shuffled, with one event duplicated and with one event delayed until after the next. Use the provider's test signing or a stub, never live keys. Proof: every replay ends in the same final state as the in-order run, kept as a test.
- **No going backwards.** Test: send "payment pending" after "payment succeeded", or "subscription updated" with an older timestamp after a newer one. Proof: the state machine refuses the step back (compare the event's own time or version, or fetch the current object from the provider), and logs it.
- **Duplicates.** Test: deliver the same event ID twice in parallel. Proof: it is processed once (a stored event ID with a unique constraint), and the second delivery still gets a success answer so the provider stops retrying.
- **Event before its object.** Test: send "payment succeeded" for an order the app hasn't saved yet. Proof: the event is kept and applied when the order appears, or retried later, never dropped.

## 20. ID document vault (#288)

For apps that collect identity documents or selfies (KYC, seller or driver checks, age checks). Helper first: `node <skill-dir>/scripts/tminus.mjs id-vault <project-dir>` lists leads (where uploads of ID documents are stored, how they are served, who can read them); treat its output as leads and read `--help` for its options. Use only made-up sample images on the local copy, never a real person's document.

- **Private storage.** Test: upload a sample document, then fetch its storage URL logged out and as another user. Proof: refused; the bucket or folder is private, and the files are encrypted at rest where the platform allows.
- **Short, narrow links.** Test: open a review link after its lifetime, and change the path to another user's file. Proof: both refused (as in section 10).
- **Who can see them.** Test: as support staff, a shop owner and an admin, open a user's document. Proof: only the role that reviews documents can, each view is logged with who and why, and lists show a masked number, not the full image.
- **Not copied elsewhere.** Test: trace the sample upload through logs, error reports, analytics, AI calls, thumbnails and caches (`extras/dataflow.md`). Proof: the image and the ID number appear only in the vault and the verification provider.
- **Kept only as long as needed.** Test: finish verification, then run the retention job under the time machine (`legal-more.md` retention engine). Proof: the document is deleted or reduced to what the policy says is kept, on the stated day.
- **The law on this data.** Many privacy laws treat ID numbers, biometric data and photos of documents with extra care; check how the target countries' laws classify them (`legal.md` 4.2) and the current text. Needs human for the legal review.

## 21. Staff access review (#290)

Who can reach the admin area, production and the dashboards today, and should they still? Do it before launch and then on a regular date the owner picks.

- **Access table.** From the app's admin and staff roles (the `role-matrix` helper), the git host, the hosting and database projects, the payment and email dashboards and the store accounts, list each person or key with: system, level, last used (where the system shows it), still needed (owner says), action. Outside accounts are read only through what the owner shows or pastes; never sign in to them.
- **Leavers and shared logins.** Flag people who have left, shared logins (one account used by several people), personal accounts holding company systems, and keys with no named owner (`business.md` keys to the kingdom).
- **Removal really works.** Test on the local copy: remove a staff member's role or account while they are logged in. Proof: their next request is refused, their API keys stop working, and scheduled jobs or automations they own are moved or stop.
- **Least privilege.** For each staff role, compare what it can do with what the job needs (section 5, rogue insider). Proof: narrower roles where the table shows more access than needed.
- **Output:** the access table with an action per row, and a short offboarding checklist for this app.
- **Needs human:** every change in real accounts and dashboards, and the review date.

## Report

Add an **Abuse** section: the misuse table, the persona results, the insider table, the takeover paths, the visibility matrix, and the attack library count (saved, replayed, regressions).
