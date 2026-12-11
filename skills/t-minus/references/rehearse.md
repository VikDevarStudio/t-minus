# Rehearse: try a planned change on a copy before doing it for real

Part of the t-minus skill. Read this in **rehearse** mode, or when the owner describes a change they plan to make to a live app in plain words: "raise the price", "close the free plan", "shut the app down in March", "move to a new domain", "switch payment providers", "open in Malaysia".

Audits look at the app as it is. Many launch-era disasters come from a change made later, by hand, once: a price change that charges old subscribers the new price with no notice, a domain move that logs everyone out and breaks every emailed link, a provider switch that loses saved cards. This mode turns the plain-words change into steps, runs them on a copy with users in every state, and hands back a tested runbook.

## Ground rules

- **Read-only on the real app.** Work on a local copy (`node <skill-dir>/scripts/tminus.mjs sandbox <app-folder>`, its own port and its own database copy) or the owner's preview environment. Change nothing in production, in dashboards, in DNS or in store accounts.
- **Nothing reaches production without the owner's yes,** step by step, and the owner does every step in an outside account (a dashboard, the registrar, a store console, the payment provider) themselves.
- **Nothing real goes out:** no email or message to real users, no real charge or refund, no real DNS or store change. Where a step would do one, write the exact action down for the owner.
- **Test mode only** for payments, stores and messaging; never live keys.
- Laws and store rules about notice periods, consent and refunds change: name the rule generally and **check the current text and date** before relying on it, as `legal-more.md` says.
- In read-only modes, write the runbook into the report as an offer instead of creating files in the project.

## 1. Turn the change into a change list

1. Write the owner's words at the top, unchanged.
2. List every place the change touches: code, configuration and environment names, database rows, outside dashboards, emails and their templates, the store listing, legal pages and the pricing page, links already sent to users, mobile builds already installed (`ux-tests.md` section 25), scheduled jobs, analytics and support scripts. Use the screen map (`ux-tests.md` section 13), the data map (`legal.md` 4.2b), the outside automations map (`hidden-surface.md` section 8) and the promise check (`promises.md`).
3. Ask the owner only what the code can't show (dates, who is affected, what users were promised), in one message.

## 2. Build the stage: seeded users in every state

Seed the copy with one test user (or shop, or team) in **every state the change can meet**, named after the state. Pick the ones that apply:

- new visitor, signed up but never paid, on a trial, trial ending tomorrow;
- active monthly, active yearly, on an old plan or a discount, cancelled but still in the paid period, past due or in a retry period, refunded, in a dispute;
- bought through the App Store, Google Play and the web (`abuse.md` section 18);
- with an order in progress, mid-checkout, with a pending asynchronous payment (QRIS, virtual account), with a payout due;
- logged in on an old client or an old tab, with a saved password or passkey, with an emailed link not yet clicked;
- in each target country and time zone, under each language;
- staff, admin, a deleted account, an account under a legal hold.

Use the time machine (`time-machine.md`) to place users at the right moment (a renewal tomorrow, a trial ending mid-change).

## 3. Run it on the copy

1. Take a snapshot of the copy's database before each step.
2. Apply one step. Then, for every seeded user, check what they see, what they are charged or promised, what messages they would get (caught locally, `ux-tests.md` section 10), and whether anything they had is lost.
3. **Roll the step back** from the snapshot or by the reverse action, and check every user is back as before. A step that can't be rolled back is marked **irreversible**.
4. Re-apply and continue. Time each step.
5. Run the safety net (`safety-net.md`) and the existing tests after the last step.

## 4. The runbook (the output)

Write the runbook in the order steps must happen (`.t-minus/rehearse/<change>.md`, or in the report in read-only modes):

| # | Step (who does it, where) | Check it worked | Rollback | Irreversible? | Who notices | What to tell them, and when |
|---|---|---|---|---|---|---|

Add, under the table:
- **Irreversible parts** listed first, with what makes them irreversible and the last moment to stop.
- **Who notices:** each group of seeded users, and what they would see if nobody told them.
- **Messages:** draft notices for each group, marked draft; the owner sends them.
- **Timeline:** notice periods the rules or the terms require, read today with the source.
- **Rehearsal result:** each step Proven on the copy (ran, checked, rolled back) / Present, untested (could not run here, with the reason) / Needs human.

## 5. Price change (#278)

- **Who pays what, when:** for each seeded user, the amount of their next charge, the date, and the plan name on the receipt. Decide with the owner: new price for new users only, old users moved at their next renewal, or kept on the old price (grandfathered) for a stated time.
- **Where the price lives:** the pricing page, plan pickers, checkout summary, the payment provider's price objects, store products, emails, invoices, translations, the app's own copy and cached clients. All of them change together, or the old and new are both handled.
- **Notice and consent:** many consumer rules and both app stores have rules on telling subscribers before a price goes up, and for some increases asking them to agree; a subscriber who doesn't agree may be cancelled. Check the current store help pages and consumer rules in the target countries (`legal-more.md` section 5).
- **Discounts and credits:** coupons and percentage discounts computed on the old price, credits valued in the old price, and trial users who were shown the old price.
- **Rollback:** what happens to users charged the new price if the change is reversed (refund the difference or not; an owner decision).

## 6. Sunset plan (#279)

For closing a feature, a plan, or the whole app.

- **Order:** stop new sign-ups or purchases first, then stop renewals, then announce the date, then switch off, then delete data on schedule.
- **What users keep:** an export of their data (`ux-tests.md` section 16), receipts, refunds of prepaid time the terms promise, and a contact address after the switch-off.
- **Money:** cancel every renewal in the payment provider and the stores, handle trials and pending payments, pay out what sellers are owed.
- **Stores:** remove the app from sale or mark it, and decide what installed copies show (a goodbye screen, not a crash).
- **Domain and links:** keep the domain registered for years after the switch-off, so nobody else takes it and receives old links, password resets or email; leave a plain page explaining the closure. For an API, announce the end date in responses (the `Sunset` HTTP header is a standard way) and in docs.
- **Data:** delete or anonymize on the schedule in the retention table (`legal-more.md` section 13), keeping only records the law requires.

## 7. Domain move (#281)

- **Redirects:** every old URL redirects permanently to the same path on the new domain, including deep pages, query strings, and links already sent in emails and printed materials.
- **Sessions and cookies:** cookies are tied to a domain, so users are logged out unless the move carries them over; plan the message.
- **Passkeys and saved passwords:** passkeys belong to the domain they were made on and won't work on a new one; saved passwords may not be offered. Users with passkeys need another way to sign in and set up a new passkey. Treat this as irreversible for those users.
- **Outside settings:** sign-in providers' allowed redirect URLs, payment and store webhook URLs, CORS origins, CSP, the mobile app links files for the new domain, push and email links, the email sending domain records (`live.md` section 6), analytics and search engine settings (each is the owner's step in the dashboard).
- **Old domain:** keep it renewed and redirecting for years; never let it lapse (`live.md` section 7).
- **Rehearse** on the copy with two hostnames mapped locally (the hosts file or the `Host` header), and check a seeded user's emailed link, session and passkey through the move.

## 8. Payment provider switch

- **Saved cards and subscriptions:** whether they can move to the new provider (check both providers' current data-migration docs), or users must enter a card again; subscriptions mid-cycle; trials; asynchronous payments still pending at switch time.
- **Overlap:** both providers send webhooks for a while; old refunds, disputes and payouts stay with the old provider. The app must handle both until the old one is quiet (`abuse.md` section 19).
- **Money checks:** the ledger and the accountant export still balance across the switch (`packs/marketplace-money.md`, `legal-more.md` section 4); the statement name on card statements changes, which can cause "I don't know this charge" disputes, so tell users.
- **Rehearse** with both providers in test mode on the copy, a seeded user in every payment state, and the lock-in notes from `business.md` section 20.

## 9. New country

- Run the region expansion check first (`legal-more.md` section 14) and the market persona pack (`personas.md` section 12).
- **Rehearse** with seeded users in the new country's language, currency, time zone and formats: sign-up, checkout with the local payment methods in test mode, receipts and tax, emails, support contact, and the store listing. Put the country behind a flag so it can be switched off again.
- Roll back: switch the flag off and check users from that country see a clear message and keep their data.

## 10. Any other change

Use sections 1 to 4 as they are. Common ones: renaming the app or a plan, changing what a plan includes, moving hosts or databases (`drills.md` for restore and rollback), changing sign-in methods (`abuse.md` section 12), and splitting or merging accounts.

## Report

Add a **Rehearsal** section: the owner's words, the change list, the seeded states, the runbook table, the irreversible parts, who notices and the draft messages, and the result per step. The verdict is one line: safe to do as written / safe after the listed fixes / not safe yet, and why.
