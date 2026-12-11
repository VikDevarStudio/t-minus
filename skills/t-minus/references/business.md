# Business readiness: the founder's side of launch

Part of the t-minus skill. Read this when the owner asks "can I actually run this?", sets a launch date, takes money, depends on outside accounts, or runs the app alone or in a very small team. It runs in **full** and **advanced** modes after `operations.md` and `unit-economics.md`, and on its own when the user asks for one section by name.

The code can be ready while the business is not: an approval that takes three weeks, a payment account frozen on day two, a bill with no ceiling, a founder who is the only person with the domain password. Each section below says when it applies, what to do, what to write and what only a human can do.

**Statuses.** Items that stop something bad (a spend cap, 2FA on an account, a sign-up rate limit) are controls: Proven / Present, untested / Missing as in `proof.md`. A cap the owner shows you in a dashboard is Present, untested until a test or the provider's own test alert shows it fires. Planning outputs (a plan, a forecast, a map) are Done / Needs human.

**Rules for this page.**
- Never ask for, read, type or store a password, recovery code, 2FA secret, API secret or card number. You record *that* something exists and *who* holds it, never the value.
- Never sign up, cancel, upgrade, downgrade, change a cap or contact anyone. You prepare the list; the owner decides and acts.
- Laws, store rules, fees, limits and lead times change. Look them up on the official page at run time and write the date. When you cannot confirm a number, write "reported" with the page to check, or leave the number out. Check the current text and date before relying on any rule named here.
- Every forecast and simulation is labelled **a model, not a prediction**, with its assumptions listed.

Put the results in a **Business readiness** section of the report. Where a section produces a table or plan, put it there too (or in `LAUNCH_PLAN.md` if the user wants a separate file).

---

## 1. Countdown plan (T-0) *(#138)*

**Applies when:** the owner has a launch date in mind, or asks "when can I launch?".

Steps:
1. Ask for two numbers: the launch date and the hours per day (and days per week) the owner can really spend. Use their answer, not a guess.
2. List the remaining work from the report: every open Blocker and HIGH, the legal drafts to finish and review, the Needs-human items, and the lead times from section 8 (hidden approvals). Give each a size in hours; mark the size as a guess where it is one.
3. Lay the work on the calendar backwards from T-0. Approvals that wait on someone else start first, because nothing the owner does makes them faster.
4. Add buffers: at least 20% of the total hours, plus a final day with no planned work (launch day itself is for watching, `launch-day.md`).
5. If the total does not fit, say so plainly: "This date is not realistic. It needs about N more hours than you have." Then offer two choices: move the date to D, or cut named items (only non-blockers; never cut a security Blocker or a legal page the app links to).

**Output:** a dated table (date, task, hours, waits on, done?) with T-minus day numbers, the buffer shown as its own rows, and one line: fits / does not fit, and what to cut or move.
**Needs human:** the hours per day, which items to cut, and the final date.

## 2. Year one simulation *(#216)*

**Applies when:** the app has running costs, paid plans, or limits that growth will hit.

Steps:
1. Collect measured inputs only: monthly costs from the cost forecast (`operations.md` section 8) and `unit-economics.md`, plan limits from section 9 (provider ceilings), founder hours from section 3, and dated events from `references/extras/expiry.md` and the law radar in `legal-more.md`: domain and certificate renewals, runtime end-of-life, free credits that expire, store renewals.
2. Run three growth speeds: slow, expected and fast. Ask the owner what "expected" means (users after month 1 and month 12); derive slow as half and fast as triple unless they give their own.
3. Walk month by month for 12 months. For each month write a short line: users, monthly cost, income if any, founder hours needed, and the first thing that breaks or costs money (a free tier runs out, a rate limit is hit, support needs more hours than the owner has, a credit expires).
4. Mark the month each speed hits trouble, and what must be done one month before.

**Output:** three short month-by-month stories (12 lines each) and a table of "trouble months". Label it: "A model built from the measured costs and limits below, not a prediction."
**Needs human:** the growth assumptions, and any price or plan decision the model points to.

## 3. Founder hours forecast *(#194)*

**Applies when:** the app has users who can ask for help, pay, post content or report problems.

Steps:
1. List recurring human work the app creates: support replies, refunds and disputes, content moderation (`ugc.md`), manual approvals or verifications, order handling, data export and deletion requests, incident response, dependency updates, and anything the code marks as manual (look for admin screens and "TODO: manual").
2. For each, estimate minutes per event and events per 100 active users per week. State every assumption; use the owner's own numbers when they have them.
3. Multiply out at 100, 1,000 and 10,000 active users, and compare with the hours from section 1.
4. Name the first task to automate or drop, and the user count where the owner runs out of hours.

**Output:** a table (task, minutes each, events per 100 users per week, hours per week at each size) and the break point. Labelled an estimate.
**Needs human:** the real hours available; whether to hire, automate or limit sign-ups.

## 4. Vacation test *(#259)*

**Applies when:** one person runs the app.

Imagine the founder is unreachable for 14 days, starting tomorrow. Walk the calendar:
1. What breaks on its own in that window? Use `references/extras/expiry.md` (certificates, domains, tokens, free credits), scheduled jobs that need a person, and queues that only the founder empties.
2. What can users not get done? Refunds, password resets that need manual help, orders that need approval, reports of abuse.
3. Who notices an outage? Check that alerts (`operations.md` section 7) reach someone other than the founder, or at least a phone.
4. What is the worst bill or harm that can grow in 14 days unattended? Link to section 5.

**Output:** a list "breaks within 14 days" with the day it breaks, and for each a fix: automate it, renew it now, give someone access (section 7), or post an "away" notice with expected reply times.
**Needs human:** who the backup person is and what they may do.

## 5. Billing guardrails *(#236)*

**Applies when:** any account can send the owner a bill.

Steps:
1. List every account that can bill: hosting, database, storage, CDN, domain, email, SMS and WhatsApp, AI providers, maps, error tracking, analytics, app store programs, payment provider fees. Use the code, env-var names, lockfile and the `services` helper (`node <skill-dir>/scripts/tminus.mjs services <project-dir>`, if present) as leads; ask the owner for the ones code cannot show.
2. For each, record: is there a **hard cap** (spending stops or the service pauses) or only an **alert** (an email; spending continues)? Many cloud budget features are alerts only, and some pay-as-you-go plans have no cap at all; check the provider's current billing docs and write what you read.
3. Work out **"max cost in one bad night"**: 12 hours of the worst realistic abuse (a script hammering the most expensive unlimited route found by `references/extras/paid-routes.md`, an autoscaling spike, a leaked key) at current list prices. Show the arithmetic.
4. Propose for each account: a cap where one exists, an alert at a stated number (from the cost forecast), and a code limit where no cap exists (per-user quota, rate limit, kill switch flag).

**Output:** a table (service, cap or alert only, current setting as the owner reports it, max cost in one bad night, proposal).
**Proof:** a code-side quota or rate limit is a control: prove it on the local copy. A provider cap stays Present, untested unless the provider offers a test alert the owner fires.
**Needs human:** setting every cap and alert in the dashboards; t-minus never changes billing settings.

## 6. Tool sprawl *(#271)*

**Applies when:** the project uses more than a handful of outside services, or the owner pays for tools they are unsure about.

Steps:
1. Build the list from code, config, CI, DNS records the owner shares, and the owner's own list of subscriptions.
2. Sort each into: **used** (the code calls it), **barely used** (one feature, one call site), **duplicate** (two services doing the same job, such as two analytics tools or two email providers), **dead** (no code calls it, but keys or DNS records remain).
3. For dead and duplicate entries, note what still points at them (keys in env files, DNS records, webhooks). A dead service with a live key is a security finding: the key should be revoked.

**Output:** a table (service, category, evidence, monthly cost if known, what still points at it, suggestion).
**Never cancel anything.** Cancelling can delete data, release a domain or break a forgotten flow. The owner decides; you only list.

## 7. Keys to the kingdom *(#128)*

**Applies when:** always, for every outside account the app depends on.

Steps:
1. Make an ownership map of every account from section 5 plus the git host, domain registrar, DNS, app store accounts and the email inbox that receives their resets.
2. For each, ask the owner (do not look it up yourself): whose email owns it, is 2FA on and of what kind, where recovery codes are kept (yes/no, never the codes), which card pays it and when that card expires, and who else can get in.
3. Count the **bus factor**: accounts only one person can reach. Flag any account owned by a personal email that a co-founder or employee could lose access to, and any reset inbox that is itself on a domain the account controls (a loop).
4. Link to `references/repo-and-ci.md` (Access) and `live.md` (registrar lock) for checks already covered.

**Output:** a table (account, owner email type, 2FA yes/no, recovery codes stored yes/no, billing card expiry month, people with access, bus factor).
**Never ask for or store** a password, recovery code, 2FA seed or full card number. If the owner pastes one, tell them to remove it and rotate it.
**Needs human:** turning on 2FA, storing recovery codes safely, adding a second admin.

## 8. Hidden approvals *(#207)*

**Applies when:** the app uses any outside service that must approve it before real users can use it.

Find each approval the code implies, and its lead time from the provider's current docs:
- **OAuth verification:** asking for sensitive or restricted scopes from a provider such as Google needs app verification; until then users see a warning screen and the number of users may be capped, and restricted scopes can also need a security assessment (check Google's current OAuth verification pages).
- **App store enrollment:** developer program sign-up, identity checks, and for organizations a D-U-N-S number; new Google Play personal accounts are reported to need a closed test with a minimum number of testers for a minimum period before production access (check the current Play Console help page).
- **Payment account verification:** identity and business documents, website review, sometimes a reserve; payouts can wait until it is done.
- **Messaging:** WhatsApp Business message templates and business verification; SMS sender registration in many countries (for example US 10DLC registration for application-to-person texting, India's DLT registration).
- **Email:** domain authentication (SPF, DKIM, DMARC), and warm-up of a new sending domain; large senders also face mailbox-provider bulk-sender rules (check Google's and Yahoo's current sender guidelines).
- Others the code shows: maps API billing activation, AI provider usage tiers, push notification certificates.

**Output:** a table (approval, needed for, lead time as read today with the source, started yes/no) that feeds the countdown plan.
**Needs human:** every application and document submission.

## 9. Provider ceiling map *(#208)*

**Applies when:** the app uses any service with plan limits.

Steps:
1. For each provider, write its ceilings in plain words from the current plan page: requests per minute, monthly quotas, connections, storage, function time, emails or messages per day, and what happens at the limit (errors, throttling, paused project, surprise charges).
2. Mark which ceiling is hit first at the expected and fast growth speeds (section 2).
3. Test at the limit on the local copy where possible: mock the provider returning its limit error (429 or the documented code) and check the app shows a clear message and does not lose data or retry in a tight loop.
4. Write a fallback for each: queue and retry later, degrade the feature, upgrade plan (owner's call).

**Output:** a table (provider, ceiling, what happens at it, hit at which user count, app behaviour at the limit: Proven / Present, untested / Missing, fallback). Extends `operations.md` section 8.

## 10. Host fit *(#204)*

**Applies when:** the app is deployed or about to choose a host.

Steps:
1. Read the app's needs from the code: long requests, websockets, background jobs, cron, local file writes, SQLite, memory-heavy work, large uploads.
2. Compare with the chosen host's limits (`references/stacks/hosting.md`): function timeouts, sleep on free plans, ephemeral disks, connection limits.
3. Reproduce the worst fit on the local copy where you can: run the slowest request with a timeout equal to the host's, restart the process and check uploads and SQLite data survive (they will not on an ephemeral disk).
4. If it does not fit, suggest one or two host types that do, with a monthly cost read from their pricing page today. Moving hosts is a product decision.

**Output:** a fit table (need, host limit, result on the local copy, fix or alternative).

## 11. Payment fit *(#225)*

**Applies when:** the app takes money from buyers in specific countries.

Steps:
1. Ask or infer the target countries (currency in the code, language, owner's answer).
2. List how buyers there commonly pay, and check the checkout offers it. Examples: Indonesia, QRIS, e-wallets (such as GoPay, OVO, DANA, ShopeePay) and bank virtual accounts, with card use lower than in the US; Brazil, Pix; India, UPI; the Netherlands, iDEAL; many markets, cash on delivery for physical goods. Confirm with the payment provider's current supported-methods page.
3. Check the chosen provider supports those methods for a business registered where the owner's business is. Not every provider accepts every country.
4. Check each method's flow in the code: asynchronous methods (QRIS, virtual accounts, Pix) confirm by webhook later, so the order must wait in a "pending" state with an expiry, never marked paid on redirect. Indonesian gateways: `references/extras/id-pack.md`.

**Output:** a table (country, common methods, offered yes/no, provider supports yes/no, async flow handled: Proven / Present, untested / Missing).
**Needs human:** activating methods in the provider dashboard.

## 12. Payment account freeze risk *(#150)*

**Applies when:** the app takes payments through a provider such as Stripe, PayPal, Midtrans or Xendit.

Steps:
1. Read the provider's current prohibited and restricted businesses list (Stripe publishes one by that name; others have an acceptable use policy). Compare it with what the app sells, honestly. Common grey areas: marketplaces paying out to third parties, digital goods resale, crypto, adult content, gambling-like mechanics, supplements, travel, high-refund services, and pre-orders.
2. List known review triggers: a sudden jump in volume after launch, many refunds or disputes, mismatch between the website and the business description given to the provider, missing refund policy or contact details, and delivery long after payment.
3. Check the site shows what the provider usually looks for: what is sold, prices, refund policy, contact details, terms.

**Output:** risk level (low / medium / high) with reasons, the matching list entries, and fixes (add the refund page, tell the provider before a launch spike, apply for restricted-category approval).
**Needs human:** any conversation with the provider. This is a plain risk note, not legal advice.

## 13. Table stakes map *(#205)*

**Applies when:** always.

Steps:
1. Name the app's category (marketplace, SaaS, booking, social, e-commerce, content, tool, internal) from its routes and screens.
2. List what users in that category expect as basics. Examples: e-commerce, order history, receipts, order status, returns path; SaaS, team invites, billing page, cancel, data export; booking, cancel and reschedule, reminders, time zone shown; social, block, report, privacy settings, delete account; all apps, profile, log out, support contact, password reset (`ux.md` 1.1).
3. Mark each basic Present (with the screen) or Missing, and check the Present ones work end to end (`click-to-effect.md`).

**Output:** a table (basic, expected because, present where, works: Proven / Present, untested / Missing). Missing basics are product decisions: propose, don't build unasked.

## 14. Name clearance *(#155)*

**Applies when:** the app has a name, before money goes into branding.

Steps:
1. Search the name in trademark databases for the target markets (for example the USPTO trademark search, EUIPO or TMview, WIPO Global Brand Database, and Indonesia's DJKI database), in the classes for software and the app's field.
2. Search both app stores, the domain (main TLD and the country TLD), and the social handles the owner plans to use.
3. Note near matches: same sound, one letter off, same field.

**Output:** a table (place searched, date, exact matches, near matches, risk: low / medium / high) and one plain sentence. Say clearly: "This is a quick risk check, not legal advice. A trademark lawyer can do a proper clearance."
**Needs human:** registering the domain, handles and any trademark.

## 15. Founder privacy *(#220)*

**Applies when:** the founder launches as an individual, or does not want their home address or personal email public.

Check where launch publishes the founder's identity:
- **App store listings:** under the EU Digital Services Act, Apple and Google ask developers to declare whether they are a trader, and a trader's contact details (such as address, phone and email) are shown on the listing in the EU. An individual developer account may also show the person's legal name as the seller. Check both stores' current help pages.
- **Receipts and card statements:** the payment provider shows a business name, statement descriptor and support contact.
- **Domain registration:** many registries redact owner data, but some country domains ask for identity documents or show more; check the registry's and registrar's privacy options.
- **Commit emails:** a public repo's history shows author emails (`git log --format=%ae | sort -u`); the git host can hide future ones (for example GitHub's no-reply address), but old commits keep theirs.
- **Legal pages, imprint and invoices:** the business address and name shown there.

**Output:** a table (where, what is shown, safer option: a company, a business address or virtual office, a support email instead of a personal one, a no-reply commit email).
**Needs human:** every choice here; some options cost money or need a company.

## 16. Waitlist audit *(#284)*

**Applies when:** the app collected a pre-launch waitlist, early-access list or "notify me" sign-ups.

Steps:
1. Find where sign-ups are stored (the app's database, a form tool, a spreadsheet, an email tool) and what each record holds. Personal data goes on the data map (`legal.md` 4.2b).
2. Read what people were told when they signed up: "we'll email you at launch", "first 100 get a discount", "move up the list by inviting friends". Each one is a promise (`promises.md`): find the code or the plan that keeps it. A perk promised to early sign-ups that the launch code doesn't grant is a Broken promise.
3. Check consent: people who joined to hear about the launch agreed to that, not always to ongoing marketing. Note whether the form asked for marketing consent separately, whether double opt-in was used, and whether every email has an unsubscribe link (`legal.md` 4.2).
4. Clean the list on a copy: duplicates (case, dots and plus tags in emails), obvious bot sign-ups (bursts, throwaway domains, nonsense names), and referral gaming (one person creating many accounts to move up).
5. Plan the launch send: list size, the email provider's daily limits, a sending domain that is authenticated and warmed up (section 8, `live.md` section 6), waves rather than one blast, and a landing page that can take the traffic.

**Output:** a table (promise made, where, kept by, status), the cleaning counts (before, duplicates, likely bots, after), and a send plan.
**Needs human:** the actual send, and any decision to use the list for more than the launch.

## 17. Feature pruning *(#291)*

**Applies when:** the app has many features for its stage, the audit found many problems spread thinly, or the owner is short of time before launch.

Steps:
1. List the features from the routes, screens and the screen map (`ux-tests.md` section 13).
2. For each, fill: who uses it and how often (analytics if live, `hidden-surface.md` section 7; otherwise the owner's estimate, marked as such), open findings tied to it (count and worst severity), attack surface it adds (routes, roles, uploads, payments, outside services), support and running cost, and whether the launch promise needs it.
3. Mark candidates to **hide** (behind a flag, off by default), **cut** (remove the code and its routes) or **keep**. A feature with Blockers and no launch need is a prime candidate: hiding it can be faster and safer than fixing it before launch.
4. For each hide or cut, list what it touches: data that must be kept or exported, links and emails pointing at it, store listing or marketing text that mentions it (`promises.md`).

**Output:** a table (feature, usage, findings, surface, cost, launch need, suggestion: keep / hide / cut, what it touches).
**Needs human:** every keep, hide or cut is a product decision; t-minus proposes and, after a yes, hides a feature behind a flag on the audit branch.

## 18. Hire-ready briefs *(#294)*

**Applies when:** the owner plans to hand some of the fixes to a freelancer, an agency or a new teammate.

Steps:
1. Group the open findings into work packages a person can take alone (for example "payments webhooks", "accessibility of checkout", "privacy policy and consent"). Keep auth, payments and data-access work together with its proof tests.
2. Write one brief per package in `.t-minus/briefs/<package>.md`: the app in two lines, the findings by ID with file and line, the **acceptance criteria** (the proof tests that must pass, from `proof.md`, and the behavior to see on a local copy), what not to touch, how to run the app and the tests locally, and a time range marked as an estimate.
3. Access: list the least the person needs (a branch, a local copy with seeded test data, test-mode keys), and what they must **not** get (production keys, real users' data, owner accounts). Their own accounts on shared tools are the owner's to create.
4. Redact before sharing: run every brief through the redaction step (`run-control.md` redaction step). Briefs carry no secrets, no real users' data and no internal URLs the person doesn't need.

**Output:** the briefs, and a short table (package, findings, estimate, access needed).
**Needs human:** choosing and contracting the person, and granting access.

## 19. Seasonal peak readiness *(#299)*

**Applies when:** the app sells, books or delivers, or its use follows the calendar of its market.

Steps:
1. List the peaks for each target market from the market persona pack (`personas.md` section 12) and the owner. Indonesian examples: the 12.12 online shopping day (and other double-date sales such as 11.11), Ramadan (use shifts to the hours around sahur and iftar), Lebaran (Eid al-Fitr: travel home, couriers, banks and staff slow down or pause around the collective leave days), and paydays around the end and start of each month. Ramadan and Lebaran move earlier each year on the Gregorian calendar, and collective leave days are set by the government each year: **look up the current year's dates** and write the source.
2. For each peak, ask the owner for the expected size (last year's numbers, or a multiple of a normal day) and what the app does then (campaigns, promo codes, flash sales).
3. Check readiness on the local copy and in the plan: a load test at the expected multiple of the busiest route (`operations.md` section 8), provider ceilings that peak traffic would hit (section 9), stock that can't oversell under parallel orders (`security.md` 2.6, the parallel test in `packs/ticketing.md`), promo code abuse (`abuse.md` section 1), campaign start times in the market's time zone (`time-machine.md`), payment gateway and courier cut-offs or maintenance notices for those days (check the providers' announcements), support hours and staff off days, and a deploy freeze before the peak.
4. Plan what to do if it breaks during the peak: the panic button and read-only lifeboat (`drills.md`).

**Output:** a dated peak calendar (peak, dates as read with source, expected size, risks, readiness: Proven / Present, untested / Missing, owner).
**Needs human:** confirming dates and sizes, staffing, and talking to providers.

## 20. Lock-in check *(#280)*

**Applies when:** the app depends on a platform, builder, database service, auth provider or payment provider that would be hard to leave.

Steps:
1. For each provider from section 5, write what would have to move if the owner left: data (and whether a full export exists, in what format, and whether the owner has ever downloaded one), user accounts (whether password hashes or sign-in methods can be exported, or every user would need to reset), saved cards and subscriptions (whether the payment provider supports moving them to another provider; check its current data-migration docs), files, the domain and DNS, app store accounts, email lists, and code written against provider-only features (security rules, edge functions, a builder's own format).
2. Rate each: easy (a day), hard (weeks), or trapped (no export, or users would lose access). Say what the estimate rests on.
3. Propose the cheapest insurance now, not a migration: a scheduled export the owner keeps, the domain and store accounts in the owner's (or the company's) name, a thin layer around the provider's SDK in the few places it is used, and a written exit plan for anything rated trapped. A rehearsal of a provider switch is in `rehearse.md`.

**Output:** a table (provider, what is locked, exit effort, what it rests on, insurance now).
**Needs human:** downloading exports from dashboards, and any decision to move.
