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

### 4.3 Subscriptions *(if any recurring billing or free trial)*
- Auto-renewal terms disclosed before checkout, right next to the pay button.
- Reminder before a free trial auto-charges.
- Cancel online, with no more steps than signing up.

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
