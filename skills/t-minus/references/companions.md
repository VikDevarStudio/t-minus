# Companion tools checklist

t-minus is a last-minute check. It works fully on its own. Companion tools are other people's skills, plugins and MCP servers that cover a gap more deeply. t-minus does not bundle or copy any of them. It only checks whether the project already has what each one provides, suggests the ones that would help, credits the authors, and installs nothing without the user's explicit yes.

## Rules

1. **Check first, suggest second.** For each companion, run its detection check. If the project already has it (or an equivalent), mark it "Already covered" and do not suggest it.
2. **Suggest only what fits.** Skip companions for tools the project does not use (no Stripe MCP for an app without Stripe).
3. **Ask once, together.** After the phase (A) audit, show the user one list of the companions that are missing and relevant. Use AskUserQuestion with multi-select where available, otherwise ask in plain text. For each one, show: name, author and repo link, one line on why it helps this project, and whether it helps **now** (during this audit) or **next build** (for future development). Always include a "None, continue with t-minus only" option.
4. **Never install without a yes.** Install only the ones the user picked, using the command from the tool's own README (listed below). If a command fails or looks outdated, open the repo's README and follow it instead of guessing.
5. **Keep secrets out of git.** Some tools need an API key or login (21st.dev, Supabase, Stripe). Never write keys into committed files such as `.mcp.json`. Use environment variables, user-scope config, or the tool's OAuth flow.
6. **Prefer safe modes.** Point database and payment MCP servers at a development project, read-only mode, or test-mode keys. Never let an MCP server write to production data during an audit.
7. **Record it.** In the report, list each companion as Already covered / Suggested and installed / Suggested and declined / Not relevant.
8. **Do not depend on them.** If the user declines everything, run every t-minus check anyway with built-in methods.

## Companions

### Helps now (during this audit)

| Tool | By | What it adds to t-minus | Already covered if | Install |
|---|---|---|---|---|
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) | Microsoft | Lets Claude open a real browser, click through every user flow, and catch broken flows, console errors and layout bugs. Strongly recommended for the polish-and-flows phase. | `.mcp.json` or Claude config has a `playwright` server | `claude mcp add playwright npx @playwright/mcp@latest` |
| [Playwright Test](https://github.com/microsoft/playwright) | Microsoft | Turns the flows t-minus walks into repeatable end-to-end tests across Chromium, Firefox and WebKit. | `@playwright/test` in `package.json` or a `playwright.config.*` file | `npm init playwright@latest` |
| [Cloudflare security-audit skill](https://github.com/cloudflare/security-audit-skill/tree/main/skills/security-audit) | Cloudflare | A second, independent security review. | The skill is installed in `.claude/skills` or `~/.claude/skills` | Follow the repo README |
| [Supabase MCP](https://github.com/supabase-community/supabase-mcp) *(if Supabase)* | Supabase | Lets Claude inspect tables, RLS policies and run the Supabase security advisor directly. | `.mcp.json` or Claude config has a `supabase` server | `claude mcp add --scope project --transport http supabase "https://mcp.supabase.com/mcp"`, then `/mcp` to log in. Scope it to one dev project in read-only mode (see Supabase MCP docs). |
| [Stripe MCP](https://docs.stripe.com/mcp) *(if Stripe)* | Stripe | Lets Claude check products, prices and webhook setup against what the code expects. | Claude config has a `stripe` server | `claude mcp add --transport http stripe https://mcp.stripe.com`. Use test mode. |
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | nextlevelbuilder | Design-system and UX rules for reviewing layout, spacing, color and hierarchy. Useful when the app has no clear design system. | `.claude/skills/ui-ux-pro-max/` exists, or the plugin is installed | `/plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill` then `/plugin install ui-ux-pro-max@ui-ux-pro-max-skill` |

### Helps next build (suggest for future work, not required now)

| Tool | By | What it adds | Already covered if | Install |
|---|---|---|---|---|
| [PRD skill](https://github.com/github/awesome-copilot) (`prd`) | GitHub (awesome-copilot) | Interviews you and writes a product requirements document, so the next feature starts from clear scope instead of guesses. Any PRD skill works; this is one well-known option. | A PRD or spec exists (`PRD.md`, `docs/prd*`, `tasks/prd-*`, `SPEC.md`) | `npx skills add github/awesome-copilot --skill prd --agent claude-code` |
| [Superpowers](https://github.com/obra/superpowers) | Jesse Vincent (obra) | Plans work, splits it into tasks and uses test-driven development, so fewer bugs reach the next t-minus run. | The plugin is installed, or the project already has a solid test suite and planning docs | `/plugin install superpowers@claude-plugins-official` (or `/plugin marketplace add obra/superpowers-marketplace` then `/plugin install superpowers@superpowers-marketplace`) |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | shadcn | Accessible components you own and can edit. Suggest when the app has hand-rolled, inaccessible inputs, dialogs or menus. The MCP server lets Claude browse and add components. | `components.json` exists | Components: `npx shadcn@latest init`. MCP: `npx shadcn@latest mcp init --client claude` |
| [21st.dev](https://github.com/21st-dev/magic-mcp) | 21st.dev | Searches a large catalog of React components and design references for Claude to build from. Needs a 21st.dev API key. | Claude config has a `21st` or `@21st-dev/magic` server | `npx @21st-dev/cli@latest init --client claude` (get a key at 21st.dev/mcp) |
| [Motion](https://github.com/motiondivision/motion) | Motion (motiondivision) | Springs, gestures and transitions for state changes, so the UI responds instead of jumping. | `motion` or `framer-motion` in `package.json` | `npm install motion`. Optional agent kit: `npx motion-ai` |
| [Magic UI](https://github.com/magicuidesign/magicui) | Magic UI | Ready-made animated components and effects, mainly for marketing pages. | Imports from `magicui` or a `components/magicui` folder | MCP: `npx @magicuidesign/cli@latest install claude` |

## Conflicts with t-minus design rules

Some companion tools can bring in patterns that `accessibility-and-design.md` bans. When a companion is used, or already in the project, check its output against that list:

- **shadcn/ui:** use it, but theme it. Untouched default shadcn is on the banned list.
- **Motion and Magic UI:** motion should communicate something, like feedback on an action, a state change, or where an element came from or went. Decorative scroll fade-ins and buttons that fade on hover stay banned. Always respect `prefers-reduced-motion`.
- **21st.dev and Magic UI components:** many include gradient text, glassmorphism, glows or grain. Remove those before shipping.

## Credits

All companion tools belong to their authors and are under their own licenses. See each repo. t-minus only links to them.
