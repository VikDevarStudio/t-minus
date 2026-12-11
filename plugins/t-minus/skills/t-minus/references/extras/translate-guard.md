# Auto-translate test
**Phase:** E (Accessibility and design)
**Applies when:** the app has web pages that real people open in a browser (most of all when users may read another language than the app's)
**Helper:** `node <skill-dir>/scripts/tminus.mjs translate-guard <project-dir>`

Many users read apps through the browser's built-in translator. It rewrites the page's text nodes, which can crash React screens, freeze changing text, turn the brand into ordinary words and mangle prices and codes.
A missing or wrong `<html lang>` makes the browser offer translation at the wrong time and makes screen readers use the wrong voice.

## Steps
1. Run the helper. It flags missing `lang`, `lang` that doesn't match the page text, language switches that never update `lang`, brand names without `translate="no"`, and React conditional text next to other children. All hits are leads.
2. Fix `lang` first: each page declares the language it is written in, and a language switch sets `document.documentElement.lang`.
3. Mark text that must never be translated with `translate="no"` (or `class="notranslate"`): the brand, product codes, voucher and order codes, usernames, addresses, code snippets. Look for these yourself; the helper only finds the header brand.
4. Prices and amounts: check they stay readable when translated (currency sign, thousands separators). Wrap the amount in `translate="no"` if the translator changes it.
5. Leave user content (reviews, chat, notes) translatable unless the user wants otherwise; it is usually what readers most need translated.
6. Reproduce in a real browser (Chrome: right-click, Translate to another language). Then use every screen whose text changes without a reload: loading states, tabs, filters, cart counts, form errors, toasts, language switch. Watch the console for `removeChild` / `insertBefore` errors and for text that stops updating.
7. For each React crash or stale text you reproduce, wrap the changing text in its own element (`{cond && <span>text</span>}`), or the whole component's text if it changes often.
8. Do not switch translation off for the whole site to hide crashes; that blocks readers who need it. If the user insists, record it as a known limitation.

## Proving a fix
- With translation on, repeat the same clicks: no console errors and the text updates.
- Re-run the helper: no missing or mismatched `lang`, brand marked `translate="no"`.

## Report
- Each page's declared language and the language it is really written in.
- What you tested with translation on (browser, target language, screens) and what broke.
- If no browser was available, mark the crash items "Present, untested" and say a manual translate test is still needed.
