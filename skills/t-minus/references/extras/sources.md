# Sources: rules that name a law or store rule carry a link and a date
**Phase:** t-minus maintenance (not part of an app audit)
**Applies when:** editing t-minus's reference files, or before a release of t-minus
**Helper:** `node <skill-dir>/scripts/tminus.mjs sources [skill-dir] [--today YYYY-MM-DD] [--months 6]`

Why it matters: laws and store rules change. A rule that cites GDPR, UU PDP, WCAG, an App Store guideline number or a Google Play policy should say where it comes from and when someone last read that text, so stale advice is easy to find.

## Manual steps
1. Run `sources`. It finds lines in `references/**/*.md` that name a law, regulation, standard or store rule (GDPR, UU PDP, CCPA, COPPA, the European Accessibility Act, WCAG, App Store Review Guidelines and guideline numbers, Google Play policies, PCI DSS, OJK, PP numbers and others) and sorts them into: sourced and dated, link with no date, date with no link, covered only by the file's own "Sources" line, and no source.
2. A date counts when written as `verified 2026-12`, `as of 2026-12`, `as of December 2026`, `read 2026-12-11`, `checked ...` or `updated ...`. Dates more than 6 months before `--today` (default: today) are stale, and the command exits 2.
3. **To add a source:** read the rule's current official text, then add `(source: <url>, verified 2026-12)` to the line, using the month you read it. Only cite rules you are sure exist; if you are unsure of an article or guideline number, describe the requirement in general words instead.
4. Fix stale lines first, then the rules with no source in the files with the most of them.

## Proving a fix
Re-run `sources`: the line moves to "sourced and dated" and the exit code is 0 when nothing is stale.

## In the report
Not part of an app report. In a t-minus release note: the counts per status.
