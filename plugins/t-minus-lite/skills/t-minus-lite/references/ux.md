# UX and product checklist

Part of the t-minus skill. Work through every item; record each in the report as Fixed / Already OK / Not applicable (with reason) / Needs human.

## 1. UX and product

### 1.1 Basics
- **Branding everywhere:** app icon, favicon, logo and name visible throughout the app, not only on the login page.
- **Low-friction auth:** avoid magic-link-only sign-in that bounces users to their email app in a new tab. Prefer email + password + OTP verification, plus OAuth (e.g. Google sign-in). If an OAuth user is new, route them to a "complete your profile" step before they can use the app.
- **Persistent login** like big consumer apps (users practically never get logged out), resolved securely as in Known tensions.
- **Realtime status:** anything one party changes that another party is watching (order status, booking status, messages) updates live via websocket/realtime subscription, with reconnect and fallback. No manual refresh needed.
- **Native-app feel** for consumer apps: installable PWA (manifest, icons, splash, standalone display, offline shell), bottom navigation, native-style transitions, large touch targets; or a native wrapper (e.g. Capacitor) if better. Explain the choice. If the app goes to the App Store, a thin wrapper around a website can be rejected; see `app-store.md`.
- **Primary actions always reachable:** e.g. a sticky/floating cart or checkout bar once items are added (with count and total), not a button buried at the bottom of the page.
- **Profile page and logout** exist and are easy to find.
- **Support and feedback:** users can easily report a problem or contact you from inside the app (a help or contact link, or a feedback form), and someone actually reads it.
- **Check for more:** walk every user flow end to end for each role and fix other UX problems.

### 1.2 Accounts and onboarding
- **Do not require an account unless the app truly needs one.** Ask: what does an account unlock that a guest cannot do?
- **Ask for sign-up as late as possible.** Let users explore first (browse the menu, try the core feature) and ask for an account at the moment it is needed, such as saving, checking out or syncing. A sign-up wall as the very first screen makes many people leave.
- **Real accounts where identity matters:** if staff/admins need to know who did something (who placed an order), require an account at that point and show a username in admin views. Show only what is needed (username, not email). Offer guest checkout where the business allows it.
- **Onboarding sells the outcome, not the feature list.** Show the result the user wants (their pain point solved), not a tour of every button.
- **Personalize onboarding with a few questions** (goals, preferences, experience level), keep them short and skippable, and visibly use the answers so the app feels tailored.
- **Help users discover features over time:** a short activation checklist ("Add your first item", "Invite a teammate"), discovery sheets or tips shown at the moment a feature becomes relevant, not all at once.

### 1.3 Choices and complexity
- **Hick's Law:** more choices mean slower decisions and more drop-off.
  - Every screen has **one obvious primary action**.
  - The primary button looks more important than everything around it.
  - No row of buttons that all look equally important.
  - If an option is not relevant yet, do not show it.
  - Long lists of options are curated or filtered (sensible defaults, recommendations, search and filter) instead of shown all at once.
  - Forms with more than about 7 fields are split into short steps with a progress indicator.
- **Progressive disclosure:** show what the user needs for the current step. Advanced and rarely used settings are hidden by default (an "Advanced" section, a menu, a slash command) but still easy to find. Never bury a core feature so deep that users need a tutorial to find it.
- **Tesler's Law:** complexity cannot be removed, only moved. Move it onto the app, not the user: smart defaults, autofill, remembering choices, accepting input in any reasonable format, doing calculations for them.

### 1.4 Familiar patterns (Jakob's Law)
- Users expect your app to work like the apps they already use. Put standard elements where people look for them: on desktop web, cart, account and search usually sit top right; on mobile apps, main navigation and key actions sit at the bottom within thumb reach.
- Follow the conventions of large established apps in the same category for navigation, cart, checkout, profile and tracking. Save creativity for the parts that make your product different, not for where the cart lives.
- *(If the app supports right-to-left languages such as Arabic or Hebrew)* mirror the layout correctly, including navigation and icons that imply direction.

### 1.5 Notifications *(if push, email or in-app notifications)*
- Ask for push permission in context, after the user understands the benefit, never on first launch.
- Every notification is targeted and useful (order ready, payment failed, a reply), not generic re-engagement spam.
- Cap frequency. Let users choose which types they receive and turn each off easily.

### 1.6 Convenience features (suggest only where they fit)
Do not add all of these; that would break Hick's Law. Suggest the ones that fit the app and its content, and check the ones that already exist work properly:
- Dark mode toggle (respecting the system setting by default), language switcher, adjustable text size
- Search that is forgiving (typos, partial words), filter and sort options on lists
- Copy-to-clipboard buttons for codes, links and IDs; share button
- Save for later / favorites, recently viewed items
- Autosave form progress for long forms
- Keyboard shortcuts for power users on desktop apps
- Interactive comparison tables (pricing, plans, products)
- For long content pages: table of contents, estimated reading time, reading progress bar, back-to-top button
- Searchable FAQ / help section
- Offline access for content the user already loaded
