# Persona tests: fresh eyes on the running app

Part of the t-minus skill. Read this when a mode includes UX (full, ux, store) and the app has screens people use, or when the owner asks "would a stranger get this?", "would people trust it?" or "what will the first reviews say?".

The person who built or audited an app is the worst judge of whether a stranger understands it. These tests hand the app to someone who has seen none of the code, the report or the fixes, and write down what they do. They add to the flow walk in `polish-and-flows.md` section 1 and the checks in `ux.md` and `accessibility-and-design.md`; they don't replace them.

## How to run any persona test

- **Use a fresh subagent per persona and per run.** Give it only: the persona brief from this page, the local URL (or the screenshots), a seeded test account, the task, and the output format. Never give it the code, the report, the findings list, your diff, or hints about what you expect it to find. A persona that has seen an earlier run is no longer fresh: re-runs after a fix use new subagents.
- **No subagents available** (or a helper that can't start its own helpers): play the persona yourself, after re-reading only the brief, and look at the screens before you look at any code again. Mark the result "self-played" in the report; it counts, but it is weaker evidence.
- **Local copy and test data only** (`node <skill-dir>/scripts/tminus.mjs sandbox <app-folder>`). Test accounts and seeded data, never real users' data, never production. Stop before any real payment; use the provider's test mode.
- **Real browser or not.** Each test below says whether it needs a browser tool (a connected browser, or Playwright if it is installed or the owner agrees to install it, see `companions.md`). Without one, run the fallback it names and mark the result "approximate (no browser)".
- **Record words, not impressions.** Keep each persona's answers verbatim in `.t-minus/personas/<test>-<run>.md`. Findings go into the normal report lists with a severity (Blocker / Major / Minor / Polish, as in `polish-and-flows.md`), each naming the test and screen that found it.
- **Status per test** in the report: Ran (fresh subagent) / Ran (self-played) / Ran (approximate, no browser) / Not run (reason). A UX control that a persona walked in a real browser and that worked can be marked Proven (`proof.md`); anything only inferred from code stays Present, untested.

## 1. Five-second test (#140)

- **Applies when:** the app has a landing page, home screen or store listing that a stranger sees first.
- **Setup:** ask the owner for one sentence: what the app is, who it is for, and the one action a new visitor should take. Take two screenshots of the first screen as a new visitor sees it, above the fold only: 1440px desktop and 360px phone. If the `glance` extra is present (`extras/glance.md`), run it first and use its leads.
- **What the persona sees:** only one screenshot, once, with the instruction "answer from your first glance, in at most three short sentences". It cannot scroll or open the page.
- **Ask:** What is this? Who is it for? What would you click first? What is it called? What would make you leave?
- **Run:** 5 fresh personas per screenshot (mix: target customer, someone outside the target, a non-native English reader if the copy is English).
- **Record:** answers verbatim, and for each: matches the owner's sentence (yes / partly / no), picked the intended primary action (yes / no).
- **Pass line:** at least 4 of 5 match the owner's sentence and pick the intended action, on both screenshots.
- **Prove the fix:** after changing the headline, sub-line or primary button, re-shoot and re-run with 5 new personas. Report before and after scores ("2/5 to 5/5").
- **Browser:** needs screenshots (a browser tool, or the owner's screenshots). Fallback: the rendered text of the first screen only, marked approximate.

## 2. Find-it test (#196)

- **Applies when:** the app has more than a handful of screens or settings.
- **Setup:** write about 15 goals from the flow list in `polish-and-flows.md` section 1, in the user's words, never the UI's labels ("change where my order is delivered", not "Settings > Addresses"). Include 3 to 4 core goals, a few rare ones (delete my account, download my receipt, get help, change my email) and one that the app can't do (the persona should be able to tell it can't).
- **What the persona sees:** the running app, logged in as a seeded test user, starting at the home screen for every goal. Limit: about 10 clicks or 2 minutes per goal.
- **Record per goal:** found (yes / no / gave up), clicks taken, the shortest path's clicks, where it looked first, and any wrong turn. For help and contact, note whether help sits in the same place on every screen (`extras/consistent-help.md`).
- **Score:** findability = goals found within the limit / goals tried, plus the median of (clicks taken / shortest clicks).
- **Pass line:** at least 13 of 15 found, every core goal found, median click ratio at most 2, and the "can't do" goal recognised as missing rather than hunted for.
- **Prove the fix:** rename, move or link the items it missed, then re-run the same goals with a new persona. Report both scores.
- **Browser:** needs one (it has to click). Fallback: walk the screen map (`ux-tests.md` section 13) on paper, marked approximate.

## 3. Trust test (#154)

- **Applies when:** the app takes money, personal data, or asks users to rely on it (bookings, health, finance, marketplaces).
- **Persona brief:** "You have been scammed online before. You found this site through an ad. You are about to pay or give your details. You look for reasons not to."
- **What the persona sees:** the running app from the landing page to the last screen before payment (test mode; it never submits a real card).
- **Record:** every doubt, with the screen it arose on and what would have answered it: who runs this (business name, address, contact), refund and cancellation terms, the full price including fees before the card form (`security.md` 2.6), real reviews (`legal.md` 4.1 and 4.4), a secure and recognisable payment step, typos and broken parts (`extras/copy-scan.md`). Then: "Would you pay? Yes / no, and why."
- **Pass line:** the persona says yes, or every doubt it raised maps to a fixed item or an owner decision.
- **Never fix trust with fakes:** made-up reviews, fake visitor counters, invented "secure" badges or false scarcity are findings themselves, never a fix.
- **Prove the fix:** re-run with a new skeptical persona; the old doubts must not come back.
- **Browser:** best with one. Fallback: page text and screenshots of the same screens.

## 4. Pricing comprehension test (#159)

- **Applies when:** the app has paid plans, usage limits, trials, fees or credits.
- **Setup:** three personas: a light user, a typical user and a heavy user, each with a short usage story ("you send about 40 invoices a month").
- **What the persona sees:** only what a customer sees before paying: the pricing page, plan pickers, checkout summary and any limits shown in the app. No code, no docs.
- **Ask each to predict:** which plan they pick, what they pay on day 1, at month 2, when they hit a limit, when a trial ends, and if they cancel mid-month; plus taxes and fees.
- **Compare** each prediction with what really happens: the billing code and a test-mode run (`promises.md`, money promises; `time-machine.md` for trial and renewal dates).
- **Record:** a table per persona: question, predicted, actual, match.
- **Pass line:** every prediction matches the actual charge to the smallest currency unit, and every limit behaves as predicted. A mismatch is a finding against the page or the code, whichever is wrong.
- **Prove the fix:** re-run with three new personas after the page or the code changes.
- **Browser:** not required; page text works.

## 5. Your first ten reviews (#160)

- **Applies when:** the app will get public reviews (app stores, marketplaces, Google reviews, social posts).
- **Input:** the report's findings and the observed behavior from the flow walk, not imagination.
- **Write:** the ten reviews most likely to appear in the first weeks, in the voice of real users of this app: mostly 1 to 3 stars, plus two or three good ones about what really works. Each review names the finding ID or flow it comes from. A review with no finding behind it is deleted.
- **Record:** the ten reviews with star rating and linked finding; sort the open findings by how many reviews they cause.
- **After the fixes:** rewrite the set from the updated findings. Reviews whose finding is fixed disappear; the ones left are the honest "still open" list in user words.
- **Pass line:** no 1-star review is left that traces to a Blocker or Major finding.
- **Label them simulated.** They are never posted, published or used as testimonials anywhere.
- **Browser:** not needed.

## 6. Launch board review (#161)

- **Applies when:** full mode, before the final verdict; or when the owner asks for a hard look at the report.
- **Panel:** five or six fresh personas, each with a brief: security lead, privacy lawyer, support lead (who answers the angry emails), finance (cost and refunds), accessibility advocate, and a target customer.
- **What each sees:** the report summary, the open items and the ledger (`proof.md`). Each asks the two hardest questions it can about the launch.
- **Answer** each question yourself from evidence: a test name, a request and response, a ledger entry, a file and line.
- **Grade each answer:** Strong (evidence shown) / Weak (claim without evidence) / None (no answer).
- **Record:** a table: panelist, question, answer, grade. Every Weak or None becomes an action item with an owner (the agent, or Needs human).
- **Pass line:** no None in auth, payments, data access or legal; every Weak has an action item.
- **Prove the fix:** close the action items, then ask the same panel questions again (new personas may ask new ones; that is fine).
- **Browser:** not needed.

## 7. Persona UX walk (#66)

- **Applies when:** the app has user flows (almost always).
- **Three personas,** each walks the core flows of each role end to end:
  - **Slow-phone user:** 360px viewport, CPU throttled 4x, slow 3G, prepaid data they count (see `extras/data-cost.md`). Gives up on any screen that stays blank or frozen for more than about 10 seconds.
  - **Screen-reader user:** keyboard only, reads the accessibility tree instead of the screen (`ux-tests.md` section 2). Gives up when a control has no name or focus is lost.
  - **Error-prone typist:** typos, extra spaces, wrong formats, autocorrect capitals, pasted text with a newline, double taps, the back button mid-flow (`extras/form-feel.md`, `extras/names-deck.md`).
- **Record per persona and flow:** completed / stuck / gave up, the screen and step where it got stuck, and what it saw.
- **Pass line:** every persona completes every core flow. Each stuck point is a finding (Blocker on a core flow).
- **Prove the fix:** re-run the persona that got stuck, fresh, on the same flow.
- **Browser:** needs one (throttling, the accessibility tree). A real screen reader run is Needs human unless the owner does it.

## 8. Disability panel (#187)

- **Applies when:** the app has user flows; always in full and ux modes.
- **Five personas,** each with a short brief and the settings to match:
  - blind, screen reader and keyboard only;
  - low vision, 200% and 400% zoom, large text, high contrast;
  - motor, keyboard or switch only, no fine pointer, slow input (target size, timeouts);
  - deaf or hard of hearing, no audio (captions, no phone-call-only verification or support);
  - cognitive, needs plain words, no time pressure, can't hold many steps in memory (timers, long forms, jargon; help in a fixed place, `extras/consistent-help.md`).
- **Tasks:** the same 3 to 5 core tasks for every persona.
- **Record:** a table: task by persona, completed or not, and the barrier that stopped it (with the WCAG area from `accessibility-and-design.md` section 5).
- **Pass line:** "5 of 5 completed" on every core task.
- **Prove the fix:** re-run the personas that failed, fresh, and update the counts ("task 2: 3 of 5 to 5 of 5").
- **Honest limit:** simulated personas find barriers; they are not people with disabilities. Recommend testing with real disabled users before a large launch (Needs human).
- **Browser:** needs one.

## 9. Time to first value (#141)

- **Applies when:** new users must do something before the app is useful (sign up, set up, import, add a first item).
- **Setup:** agree with the owner what "first value" is: the first order placed, the first document made, the first answer received.
- **Measure** from a cold start (new visitor, empty cache) to first value: screens, form fields, decisions (choices the user must make), waits (email verification, approval, loading over 1 second), and wall-clock time.
- **Record:** a table of every step with its counts, and the totals.
- **Propose the shortest path:** which steps can go, move later (sign-up at the moment it is needed, `ux.md` 1.2), be prefilled or defaulted. Moving or removing steps is a product decision: list it for the owner's yes.
- **Pass line:** every remaining step is needed for the value, and the before and after totals are both recorded.
- **Prove the fix:** re-measure the same way after the change: "11 screens, 23 fields, 2 waits, 6 min to 4 screens, 7 fields, 0 waits, 90 s".
- **Browser:** best with one. Fallback: count from the code and templates, marked estimated (time not measured).

## 10. Moments that matter (#253)

- **Applies when:** the app has users who come back or pay.
- **List the moments** that decide whether people stay: first visit, first success, paying, something going wrong (failed payment, an error, a late order), waiting for something, asking for help, leaving (cancel, delete account), and coming back after weeks away.
- **Walk each moment** as the target-customer persona and score it 1 to 5 with the reason: does the app tell the user what happened and what comes next, in plain words, at that moment?
- **Look hardest at endings:** people remember the best moment and the last one. Check the confirmation after paying, the receipt, the message after an error, the screen after cancelling. Leaving must be as easy as joining (`legal.md` 4.3).
- **Record:** moment, score, reason, screen.
- **Pass line:** no moment below 3; a money or data moment below 3 is Major.
- **Prove the fix:** re-walk and re-score the moments that changed.
- **Browser:** best with one; the error and waiting moments may need the forced states from `ux-tests.md` section 1.

## 11. Redesign the three worst screens (#168)

- **Applies when:** ux or full mode, after the polish and design passes, if the owner wants design fixes.
- **Score every main screen** 0 to 2 on: one clear primary action, no clutter (`accessibility-and-design.md` section 7), all states present (`polish-and-flows.md` section 4), contrast and tap targets, consistency with the rest (`extras/design-entropy.md`). Weight high-traffic screens more.
- **Pick the three weakest.** Redesign each on the audit branch using only the app's own components, tokens and fonts: no new library, nothing from the banned list in `accessibility-and-design.md` section 8. Removing or moving features is a product decision for the owner.
- **Before and after:** screenshots at 360px and 1440px, side by side, and the new score.
- **Blind pick:** a fresh persona sees the two versions in random order, unlabeled, with the screen's main task, and picks the one that makes the task easier, with a reason.
- **Keep or discard:** keep a redesign only if the score went up, the blind pick prefers it, and the safety net (`safety-net.md`) and existing tests still pass. Otherwise revert it and say so.
- **Record:** screen, before and after score, blind pick, kept or discarded.
- **Browser:** needs one for the screenshots.

## 12. Market persona packs (#276)

- **Applies when:** the app targets users in one or more specific countries. Build the pack before any other persona test, so the personas above are real people of that market and not a default American user.
- **One pack per target country,** saved as `.t-minus/personas/<country>.md` (for example `.t-minus/personas/indonesia.md`), next to the run transcripts. Every persona test on this page, and the persona-based tests in `ux-tests.md` and `abuse.md`, draws its personas from the pack for the country being tested and names the pack and its date in the result.
- **What a pack holds,** each line with its source and the date it was read:
  - languages people use for apps, and how formal the copy should be;
  - common phones, OS versions, screen sizes and in-app browsers (`ux-tests.md` section 3);
  - data cost and network quality (`extras/data-cost.md`);
  - how people pay (`business.md` payment fit) and what makes them trust a shop online (`personas.md` section 3);
  - the chat and social apps where links are shared and support is expected;
  - name, address and phone formats (`extras/names-deck.md`), date, number and currency formats (`ux-tests.md` section 5);
  - peak seasons and paydays (`business.md` seasonal peaks);
  - accessibility and age points that matter there (`legal-more.md` sections 6 and 7).
- **Sources:** official statistics offices, regulators, the app stores' and platforms' own published numbers, and reputable surveys. Write the source name and date on each line. A line with no source is marked **assumption**, and the owner is asked to confirm or correct it; the owner's own customer knowledge counts as a source ("owner says").
- **No stereotypes:** a pack describes conditions (devices, networks, payment habits, formats), not character. Personas built from it get a short concrete brief ("uses a mid-range Android on prepaid data, pays by QRIS, shares links in a chat app"), never a caricature.
- **Keep it current:** a pack older than six months is re-checked before use; changed lines keep the old value struck through with both dates.
- **Status:** the pack is a planning output: Done (every line sourced or confirmed by the owner) / Needs human (assumptions waiting for the owner).
- **Browser:** not needed to build; looking up sources needs web access, and without it every line starts as an assumption for the owner to confirm.
