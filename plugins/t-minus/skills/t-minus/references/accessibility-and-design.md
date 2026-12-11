# Accessibility and design checklist

Part of the t-minus skill. Work through every item; record each in the report as Fixed / Already OK / Not applicable (with reason) / Needs human.

## 5. Accessibility

Target **WCAG 2.2 level AA**. This is not just good practice: inaccessible apps can draw complaints and lawsuits (for example under the ADA in the US, or the European Accessibility Act in the EU). Treat accessibility failures on core flows as Major or Blocker findings.

### Automated checks
- Run axe (or Lighthouse accessibility) on every screen, including logged-in screens, modals and error states, not just the homepage. Fix everything it reports.
- Automated tools catch only part of the problems. Always do the manual checks below too.

### Images and media
- Alt text on all meaningful images, describing what matters (not "image" or the file name).
- Decorative images use empty alt (`alt=""`) so screen readers skip them.
- Icon-only buttons have an accessible name (`aria-label` or visually hidden text).
- Video has captions; audio has a transcript. Nothing auto-plays with sound.

### Color and contrast
- Text contrast at least 4.5:1 (3:1 for large text), in light **and** dark mode.
- Contrast at least 3:1 for UI parts that matter: input borders, focus rings, icons that carry meaning, chart lines.
- **Color is never the only signal.** Errors, required fields, statuses and links also use text, an icon or an underline, so color-blind users get the same information.

### Keyboard and focus
- Every action works with the keyboard alone: Tab, Shift+Tab, Enter, Space, Esc, arrow keys where expected.
- Focus is always visible, never removed with `outline: none` without a replacement.
- Focus order follows the visual order.
- Focused elements are never hidden behind sticky headers, banners or cookie bars.
- Modals trap focus while open and return it when closed.
- A "Skip to content" link on pages with long navigation.
- No keyboard traps.

### Structure and screen readers
- One `h1` per page; headings in order (no jumping from h1 to h4 for styling).
- Landmarks: `header`, `nav`, `main`, `footer`.
- Every page has a unique, descriptive `<title>`. The page language is set (`<html lang="...">`).
- Use real elements: `<button>` for actions, `<a>` for navigation. No clickable `div`s.
- Custom components (dropdowns, tabs, toggles, dialogs) use the right ARIA roles and states, or are replaced with accessible library components.
- Dynamic updates (toasts, form errors, cart count, order status) are announced with live regions.
- Manually test core flows with a screen reader: NVDA (Windows), VoiceOver (macOS/iOS) or TalkBack (Android).

### Forms
- Every input has a visible label tied to it (`<label for>`). Placeholders are not labels.
- Errors are described in text, linked to the field, and announced.
- Required fields are marked in text, not only with color or an asterisk alone.
- Users are not asked to re-enter information they already gave in the same flow.
- Login does not depend on puzzles or memory tests; pasting passwords and password managers work.
- **Help is in the same place on every page:** if the app offers a help link, contact option or chat, it appears in the same spot across screens (WCAG 2.2 "Consistent Help"). Run the `consistent-help` helper (`references/extras/consistent-help.md`) and never mark this not applicable while the app has a help or contact link: the same label, in the page's language, in the same place on every screen.

### Sizing, zoom and motion
- Touch and click targets at least 24 by 24 CSS pixels (aim for 44 by 44 on mobile).
- The layout works zoomed to 200% and at 320px wide without horizontal scrolling or cut-off content.
- Headings sized in `vw` don't overflow at 200% zoom (seen in WebKit): add `overflow-wrap: anywhere` or use `clamp()` with a `rem` ceiling.
- Text resizes without breaking. No text baked into images.
- Respect `prefers-reduced-motion`. Nothing flashes more than three times per second.
- Anything that needs dragging also has a simple click or tap alternative.
- Sessions or timers that expire warn the user and let them extend.

### Statement
- Publish a short accessibility statement page: the standard you aim for, known gaps, and how to report a problem.

---

## 6. Design: the app MUST have

### Semantic colors
- A defined set of semantic colors, separate from the brand palette, used the same way everywhere:
  - **Success** (usually green): confirmations, completed states
  - **Error / danger** (usually red): errors, failed actions, destructive buttons
  - **Warning** (usually amber or yellow): caution, pending problems
  - **Info** (usually blue): neutral notices and tips
  - **Neutral** (greys): disabled states, borders, secondary text
- Defined once as design tokens or theme variables (e.g. `--color-success`, `--color-danger`), not hardcoded hex values scattered through components.
- Never reuse the brand or accent color for errors or warnings, and never use red for something that is not a problem.
- Each semantic color has variants for text, background and border, and each meets contrast rules in light and dark mode.
- Statuses (order states, payment states) map to semantic colors consistently, always with a text label as well.

### Skeleton loaders
- Covered in `polish-and-flows.md` (Loading). Check it there.

---

## 7. Design: remove clutter

Rule: **if it is not tangibly useful, remove it.** AI-generated UIs add text and decoration that make apps harder to scan.

- **No explanatory subtitle under every heading.** A heading like "My Orders" does not need a sentence underneath explaining what My Orders means. Keep a subtitle only when it tells the user something they could not infer, such as a count, a deadline or an important condition.
- No helper text that repeats the label ("Email: Enter your email address here").
- No intro paragraphs at the top of app screens that describe the screen instead of showing it.
- No decorative icons next to every heading, list item or button when they add no meaning.
- No duplicate actions (two buttons doing the same thing on one screen) and no labels that repeat in both a heading and a button.
- No empty marketing language inside the app ("Seamlessly manage your experience").
- No badges, pills, dividers, shadows or cards wrapping content that does not need separating.
- Tooltips and helper text only where users actually get stuck.

---

## 8. Design: the app must NOT contain

- Gradient hero text
- Emojis in headings
- Inter font everywhere
- Colored left-border cards
- Glassmorphism cards
- Low-contrast dark mode
- Three icon boxes in a row
- A badge above the headline
- Lucide icons everywhere
- Untouched shadcn components (customize to the brand)
- Sections fading in on scroll
- Cursor-following line/glow
- Buttons that fade on hover
- Inconsistent spacing (use one spacing scale)
- Em dashes everywhere in UI copy
- Generic buzzwords
- Serif italics for accent words
- Space Grotesk + Instrument Serif pairing
- Grain texture
- A descriptive subtitle under every heading
