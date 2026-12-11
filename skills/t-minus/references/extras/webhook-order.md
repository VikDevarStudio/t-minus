# Webhook order: duplicates, retries and late events
**Phase:** B Security (payments; also E Reliability)
**Applies when:** the app receives webhooks or callbacks: Stripe, Midtrans, Xendit, DOKU, PayPal, or any `/webhook`, `/callback`, `/notification` route.
**Helper:** `node <skill-dir>/scripts/tminus.mjs webhook-order <project-dir>`

Why it matters: providers send the same event more than once, retry when your server is slow, and do not promise any order. A handler that just writes `status = event.status` lets a late "pending" or "expired" overwrite "paid", gives loyalty points or payouts twice, and sends duplicate emails. A handler with no signature check lets anyone post a fake "paid" event.

## Manual steps
1. **Run the helper.** For each webhook handler it reports: no stored event id or unique check (idempotency), status set from the event without comparing the current state, no event time compared and no re-fetch of the status from the provider, and (for Stripe, PayPal and generic hooks) no signature check. Midtrans, Xendit, DOKU and WhatsApp signatures are checked by `id-pack`; run it too.
2. **Read each handler and the functions it calls.** Confirm what happens on a repeat: does it award points, create a payout, decrement stock, send a message or email again? Is the status change conditional on the current status? Is the whole thing in one transaction?
3. **Replay test on a local copy (sandbox keys only, never production).**
   - Record or write a set of events for one order: created, pending, paid (settlement), and a later expired/cancelled or refunded one. Sign them the way the provider does (Stripe CLI `stripe trigger` and `stripe events resend` work against a local endpoint with test keys; for others compute the signature with the sandbox key).
   - Send them **duplicated** (paid twice), **shuffled** (paid before pending, expired after paid), and **delayed** (pending arrives a minute after paid), with a short script against the local server.
   - After each run, check the final state: the order is paid exactly once, points or payouts were created once, one email or message went out, stock moved once, and a refund ends as refunded (not paid).
   - Send one event with a wrong signature and one with none: both must get 4xx and change nothing.
4. **Time and source of truth:** for anything that moves money, fetch the object from the provider before acting (Stripe retrieve, Midtrans status API, PayPal order lookup), or keep the event time and ignore older events.
5. **Answering the provider:** return 2xx only after the work is saved; a repeat of an already-applied event returns 2xx with no new side effects.

## Proving a fix
The replay script from step 3 gives the same final state for every order of events, run twice in a row. Re-run the helper: the idempotency and state findings are gone. Keep the replay script as a test.

## In the report
Per handler: provider, signature (yes/no), idempotency (event id table / unique constraint / none), state guard (yes/no), re-fetch or event time (yes/no), and the replay results (final state for duplicated, shuffled and delayed runs).
