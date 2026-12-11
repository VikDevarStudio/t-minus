# Quick check (pre-deploy blockers)

Part of the t-minus skill, used by **quick** mode. Aim for about 10 to 15 minutes. Check only what would make the launch a No-Go. Fix Blockers and CRITICAL items; list everything else as "Not checked in quick mode" so the user knows to run a fuller mode later.

Each item points to the full checklist it comes from. Skip items that don't apply to the stack and mark them Not applicable.

## Security blockers
- No secrets in the client bundle or in committed files (`.env`, keys, service-role or admin keys). *(security.md 2.1)*
- Protected routes and every server action / API handler check the login; admin routes check the role on the server. *(2.2, 2.3)*
- Spot-check the main records: changing an ID in the URL or request does not show another user's data. *(2.3)*
- Row-level security or equivalent database rules are on for every table; no table is open to anonymous writes. *(2.4)*
- *(If payments or rewards)* prices, totals and scores are recalculated on the server, money is not stored or calculated as floating-point numbers, and payment webhooks verify their signature. *(2.6)*
- *(If realtime)* one malformed message cannot crash the server. *(2.13)*
- Deleting the account and changing the password or email require re-authentication. *(2.14)*
- HTTPS is forced and basic security headers are present. *(2.8)*

## App blockers
- The app builds, typecheck passes, and the main pages load with **no console errors**. *(polish-and-flows.md 2)*
- The **main user flow** works end to end on the happy path (for example sign up, core action, confirmation). *(polish-and-flows.md 1)*
- No silent failures in that flow: errors show a message. *(polish-and-flows.md 4)*
- Debug mode is off; no placeholder content, test data or `localhost` URLs in production. *(security.md 2.1, polish-and-flows.md 2)*

## Legal blockers
- A privacy policy and terms exist and are linked. *(legal.md 4.1)*
- *(If trackers or analytics)* a cookie banner with a real Reject button, and nothing loads before consent. *(legal.md 4.2)*

## Verdict
Write a short `LAUNCH_AUDIT_REPORT.md` section titled "Quick check" with each item's status, what was fixed, and the list of areas not checked. The verdict is a **Quick Go / No-Go for blockers only**, never a full launch Go.
