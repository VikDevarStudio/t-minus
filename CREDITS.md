# Credits for t-minus 3.2.0

Everything t-minus 3.0, 3.1 and 3.2 used, learned from or was tested with. t-minus does not copy code from any of these; where an idea already existed elsewhere, it says so below. Licenses are as published by each project on Dec 10 2026.

## Tools used to build and test this release

| Tool | Used for | License | Link |
|---|---|---|---|
| Node.js 22 (incl. `node:test`, `node:sqlite`, `zlib`) | the helper script, self-tests, `effects` database reads, the pptx zip reader | MIT | https://nodejs.org |
| NVIDIA SkillSpector 2.13.8 | static safety scan of the skill; the release must score 0/100 | Apache-2.0 | https://github.com/NVIDIA/skillspector |
| python-pptx 1.0.2 | generating the sloppy and clean test decks | MIT | https://github.com/scanny/python-pptx |
| LibreOffice 24.2 | rendering decks to PDF for visual checks | MPL-2.0 | https://www.libreoffice.org |
| Poppler `pdftoppm` 24.02 | PDF pages to PNG | GPL-2.0 | https://poppler.freedesktop.org |
| Pillow 13 | slide contact sheets and the terminal screenshots | MIT-CMU (HPND) | https://python-pillow.org |
| DejaVu fonts | font in the screenshots | Bitstream Vera / DejaVu license (free) | https://dejavu-fonts.github.io |
| Anthropic `pptx` skill (validate, thumbnail and soffice helper scripts) | reference for deck rendering and checks during the build; recommended in `slides.md` | Apache-2.0 | https://github.com/anthropics/skills |
| pptxgenjs | named in `slides.md` as a deck builder option | MIT | https://github.com/gitbrent/PptxGenJS |
| skills CLI 1.9.1 (Vercel Labs) | install test into 55 agent folders | MIT | https://github.com/vercel-labs/skills |
| Express | the Brewly and Marketplace test apps | MIT | https://expressjs.com |
| Playwright | named in `slides.md` and `click-to-effect.md`; not usable in this build environment (no browser download) | Apache-2.0 | https://playwright.dev |

## Agent Skills documentation (portability)

- OpenAI Codex, build skills: https://learn.chatgpt.com/docs/build-skills
- Gemini CLI, Agent Skills: https://geminicli.com/docs/cli/skills
- GitHub Copilot, about Agent Skills: https://docs.github.com/en/copilot/concepts/agents/about-agent-skills
- Cursor skill folders: a prepublish.ai guide dated Sep 19 2026 (Cursor's own docs page redirected elsewhere when checked, so this path is the least certain)
- Claude Code documentation on skills and plugins (Anthropic)
- Microsoft PowerPoint Morph transition markup (`p159:morph`, PowerPoint 2015 namespace), used by `slides-scan` and the clean deck

## Research that shaped the 3.0 ideas

The 3.0 headline ("every green is tested, current and complete") came from a survey of 25 audit tools and published research about where they fail. The sources:

- Semgrep, Claude Code and Codex on 11 web apps: https://semgrep.dev/blog/2025/finding-vulnerabilities-in-modern-web-apps-using-claude-code-and-openai-codex
- Semgrep, can LLMs detect IDORs: https://semgrep.dev/blog/2025/can-llms-detect-idors-understanding-the-boundaries-of-ai-reasoning
- Checkmarx, tricking an AI security reviewer: https://checkmarx.com/zero-post/bypassing-claude-code-how-easy-is-it-to-trick-an-ai-security-reviewer/
- Anthropic claude-code-security-review issues: https://github.com/anthropics/claude-code-security-review/issues
- Lovable row-level security breach (CVE-2025-48757): https://www.superblocks.com/blog/lovable-vulnerabilities
- Cloudflare security-audit skill: https://github.com/cloudflare/security-audit-skill (it already has a coverage ledger, disprovers and repeat runs; t-minus's new part is that a coverage gap blocks a Go)
- claude-cybersecurity skill by AgriciDaniel: https://github.com/AgriciDaniel/claude-cybersecurity (it already treats scanned content as untrusted; t-minus's new part is a public booby-trapped test suite)
- Trail of Bits skills: https://github.com/trailofbits/skills
- vibe-security by raroque: https://claudemarketplaces.com/skills/raroque/vibe-security-skill/vibe-security
- slopsec: https://www.claudepluginhub.com/skills/lachydotmcg-slopsec/slopsec
- soderlind pre-launch-security-audit: https://skills.sh/soderlind/skills/pre-launch-security-audit
- Shannon (Keygraph) limitations: https://www.mintlify.com/KeygraphHQ/shannon/advanced/limitations
- Strix FAQ: https://www.mintlify.com/usestrix/strix/resources/faq
- ARTEX review by Akita: https://akitaonrails.com/en/2026/12/03/checking-your-web-apps-security-with-artex/
- Open-source AI pentest field guide: https://dev.to/darkmoonx/open-source-autonomous-ai-pentesting-tools-in-2026-an-honest-field-guide-3ad0
- Beagle Security, agentic pentest tools: https://beaglesecurity.com/blog/article/agentic-pentesting-tools.html
- OpenAI Codex Security: https://openai.com/index/codex-security-now-in-research-preview
- GitHub Copilot Autofix: https://docs.github.com/en/code-security/concepts/code-scanning/copilot-autofix-for-code-scanning
- Gemini CLI security extension: https://codenote.net/en/posts/gemini-cli-security-extension/
- "Please perform a comprehensive security audit" test: https://dev.to/fedex/please-perform-a-comprehensive-security-audit-and-why-it-doesnt-work-28bh
- Vibe-coding scanner roundup: https://dev.to/solobillions/i-tested-every-vibe-coding-security-scanner-2026-heres-what-actually-works-p9k
- Bolt security audit on publish: https://bolt.new/blog/security-audit-on-publish
- Replit security scanner: https://docs.replit.com/core-concepts/security/security-scanner
- Privado privacy code scanning: https://www.privado.ai/products/privacy-code-scanning
- ClaimGate: https://mcpservers.org/servers/caseone115-github-io-claimgate
- Privacy policy generators study (USENIX Security 2024): https://www.usenix.org/system/files/sec24summer-prepub-372-pan.pdf
- What accessibility scanners can't catch: https://dev.to/tirelesslabs/what-automated-accessibility-scanners-cannot-catch-5c1h
- SupaForge: https://github.com/akalforge/supaforge
- Theater-detection skill: https://claudeskills.info/skills/aiskillstore/marketplace/when-detecting-fake-code-use-theater-detection/
- Claude session auditor: https://mcpmarket.com/tools/skills/claude-session-auditor
- Wiz on rules files: https://www.wiz.io/de-de/blog/safer-vibe-coding-rules-files
- Pillar Security, rules file backdoor: https://pillar.security/blog/new-vulnerability-in-github-copilot-and-cursor-how-hackers-can-weaponize-code-agents
- Snyk ToxicSkills: https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/
- Stripe and Chargebee test clocks (billing-only time travel, which the time machine extends to the whole app)

## Test apps and benchmarks added in the final build

| Source | Used for | License | Link |
|---|---|---|---|
| OWASP Juice Shop v20.5.0 (OWASP Foundation and contributors) | outside benchmark of t-minus 2.1.0 (85 of 87); its two passkey misses led to the new passkey checklist item | MIT | https://github.com/juice-shop/juice-shop |
| Django 6.1.4 | live server test of the Python time machine (`py-clock`) | BSD-3-Clause | Django project |
| Django 5.1 and Django REST framework | the RuangKos practice app (Indonesian inject-scan check) | BSD-3-Clause | Django and Encode projects |
| W3C Web Authentication (WebAuthn) Level 2 | what the passkey checklist item checks (signature, challenge, origin, counter, credential bound to the user) | W3C document license | W3C Recommendation (link not checked from this environment) |

Prices read on Dec 10 2026 by the feature tests, used for the unit-economics reference: OpenAI model pricing (https://developers.openai.com/api/docs/models/gpt-4o-mini), Stripe pricing (https://stripe.com/pricing), Midtrans pricing (https://midtrans.com/pricing) and the Bank Indonesia JISDOR rate (https://www.bi.go.id/en/statistik/informasi-kurs/jisdor/default.aspx).

## Standards and guidance

- OWASP Top 10, ASVS and the cheat sheets: https://owasp.org
- WCAG 2.2 (W3C): https://www.w3.org/TR/WCAG22/
- Laws of UX by Jon Yablonski: https://lawsofux.com
- Ponytail by DietrichGebert (MIT), for the "work lean" rules: https://github.com/DietrichGebert/ponytail

## Sources for the extra checks

Read while building the 25 extra checks in `scripts/extras/` (Dec 2026). Each check's page in `references/extras/` names the sources it uses.

- Node.js release schedule (end-of-life dates for `expiry`): https://nodejs.org/en/about/previous-releases
- Python versions and end-of-life dates (`expiry`): https://devguide.python.org/versions/
- Django supported versions (`expiry`): https://www.djangoproject.com/download/
- Midtrans notification and transaction status docs (`id-pack`): docs.midtrans.com
- Xendit callback docs (`id-pack`): docs.xendit.co
- DOKU notification signature docs (`id-pack`): developers.doku.com
- WhatsApp Cloud API webhooks and message templates (`id-pack`): developers.facebook.com/docs/whatsapp
- UU PDP (Law 27 of 2022) and UU 8/1999 (`id-pack`, `standards`): peraturan.bpk.go.id
- OWASP Top 10:2025 (`standards`): https://top10.owasp.org/2025/
- OWASP ASVS 5.0 chapter list (`standards`): https://cheatsheetseries.owasp.org/IndexASVS.html
- WCAG 2.2 (`standards`): https://www.w3.org/TR/WCAG22/
- GDPR, Regulation (EU) 2016/679 (`standards`): https://eur-lex.europa.eu/eli/reg/2016/679/oj
- Mermaid flowchart syntax (`dataflow` output): https://mermaid.js.org
- NVIDIA SkillSpector 2.13.8, used to scan the checks (0/100, SAFE): https://github.com/NVIDIA/SkillSpector

## Added in 3.2.0

Named in the new checks and pages (each page says to check the current text before relying on it):

- WCAG 2.2 success criterion 3.2.6 Consistent Help (`consistent-help`): https://www.w3.org/TR/WCAG22/
- GitHub Actions workflow syntax and contexts (`ci-inject`, `action.yml`): https://docs.github.com/actions
- Claude Code GitHub Action and hooks documentation (`action.yml`, `docs/weekly-watch.md`, `seatbelt`): https://code.claude.com/docs/en/github-actions
- npm audit, pip-audit and OSV JSON formats (`cve-reach` reads files the user produced; it never goes online): https://docs.npmjs.com/cli/commands/npm-audit, https://github.com/pypa/pip-audit, https://osv.dev
- Node.js `node:sqlite` read-only mode (`data-health`): https://nodejs.org/api/sqlite.html
- shields.io static badges (`passport`): https://shields.io
- Certificate transparency search and the Internet Archive CDX API, as manual steps for the owner's own domains (`hidden-surface.md`): https://crt.sh, https://web.archive.org
- Mermaid (`owner-manual.md` diagrams): https://mermaid.js.org
- Laws and store rules named generally, with "check the current text": GDPR (incl. Article 22, automated decisions), COPPA, the European Accessibility Act, Indonesia's electronic system operator registration (GR 71/2019, MR5/2020), Apple's App Review Guidelines (2.3 metadata, 4.2, 4.3) and the Google Play Developer Policy Center.
- Findings from the 3.0 site and install tests folded into the checklists: WebKit behaviour of a meta CSP with `upgrade-insecure-requests` and of `vw`-sized headings at 200% zoom; Codex, Gemini and Copilot CLI sign-in behaviour.
- Express 4.17.1, openai 4.x and stripe 14.x (from npm, as the Marketplace practice app's own package.json lists): installed only on the cloud test computer for the blind runs that proved the three miss fixes.

## Added in 3.1.0

- Express 4.17.1 (MIT, https://expressjs.com): installed from npm only to run the Brewly Marketplace practice app on this computer for the unit-economics re-test.
- Node.js test runner (`node --test`): the colour behaviour behind the clock-test fix was reproduced by running the tests under a terminal, not taken from documentation.
- Prices read on Dec 11 2026 by the unit-economics re-test: OpenAI gpt-4o-mini model page (https://developers.openai.com/api/docs/models/gpt-4o-mini), the OpenAI deprecations page (https://developers.openai.com/api/docs/deprecations), Stripe pricing for Singapore as the nearest region (https://stripe.com/en-sg/pricing), Stripe's Indonesia support page, the Directorate General of Taxes press release on PPN 2025 (pajak.go.id) and dated mid-market exchange rates (pluang.com).

## People

- **VikDevarStudio**: t-minus author; the slides mode brief (staged design.md, anti-slop rules, Morph `!!` pairs, ask the user first), the Brewly and Brewly Marketplace test apps and their answer keys, and the release direction.
- Built with Claude (Anthropic) in Claude Code sessions.
- Everyone whose posts, issues and open-source work are listed above.
