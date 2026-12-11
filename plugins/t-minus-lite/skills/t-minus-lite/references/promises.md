# Promise check: does the app do what it says it does?

Part of the t-minus skill. Runs in **full** mode (phase D, after the data map) and in **promises** mode.

Privacy policies, terms, pricing pages, marketing copy, onboarding screens and emails all make promises. Policy generators write them from a questionnaire, marketing writes them from hope, and the code is written by someone else (often an AI). A broken promise is a legal risk (consumer protection, privacy law, app store rules) and a trust risk. This pass checks each promise against the code and the running app.

## 1. Collect the promises

Read every place the app talks about itself: privacy policy, terms, refund or cancellation policy, cookie banner, pricing page and plan limits, landing and marketing pages, onboarding, settings screens, FAQ, transactional email templates, app store description if it's in the repo, and the PRD if there is one (as what was promised to the owner).

Turn each into one checkable sentence and classify it:

| Kind | Examples |
|---|---|
| Data | "We never sell or share your data", "we only collect your email", "we don't use your data to train AI", "photos stay private" |
| Security | "Bank-level / end-to-end encryption", "passwords are encrypted", "your payment details never touch our servers" |
| Control | "Delete your account any time in Settings", "unsubscribe in one click", "export your data", "cancel anytime" |
| Retention | "We delete your data within 30 days of closing your account", "logs are kept for 7 days" |
| Money | "Free plan includes 3 projects", "no hidden fees", "full refund within 14 days", "price shown is the price you pay" |
| Product | "Real-time updates", "works offline", "AI answers checked by a human", "orders cancel within 2 minutes" |
| Compliance | "GDPR compliant", "WCAG AA", "we comply with UU PDP", "SOC 2" |

## 2. Test each promise

For each one, find the code that keeps or breaks it and, where the app runs locally, test it:

- **Marker trace (data promises):** sign up and use the app with unique marker values (for example an email like `marker-7f3a@example.test` and a name like `Marker7f3a`). Then search for the marker everywhere the app could send or keep it: database tables, log output, files on disk, outgoing requests to third parties (AI providers, analytics, error trackers, email services; read the code that calls them and, if a local mock or log exists, check what was sent). Every place the marker reaches is a fact you can compare with the policy.
- **Control promises:** do the thing. Delete the account and check the database rows, uploaded files and third-party copies the code knows about. Unsubscribe and check the flag is stored and honored by the sending code. Cancel and check the next renewal won't run.
- **Retention promises:** find the job that deletes. If there is none, the promise is Broken. If there is one, run it under the time machine (`time-machine.md`).
- **Money promises:** check the server enforces the limit (create the 4th project on the free plan), that the total charged matches the total shown (including tax, shipping, fees), and that refund code exists if refunds are promised.
- **Security promises:** "encrypted" passwords must be hashed with a password hashing function (bcrypt, scrypt, argon2), not MD5 or plain text; "end-to-end encrypted" means the server can't read the content, which most apps can't honestly claim.
- **Compliance claims:** "GDPR compliant" or "WCAG AA" are only Kept if the matching t-minus areas passed. Otherwise Broken or Unverifiable.

## 3. Record the result

Each promise gets one status:

- **Kept:** evidence shows the app does it (name the test or the code path you checked).
- **Broken:** evidence shows it doesn't. This is a finding. Severity: HIGH for data, security, retention and money promises (these can mean regulator complaints, chargebacks or store removal), MEDIUM for control and product promises, and the matching area's severity for compliance claims.
- **Unverifiable:** depends on something outside the code (a vendor contract, a dashboard setting, a human process). List it for the owner as a Needs-human item with the exact question to answer.

## 4. Fix

There are two ways to fix a broken promise, and choosing between them is a **product decision**: change the code to keep the promise, or change the words to match the code. Propose both with the effort of each, and ask. Never quietly weaken a policy to match the code. Text changes to legal pages stay drafts (How to work, rule 8).

## Report section

Add **Promise check** to the report: a table with the promise (quoted briefly), where it's made, its kind, status, and evidence. Put the count at the top: "23 promises: 15 kept, 5 broken, 3 unverifiable". Broken data, security, retention and money promises go into **Most dangerous finds** when they're among the worst.
