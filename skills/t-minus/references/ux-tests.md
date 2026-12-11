# Hands-on UX tests on a local copy

Part of the t-minus skill. Read this in ux, full and store modes (phase C, after the flow walk in `polish-and-flows.md` section 1), or when the owner asks to test a specific situation: odd device settings, a shared phone, a second device, an import, notifications, consent, data requests.

The checklists say what a good app has. These tests force the app into the situations where AI-built apps usually break, and record what really happens. Persona-based tests (a stranger judging the app) are in `personas.md`.

## Ground rules for every test

- **Local copy only:** `node <skill-dir>/scripts/tminus.mjs sandbox <app-folder>`, started on its own port with seeded test data and test accounts for each role. Never production, never real users' data, never real customers' inboxes or phones.
- **Anything that leaves this computer** (real email or SMS providers, third-party dashboards, store accounts, paid device clouds, real devices) is Needs human or needs the owner's yes first.
- **Install nothing without a yes** (`companions.md`). Mail catchers, Playwright and emulators are suggestions.
- **Status per control** as in `proof.md`: Proven only when you ran the test and saw the result; Present, untested when you only read the code; Missing when the behavior is absent. Each test says whether it needs a real browser or device; without one, mark it "Not tested (needs a browser)" or "Needs human (real device)".
- **Keep evidence** under `.t-minus/` (screenshots, transcripts, tables), named after the test, and list it in the report.
- **Prove each fix** by re-running the same test the same way, and keep the before and after results side by side.

## 1. State gallery (#142)

- **When:** every app with screens that load data.
- **Setup:** for each main screen, the states to force: empty, loading, slow (3 to 10 s), error (the API answers 500 or times out), offline, 1 item, 1000 items, a 60-character name with no spaces, RTL (`dir="rtl"` plus an Arabic string), dark mode, small phone (320px and 360px).
- **How to force them** on the copy, never with code that ships: seed or empty the database; the browser's network throttling and request blocking for slow, error and offline; the OS or browser setting for dark mode; viewport size for small phone.
- **Steps:** screenshot every screen in every state to `.t-minus/gallery/<screen>-<state>.png` and build a contact sheet: one Markdown or HTML table, screens as rows, states as columns.
- **Record:** each cell as Intentional / Broken / Missing (blank screen, endless spinner, raw error, overflow, layout cut off).
- **Pass line:** every cell is intentional (`polish-and-flows.md` section 4 says what intentional means).
- **Prove the fix:** re-shoot only the changed cells and put old and new next to each other.
- **Browser:** needed. Without one, list each screen's handled states from the code: Present, untested.

## 2. Screen-reader transcript (#143)

- **When:** every app; core flows first.
- **Setup:** a browser tool that can read the accessibility tree (the tree assistive technology receives).
- **Steps:** for each core flow, walk the page in reading order and then by Tab. Write what is announced, one line per stop: role, name, state ("button, Add to cart", "textbox, Email, required, invalid: Enter a valid email"). Submit the form wrong once and right once.
- **Record:** the transcript in `.t-minus/sr/<flow>.md`, with problem lines marked: no name ("button"), vague name ("link, click here"), wrong role (a clickable div), state not announced (expanded, selected, error), status changes that are never announced (no live region), order that differs from the screen.
- **Pass line:** every stop has the right role and a name that says what it does; errors, cart counts and success messages are announced; reading order matches the visual order.
- **Prove the fix:** re-run the transcript and diff it against the old one.
- **Honest limit:** the tree is what readers receive, not exactly how NVDA, VoiceOver or TalkBack speak it. A run with a real screen reader is Needs human unless the owner does it.

## 3. Old phone, old browser and in-app browsers (#237)

- **When:** consumer apps, especially links shared on social or chat apps.
- **Setup:** pick the targets from the users' market with the owner: the oldest phone and OS the app promises, an older Android System WebView, and the in-app browsers where links get opened: Instagram, TikTok, WhatsApp, LINE, Facebook.
- **Static part (no device):** read the build target (`browserslist`, the bundler's target, the framework's support list) and look for newer features used with no fallback.
- **Steps on each target:** open a shared link, sign up and log in, run the core flow, pay in test mode, upload a file, download a receipt, open a link that should leave the app.
- **Watch for:** Google sign-in refused inside embedded browsers (offer another sign-in or an "open in your browser" hint), popups and new tabs blocked, payment redirects that never come back, cookies and storage lost when the in-app browser closes, file pickers that don't open, auto-translate breaking the page (`extras/translate-guard.md`).
- **Record:** a table: target, version, flow, result, screenshot.
- **Pass line:** every core flow completes in each target, or the app shows a clear way to continue in the normal browser.
- **Device:** real phones are Needs human; an emulator with an older WebView is a partial substitute. Paid device clouds need the owner's account.

## 4. Privacy browser test (#242)

- **When:** web apps with login, payments or third-party scripts.
- **Setups:** Firefox with strict tracking protection, Brave with shields up, Safari, Chrome with third-party cookies blocked, a common content blocker, and a password manager (the browser's own and one other the owner uses).
- **Steps:** in each setup, sign up, log in, run the core flow, pay in test mode, change the password, log out.
- **Watch for:** login that depends on third-party cookies or an iframe on another domain; code that crashes when an analytics or chat script is blocked (a call to a missing global, see `extras/silent-fail.md`); payment or captcha frames that never load; password managers that can't fill or don't offer to save (wrong `autocomplete` values, fields split oddly, see `extras/form-feel.md`).
- **Record:** a table: setup, step, result, console errors.
- **Pass line:** every core flow completes in every setup; the password manager fills login and saves the new password on sign-up and change.
- **Prove the fix:** re-run the setups that failed.
- **Browser:** needed, several. Browsers not installed here are Needs human.

## 5. Device settings deck (#261)

- **When:** apps that show or accept dates, times, numbers or money; always if users are outside one country.
- **The deck** (set by browser locale and time zone emulation, or the phone's own settings): Thai locale (its default calendar shows the Buddhist year, 2569 for 2026), Arabic digits (an `ar` locale such as `ar-EG`), Persian digits and calendar (`fa-IR`), comma decimal (`de-DE` or `id-ID`, "1.234,56"), 24-hour clock, week starting Monday, Saturday and Sunday, the largest system text size, and the device clock wrong by a few hours and by one day.
- **Steps:** with each setting, enter a date, a time, an amount and a quantity in the core forms, then check what the database stored and what every screen and email shows.
- **Watch for:** a Buddhist year or local digits stored as data, "12,5" read as 125 or rejected, date pickers starting on the wrong day, a layout broken by large text, and anything the client clock decides (trial end, OTP countdown, "expired" checks) that a wrong clock can extend or break. The server's clock must decide.
- **Record:** a table: setting, input, stored value, shown value, result. Link findings to `i18n.md`.
- **Pass line:** stored values are the same under every setting; shown values follow the user's setting; a wrong device clock changes nothing that matters.
- **Prove the fix:** re-run the deck and compare stored values.

## 6. Shared device (#267)

- **When:** apps with login; families, shops and internet cafes share phones and browsers.
- **Steps:** user A logs in on one browser profile, fills a cart, starts a draft, searches, views a few items, turns on push. A logs out. User B logs in on the same profile. Repeat with A deleting the account instead of logging out, and with A deleted while still logged in on a second device.
- **Check:** B sees nothing of A: cart, drafts, search suggestions, recently viewed, prefilled email, pages reached with the back button, service worker caches, local storage and IndexedDB, and push notifications (a push subscription still tied to A sends A's alerts to B's device). Use `extras/logout-leftovers.md` for the code leads and `extras/cache-leak.md` for cached pages.
- **Record:** what of A was still readable, and where (screen or storage key).
- **Pass line:** after logout or deletion nothing of A is readable, and the deleted account's other sessions end.
- **Prove the fix:** re-run and dump the browser storage: no trace of A.
- **Browser:** needed.

## 7. Two-device conflicts (#202)

- **When:** users can edit the same data from more than one place (two devices, two tabs, team members).
- **Setup:** one account in two browsers (or a normal and a private window). Ask the owner which rule each case should follow: last write wins with a notice, merge, or refuse with "changed elsewhere".
- **Cases:** both edit the same record; A deletes while B edits; B edits offline (browser offline mode) and comes back online; A changes the password (B's session must end, `security.md` 2.2); cart on A, checkout on B; a settings change on A.
- **Record:** per case: the agreed rule, what happened, data lost or not.
- **Pass line:** no silent data loss; every case follows its stated rule (`operations.md` section 1 for optimistic locking).
- **Prove the fix:** re-run the case, and add a test that the server refuses a stale write (for example a 409).

## 8. Pick up where I left (#217)

- **When:** apps with long forms, checkout, payments or drafts.
- **Interruptions to try:** switching apps or tabs mid-form (mobile browsers drop background tabs), the session expiring mid-form, closing the tab with a half-filled long form and coming back, moving to another device mid-checkout, leaving the 3-D Secure step (the provider's test card that always asks for it) open until it times out, and coming back days later to a draft, a cart or a link from an email (`time-machine.md` to jump the clock).
- **Record:** per interruption: what was kept, what was lost, and whether the payment state is clear (charged or not, never charged twice).
- **Pass line:** typed input survives or is restored, the user lands back where they were after logging in again, and money is never ambiguous or doubled (`polish-and-flows.md` section 4).
- **Prove the fix:** re-run the same interruption.
- **Browser:** needed; 3-D Secure needs the payment provider's test mode.

## 9. Notification load month (#200)

- **When:** the app sends email, push, SMS or in-app notifications.
- **Setup:** the time machine (`time-machine.md`) on the copy, messages caught locally (section 10), and three seeded personas: quiet (one order a month), typical, and power user (many items, followers or team members).
- **Steps:** jump day by day through 30 days, running scheduled jobs after each jump and triggering each persona's usual activity.
- **Record:** a count per persona per day by type (transactional, reminder, marketing), duplicates, and messages sent at night in the user's time zone.
- **Pass line:** within the caps agreed with the owner (a starting point: no more than one non-transactional message a day), no duplicates, quiet hours respected, every type has an off switch that really stops it (`ux.md` 1.5).
- **Prove the fix:** re-run the month and compare counts.

## 10. Lifecycle message audit (#170)

- **When:** the app sends any automatic message.
- **Setup:** point the copy's mailer at a local inbox: the provider's sandbox or test mode, a console or file transport the app already has, or a local mail catcher if one is installed or the owner agrees. Never real addresses.
- **Trigger every message:** welcome, verify email, password reset, login code, order or booking confirmation, status updates, failed payment, trial ending, renewal receipt, cancellation, account deleted, data export ready, invites, reminders, push and SMS.
- **Record:** a table: trigger, sent (yes / no / twice), subject, sender, language, links (point to the right host and work), plain-text part, unsubscribe on marketing, personal data kept to what is needed, readable on a phone.
- **Pass line:** every expected message arrives once with correct content and working links; any message the UI promises but never sends is a click-to-effect finding (`click-to-effect.md`).
- **Prove the fix:** re-trigger the messages that failed and show them in the local inbox.

## 11. Consent reality test (#165)

- **When:** the app has a cookie or consent banner, analytics, ads, pixels, chat widgets or embedded media.
- **Setup:** a clean browser profile with network recording on. Block third-party requests at the browser so nothing leaves; record the attempts.
- **Steps:** load the first page and record before any choice; press Reject and visit three pages; in a new clean profile press Accept and visit the same pages; then withdraw consent.
- **Record:** per stage: third-party requests attempted (host and purpose), cookies and storage set, and whether the choice is remembered.
- **Pass line:** no tracking request and no non-essential cookie before a choice or after Reject; withdrawal stops tracking (`legal.md` 4.2). For the deployed site, `live.md` section 8 lists trackers seen from outside.
- **Prove the fix:** re-run all stages and diff the request lists.
- **Browser:** needed.

## 12. Search that finds things (#234)

- **When:** the app has search, filters or autocomplete.
- **Setup:** 20 queries built from the seeded content, each with its expected top result: exact name, partial word, typo, wrong case, plural, a synonym, accents and no accents (a word typed with and without its accent), a number or code, empty, very long, and `%`, `_` and quotes.
- **Steps:** run each and note where the expected result lands. As user B, search for user A's private items, drafts, deleted items and another shop's or team's items, including counts and suggestions. Seed 10,000 rows on the copy and time typical queries.
- **Record:** query, expected, position, leak (yes / no), time.
- **Pass line:** at least 17 of 20 expected results in the top 3, zero leaks, and query time within the target agreed with the owner.
- **Prove the fix:** re-run the query list; add a test for any leak.

## 13. Screen map (#238)

- **When:** apps with more than a few screens.
- **Steps:** from the router and by following links as each role, list every screen, how it is reached, its depth in clicks from home, and the roles that see it. Write `.t-minus/screen-map.md` with a Mermaid graph; add thumbnails if a browser is available. `extras/ghost-routes.md` finds routes in code that nothing links to.
- **Record:** orphans (no link reaches them), dead ends (no way on or back), core screens deeper than 3 clicks, screens reachable only by typing a URL, duplicate screens.
- **Pass line:** no orphan users need, no dead end, core tasks within 3 clicks.
- **Prove the fix:** regenerate the map. It also feeds the find-it test (`personas.md` section 2).

## 14. Import torture (#231)

- **When:** the app imports CSV, spreadsheets, contacts or JSON.
- **Setup:** make the messy files with `node <skill-dir>/scripts/tminus.mjs import-deck` (options in `extras/import-deck.md`), plus one real export from the tool users are likely to move from.
- **Steps:** import each file into the copy, then read the stored rows; export again and re-import.
- **Watch for:** byte-order marks, semicolon or tab separators, old encodings, newlines inside quotes, formulas that run when an export is opened in a spreadsheet, duplicate and missing rows, extra or reordered columns, mixed date formats, comma decimals, empty and huge files, and names from `extras/names-deck.md`.
- **Record:** file, result (accepted / rejected with message / partial / crash / garbled), stored values.
- **Pass line:** no crash, no silent partial import (it says which rows failed and why), no garbled text, formulas neutralised on export, re-import doesn't double rows.
- **Prove the fix:** re-run the deck and compare stored rows.

## 15. Number truth (#232)

- **When:** the app shows totals, balances, counts, stock, points, revenue or invoices.
- **Steps:** list every displayed number and where it comes from. On the copy, build a story: orders, a partial refund, a cancellation, a quantity edit, a discount, tax, a deleted user, and orders just before and after midnight in the business's time zone. Recompute each number from the raw rows with your own query, written fresh, not by calling the app's code.
- **Record:** number, screen, shown, recomputed, match.
- **Pass line:** every number matches to the smallest currency unit, and the rounding rule is stated (`promises.md` for money shown vs charged).
- **Prove the fix:** a test per fixed number that builds the same story and checks the total.

## 16. Data request drill (#169)

- **When:** the app stores personal data; timed from request to done.
- **Setup:** a test user with data in every feature: orders, uploads, messages, AI chats, newsletter sign-up, analytics events. Use the data map (`legal.md` 4.2b).
- **Export:** request it the way a user would. Time it. Compare the export with the data map: every personal field, uploaded files, readable format.
- **Erasure:** delete the account, then search for the user's email, ID and name in every table (including soft-deleted, audit and join tables), files, logs, local backups, analytics, the email list, the AI provider's stored history and search indexes (`extras/blast-radius.md`, `extras/dataflow.md` show where data goes). Checking real third-party dashboards is Needs human.
- **Record:** time to export, time to erase, missing export fields, and a leftovers table: place, what remains, allowed by the policy or not.
- **Pass line:** the export is complete, erasure leaves only what the privacy policy says is kept and for how long, and both finish within the time the law where users live allows (GDPR's limit is one month in most cases; check the current text).
- **Prove the fix:** re-run the drill; add a test that deleting a user removes or anonymises their rows.

## 17. The "No" path (#197)

- **When:** the app asks for anything: cookies, notifications, location, camera, contacts, optional fields, marketing, upgrades, onboarding steps.
- **Steps:** re-walk the core flows answering No, Not now or Skip to every ask, then revoke a permission mid-use in the browser or phone settings.
- **Watch for:** dead ends, crashes, no fallback (a manual address when location is denied), asking again on every screen, shaming wording on the No button, and a No that is quietly treated as yes.
- **Record:** ask, answer, what happened next.
- **Pass line:** every core flow completes after every No, the app asks again only in context, and the No is stored and respected (`ux.md` 1.5, `app-store.md` for mobile permissions).
- **Prove the fix:** re-walk the flow that broke.

## 18. Evidence clips (#235)

- **When:** optional, for CRITICAL and HIGH findings when a screen recorder is available (a browser tool's recording, Playwright video if installed, or the owner's recorder).
- **Steps:** record a short clip (under a minute) of the exploit working on the copy before the fix, and of the same attempt refused after the fix. Seeded test data and test accounts only; hide tokens and keys.
- **Record:** `.t-minus/clips/<finding-id>-before` and `-after`, linked from the report.
- **Keep them private:** a clip shows how to attack the app. Don't commit or publish them; the report describes the risk, not the exploit.
- **Pass line:** clips are extra evidence only; the proof test (`proof.md`) is what proves a fix.

## 19. Browser safety net (#199)

- **When:** the app has core flows in a browser. Use Playwright only if it is installed or the owner agrees to install it (`companions.md`); otherwise keep the HTTP safety net (`safety-net.md`).
- **Steps:** turn each walked flow into a named browser test, one per flow and role ("guest checks out in test mode", "owner marks an order ready"). Each test checks what the user sees and the real effect (a row, a message in the local inbox).
- **Prove each test can fail:** on a scratch copy, break the flow (the button handler, the API answer, the redirect), run the test, see it fail, then undo the break. Record each failure. The `bite` tool automates this for fixes where it applies.
- **Wire it up:** one command (for example `npm run test:e2e`) and, if the project has CI, a job that runs it. Changing CI needs the owner's okay.
- **Pass line:** every core flow has a test, each was seen failing on a broken flow, and all pass on the fixed branch.

## 20. Real-world phone test (#144, manual part)

- **When:** consumer apps used on phones, especially on prepaid data.
- **Helper first:** `extras/data-cost.md` estimates megabytes per visit and converts them to prepaid cost.
- **Steps:** on a real low or mid-range Android phone on mobile data (or the browser throttled to slow 3G with a 4x slower CPU), do a first visit with an empty cache and a return visit, run the core flow, and stay 10 minutes.
- **Record:** megabytes per visit (browser network panel or the phone's data usage), time until the first screen is usable, heat or battery drain, and what happens when the signal drops.
- **Pass line:** within the budget agreed with the owner, and the core flow survives a dropped signal.
- **Prove the fix:** re-measure the same visits.
- **Device:** a real phone is Needs human unless one is connected; throttling is the fallback, marked approximate.

## 21. Design entropy, manual part (#149)

- **When:** ux and full modes, with the design pass (`accessibility-and-design.md` sections 6 to 8).
- **Helper first:** `extras/design-entropy.md` counts distinct colors, font sizes, spacings, radii and shadows.
- **Steps:** screenshot 5 to 8 key screens side by side and look at each outlier the helper lists: intentional or drift? Propose a small token set (one spacing scale, one type scale, the semantic colors), map each outlier to a token, and apply it on the audit branch.
- **Record:** counts before and after, the proposed tokens, and outliers kept on purpose with the reason.
- **Pass line:** the counts drop to about the token set's size and no screen looks broken.
- **Prove the fix:** re-run the helper and re-shoot the same screens.

## 22. Looks-clickable test (#275)

- **When:** every app with screens; most useful on landing pages, cards, lists and settings.
- **Setup:** a browser tool on the local copy, logged in as each main role.
- **Steps, part 1 (looks clickable, does nothing):** on each main screen, list every element that looks tappable: underlined or coloured text, cards with a shadow or hover effect, icons, chevrons, avatars, images in a list, table rows, tags and chips, anything with a pointer cursor. Click or tap each one and note what happens.
- **Steps, part 2 (clickable, doesn't look it):** list every element with a click handler or link (from the accessibility tree and the code: `onClick` on a `div` or `span`, router links, row handlers) and note which ones carry no visual hint: plain grey text, a bare icon with no label, a whole card where only the title looks like a link, swipe-only or long-press-only actions.
- **Fresh-eyes check:** give a fresh persona (`personas.md`, how to run) one screenshot per screen and ask it to list everything it would try to tap. Compare its list with the real interactive elements.
- **Record:** a table: screen, element, looks clickable (yes / no), does something (yes / no / something unexpected), persona tried it (yes / no). Mismatches are findings: a dead-looking-live element on a core flow is Major; a live-looking-dead element is Minor unless users get stuck on it.
- **Pass line:** everything that looks tappable does something, everything that does something looks tappable (or has a visible label), and the persona's list matches the real one on core screens.
- **Prove the fix:** re-run both parts on the changed screens and re-ask a new persona.
- **Browser:** needed. Without one, list click handlers on non-interactive elements and pointer-cursor styles from the code: Present, untested.

## 23. Second user test (#277)

- **When:** every app with accounts. Builders almost always test as the first and only user, so bugs that appear for user number two stay hidden.
- **Setup:** a local copy that already has the founder's account and seeded data, then register a fresh second account the way a stranger would (and a third, invited by the second, if the app has teams or invites).
- **Check:**
  - **Role on sign-up:** the second account is not an admin or owner by accident ("first user becomes admin" logic that runs again after a reset, a role read from the request, a default of `admin`).
  - **Hard-coded first user:** code or seed data that assumes user ID 1, the first row, or the founder's email (search the code for those, then watch what the second account sees).
  - **Data separation:** the second account sees none of the first account's orders, drafts, files, settings or notifications, on screens, in search and in API answers (`security.md` data access; the `role-matrix` helper).
  - **Onboarding for a newcomer:** the second user gets the full onboarding and empty states, not a screen that assumes setup was already done by the founder.
  - **Shared things:** global settings, counters, slugs and names: can the second user change something that affects the first (a site-wide setting, a shared counter), or take a name the first already uses?
  - **Invites:** the invited third user lands in the right team with the right role, and an invite link opened by someone else does not join them.
- **Record:** per check: what the second (and third) account saw or could do, with the screen or request.
- **Pass line:** the second account is an ordinary user with its own empty space, gets the full newcomer path, and can't change or read anything of the first.
- **Prove the fix:** re-run with another fresh account; add a test that a new sign-up gets the default role and none of the seeded user's data.

## 24. Code delivery test (#286)

- **When:** the app sends sign-in codes, verification codes, magic links or password resets by email, SMS or WhatsApp.
- **Local part (the agent does this):** on the copy, with the mailer and SMS sender pointed at local catchers (section 10), check each message: the code is in the body and not only in an image; the subject or first line lets a phone show the code in the notification preview only if the owner wants that; the code expires as promised and works once (`time-machine.md`); resend has a cooldown and a cap; the message text matches what the screen says ("we sent a 6-digit code"); and the formats that let phones offer the code for autofill are used where wanted (the `autocomplete="one-time-code"` field, the web OTP last-line format, Android's app hash for the SMS Retriever; check the current docs for each).
- **Real-delivery part (Needs human):** real delivery can only be tested with real inboxes and phones. Ask the owner for **test inboxes they own** (for example one each at the big mail providers their users use, and a work address) and **their own test phone numbers** on the mobile networks their users use (for Indonesia, the main carriers). Never send to anyone else's address or number. Prepare the matrix and let the owner (or the agent, only after the owner's yes for each send) trigger the sends from a test environment.
- **Record:** a table: channel, provider or carrier, sent at, arrived at, seconds taken, inbox or spam or not at all, code readable, autofill offered, link opened the right host.
- **Pass line:** every code arrives in the inbox (not spam) within the time the screen implies on every tested provider and carrier, and every failure has a fallback the user can see (resend, another channel, support).
- **Prove the fix:** after a change (sending domain authentication in `live.md` section 6, a new SMS route, a shorter message), re-run the same matrix rows.
- **Device:** real phones and inboxes are Needs human; the local part needs nothing outside this computer.

## 25. Stale client test (#293)

- **When:** the app has a mobile build, a service worker, lazy-loaded code chunks, or users who keep a tab open for hours. A deploy changes the server while old clients keep running.
- **Helper first:** `node <skill-dir>/scripts/tminus.mjs stale-client <project-dir>` lists leads (version checks, API versioning, cached bundles, removed or renamed fields and routes). Treat its output as leads; read `--help` for its options.
- **Setup:** two local copies: the **previous release** (from the last release tag, in its own sandbox copy) and the **new version**. They share one database copy, the way production would during a deploy.
- **Steps:**
  1. Open the old client, log in, start a form, fill a cart, open a few screens.
  2. Swap the server to the new version (stop the old server, start the new one on the same port), and run any migration the release has.
  3. Keep using the old client: submit the half-filled form, check out, open a screen that loads a lazy chunk, refresh once, and wait for the service worker to update.
  4. For mobile, point an old build (or the old app code in the emulator) at the new server, and check the minimum-version gate: below it, a clear "please update" screen with a store link; above it, the app keeps working.
- **Watch for:** old field names the new server ignores (data silently lost), removed routes that answer 404 with no message, chunk-load errors after the old files are gone, a service worker that keeps serving the old bundle forever, cached API answers in an old shape, and writes from the old client that put bad data in the new schema.
- **Record:** a table: client version, action, result, data stored correctly (yes / no), message shown.
- **Pass line:** the old client either keeps working or shows a clear refresh or update message; no write from an old client is lost or stored wrong; mobile has a tested minimum-version gate.
- **Prove the fix:** re-run the same old-client actions; add a test that the server refuses or upgrades a request in the old shape instead of dropping fields.
- **Browser or device:** a browser is needed for the web part; the mobile part needs an emulator (Needs human without one).
