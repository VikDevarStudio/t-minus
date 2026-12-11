# Lifecycle pack: every forbidden state jump

Part of the t-minus skill. Read this when the app's core objects have a status (orders, bookings, subscriptions, listings, payouts, tickets, applications). It pairs with `../click-to-effect.md` (does each button work) by asking the opposite question: can a request do what no button allows? Test on a local copy.

## 1. Extract the real states

From the code, not the docs: status enums and columns, every place that writes a status, webhooks that change it, and scheduled jobs that move it. For each core object, write the allowed transitions table: from, to, who may do it, and the guard (time window, payment state, ownership).

## 2. Attempt every forbidden jump

- **Every pair not in the table.** Test: for each object, send a direct request for every from-to pair that isn't allowed (for example pending to delivered, cancelled to paid, refunded to refunded), as each role. Proof: all refused by the server with no side effect (no email, no points, no payout).
- **Allowed jumps by the wrong person.** Test: an allowed transition done by a role that shouldn't (a customer marking their own order delivered). Proof: refused.
- **Allowed jumps outside their window.** Test: cancel after the window, refund after payout, move the clock as in `../time-machine.md`. Proof: refused.
- **Two jumps at once.** Test: send two different transitions for the same object in parallel (cancel and fulfil). Proof: one wins and the other is refused; the final state is valid.
- **Webhooks and jobs obey the table too.** Test: deliver a signed test event that moves an object backwards (a late "payment succeeded" after cancellation). Proof: handled by the written rule, never a silent jump.

## 3. Prove it

Keep one proof test per object that walks the forbidden pairs (`../proof.md` 2). In the report, show each object's table and the number of forbidden jumps tried and refused.
