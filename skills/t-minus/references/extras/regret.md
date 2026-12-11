# Dark patterns and forgiveness (regret audit)
**Phase:** C UX and flows (consent items also feed D Legal)
**Applies when:** the app has sign-up, consent or marketing boxes, prices or stock shown to users, or any delete, cancel, remove or refund action
**Helper:** `node <skill-dir>/scripts/tminus.mjs regret <project-dir>`

Why it matters: pre-ticked boxes and fake scarcity break consent and consumer-protection rules (GDPR, UU PDP, EU and US unfair-practice rules) and cost trust. One-click deletes with no way back turn a slip of the finger into lost data and support tickets.

## Manual steps
1. **Run the helper** and open every hit. It labels each destructive action:
   - **forgiving**: the client asks first (or offers undo) and the server soft-deletes or can restore.
   - **harsh**: only one of those two safety nets.
   - **trap**: neither: one click, gone for good. Money actions (refunds, payouts, transfers) count as unrecoverable, so they need a confirm step.
   Confirm each label in the code: a confirm can live in a shared helper or component the helper did not see, and a model's own `delete()` can be soft.
2. **Consent boxes:** every marketing, data-sharing and Terms box starts unticked, each purpose has its own box, and the server default is also "no". Check the box state after a failed form submit and in the mobile app too.
3. **Urgency and scarcity:** every "only N left", "N people viewing", countdown or "sale ends" comes from real data with a real end time. Reload the page: if the number or timer changes or restarts, it is fake.
4. **Destructive actions in the running app:** press each delete, remove, cancel and refund control. Note whether it asks, what the question says (it names the thing and the consequence), whether the safe choice is the default, whether undo or a restore window exists, and whether the control is a real button (keyboard reachable).
5. **Leaving vs joining:** count the screens and clicks to sign up, then to cancel a subscription, unsubscribe from marketing and delete the account. Leaving takes no more steps than joining, needs no phone call or chat, and has no guilt wording ("No, I don't want to save money"). Unsubscribe links work in one step.
6. **Account deletion that only sets a flag:** check the person can no longer sign in, their personal data is erased or anonymised on a stated schedule, and the privacy policy says how long backups keep it.
7. **Other patterns to look for by hand:** hidden fees added at the last step, a subscription added to a one-time purchase by default, confirmshaming text, nagging pop-ups that return after "no", and "free" trials that need a card with no reminder before charging.

## Proving a fix
Re-run the helper: the box is no longer pre-ticked, and the action is labelled forgiving or harsh-with-reason. In the running app, the delete asks first or offers undo, a soft-deleted item can be restored within the window, and a reload shows the same stock number and deadline.

## In the report
A table of every destructive action: route, label (forgiving / harsh / trap), evidence (client confirm, server soft or hard delete), and the fix. Plus each consent box and urgency element found, and the step counts for joining vs leaving.
