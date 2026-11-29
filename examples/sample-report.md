# Sample report: t-minus v1.2.0 on NOTA

This is a real `LAUNCH_AUDIT_REPORT.md` from running t-minus on **NOTA**, a restaurant-ordering app (customer and owner apps). It has been shortened, and deployment details (project IDs, URLs, emails) were removed before publishing.

The app had already been audited once with an earlier version, so this was a **follow-up pass**: earlier fixes were verified, not redone, and the sections new in v1.2.0 were audited in full.

---

## Detected stack

| Area | Tool |
|---|---|
| Web | Next.js 16 (App Router), Tailwind 4, two deployments (customer and owner) |
| Mobile | Expo (React Native), Android APKs with over-the-air updates |
| Database, auth, storage | Supabase (Postgres with RLS, Auth, Storage, Realtime) |
| Payments | Midtrans, sandbox only |
| Email | Brevo SMTP through Supabase Auth (one-time codes) |
| Sign-in | Email and password, email code, Google |
| AI, analytics, SMS | None (those items are Not applicable) |

Work happened on a separate `t-minus-audit` branch, cut from a clean `main`.

---

## Step-up auth, OTP hygiene and verification email

| Item | Severity | Status |
|---|---|---|
| Delete account without re-auth | CRITICAL | **Fixed.** The server now requires a sign-in from the last 15 minutes, read from the verified token's sign-in time (which token refresh does not renew). Otherwise web and app show a "sign in again" button. Unit-tested. |
| Password change without re-auth | CRITICAL | **Needs human, done.** The auth provider's client SDK can change the password directly, so app code cannot block it. Fixed by turning on the provider's "Secure password change" setting. |
| Email change without re-auth | CRITICAL | **Needs human, done.** "Secure email change" kept on. |
| Re-auth window 2 hours or less | MEDIUM | **Fixed.** 15 minutes, per session. |
| OTP expires in 5 to 15 minutes | MEDIUM | **Needs human, done.** Provider default was 1 hour; set to 15 minutes. |
| Single-use codes, old code invalidated, secure random, hashed, server-side, rate-limited | HIGH | Already OK (handled by the auth provider). |
| `autocomplete="one-time-code"` and numeric input | LOW | Already OK. |
| Branded HTML verification email | MEDIUM | **Fixed.** Logo, large monospace code in a bordered box, expiry note, anti-phishing line, sign-off, light and dark mode, table layout with inline CSS. |
| Plain-text fallback | MEDIUM | Not applicable: the provider's custom templates are HTML-only. |
| SPF, DKIM, DMARC | MEDIUM | Needs human (deferred: needs an owned sending domain). |

Attack scenarios 32 (change email or delete account from a stolen session) and 33 (reuse an old code): blocked.

---

## UX, onboarding and choices

| Item | Status |
|---|---|
| Sign-up as late as possible | Already OK. Guests can browse; an account is needed only to order or reserve. |
| One primary action per screen | Already OK. |
| Progressive disclosure | Already OK. Owner setup is split into steps. |
| Familiar placement | Already OK. Bottom tabs on mobile, sticky cart bar. |
| Onboarding outcomes, activation checklist | Proposed (see product decisions). |
| Convenience features | Search, copy order code and data export already present. Nothing added, to respect Hick's Law. |

---

## Polish, bugs, typos and user flows

Roles: guest, customer, owner. Guest and auth screens were walked in a real browser at 390 px width. Logged-in flows were traced in code, because there was no safe test account (the local setup pointed at the live database).

| # | Severity | Screen | Finding | Status |
|---|---|---|---|---|
| P1 | Major | All forms | Submit stays disabled until the form is complete, but required fields were not marked, so users had to guess why. | **Fixed.** Required labels marked, with a screen-reader label. |
| P2 | Polish | Owner setup | Subtitle under the heading | Already OK: it carries the instruction, so it is not clutter. |
| P3 | Minor | App alerts | Alert titles say only "Failed"; the body explains what and what next, but not why. | Listed |
| P4 | Minor | Owner forms | "Failed to save. Try again." gives no reason. | Listed |

Build: typecheck, lint, unit tests 15/15, new Playwright end-to-end tests 2/2. No leftover `console.log`, TODOs or placeholder text; no horizontal overflow on public pages.

---

## Accessibility (WCAG 2.2 AA)

| Item | Status |
|---|---|
| Accessibility statement | **Fixed (draft).** New page, marked as a draft for review. |
| Required fields marked in text, not only color | Fixed (P1). |
| Target size, visible focus, accessible authentication, redundant entry | Already OK. |
| Screen reader test (TalkBack, NVDA) | Needs human. |

## Design

Semantic color tokens already in place, with text labels on every status. Minor: no separate "info" color (the brand color is reused). No clutter found.

## App Store / Google Play

Not applicable for submission (APKs are sideloaded). Notes were written down for a future Play Store release.

---

## Companion tools

| Tool | Result |
|---|---|
| Database connector, browser tool | Already covered (connected in the session) |
| Design system, PRD | Already covered (project docs) |
| Playwright Test | Suggested and installed |
| Cloudflare security-audit skill | Suggested and installed |
| Superpowers | Suggested; the user installs it |

## Product decisions for the user (not changed)

1. Guest checkout at the table.
2. An owner "getting started" checklist.
3. Notification preferences per type.
4. Re-auth before changing payout details, before handling real money.

---

## Second opinion: Cloudflare security-audit skill

Ran afterwards on the same branch. **No confirmed findings**, and two leads, both fixed:

| Lead | Fix |
|---|---|
| The sign-up name appeared in the code emails. Anyone could sign up with someone else's email and a "name" like "your account is locked, call this number", and the real email would deliver that text next to a real code. | Templates now use a generic greeting with no user-entered text. **This item came from t-minus's own email checklist, which was corrected in v1.2.2.** |
| An unused email-link route could allow login CSRF. | Route removed; only the Google sign-in callback remains. |

---

## Go / No-Go

**GO** for a demo launch (payments stay in sandbox). No CRITICAL item or Blocker is open.

Still on the human-only list: screen reader pass, Lighthouse on logged-in screens, SPF/DKIM/DMARC, 2FA on every account, rotating keys that were pasted into chats, billing alerts, and a legal review before any real launch.
