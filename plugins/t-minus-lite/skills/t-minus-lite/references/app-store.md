# App Store submission checklist *(if the app ships to the Apple App Store or Google Play)*

Part of the t-minus skill. Skip this file for web-only apps and mark it Not applicable.

Store rules change. Before submitting, check every item against the current [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (and the [Google Play Developer Policy Center](https://play.google.com/about/developer-content-policy/) for Android). Do not quote guideline numbers from memory.

## Content and metadata
- No mention of other platforms in the iOS app or its listing ("Also on Android", Android screenshots, Google Play badges).
- Do not call the app a beta, demo, trial or test version in the store build. Use TestFlight (iOS) or testing tracks (Google Play) for betas.
- No placeholder content anywhere: lorem ipsum, "coming soon" screens, empty sections, test data.
- Screenshots show the real app in use, not the splash screen, a logo or marketing art alone.
- App name and subtitle are not stuffed with keywords.
- Icon and branding are original, not copied from or confusingly similar to a famous app.
- Support and contact information is easy to find, both in the listing and inside the app.

## Functionality
- The app offers real native value. A thin wrapper that just loads a website is likely to be rejected; add native features (push notifications, offline mode, device features, native navigation) or ship as a web app instead.
- Every feature works for the reviewer. Do not hide, disable or geo-block features during review.
- **Give the reviewer a working demo login** (and any codes or test data needed) in the review notes, if the app needs an account.
- The app works on **IPv6-only networks** (Apple tests on them). Avoid hardcoded IPv4 addresses; use hostnames and standard networking APIs.
- The app does not download or run code that adds or changes features after review.
- No crashes, broken links or dead buttons on any screen the reviewer can reach.

## Accounts and login
- If users can create an account in the app, they can also **delete it from inside the app**, not only by emailing support.
- If the app only offers third-party logins (Google, Facebook), check the current rules: Apple requires an additional privacy-focused login option such as Sign in with Apple.
- Do not force sign-up before the user can see what the app does, unless the core function truly needs an account (see `ux.md`).

## Permissions and privacy
- Every permission request (camera, photos, location, contacts, microphone, notifications) explains **why** in plain words, in the system prompt text and ideally in a short screen before it. Ask only when the feature is used.
- Tracking users across other companies' apps or websites requires Apple's App Tracking Transparency prompt first.
- **Sending personal data to an AI service** (or any third party) is disclosed clearly and the user agrees before it happens. It is also listed in the privacy policy.
- The App Store privacy labels (and Google Play Data safety form) match what the app and its SDKs actually collect.

## Reviews and ratings
- Ask for ratings only through the platform's built-in review prompt (StoreKit on iOS, the In-App Review API on Android). No custom "Rate us 5 stars" pop-ups and no rewards for reviews.

## User-generated content *(if users can post anything other users see)*
- A way to **report** content and **block** users.
- A way to filter objectionable content, and a process to act on reports quickly.
- Published contact information for complaints.
- Violations here can lead to removal, and repeated serious violations can put the whole developer account at risk.

## Mobile app quality *(used by full, audit and store modes)*
- **Test on real devices**, not only simulators: at least one small, older phone and one recent one, on both platforms you ship.
- **Startup time and app size** stay reasonable: no huge bundled assets, heavy work deferred until after the first screen.
- **Offline and poor connections:** the app opens without a network, shows cached content where it makes sense, and recovers when the connection returns.
- **Deep links and universal links** open the right screen, including when the user is logged out or the app was closed.
- **Push notifications:** permission asked in context, every notification useful, and tapping one opens the related screen (see `ux.md`).
- **Old app versions keep working** after backend changes, because users update late. Show a clear "please update" message only when an old version truly can't work (see `operations.md`, API versioning).
- **Over-the-air updates** (for example Expo EAS Update) are used for fixes only, not to add or change features after review.
- **Crash reporting** is set up, so crashes on users' phones are visible.
- Screen reader pass with VoiceOver and TalkBack, safe areas, and tap targets (see `accessibility-and-design.md` and `polish-and-flows.md`).
