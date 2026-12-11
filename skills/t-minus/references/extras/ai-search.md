# AI Search Readiness: Can Assistants Find and Read the Site?
**Phase:** F Public pages and SEO (with `public-pages-seo.md`)
**Applies when:** the app has public pages that should be found (a landing page, a shop, listings, docs)
**Helper:** `node <skill-dir>/scripts/tminus.mjs ai-search <project-dir>` (add `--want allow` or `--want block` once the owner has chosen)

Why it matters: more people now ask an AI assistant instead of searching. Whether the site shows up depends on what its robots.txt allows AI crawlers to read, whether the page has real text before JavaScript runs, and whether facts like prices and hours are marked up. Some owners want to be found; others want their content kept out of AI training. Either way it should be a choice, not an accident.

## What the helper checks
- robots.txt rules for AI crawlers (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, Claude-SearchBot, Google-Extended, PerplexityBot, CCBot, Applebot-Extended, Bytespider, Meta-ExternalAgent, Amazonbot and others): blocked, partly blocked or allowed, and whether by name or only through `User-agent: *`.
- llms.txt present (optional; adoption is uneven) and a sitemap.
- Public HTML pages whose main content is an empty root div (only rendered by JavaScript), pages with no title or a starter title, no meta description, and JSON-LD structured data.

## Manual steps
1. Ask the owner one question: should AI assistants and AI search be able to read the public pages, and is AI training on them acceptable? Some crawlers are for training and others fetch pages to answer a user; the owner may want different answers for each. Check each crawler operator's current documentation for its user-agent name and purpose before writing rules.
2. Re-run with `--want allow` or `--want block`; mismatches become findings. robots.txt is a request, not a lock: anything private needs auth.
3. If the content is JavaScript-only, plan server rendering or prerendering for the public pages.
4. Add JSON-LD for the facts people ask about (organization, product and price, opening hours, FAQ).
5. Manual check (not tested by the helper): ask a few assistants the questions a customer would ask ("where can I order X near Y", "how much is Z at <brand>") and note whether the site is found and quoted correctly. Repeat after launch; results change over time.

## Proving a fix
Re-run the helper (rules match the owner's choice, no JS-only pages, titles and descriptions present), and view the page source to see the text without JavaScript.

## In the report
The owner's choice, the per-crawler table, missing pieces (sitemap, titles, structured data), and the manual question results with the date asked.
