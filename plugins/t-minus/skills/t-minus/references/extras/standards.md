# Standards: map each finding to OWASP, ASVS, WCAG, GDPR and UU PDP
**Phase:** H Report (after the ledger is written)
**Applies when:** the report goes to someone who works from standards: a client, an agency, a grader, an auditor or a security questionnaire
**Helper:** `node <skill-dir>/scripts/tminus.mjs standards <project-dir> --markdown` (reads `.t-minus/ledger.json`; `--from <file>` reads the JSON of `extras all` instead)

Why it matters: "anyone can read any order" means more to a client's security team as "OWASP A01:2025 Broken Access Control, ASVS V8". Graders and auditors check work against named standards, and a report that already speaks their language saves a round of questions.

## Manual steps
1. **Run the helper** after the ledger is written. It suggests, from each finding's wording: an OWASP Top 10:2025 category, an OWASP ASVS 5.0 chapter, a WCAG 2.2 success criterion, a GDPR article and a UU PDP topic.
2. **Confirm every row by hand.** The mapping is keyword-based, so it can miss a reference or add a wrong one. Fix the row in the report, not the ledger. A finding with no match is often plain product quality (a typo, a slow page): leave it unmapped rather than force a standard onto it.
3. **Add the table as an appendix** of the report ("Standards"), only when the user's audience needs it. Keep the main findings in plain words.
4. **Law references are pointers, not legal advice.** GDPR articles are given by number. For UU PDP (Law 27 of 2022), only Art. 46 (breach notice within 3 x 24 hours) was checked against the law's text; the other rows say "check" and a qualified person confirms them before anyone relies on them.
5. **Don't claim compliance.** Mapping findings to a standard shows which parts of it the audit touched. It doesn't mean the app meets the standard, and the report must not say it does.

Sources (read 2026-12-11): OWASP Top 10:2025 at top10.owasp.org/2025, OWASP ASVS 5.0 chapter list at cheatsheetseries.owasp.org/IndexASVS.html, WCAG 2.2 at w3.org/TR/WCAG22, GDPR (Regulation (EU) 2016/679) at eur-lex.europa.eu, UU PDP at peraturan.bpk.go.id.
