# Kids and teens pack

Part of the t-minus skill. Read this when children or teenagers can use the app: it targets them, it is likely to attract them (games, school, chat, social), or the store age rating allows them. It adds to the age gate in `../legal.md` 4.2 and the minors defaults in `../ugc.md`. Test on a local copy with test accounts set to different ages. Laws change and differ by country: name them generally, check the current text, and recommend legal review (Needs human).

## Rules to check (current text first)

- **US:** COPPA for children under 13 (verifiable parental consent, limits on collecting and using their data); some US states have passed laws on age checks in app stores and on minors' social media use. Check which apply now.
- **EU and UK:** GDPR sets an age of digital consent between 13 and 16 depending on the country; the UK Age Appropriate Design Code (Children's Code) expects high-privacy defaults for under-18s.
- **Stores:** the age rating questionnaire matches the app, and the platforms' age-range signals (Apple and Google both offer them) are used where required. Check current platform docs.

## Checks

- **Age signals are honest and neutral.** The age question has no pre-filled date and no hint of which answer "passes"; a user who answers under the limit can't go back and change it in the same session. Test: answer under age, then retry. Proof: the second answer is refused or the account stays in the child flow.
- **Stranger contact is off by default.** Test: with an adult test account, search for, follow, message and comment on a teen test account. Proof: the teen can't be found or messaged by strangers unless they choose to, and friend suggestions never push minors to unknown adults.
- **High-privacy defaults.** Test: create a teen account and read its settings. Proof: profile private, direct messages off or friends-only, location off, no public activity status.
- **No ad tracking for children.** Test: list SDKs and network calls during a child session (ad IDs, ad networks, analytics with ad features). Proof: none load, or only contextual ads with no personal data.
- **Parental consent works end to end** *(if under-13s are allowed)*. Test: sign up as a child, follow the parent email, then revoke and ask for deletion. Proof: nothing is collected before consent, and revocation deletes the data.
- **No pressure design.** Test: look for streaks, countdowns, late-night notifications and endless feeds aimed at minors. Proof: off by default for teen accounts, or a product decision recorded.
- **Reporting is easy.** Test: as a teen, report a message in two taps. Proof: the report reaches the queue (`../ugc.md`).
- **Collect less.** Test: list the fields and events stored for a child test account. Proof: a child account collects only what the feature needs (`../legal.md` data map).

## Report

A **Kids and teens** section: the laws flagged (with "check current text"), each check's status, and Needs-human items.
