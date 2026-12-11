# Marketplace money map

Part of the t-minus skill. Read this when money flows between buyers, sellers or providers through the platform (commissions, payouts, split payments, tips, wallets). It adds to `../security.md` 2.6, `../stacks/stripe.md` and the money leaks in `../unit-economics.md` 3. Test on a local copy with stubbed or test-mode payments.

## Draw the map first

Write one table of every money movement: buyer pays, platform holds, fees taken, seller paid out, refund, partial refund, chargeback, reversal, tip, adjustment. For each: who is charged or paid, when, by which code path, and which ledger entry records it. A movement with no ledger entry is a finding.

## Checks

- **The ledger balances.** Every order's entries add up to zero (buyer in = fees + seller + refunds). Test: run 30 test orders through every path and sum. Proof: a test asserts the balance for each order.
- **Payouts wait for the right moment.** Test: try to pay out before delivery, before the hold period, or during an open dispute. Proof: refused.
- **Refund after payout.** Test: refund an order whose seller was already paid. Proof: the seller's balance goes negative or the next payout is reduced, as the terms say, and nobody gets paid twice.
- **Fees and rounding.** Test: orders with odd amounts, discounts and several items. Proof: fees are computed one way in one place, in integer minor units, and the seller statement matches.
- **Payout details are guarded.** Test: change a seller's bank account. Proof: re-auth, notice to the old address, and a waiting period before the first payout (`high-risk.md`).
- **Sellers can't touch each other's money.** Test: as seller A, read or act on seller B's balance, payouts or refunds by changing IDs. Proof: refused.
- **Self-dealing.** Test: buy from your own shop with a promo or referral credit. Proof: blocked or flagged (`../abuse.md` 1).
- **Disputes are handled.** Test: send a signed test dispute event. Proof: the order is frozen, the seller is told, and the money is held.
- **Seller identity checks** go through the payment provider's onboarding (for example Stripe Connect) and payouts stay off until it passes. Rules on marketplace tax collection and seller checks differ by country: Needs human.

## Prohibited listings (#295)

Sellers will try to list things the law, the payment provider or the app store forbids (for example drugs, weapons, counterfeit goods, regulated medicines, stolen goods, adult content). A marketplace that takes payment for them can lose its payment account (`../business.md` freeze risk) or its store listing.

- **The rules exist and match.** Compare the app's prohibited-items list (terms, seller guidelines, category list) with the payment provider's current restricted-business list and the store's rules for the app's category. Proof: one list, shown to sellers before they list, with nothing the provider forbids missing from it.
- **Listing flow has a screen.** Test with **safe test entries only**: make a test category marked prohibited, add a harmless made-up placeholder word to the app's own blocklist on the local copy (for example `t-minus-test-prohibited`), and create listings that use it in the title, the description, a tag and an image's file name, with odd spacing and letter case. Never create a listing for a real prohibited item, never use real images of one, and never post a test listing on a live marketplace. Proof: each is refused or held for review, and the seller sees the reason.
- **Edits are screened too.** Test: create a clean listing, get it approved, then edit it to use the placeholder word. Proof: the edit is screened like a new listing.
- **Report and take-down.** Test: report a held test listing as a buyer, then take it down as a moderator. Proof: the report reaches the queue (`../ugc.md`), take-down hides it everywhere (search, cache, share previews), and any open order on it is frozen.
- **Repeat sellers.** Test: a seller whose listing was taken down creates a new one with the same placeholder. Proof: repeat attempts are counted and can lead to a block.
- **Needs human:** the final list of prohibited items and the rules per country are a legal and business decision.
