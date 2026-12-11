# High-risk pack: health and money

Part of the t-minus skill. Read this when the app handles health data (symptoms, diagnoses, prescriptions, therapy notes, fertility, fitness data tied to health) or money beyond simple checkout (wallets, balances, lending, payouts, investing, insurance). It makes the normal checklists stricter; it doesn't replace them. Test on a local copy with test data only.

## Stricter severity

Apply this mapping on top of the normal one and say so in the report:

- Any leak of health or financial data to another user, a log or a third party: **CRITICAL**.
- A sensitive record readable or changeable with no audit entry: **HIGH**.
- Sensitive fields stored without encryption at rest: **HIGH**.
- Any control in auth, data access, payments or audit logging that is only Present, untested: **No-Go** (already true for auth, payments and data access in `../proof.md`; here it extends to audit logging).

## Checks

- **Encryption at rest.** Database or disk encryption on, plus field-level encryption for the most sensitive fields (diagnoses, ID numbers, bank details), with keys kept in a key service or secret store, not in code. Test: open the local database file or a backup copy and read those fields. Proof: unreadable without the key.
- **Audit log of reads, not just writes.** Every view, export, change and deletion of a sensitive record by staff or admins writes who, when, what and why. Test: open a record as a staff test account. Proof: an entry appears and that staff role can't edit or delete it (`../admin-and-b2b.md`).
- **Short sessions and required two-factor for staff.** Test: leave a staff session idle past the timeout. Proof: the next request is refused; staff accounts can't skip two-factor.
- **Least data to third parties.** Test: trace requests to analytics, error trackers and AI providers during a session that touches sensitive data. Proof: none carry it, or each has a signed agreement (Needs human).
- **Money moves are exact and reversible on paper.** Every balance change is a ledger entry; balances are computed from entries (see `marketplace-money.md`). Test: replay a day of test transactions and sum. Proof: totals match to the cent.
- **Changes to payout or bank details** need re-auth, notify the old address, and wait before the first payout to the new account. Test: change them on the local copy. Proof: all three happen.

## Regulator note (Needs human)

Name the likely rules generally and check current text: for health in the US, HIPAA when the app is a covered entity or works for one (agreements with every vendor that touches the data, including hosting and AI providers); in the EU, GDPR's special category data; card data under PCI DSS (use hosted payment fields to stay out of most of its scope); money transmission, e-money or lending licences depending on the country; local data protection laws. t-minus can't say the app is compliant; recommend review by a qualified person before launch.
