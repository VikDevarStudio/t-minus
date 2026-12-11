# More legal checks: countries, checkout, tax, age, forms and business customers

Part of the t-minus skill. Read this in phase (D) after `legal.md`, when the app sells to people in more than one country, takes payments, may have young users, ships to an app store, or sells to companies. Each section says when it applies; mark the rest Not applicable with a reason.

**Rules for this page.**
- This is a checklist for finding work, not legal advice. Every rule named here is a pointer: **check the current text and date before relying on it**, on the official source (the law's text, the regulator's page, the store's own help page), and write the date you read it.
- Never invent an article number, deadline, threshold or fine. If you cannot confirm a detail today, write "reported" and the source to check, or leave the detail out.
- Never claim compliance. Write what you found, what is missing, and what a qualified person should review.
- Drafts you write (forms, statements, questionnaires, pages) start with a visible note that they are drafts to be reviewed before use (SKILL.md, How to work rule 8).
- Controls (a consent gate, a withdrawal waiver checkbox, an accepted-version record, an export that only returns one organization's data) get Proven / Present, untested / Missing as in `proof.md`, tested on the local copy with test accounts.

Put the results in the report's legal section, under the headings below.

---

## 1. Where can I launch? *(#139)*

**Applies when:** the app is reachable from, or marketed to, more than one country.

Steps:
1. List the target countries (owner's answer, languages, currencies, store availability settings).
2. For each, fill one row: privacy law and cross-border transfer rules (`legal.md` 4.2), registration duties (section 2), consumer and checkout rules (section 5), tax (section 4), payment methods (`business.md` payment fit), accessibility duty (section 6), age rules (section 7), and anything the app's category makes special (gambling-like mechanics, health, finance, dating, crypto, user content).
3. Check sanctions: app stores and payment providers do not serve some countries and regions; check the store's and provider's current availability lists and the relevant government sanctions lists.
4. Colour each country: **green** (no known blocker), **yellow** (steps needed before launch, listed), **red** (a blocker, or too many unknowns to launch safely).

**Output:** a table (country, green/yellow/red, reasons, steps, source checked, date). Say "not legal advice" under it.
**Needs human:** which countries to launch in; turning off store availability where red.

## 2. Country registration *(#224)*

**Applies when:** the app serves users in a country that requires online services to register, or to name a local representative.

- **Indonesia:** private-scope electronic system operators (Penyelenggara Sistem Elektronik, PSE) must register under Government Regulation 71 of 2019 and the communications ministry's regulation on private-scope operators (Ministerial Regulation 5 of 2020 and its amendments). Registration goes through the government's OSS system. It is reported to cover local and foreign services offered to or used by people in Indonesia, such as marketplaces, payment and financial services, content and communication services, search, and services that process personal data, and there were reported cases in 2022 of access to unregistered services being blocked. Check the ministry's (now Komdigi) current rules and categories before relying on this.
- **Other examples to check:** non-EU businesses offering services to people in the EU may need an EU representative under the GDPR (and a UK representative under the UK GDPR); the UK data protection regulator charges a data protection fee to many organizations that process personal data.

Steps: decide from the app's users and features whether each duty likely applies; record who would register (the legal entity) and what it needs.
**Output:** a table (country, duty, likely applies yes/no/unsure with reason, source, date).
**Needs human:** every registration, and confirmation from a local adviser where "unsure".

## 3. Law radar *(#190)*

**Applies when:** always, as a short dated list; longer for apps in regulated areas.

Steps:
1. List upcoming legal and platform deadlines that touch this app's users, countries and features. Sources: official legal journals and regulator pages, Apple developer news, Google Play policy announcements and Play Console notices.
2. Typical kinds of entries (look up the current dates each run; do not copy dates from this page): app store build requirements (Google Play's yearly target API level requirement, Apple's minimum Xcode and SDK requirement), store policy changes, privacy laws or their implementing rules taking effect (for example implementing regulations for Indonesia's UU PDP), AI transparency rules phasing in (for example parts of the EU AI Act, where some dates have been reported as subject to change), accessibility and age rules (sections 6 and 7).
3. For each entry, write why it applies (users in X, feature Y) or drop it.
4. Add the code-side dates from `references/extras/expiry.md`.

**Output:** a dated table (date as read, rule or requirement, what it asks, applies because, source to check, date checked). Re-check every entry older than 90 days on each run.
**Needs human:** confirming the legal entries with a qualified person.

## 4. Tax and invoices *(#198)*

**Applies when:** the app charges money.

Steps:
1. Find who is the seller of record. App store in-app purchases: the store generally handles sales tax and VAT collection in most countries (check the store's current tax pages). A merchant-of-record service handles tax for you. Selling directly makes it the owner's job.
2. If selling directly, list the likely duties per country, for example: EU VAT on digital services to consumers is generally charged at the buyer's country rate, with the EU's VAT One-Stop Shop as a way to report it; US states can require sales tax once a seller passes their thresholds; Indonesia has VAT (PPN) and businesses above a turnover threshold register as taxable entrepreneurs (PKP) and issue electronic tax invoices (e-Faktur). Check the current rules and thresholds; ask an accountant.
3. Check the invoice or receipt on the local copy has what the target country needs. Commonly: seller name, address and tax ID, a unique invoice number in sequence, date, buyer details for business buyers, items, net amount, tax rate and tax amount, total and currency.
4. Test the controls: invoice numbers are unique and never reused (including after a deletion or a failed payment); a refund creates a credit note or refund record instead of editing the original invoice; the tax shown equals the tax charged.
5. Check there is an **accountant export**: orders, refunds, fees and payouts per month as CSV.

**Output:** a table (country, who collects tax, duty, invoice fields present/missing) and the control results.
**Needs human:** tax registration and an accountant's review.

## 5. Checkout law *(#221)*

**Applies when:** consumers pay in the app, especially for digital content, subscriptions or trials. Extends `legal.md` 4.3.

Check on the local copy:
- **EU right of withdrawal for digital content:** consumers in the EU generally have a 14-day withdrawal right for online purchases. For digital content supplied right away, the right is generally lost only if the buyer gave express prior consent to start immediately and acknowledged losing the right, and the seller confirms this. Test: the checkout has that consent (an unticked box or equivalent), the confirmation email repeats it, and without it the content is not delivered early. A newer EU requirement for an online withdrawal function is reported to apply to contracts concluded online from 2026; check the current text and date.
- **Order button wording:** in the EU the final button must make clear the order means paying (for example "Pay now" or "Buy"), not "Continue" or "Next".
- **Auto-renewal:** some US states have automatic renewal laws (California's is often cited) requiring clear disclosure before purchase, affirmative consent, and an online way to cancel; Germany has a cancellation-button rule for consumer subscriptions concluded online. A US federal click-to-cancel rule was struck down in court in 2025. Check the current status in the owner's target places.
- **Full price before paying:** the price shown before the pay button includes mandatory fees and, for consumers where required (for example under EU price indication rules), taxes. Test that the total on the pay screen equals the amount charged (`security.md` 2.6).
- **Seller identity:** the business name, address and contact are visible before purchase (EU rules on information for online services; Germany's imprint duty).

**Output:** a table (rule, applies where, control, Proven / Present, untested / Missing, evidence).
**Needs human:** wording review by a qualified person.

## 6. Accessibility duty *(#211)*

**Applies when:** always worth checking; the duty depends on where, what and how big. Extends `legal.md` 4.1 and `accessibility-and-design.md`.

Steps:
1. **Where:** EU (European Accessibility Act, applying from June 2025 to products and services in its scope), US (ADA, where lawsuits against websites and apps are common, and rules for public bodies), UK (Equality Act), and local disability laws in other target countries.
2. **What:** the EAA covers listed services such as e-commerce, consumer banking, e-books, electronic communications and parts of passenger transport, not every app. Decide whether this app's service is in scope.
3. **Size:** the EAA has an exemption for microenterprises providing services (reported as fewer than 10 people and a small turnover or balance sheet). Check the current text and the national law of each EU country.
4. Measure: run the checks from `accessibility-and-design.md` (automated checker, keyboard pass, screen reader pass) and list the results.
5. Write the accessibility statement **only from the measured results**: what was tested, when, against which standard (usually WCAG 2.1 or 2.2 AA), known problems and a way to report issues. Never write "fully compliant" without a full audit.

**Output:** a table (law, applies yes/no/unsure with reason, source, date), the measured results, and a draft statement.
**Needs human:** the scope decision and legal review.

## 7. Age-aware apps *(#210)*

**Applies when:** children or teens could use the app, or the app is in a category they use (social, games, chat, education). Extends `legal.md` 4.2 (age gate) and `ugc.md`.

Steps:
1. Check store age-signal APIs where available: Apple has announced a Declared Age Range API and Google a Play Age Signals API. Check their current availability, regions and rules.
2. List the rules that may apply: COPPA in the US for under-13s (the FTC updated its COPPA rule in 2025; check compliance dates), US state laws on app store age verification (for example Utah and Texas; some have been challenged in court), the UK Age Appropriate Design Code and Online Safety Act duties, EU guidance on protecting minors online under the Digital Services Act, and Indonesia's reported 2025 government regulation on child protection in electronic systems (known as PP Tunas). Check the current status of each.
3. Test on the local copy with a child and a teen test account: the age question is neutral (it does not hint at the "right" answer) and cannot be retried at once with a different age; teen defaults are private (no public profile, no messages from strangers, no precise location shared, no targeted ads); a child under the app's minimum age cannot finish sign-up or is routed to parental consent.

**Output:** a table (rule or API, applies, status checked on date, control, Proven / Present, untested / Missing).
**Needs human:** the minimum age decision and legal review.

## 8. Policy lifecycle *(#188)*

**Applies when:** the app has a privacy policy or terms. Extends `legal.md` 4.2 (record what people agreed to).

Steps:
1. Policies are versioned: each version has a number, an effective date and an archived copy that stays readable.
2. Each user's accepted version and date are stored (test: create a user, read the record).
3. When the data map changes, the policy needs a look: a new third party, SDK, data field or purpose found by the `dataflow` helper or the data map (`legal.md` 4.2b), compared with the last run's map or ledger (in `diff` mode, compare against the start commit). Write a **draft update** listing exactly what changed and the new wording, marked draft.
4. A material change prompts existing users before it takes effect. Test: mark a new version material on the local copy and check a user who accepted the old one is shown it.

**Output:** the version history, the data-flow changes since the last version, a draft update if needed, and the control results.
**Needs human:** approving and publishing the new version.

## 9. Store privacy forms *(#17)*

**Applies when:** the app ships to Google Play or the App Store. Extends `app-store.md` (Permissions and privacy).

Steps:
1. Start from the data map (`legal.md` 4.2b) and the SDK x-ray (`store-more.md`), so third-party SDKs are included.
2. Draft the **Google Play Data safety** answers: for each data type in the current form, whether it is collected and whether it is shared, whether it is optional, the purposes, encryption in transit, and whether users can request deletion.
3. Draft the **Apple App Privacy** answers: for each data type, whether it is linked to the user, whether it is used for tracking, and the purposes. For iOS, compare with the privacy manifests of the app and its SDKs (Xcode can produce a privacy report from an archive).
4. Mark every answer with its evidence (file, SDK, request seen) or "unconfirmed".

**Output:** two draft forms, marked **draft, to be checked against the current store forms before submitting**, with a list of unconfirmed answers. A mismatch between the forms, the privacy policy and the code is a finding.
**Needs human:** entering the answers in Play Console and App Store Connect.

## 10. Security questionnaire draft *(#45)*

**Applies when:** a business customer, partner, school or marketplace asks for one, or the owner expects it.

Steps:
1. Use the customer's form if given; otherwise use common topics (formats such as the CSA CAIQ or SIG Lite cover them): authentication (password hashing, 2FA, SSO), encryption in transit and at rest, backups and tested restores, logging and monitoring, access to production, dependency and vulnerability management, incident response, data location, sub-processors, retention and deletion.
2. Answer each from the audit's evidence: the ledger, Proven controls, the data map, `operations.md` results. The `standards` helper maps the ledger to common standards.
3. Mark each answer **Confirmed** (with evidence), **Owner says** (needs their confirmation), or **Unknown**. Never claim a certification, a penetration test or an uptime figure that does not exist; "Not yet" is an honest answer.

**Output:** a draft questionnaire, marked draft, with the unconfirmed items listed first.
**Needs human:** confirming answers and sending it.

## 11. B2B readiness *(#44)*

**Applies when:** the app sells to companies or teams. Extends `admin-and-b2b.md` (tenant isolation, audit log, invites, API keys) and `legal.md` (DPA, sub-processors).

Check each, and mark the ones no customer has asked for yet as "Later" with the signal ("when a customer with more than N seats asks"):
- **SSO** (SAML or OpenID Connect) per organization, with a way to require it for that organization.
- **SCIM** or another deprovisioning path: removing a person in the customer's directory ends their sessions and access. Test on the local copy that a deprovisioned user's session stops working.
- **Organization data export:** an admin can export the organization's data; test that it contains only that organization's records.
- **Status page** and a written incident process (`operations.md` section 9).
- **Audit log** customers can see (`admin-and-b2b.md`).
- **DPA, sub-processor list and data location** stated (`legal.md` 4.1).

**Output:** a table (item, Proven / Present, untested / Missing / Later, evidence or signal).

## 12. "Who can see what" page *(#83)*

**Applies when:** users share anything with other users, shops, staff or outside services.

Steps:
1. Build a plain table from the `role-matrix` helper, the data map and the code: for each kind of data (profile, posts, orders, messages, location, payment details), who can see it: other users, the public and search engines, the shop or organization, the app's staff and admins, and outside services (payment, email, AI provider, analytics).
2. Test each "cannot see" cell on the local copy by trying it as that role (this is also a promise check, `promises.md`).
3. Write the page for users in plain words, marked draft.

**Output:** the table with each cell's test result, and a draft user-facing page. A cell that the code contradicts is a finding.
**Needs human:** publishing the page.

## 13. Retention engine *(#292)*

**Applies when:** the app stores personal data, payments, logs or uploads. Extends `legal.md` (data retention) and the retention promises in `promises.md`.

Steps:
1. Build a **retention table** from the data map (`legal.md` 4.2b), one row per data type: where it lives (tables, files, logs, backups, outside services), the **reason** it is kept (the purpose, and the legal basis where the law asks for one), the **duration**, the **rule** the duration comes from (a law, the privacy policy, a contract, a business need; name it and the date you read it), what happens at the end (delete, anonymize, archive), and the job or person that does it.
2. Mark rows with no duration, no reason, or a duration longer than the policy promises. Each is a finding.
3. **Conflicts between keeping and deleting.** Tax and accounting laws in many countries require businesses to keep invoices and books for a number of years; a user's deletion request does not cancel that duty. Write how each conflict is handled: keep only the fields the record-keeping rule needs (for example invoice number, date, amounts, tax, the buyer details the invoice must show), restrict who can read them, anonymize everything else, and delete them when the keeping period ends. Other reasons to keep data longer (an open dispute, a fraud case, a legal hold) pause deletion for the records involved only. Check the current keeping periods for each target country with an accountant or adviser; don't guess them.
4. **Backups:** deleted data stays in backups until they expire. Write the backup lifetime and say so in the policy; restoring an old backup must re-apply deletions done since (`drills.md` restore test).
5. **Scheduled jobs, only on the owner's yes.** Where a row's end action has no job, propose one. Writing the job is a code change: write it only after the owner says yes, on the audit branch, and test it on a **local copy only**: seed old and new records of each type (including ones under a legal hold and invoices inside their keeping period), run the job under the time machine (`time-machine.md`), and check that exactly the right rows were deleted or anonymized and the rest are untouched. Run it twice to show it is safe to repeat. Never run it against production; turning on the schedule in production is the owner's step.

**Output:** the retention table, the conflict notes, and for each job its test result: Proven (ran on the copy under the time machine) / Present, untested / Missing.
**Needs human:** the durations and the legal review of each rule, and switching on the jobs in production.

## 14. Region expansion check *(#283)*

**Applies when:** the app is live (or nearly) in one country and the owner plans to open another. Section 1 colours many countries at once before launch; this is the deeper list for one new country at a time. To try the change itself on a copy, use `rehearse.md` (new country).

Steps:
1. Start from the market persona pack for that country (`personas.md` section 12), or build one.
2. Write **one go/fix list per country** (in the report, or `.t-minus/regions/<country>.md` if the owner wants it kept): each line is **Go** (ready, with evidence) or **Fix** (what must change, who does it, and whether it blocks opening). Cover:
   - language and translated copy, including emails, receipts, store listing and legal pages (`i18n.md`);
   - currency, price display and rounding, tax-inclusive prices where required (section 5);
   - tax registration and invoices (section 4);
   - payment methods people there use, and whether the provider supports them for this business (`business.md` payment fit);
   - privacy law, cross-border transfer rules and any local registration or representative duty (section 2, `legal.md` 4.2);
   - consumer, checkout and auto-renewal rules (section 5), accessibility duty (section 6), age rules (section 7);
   - store availability and the store's rules for that country, and sanctions lists (section 1);
   - formats: names, addresses, phone numbers, dates and numbers (`ux-tests.md` section 5), time zone and business hours;
   - support: language, hours, and the channel people expect;
   - category rules for that country (health, finance, gambling-like mechanics, user content, delivery);
   - newer rules seen in the law radar (section 3). For Indonesia, also check newer implementing rules reported for 2026 (one has been reported as PP 33/2026): confirm what each covers and read the current text before relying on it.
3. The country is ready to open only when every blocking line is Go or the owner has accepted it in writing in the report.

**Output:** the go/fix list per country with sources and dates, and one line: ready / not ready, and the blocking Fix lines. "Not legal advice" under it.
**Needs human:** registrations, tax and legal review, provider activation, and the decision to open.
