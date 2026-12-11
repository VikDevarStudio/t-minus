# Polish, bugs and user flows checklist

Part of the t-minus skill. This phase hunts for every small bug, typo and rough edge, and checks how the app *feels* to use. Record every finding in the report with a severity:

- **Blocker:** a user cannot finish a core flow, or data is lost or wrong.
- **Major:** a flow works but is confusing, slow or error-prone.
- **Minor:** a visible mistake that does not block anything (typo, misalignment, inconsistent label).
- **Polish:** something that works but would feel better (missing skeleton, no pressed state).

Fix Blockers and Majors. Fix Minor and Polish items when the fix is small and safe; otherwise list them.

---

## 1. Walk every user flow

1. **Inventory.** List every route and screen (from the router, pages folder or navigation config) and every role (guest, customer, owner, admin, and so on).
2. **List the flows** each role can do, end to end. Typical ones: sign up, verify, log in, log out, forgot password, browse, search, filter, view detail, add to cart, edit cart, checkout, pay, see confirmation, track status, view history, edit profile, change password, delete account, and every admin or owner flow.
3. **Get safe test accounts first.** Before walking logged-in flows, ask the user for a test account for each role on a local or staging database. Never create accounts, sessions or test data on production. If no safe account exists, trace those flows in code and list them as "Not covered" in the report.
4. **Walk each flow** in a real browser if possible (a browser tool if one is already connected in the session, otherwise run the app and step through it, otherwise trace the code path screen by screen). For each flow, try:
   - the happy path
   - invalid, empty and extreme input (very long text, emoji, special characters, zero, negative numbers)
   - slow network (throttle to slow 3G) and offline
   - refreshing the page in the middle of the flow
   - the browser back button at every step
   - opening a step directly by URL (deep link), logged in and logged out
   - double clicking or double tapping every submit button
   - the same account in two tabs
   - a mobile viewport (360px wide) and a desktop one
   - keyboard only
5. **Look for dead ends:** screens with no way forward or back, buttons that do nothing, links that go nowhere, flows that end without telling the user what happened.

---

## 2. Bug sweep

- The app builds with zero errors. Typecheck passes (e.g. `tsc --noEmit`). Linter passes. Existing tests pass.
- **Zero errors and warnings in the browser console** on every screen, including React key warnings, hydration mismatches and unhandled promise rejections.
- No failed network requests (4xx/5xx) during normal use. No duplicate requests firing on one action.
- No leftover `console.log`, `debugger`, `TODO`/`FIXME` in shipped paths, or large blocks of commented-out code.
- No placeholder content: "Lorem ipsum", "Test", "asdf", fake names, sample prices, demo data visible in production.
- No framework defaults left: "Vite App" or "Create Next App" titles, default favicon, default README text shown to users.
- No hardcoded `localhost` URLs, test API endpoints or development keys in production config.
- No unresolved git merge-conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`) in any file, including CSS and HTML.
- No references to files that do not exist (scripts, stylesheets, images, fonts).
- Missing environment variables fail loudly at startup, not silently at runtime.
- No broken internal links, broken external links or broken images.
- Event listeners, intervals and subscriptions are cleaned up (no memory leaks or duplicated realtime events after navigating back and forth).
- Every list renders correctly with 0 items, 1 item and many items.

---

## 3. Typos and copy

- Spell-check every user-facing string (UI text, buttons, errors, emails, notifications, page titles, meta descriptions). Use a tool such as cspell where possible, then read the screens.
- One language per screen unless mixing is intentional. No half-translated screens.
- Consistent terminology everywhere (pick "Cart" or "Basket", "Order" or "Pesanan", and stick to it).
- Consistent capitalization style (Sentence case or Title Case) across buttons and headings.
- Correct plurals ("1 item", not "1 items").
- Buttons say what they do, with verbs ("Place order", not "Submit").
- Error messages say what went wrong and what to do next. "Something went wrong" alone is not acceptable.
- No filler copy: remove subtitles, helper text and intro paragraphs that only restate the heading or label (see "remove clutter" in `accessibility-and-design.md`).
- No developer jargon shown to users (error codes, stack traces, "null", "undefined", "NaN", "[object Object]").
- Numbers, currency and dates formatted for the user's locale (for example `Rp25.000`, not `25000`). Times shown in the user's time zone.
- Long text (names, addresses, product titles) truncates or wraps cleanly and never breaks the layout.

---

## 4. How the app feels

### Every screen has four states (plus partial)
For every screen and every section that loads data, check that all of these exist and look intentional: **loading**, **success** (content), **error** and **empty**. Then check the **partial** state:
- **Graceful degradation:** each section owns its own data, loading state and error. If one section fails (charts, recommendations, a profile widget), it shows its own error and retry button while the rest of the page keeps working. One failed request never blanks the whole page.
- Show what is ready as soon as it is ready instead of holding the whole page until everything loads.
- Where it fits, show cached content immediately and swap in fresh data in the background.

### Loading: pick the right indicator
- **Skeleton screens** for a whole page or a large section (lists, feeds, cards, profiles), shaped like the content that will appear.
- **Progress bar** when the duration is known or measurable: uploads, downloads, imports, installs. Never a bare spinner on a file upload; it looks stuck.
- **Inline spinner** for small contained actions: inside the button that was pressed, or the one section that is refreshing.
- **Optimistic UI** (no loader) for quick, low-risk actions like likes, toggles and reordering: update instantly, roll back with a message if the server fails.
- **No layout shift** when data or images arrive: reserve space with fixed sizes or aspect ratios. Images load lazily below the fold, with a placeholder.

### Loading: timing
- **Under about 1 second:** show no spinner at all (a spinner that flashes for a split second feels like a glitch). Delay showing it briefly, then show results.
- **About 1 to 5 seconds:** a plain spinner or skeleton is fine.
- **Over about 5 seconds:** add text saying what is happening ("Saving your order"). For longer waits, update the text as real steps complete ("Uploading photo", "Almost done"). Do not invent fake steps.
- **Over about 10 seconds:** looping animations stop working. Use a progress bar or a step-by-step indicator.
- **Fail fast:** set sensible request timeouts. When something fails, show the error right away instead of spinning for 20 seconds first.
- A blank screen with no indicator is never acceptable.

### Buttons: all six states
- **Default:** clearly looks pressable.
- **Hover:** subtle change, only on devices that support hover. No sticky hover effects on touch screens.
- **Focus:** visible outline for keyboard and screen reader users.
- **Pressed:** immediate visual feedback (and a light haptic on mobile where it fits), so users do not tap again.
- **Loading:** spinner inside the button after it is pressed; the button cannot be pressed again until the request finishes (prevents duplicate submissions).
- **Disabled:** only when the reason is obvious (Previous on the first step, a one-question step, while a request is in flight). If the user would have to hunt for why a button is disabled, keep it enabled instead and explain on click (see Forms).
- Clear hierarchy: one primary action per screen, secondary actions visibly secondary.
- Destructive actions (delete, cancel order) look different and ask for confirmation, or offer undo.

### Forms
- **Required fields are marked**, so nobody guesses why they cannot continue.
- **Short or single-step forms:** the submit button may stay disabled until required fields are valid, but only with a visible hint of what is missing.
- **Long forms:** keep submit enabled. On click, highlight every missing or invalid field with a clear message and **move focus and scroll to the first problem**.
- Validate inline when a field loses focus. Show the error next to the field, in plain words.
- Show a character counter while typing on fields with a limit.
- **Show password requirements live** as a checklist that ticks off as the user types.
- **Prefill what you already know** (email for a logged-in user, saved address, last-used options).
- **Be forgiving with formatting:** accept phone numbers, card numbers and dates with spaces, dashes or brackets, trim stray spaces, and normalize on the server.
- Never clear what the user typed when submission fails.
- Correct input types so the right mobile keyboard appears: `type="email"`, `type="tel"`, `inputmode="numeric"`.
- `autocomplete` attributes so browsers and password managers can fill fields.
- Show/hide toggle on password fields.
- Enter submits single-step forms. First field is focused when a form opens (where it makes sense).
- Warn before leaving a page with unsaved changes.
- Inputs use at least 16px text on mobile so iOS does not zoom in on focus.

### Errors
- **No silent failures.** Every failed action shows something. A button that does nothing on failure is a Blocker.
- **Never show raw backend output** (database errors, stack traces, error codes, JSON). It confuses users and leaks details about your system.
- **Every error message says what happened, why, and what to do next.** Not "Something went wrong", but "Your payment didn't go through. Your card was declined. Check your card details or try another payment method."
- For anything involving money or bookings, the message must make clear whether the user was charged or the action happened.
- **Placement:**
  - **Inline** (default): right next to the field or button that failed ("Couldn't save. Try again" next to Save). The closer to the problem, the better.
  - **Toast:** only for brief, non-critical, recoverable messages ("Connection lost, retrying"). Never for an error the user must act on, because toasts disappear.
  - **Modal:** only when the user cannot continue until they deal with it (payment failed, no access). Always include a way forward (Update payment, Request access).
- Errors offer a retry where it makes sense.

### Success and feedback
- Every action gets visible feedback quickly: a state change, toast, inline message or animation.
- **Important actions get a clear confirmation** that answers "did it work?": paying, booking, ordering, submitting. Show what happens next (order number, estimated time, receipt sent).
- **Match the size of the celebration to the moment.** Confetti or a full-page success only for real milestones (first order, completing onboarding). Do not overdo it.
- Sometimes the action itself is the confirmation: a card moved to Done stays in Done, a toggle flips. No extra message needed.
- Realtime changes (order status, new messages) update on screen and are noticeable without being noisy.

### Empty, error and edge states
- **Empty states** explain what goes here and offer a button to the first step ("No orders yet. Browse the menu"). A blank dashboard after sign-up is a Major finding.
- For a new user's first screens, consider a short guided checklist to get started.
- **Empty search results** repeat what was searched ("No results for 'purple shoes'") and suggest a next step: check spelling, broaden filters, related items, or popular items.
- **Goal empty states** (inbox zero, all tasks done) feel like an achievement, not like something broke.
- Friendly 404 and error pages with a way back.
- Offline banner when the connection drops, and recovery when it returns.
- When a session expires, the user is sent to log in and then returned to where they were, with their data intact.

### Navigation and transitions
- The back button always works and never traps the user.
- Scroll position is restored when going back to a list.
- The current page is highlighted in navigation. Each page has its own title.
- Modals and sheets close with Esc, a close button and (where appropriate) a tap outside, and focus returns to what opened them.
- **No screen, menu, sheet or modal flickers or pops in.** Screen changes and menus use short, smooth transitions (web: CSS transitions, the View Transitions API or Motion; React Native: React Native Reanimated). Keep them purposeful, roughly 150 to 300ms, and respect `prefers-reduced-motion`.

### Tap targets (Fitts's Law)
- Touch targets at least 44 by 44 points. Small icons get invisible padding so the tappable area is bigger than the icon.
- Enough space between neighbouring targets that users rarely hit the wrong one.
- Checkbox and radio labels are clickable, not just the tiny box.
- A card that leads to one place can be fully clickable, but scrolling over it must never trigger a tap by accident.
- Main actions sit within thumb reach on mobile (bottom of the screen).
- No action that only works on hover.
- Test on a real phone: if you keep missing buttons or triggering things while scrolling, fix the targets or gesture handling.

### Mobile
- Content respects safe areas (notches, home indicator).
- No horizontal scrolling at 360px.

### Speed
- **Core Web Vitals** on the main pages pass Google's "good" thresholds on a mid-range phone: LCP (main content shows) under 2.5 s, INP (response to taps and clicks) under 200 ms, CLS (layout shift) under 0.1. Measure with Lighthouse or PageSpeed Insights.
- **JavaScript bundle size** is reasonable: no huge libraries for small jobs, heavy parts loaded only when needed.
- **Images** are resized to the size they are shown at, in a modern format (WebP or AVIF), with width and height set.
- Route changes feel instant (prefetch likely next pages where the framework supports it).
- Search inputs are debounced. Long lists paginate or virtualize, with a loading indicator.
- No fake delays added to look busy.

### Consistency
- The same component looks and behaves the same everywhere (buttons, inputs, cards, toasts).
- Icons come from one consistent set and always mean the same thing.

---

## 5. Devices and browsers

Check core flows on: Chrome, Safari (including iOS Safari), Firefox, and an Android browser if possible; a small phone (360px), a tablet and a desktop (1440px); light and dark mode if both exist.
