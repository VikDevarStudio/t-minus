# Acquire: audit an app before buying it

Part of the t-minus skill. Read this when the owner runs **acquire** mode: they are thinking of buying (or taking over) an app, site or small SaaS and want to know what they would really be getting.

Listings show revenue, users and "clean code". They rarely show the keys committed three years ago, the user data the privacy policy never allowed to be sold, the hosting bill on the seller's discount plan, or the app store account that can't be moved. This mode looks for those, from the buyer's side, and turns them into a cost-to-fix estimate for the negotiation.

## What this mode may change

- **Read-only.** Nothing in the seller's code, accounts or data changes. Run things only on a local copy (`node <skill-dir>/scripts/tminus.mjs sandbox <app-folder>`) with test data.
- **Writes:** `ACQUISITION_REVIEW.md` where the buyer asks (outside the seller's repo by default).
- **Never:** sign in to the seller's accounts, open real user data, contact the seller or their users, or send the code to any outside service. Use what the seller shared: repo access, exports, screenshots, invoices. Questions for the seller are drafts the buyer sends.
- Not legal, tax or financial advice. Recommend a lawyer and an accountant for the deal itself.

## Steps

1. **List the claims** from the listing and the seller's messages: revenue, users, monthly costs, stack, "no security issues", "fully automated", "transferable". Each one becomes a line to check.
2. **Run the audit read-only:** review mode over every area at light depth, deep on auth, payments and data access, plus `extras all`. Controls you can attack on the local copy get Proven or Missing; the rest are Present, untested.
3. **Work through the five areas below.**
4. **Build the cost-to-fix table and the questions for the seller.**

## 1. Hidden security debt

- Secrets in the git history (`history-scan` extra): every one is a key the buyer must assume is known and rotate at handover.
- Open HIGH and CRITICAL findings from step 2, especially data access between users or shops, admin checks and payment amounts.
- Old or abandoned dependencies with known holes (`supply-chain`, `cve-reach` extras), and code licences that limit a commercial owner (`licenses` extra): copied code with no licence, GPL code inside a closed product, fonts and images without a licence.
- Tests: do they exist, and does a clean clone build and pass them? An app that only builds on the seller's laptop is debt.

## 2. User-data legal exposure

- The data map from the code (`legal.md` 4.2b): what is collected, where it is stored, who receives it.
- Does the privacy policy allow the user data to move to a new owner (look for wording about a sale or merger)? Were marketing contacts collected with consent? Check the current text of the rules where the users are (for example GDPR, UU PDP, CCPA/CPRA) before relying on it.
- Does the app keep what its pages promise (`promises.md`)? A broken promise becomes the buyer's problem after the sale.
- Sensitive or regulated data (health, children, finance, location history): say so plainly and recommend a specialist.
- Ask the seller for any past breach, complaint, takedown or store rejection, in writing.

## 3. Real vs claimed running costs

- List every paid service from the code and config (`services` extra): hosting, database, storage, email, SMS, AI, maps, analytics, monitoring, domains, app store fees.
- Price each from the provider's official pricing page with the date, and model cost per user (`unit-economics.md`). Compare with the seller's figure and with invoices for the last three months (ask for them).
- Flag costs that will change at handover: free credits running out, startup or student discounts, a plan tied to the seller's other projects, usage that grows with users faster than revenue.

## 4. Single-person dependence

For each account the app needs, write who owns it and whether it can move: domain registrar, DNS, hosting, database, git provider, app store developer accounts, payment provider, email sending domain, OAuth client IDs, AI and other API keys, analytics, support inbox, social logins. Some accounts can be transferred by the provider's own process; others (often payment accounts) can't, which means a new account and moving customers. Check each provider's current transfer rules.

Also look for: the seller's personal email or name hard-coded, scheduled jobs that run on the seller's own machine, manual steps nobody wrote down, and a single commit author for everything (ask for a handover document and a support period).

## 5. Cost-to-fix estimate

| Item | Severity | Fix effort | Skill needed | Before or after closing |
|---|---|---|---|---|
| Rotate 6 keys found in git history | HIGH | 2-4 h | any developer | at handover |
| Users can read other users' invoices | CRITICAL | 4-8 h + proof test | backend | before closing |

Give effort as ranges in hours (S under 4 h, M 4-16 h, L over 16 h), list the assumptions, and total them as a range. Convert to money only with an hourly rate the buyer gives. Mark items that are **deal breakers** (for example user data the policy doesn't let transfer, an account that can't move and the app depends on it, an unfixable licence problem).

## In ACQUISITION_REVIEW.md

The claims table (claim, what was found, matches or not), the five areas with findings worst first, coverage and proof lines (`proof.md`), the cost-to-fix table and total, deal breakers, and the questions for the seller. The verdict is not Go / No-Go but one of: **Looks as described**, **Buy with a price adjustment** (name the items), or **Walk away unless** (name the deal breakers).
