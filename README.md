# t-minus

**The countdown before you ship.** A Claude skill that audits your app before launch and fixes what it finds.

Getting hacked is only one way a launch goes wrong. You can also get fined for a missing privacy policy, charge someone twice when they double-tap "Pay", or lose users because sign-in takes three tabs. t-minus checks all of it in one pass:

- **Will it get hacked?** 33 concrete attack scenarios, from changing an ID in the URL to faking a payment
- **Will it get you in legal trouble?** Privacy policy, cookie consent, age gate, auto-renewal rules, unsubscribe links
- **Will it break in real life?** Double taps, iPhone photos, time zones, lost signal after paying, 10,000 users at once
- **Is anything broken or sloppy?** Walks every user flow for every role, and sweeps for console errors, dead buttons, placeholder text and typos
- **Does it feel good to use?** Loading, success, error and empty states on every screen; the right loader for the wait (skeleton, progress bar, inline spinner or optimistic UI); error messages that say what happened, why and what to do; smart form behavior; smooth transitions; tap targets
- **Is it easy to start and to decide?** Sign-up as late as possible, onboarding that sells the outcome, one obvious primary action per screen, advanced options hidden until needed (Hick's, Jakob's, Fitts's and Tesler's laws)
- **Will the App Store accept it?** *(mobile apps)* Demo login for reviewers, in-app account deletion, permission explanations, no placeholder content, IPv6 support, report and block for user content
- **Can everyone use it?** Full WCAG 2.2 AA pass: screen readers, keyboard, contrast, labels, zoom, reduced motion (inaccessible apps can get you sued too)
- **Does it look AI-generated?** Removes the usual tells (gradient hero text, glassmorphism, untouched shadcn, a subtitle under every heading), checks for consistent semantic colors, and cuts clutter that is not useful

Then it tests every fix and writes a report with a final **Go / No-Go** verdict.

> **Why "T-minus"?** In rocket launches, "T" is the moment of liftoff, and "T-minus 10" means ten seconds before launch. During the countdown, every system is checked one by one, and if anything is not safe, the launch is held. This skill does the same for your app.

## Install

**Claude Code (plugin)**
```
/plugin marketplace add VikDevarStudio/t-minus
/plugin install t-minus@t-minus
```
In the Claude desktop app, open the plugin browser in a local Code session and add the marketplace `VikDevarStudio/t-minus`.

**Any agent with the skills CLI** (Claude Code, Cursor, Codex and others)
```bash
npx skills add VikDevarStudio/t-minus --skill t-minus
```

**Manual**
```bash
git clone https://github.com/VikDevarStudio/t-minus
cp -r t-minus/skills/t-minus ~/.claude/skills/
```

## Usage

Commit your work first, then open your project and say:

```
Run t-minus on this app before I launch.
```

For a big app, run it one phase at a time for better results:

```
Run t-minus security only.
Now run t-minus UX and user flows.
```

Claude will:

1. Detect your stack (Next.js, Supabase, Stripe, Firebase, Express, whatever you use) and skip what does not apply
2. Audit everything and list findings before touching code
3. Check which companion tools you already have and ask whether you want any missing ones (optional)
4. Fix security first, then UX, every user flow, bugs and typos, edge cases, legal, accessibility, design and SEO
5. Work on a separate branch, ask before anything destructive (rewriting git history, migrating data, rotating keys), and propose product decisions (like moving sign-up or adding guest checkout) instead of making them for you
6. Test every fix and walk the core flows again
7. Write `LAUNCH_AUDIT_REPORT.md` with a status for every item, every bug found ranked by severity, a Go / No-Go verdict, and a short list of things only you can do (2FA on your accounts, billing alerts, legal review)

## What it checks

| Area | Checklist |
|---|---|
| Security | [security.md](skills/t-minus/references/security.md) |
| UX, onboarding and choices | [ux.md](skills/t-minus/references/ux.md) |
| Polish, bugs, typos and user flows | [polish-and-flows.md](skills/t-minus/references/polish-and-flows.md) |
| Reliability and edge cases | [reliability.md](skills/t-minus/references/reliability.md) |
| Legal and compliance | [legal.md](skills/t-minus/references/legal.md) |
| App Store / Google Play submission | [app-store.md](skills/t-minus/references/app-store.md) |
| Accessibility, semantic colors, clutter and design | [accessibility-and-design.md](skills/t-minus/references/accessibility-and-design.md) |
| Public pages and SEO | [public-pages-seo.md](skills/t-minus/references/public-pages-seo.md) |

Items that only apply to some apps (payments, uploads, AI features, subscriptions, marketing pages) are marked conditional.

## Companion tools (optional)

t-minus works on its own. During the audit it also checks whether your project already has what some great open-source tools provide. If something useful is missing, it suggests the tool, credits its authors, and **asks you before installing anything**. Say no and t-minus carries on with its built-in checks.

| Tool | By | Helps with |
|---|---|---|
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) and [Playwright](https://github.com/microsoft/playwright) | Microsoft | Clicking through every user flow in a real browser |
| [Cloudflare security-audit skill](https://github.com/cloudflare/security-audit-skill) | Cloudflare | A second security review |
| [Supabase MCP](https://github.com/supabase-community/supabase-mcp) | Supabase | Checking tables, RLS and the security advisor directly |
| [Stripe MCP](https://docs.stripe.com/mcp) | Stripe | Checking prices and webhooks against your code |
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | nextlevelbuilder | Design-system and UX review |
| [PRD skill](https://github.com/github/awesome-copilot) | GitHub | Writing requirements for your next feature |
| [Superpowers](https://github.com/obra/superpowers) | Jesse Vincent (obra) | Planning and test-driven development for your next build |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | shadcn | Accessible components you own |
| [21st.dev](https://github.com/21st-dev/magic-mcp) | 21st.dev | Component and design references |
| [Motion](https://github.com/motiondivision/motion) | Motion | Purposeful animation and gestures |
| [Magic UI](https://github.com/magicuidesign/magicui) | Magic UI | Animated components for marketing pages |

Full details, detection rules and install commands: [companions.md](skills/t-minus/references/companions.md). All of these belong to their authors and are under their own licenses. t-minus does not include their code.

## What it runs and sends

t-minus is instructions only: Markdown files with no scripts, hooks, MCP servers or bundled code. It does not send data anywhere by itself.

When you run it, it asks Claude to work inside your project with the tools your session already has:

- Read your code and run your project's own build, typecheck, lint and tests
- Run standard audit commands such as `npm audit` and a git history scan for leaked keys (for example gitleaks, if installed)
- Look up official documentation on the web (OWASP, WCAG, provider docs, app store guidelines)
- Create a branch, edit files to fix issues, and write `LAUNCH_AUDIT_REPORT.md`
- Suggest optional companion tools and install them **only if you say yes**

It asks before anything destructive, such as rewriting git history, migrating data or rotating keys.

## What it can't do

- **Guarantee zero bugs.** It is a very thorough checklist run by Claude, not a proof. Results depend on the size of the app and the session; big apps work best phase by phase.
- **Replace a lawyer.** Legal pages it writes are marked as drafts for a qualified person to review.
- **Do things only you can do:** turn on 2FA, set billing alerts, register a DMCA agent, submit to app stores, or test on your own phone. These go into a checklist in the report.

## Contributing

Found a launch problem t-minus missed? [Open an issue](https://github.com/VikDevarStudio/t-minus/issues) with what happened and how to check for it.

## Disclaimer

t-minus is a checklist and helper, not a guarantee. It does not replace a professional security audit or legal advice. Have a qualified person review your legal pages before launch.

## License

[MIT](LICENSE)
