# Legal and compliance checklist

Part of the t-minus skill. Work through every item; record each in the report as Fixed / Already OK / Not applicable (with reason) / Needs human.

## 4. Legal and compliance

### 4.1 Pages and documents
- **Privacy Policy** matching exactly what is collected: states what user data is collected, whether AI is used, and names every third party/sub-processor data is sent to.
- **Published sub-processor list.**
- **Terms of Service** with a liability cap.
- **Refund Policy.**
- **Cookie Policy.**
- **DPA** offered to business customers *(if B2B)*.
- **Business details** (legal entity, contact).
- **Accessibility statement** and a working way to report accessibility problems. Inaccessible apps can draw complaints and lawsuits (e.g. ADA in the US, European Accessibility Act in the EU); the full checks are in `accessibility-and-design.md`.

### 4.2 Consent and data rights
- Unticked checkbox required to accept Terms; all form consents reviewed.
- **Cookie consent banner** with a **Reject** button as easy as Accept.
- No trackers/analytics loaded before consent.
- Data minimization: do not collect unnecessary data.
- **Follow the privacy law where your users are**, not only GDPR and CCPA. Examples: Indonesia's UU PDP (Law No. 27 of 2022), Brazil's LGPD, Canada's PIPEDA, the UK GDPR. Check what each requires for consent, user rights and breach notification, using official sources.
- **Data retention:** decide how long personal data, logs and backups are kept, say it in the privacy policy, and actually delete or anonymize data after that time.
- Users can **export** their data and **request deletion**.
- **Age gate:** ask age at signup; no children's data without parental consent (COPPA, under 13).
- *(If the app collects data for research or a study)* participants give informed consent before any data is collected (an unticked checkbox linked to a plain-language notice), the notice says what is collected, why, for how long and how results are published, and ethics review is obtained where required.

- **Record what people agreed to:** store when each user accepted the Terms and Privacy Policy and which version, and when they gave or withdrew each consent (marketing, cookies, research). When the Terms change materially, tell users before it takes effect.
- **Deletion reaches everywhere:** deleting an account also deletes or anonymizes the user's data at third parties (email tool, analytics, payment provider customer records where allowed, file storage), and the privacy policy says how long it stays in backups.
- **Data leaving the country:** if users' data is stored or processed in another country (for example Indonesian users' data on servers in the US or Singapore), check what the user's local law requires for cross-border transfers and say where data is stored in the privacy policy.
- **Sensitive and regulated data:** if the app handles health, financial, biometric, location history, children's or other specially protected data, say so plainly in the report, list the rules that are likely to apply (for example HIPAA for US health data, or the stricter "specific personal data" rules in UU PDP), and recommend a specialist before launch. Don't claim compliance.

### 4.2b Data map

Build a **data map** before writing or checking the privacy policy, from the code and config rather than from guesses:

| Data | Why it's collected | Where it's stored (service, region) | Who it's shared with | How long it's kept | Required? |
|---|---|---|---|---|---|

Include every form field, automatic data (IP address, device, cookies, logs), uploads, payment data and anything sent to AI or analytics services. Then:
- Write or correct the privacy policy **from the map**, so it names the real third parties, purposes and retention periods. Leave a placeholder only for facts the code can't show (legal entity, address, contact person).
- Every row without a clear purpose is a data-minimization finding: propose removing it (a product decision).
- Put the map in the report so the owner can check it.

### 4.3 Subscriptions *(if any recurring billing or free trial)*
- Auto-renewal terms disclosed before checkout, right next to the pay button.
- Reminder before a free trial auto-charges.
- Cancel online, with no more steps than signing up.

### 4.3b AI and open-source notices
- *(if the app has a chatbot or AI assistant)* People are told they're talking to an AI system, not a person, at the start of the conversation, and AI-generated images, audio or video are labelled where required (for example by the EU AI Act's transparency rules).
- **Third-party notices:** open-source licenses that require attribution (MIT, BSD, Apache-2.0 and others) are honored with a notices page or file shipped with the app, and no dependency's license conflicts with how the app is distributed (for example GPL code in a closed-source mobile app).
  **Never mark this "not applicable" while the app has third-party dependencies.** Code, fonts and icons sent to browsers or phones (bundles, mobile builds, vendored scripts), and apps handed out as a Docker image, installer or source download, must carry the notices that MIT, BSD and Apache-2.0 require. A server-only app still keeps a `THIRD-PARTY-NOTICES` file in the repo and image: it costs minutes, and a later front-end bundle or Docker image needs it anyway, so record it as an Open LOW finding rather than skipping it. Check: list the production dependencies (`npm ls --omit=dev --all` or the lockfile) and their licenses, then look for a notices page, a notices file in the build or image, or a licenses screen in the app. *(Regression case: a 2.1.0 run wrongly marked this not applicable on the Marketplace test app; 2.0.0 had caught it. See `benchmarks/MISSES.md`.)*

### 4.4 Remove or fix
- Audit third-party SDKs and what data they send.
- Remove dark patterns and hidden fees (all fees shown before checkout).
- Remove fake reviews/testimonials; show only real reviews.
- Remove unsupported claims: no SOC 2 or other certifications you lack, no uptime promises you cannot meet.
- No customer logos without permission.
- Remove unlicensed images and fonts; license any stock images.
- **Self-host fonts** (Google Fonts sends visitor IPs to Google; German court precedent).
- **Session replay** off, or fully masked (keystroke recording can count as wiretapping in California).
- **Unsubscribe link in every marketing email**, including the launch email (CAN-SPAM).
- *(If user uploads)* flag registering a DMCA copyright agent as a human task.
