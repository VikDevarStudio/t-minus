# Companion tools checklist

t-minus is a last-minute check. It works fully on its own. Companion tools are other people's skills, plugins and libraries that cover a gap more deeply. t-minus does not bundle or copy any of them. It only checks whether the project already has what each one provides, suggests the ones that would help, credits the authors, and installs nothing without the user's explicit yes.

## Rules

1. **Check first, suggest second.** For each companion, run its detection check. If the project already has it (or an equivalent), mark it "Already covered" and do not suggest it.
2. **Suggest only what fits.** Skip companions for tools the project does not use (nothing about Stripe for an app without Stripe).
3. **Ask once, together.** After the phase (A) audit, show the user one list of the companions that are missing and relevant. Use AskUserQuestion with multi-select where available, otherwise ask in plain text. For each one, show: name, author and repo link, one line on why it helps this project, and whether it helps **now** (during this audit) or **next build** (for future development). Always include a "None, continue with t-minus only" option.
4. **Never install without a yes.** Install only the ones the user picked, using the instructions in the tool's own README. **Keep companions out of the app's own repository when you can:** prefer a user-level install (for example `~/.claude/skills/` or the plugin system) over copying files into the project. If a tool can only install into the project, say how many files it will add before installing, add them in their own commit, and mention that the user can move them out or add the folder to `.gitignore`. Dev-dependencies the app's tests use (like Playwright) are fine in the project. If a command fails or looks outdated, open the repo's README and follow it instead of guessing.
5. **Do not add MCP servers or connectors.** t-minus never adds, configures or tells the user to add an MCP server, and never writes or edits MCP configuration files such as `.mcp.json`. If a browser tool or a service connector (for example a database or payment connector) is **already connected** in the session, use it during the audit, preferring read-only access and development or test data. If it is not connected, run the check with built-in methods instead.
6. **Keep secrets out of git.** If a tool needs an API key, never write it into committed files.
7. **Record it.** In the report, list each companion as Already covered / Suggested and installed / Suggested and declined / Not relevant.
8. **Do not depend on them.** If the user declines everything, run every t-minus check anyway with built-in methods.

## Companions

### Helps now (during this audit)

| Tool | By | What it adds to t-minus | Already covered if | Install |
|---|---|---|---|---|
| [Playwright Test](https://github.com/microsoft/playwright) | Microsoft | Turns the user flows t-minus walks into repeatable end-to-end tests across Chromium, Firefox and WebKit. | `@playwright/test` in `package.json` or a `playwright.config.*` file | `npm init playwright@latest` |
| [Cloudflare security-audit skill](https://github.com/cloudflare/security-audit-skill/tree/main/skills/security-audit) | Cloudflare | A second, independent security review. | The skill is installed | Follow the repo README |
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | nextlevelbuilder | Design-system and UX rules for reviewing layout, spacing, color and hierarchy. Useful when the app has no clear design system. | The skill or plugin is installed | Follow the repo README |

### Helps next build (suggest for future work, not required now)

| Tool | By | What it adds | Already covered if | Install |
|---|---|---|---|---|
| [PRD skill](https://github.com/github/awesome-copilot/tree/main/skills/prd) (`prd`, in the `skills/prd` folder of github/awesome-copilot) | GitHub (awesome-copilot) | Interviews you and writes a product requirements document, so the next feature starts from clear scope instead of guesses. Any PRD skill works; this is one well-known option. | A PRD or spec exists (`PRD.md`, `docs/prd*`, `tasks/prd-*`, `SPEC.md`) | It is a single `SKILL.md` in `skills/prd`. The user can add it with the skills CLI (`skills add github/awesome-copilot --skill prd`), or you can copy that one file into `.claude/skills/prd/` after showing it to them. If a repo listing looks cut off, open the `skills/prd` folder directly instead of concluding it doesn't exist. |
| [Superpowers](https://github.com/obra/superpowers) | Jesse Vincent (obra) | Plans work, splits it into tasks and uses test-driven development, so fewer bugs reach the next t-minus run. | The plugin is installed, or the project already has a solid test suite and planning docs | Follow the repo README |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | shadcn | Accessible components you own and can edit. Suggest when the app has hand-rolled, inaccessible inputs, dialogs or menus. | `components.json` exists | Follow the repo README |
| [Motion](https://github.com/motiondivision/motion) | Motion (motiondivision) | Springs, gestures and transitions for state changes, so the UI responds instead of jumping. | `motion` or `framer-motion` in `package.json` | `npm install motion` |
| [Magic UI](https://github.com/magicuidesign/magicui) | Magic UI | Ready-made animated components and effects, mainly for marketing pages. | Imports from `magicui` or a `components/magicui` folder | Follow the repo README |
| [21st.dev](https://21st.dev) | 21st.dev | A large catalog of React components and design references to browse for ideas. | Not detectable; suggest only when the UI needs a design refresh | Browse the site |

## Conflicts with t-minus design rules

Some companion tools can bring in patterns that `accessibility-and-design.md` bans. When a companion is used, or already in the project, check its output against that list:

- **shadcn/ui:** use it, but theme it. Untouched default shadcn is on the banned list.
- **Motion and Magic UI:** motion should communicate something, like feedback on an action, a state change, or where an element came from or went. Decorative scroll fade-ins and buttons that fade on hover stay banned. Always respect `prefers-reduced-motion`.
- **21st.dev and Magic UI components:** many include gradient text, glassmorphism, glows or grain. Remove those before shipping.

## Credits

All companion tools belong to their authors and are under their own licenses. See each repo. t-minus only links to them.
