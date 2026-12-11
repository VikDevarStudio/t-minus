# Back-office pack: can support actually help people?

Part of the t-minus skill. Read this when the app will have customers who need help (any app with accounts or payments). It adds to `../admin-and-b2b.md` by timing real support work. Test on a local copy with an owner or support test account, using only the admin screens: no database console, no code.

## The ten cases

Write 10 realistic cases for this app and time each one. Adjust to the app; a typical set:

1. Refund one item of a multi-item order.
2. A user locked out of their email asks to change it.
3. Delete my account and data.
4. I was charged twice.
5. Another user is harassing me.
6. Merge my two accounts.
7. Send me a copy of my data.
8. Cancel my subscription for me.
9. Fix the wrong delivery address on an open order.
10. Ban a spammer and remove their posts.

## Checks

- **Each case is doable from the admin screens.** Test: do it with the support test account and a stopwatch. Proof: minutes and steps recorded; a case that needs SQL, a developer or the provider's dashboard is a **missing admin action**, listed with the smallest screen or button that would solve it.
- **Each action is permitted for the right role only.** Test: try the same case as a lower role. Proof: refused where it should be (`../admin-and-b2b.md`).
- **Each action leaves a trace.** Test: after the ten cases, read the audit log. Proof: an audit entry with who, what and why, and the user is told where it matters.
- **Risky actions are guarded.** Cases 2 and 6 are takeover paths. Test and proof: as in `../abuse.md` 6.
- **Money cases reconcile.** Test: after cases 1 and 4, compare the app's order and the provider's test-mode records. Proof: they agree.

## Report

A table: case, minutes, steps, done from admin screens (yes or no), missing action. Missing actions are proposals for the owner, ordered by how often the case will happen.
