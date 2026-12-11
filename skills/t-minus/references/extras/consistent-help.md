# Consistent help: the same help link in the same place
**Phase:** C UX and accessibility (also part of the accessibility pass)
**Applies when:** the app has a help, support, contact, FAQ or chat link or button on more than one screen, or on any screen of a multi-screen app.
**Helper:** `node <skill-dir>/scripts/tminus.mjs consistent-help <project-dir>`

Why it matters: someone who is stuck looks for help where they saw it last. If the help link says "Bantuan" at the top of one screen and "Need help?" at the bottom of another, people miss it, screen reader users hear it in the wrong voice, and it fails WCAG 2.2 "Consistent Help" (level A). Benchmark runs of earlier versions missed this every time, so the helper now finds it from the source.

## Manual steps
1. Run the helper. It lists every help, support and contact link it can find in pages, templates and code that builds HTML, groups them by kind (contact, self-help, chat), and compares label, language and place across screens. Screens are standalone pages and named sections of a single-page app.
2. Never mark this "not applicable" while the app has any help or contact link. Each MEDIUM hit gets a status in the report (Open, Fixed, or Accepted by the owner).
3. Open the app and visit each screen in each language the app offers. Note where the help link sits and what it says. The helper can't see links built at run time, icon-only buttons with no label, or a chat widget that only some screens load.
4. Check the label language against the page language and the language switcher: a help link that ignores the chosen language is the same problem.

## Proving a fix
- Re-run the helper: no MEDIUM hits left, one label, one place.
- In the browser, the help link shows in the same spot with the same words on every screen, in every language.

## In the report
One finding per problem kind (label, language, place), with the screens and lines from the helper, under accessibility. Cite WCAG 2.2 success criterion "Consistent Help"; check the current text before relying on it.
