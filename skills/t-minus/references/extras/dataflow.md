# Personal data flow map
**Phase:** D Legal (data map, `legal.md` 4.2b; feeds the privacy policy and the promise check in `promises.md`)
**Applies when:** the app takes personal data in and stores it or sends it anywhere
**Helper:** `node <skill-dir>/scripts/tminus.mjs dataflow <project-dir>` (add `--out dataflow.md` only if the user wants the chart saved as a file)

Why it matters: a picture of where personal data goes is the fastest way for an owner to see what the privacy policy must say and which arrows are unsafe. Third parties missing from the policy, data in logs, and pages that show ID numbers without a login are common and serious.

The helper builds a Mermaid `flowchart LR`: routes that take or return personal fields -> tables, uploads folders and log files -> third parties (AI providers, payment, email/SMS/WhatsApp, analytics, storage) found in code. Arrows are labelled with data kinds. Dashed red arrows mean no auth check on the route (signup, login, OTP and webhooks are expected to be public and are only flagged when they leak), plain `http://` to a provider, or personal data written to logs. It checks that the Mermaid text it emits parses (ids, quotes, brackets, edges).

## Steps beyond the helper
1. Open every dashed red arrow in the code and confirm it. For "no auth", check for auth done another way (middleware mounted on a path prefix, a gateway, a signed link) before calling it a finding.
2. Add flows the helper can't see: background jobs and cron, client-side SDKs and pixels in the HTML, error trackers, backups, CSV exports emailed to staff, data the browser stores (localStorage), and webhooks out.
3. For each third party, note the region and whether a DPA exists (Needs human), and add it to the data map.
4. Compare with the privacy policy: every third party and every data kind on the chart must be named. Draft the missing text for the owner to approve (never publish legal text yourself).
5. Paste the chart in the report so the owner can check it; GitHub and most Markdown viewers render Mermaid.

## Proving a fix
Re-run the helper: the arrow is solid (auth added, https, logs scrubbed) or gone, and the third party now appears in the policy page. For an auth fix, request the route logged out and get 401/403 (or a redirect to login).

## Report
A **Data flow** section with the Mermaid chart, a list of risky arrows with status, and the third parties missing from the privacy policy. Link it from the data map.
