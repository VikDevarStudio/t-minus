---
name: t-minus
description: Use before launching or shipping any web/mobile app (especially AI-built ones) to audit and fix security, legal compliance, UX, edge cases, accessibility, design slop and SEO, then report.
---

# T-Minus: Pre-Launch App Audit

The countdown before launch. Check every system, fix what is unsafe, hold the launch on anything that is not ready, and write it all down.

The detailed checklists live in `references/`. Read each one when you reach its phase, not all at once.

| Phase | Checklist |
|---|---|
| Companion tools (optional) | [references/companions.md](references/companions.md) |
| Security | [references/security.md](references/security.md) (includes 33 attack scenarios to test) |
| UX and product | [references/ux.md](references/ux.md) |
| Polish, bugs, typos and user flows | [references/polish-and-flows.md](references/polish-and-flows.md) |
| Reliability and edge cases | [references/reliability.md](references/reliability.md) |
| Legal and compliance | [references/legal.md](references/legal.md) |
| App Store / Google Play submission *(if mobile)* | [references/app-store.md](references/app-store.md) |
| Accessibility and design | [references/accessibility-and-design.md](references/accessibility-and-design.md) |
| Public pages and SEO | [references/public-pages-seo.md](references/public-pages-seo.md) |

## How to work

1. **Detect the stack first.** Read the repo: framework, database, auth provider, storage, hosting, payment provider, email/SMS provider, analytics, AI features. Items that name a tool (Supabase, Stripe, Next.js) apply only if that tool is used; otherwise apply the equivalent for the actual stack. Items marked *(if X)* apply only when the app has X.
2. **Audit before you fix.** Do not change any code until the phase (A) audit is written and the companion question has been asked, not even for a CRITICAL finding. Record it as a finding and fix it first thing in phase (B).
3. **Never silently skip an item.** Every item ends up in the report as Fixed / Already OK / Not applicable (with reason) / Needs human.
4. **Work in phases, in this order**, reading the matching reference file at each phase:
   - (A) Audit everything and write findings before changing code. Then run the companion check (`companions.md`): detect which companion tools the project already has, and ask the user **once** whether to install any missing ones that fit. Install nothing without a yes, and continue the same way either way.
   - (B) Critical security fixes (`security.md`).
   - (C) Auth and UX fixes (`ux.md`), then walk every user flow and sweep for bugs, typos and rough edges (`polish-and-flows.md`), then edge cases (`reliability.md`).
   - (D) Legal pages and consent flows (`legal.md`), then store submission rules if the app ships to the App Store or Google Play (`app-store.md`).
   - (E) Accessibility and design cleanup (`accessibility-and-design.md`).
   - (F) Public pages and SEO (`public-pages-seo.md`), only if the app has public or marketing pages.
   - (G) Test every fix, then walk the core user flows once more to confirm nothing broke.
   - (H) Write the report.
5. **Ask before anything destructive or irreversible:** rewriting git history, dropping or migrating tables with data, rotating live keys, changing the auth provider.
6. **Fix code, propose product decisions.** Fix bugs, security holes, missing states, accessibility issues, typos and design slop directly. But anything that changes how the product or business works is the user's call: moving or removing sign-up, adding guest checkout, changing onboarding, pricing, fees, refund terms, removing features, or changing what data is collected. For those, explain the problem, propose the change, and ask before doing it. Collect these into one list rather than interrupting for each one.
7. **Create a safety checkpoint first.** Before changing any code, check that the work is committed (or ask the user to commit) and work on a new branch such as `t-minus-audit`, so every change can be reviewed and reverted.
8. **Mark legal drafts as drafts.** Every privacy policy, terms, refund, cookie policy, DPA or accessibility statement you write starts with a visible note that it is a draft to be reviewed by a qualified person before publishing.
9. **Do not break existing features.** Run the app and existing tests after each phase.
10. **Use general, trusted sources** for legal and security guidance: official provider docs, OWASP, WCAG, and the actual texts of GDPR, CCPA/CPRA, COPPA, CAN-SPAM, DMCA. Do not invent legal facts. Recommend human legal review before launch.
11. **Verify, do not assume.** Each fix is tested with an automated test or a manual reproduction showing the issue is blocked.
12. **Extra tools:** run the Cloudflare security audit skill (https://github.com/cloudflare/security-audit-skill/tree/main/skills/security-audit) if available, and run `/security-review` before finishing (Claude Code).
13. If the user's brief conflicts with a checklist item, resolve it explicitly and note the resolution (see Known tensions).
14. **Large apps: work phase by phase and save progress.** Write findings and status into `LAUNCH_AUDIT_REPORT.md` as you go, not only at the end, so the audit can continue in a new session if it runs long. If the user asks for one phase only ("run t-minus security only"), do just that phase and its report section.

## Known tensions and how to resolve them

- **"Never log me out" vs "sessions must expire":** short-lived sessions that renew automatically, using rotating, revocable refresh credentials kept in secure httpOnly cookies. Logout and password change end all sessions.
- **"Add Google Analytics" vs "no trackers before consent":** load analytics only after the user accepts cookies.
- **"Use nice fonts" vs GDPR font issue:** self-host fonts instead of loading from Google Fonts.
- **Animation libraries vs "no fade-ins":** motion that gives feedback or shows a state change is good; decorative scroll reveals and hover fades stay banned. Respect `prefers-reduced-motion`.
- **"Require accounts so the owner knows who ordered" vs "delay sign-up":** let users explore without an account and ask for one at the moment it is needed (checkout, saving). Offer guest checkout where the business allows it.
- **"Disable the button until the form is valid" vs "users hunting for why it's disabled":** disable only when the reason is obvious and shown; for long forms keep submit enabled and jump to the first problem on click. Always disable while a request is in flight.
- **"Changing loading text" vs "no fake delays":** status text should reflect real progress steps, never invented ones, and never add waiting time.
- **"Native-app feel via a wrapper" vs App Store rules:** a thin website wrapper can be rejected; add real native value or ship as a web app/PWA.
- **Component libraries vs "no untouched shadcn" and other design bans:** use them, but theme them and strip banned effects (gradient text, glassmorphism, grain) from imported components.

## Human-only tasks (list in the report)

- Two-factor auth on every account: hosting, database, domain registrar, git provider, payment provider.
- Rotate leaked keys in provider dashboards.
- Billing alerts and spend caps in each paid service.
- Confirm automated backups in provider dashboards.
- Register a DMCA copyright agent *(if user uploads)*.
- Legal review of policies by a qualified person.

## Report

Write `LAUNCH_AUDIT_REPORT.md` with:
1. Detected stack and which conditional items applied.
2. Every checklist item: status (Fixed / Already OK / Not applicable + reason / Needs human), what changed, which files.
3. Every attack scenario and edge case: how it was tested, result.
4. Every user flow walked (per role), and every bug, typo and rough edge found, each with a severity (Blocker / Major / Minor / Polish), the screen it is on, and whether it was fixed.
5. Companion tools: Already covered / Suggested and installed / Suggested and declined / Not relevant.
6. Proposed product and business changes waiting for the user's decision, each with the problem it solves.
7. Dependency scan before/after; packages updated and removed.
8. Git history scan results; keys needing rotation.
9. `/security-review` and other audit tool findings and actions.
10. Remaining risks and recommendations.
11. A final **Go / No-Go** verdict: No-Go if any critical security item or any Blocker bug is still open.
12. The human-only task checklist.

**Keep the report safe to share.** Never write secrets into it. If it contains deployment details (project IDs, internal URLs, emails), tell the user to keep it out of git or redact it before sharing.

**Optional before/after screenshots.** If a browser tool is available, save before and after screenshots of visible fixes to a folder outside the repo (for example `../review/`) for the user's records.

If the audit is a follow-up to an earlier pass, verify earlier fixes instead of redoing them, mark them "Already OK", and append to the existing report.
