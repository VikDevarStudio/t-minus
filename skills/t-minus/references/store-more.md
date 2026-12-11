# More store checks: rehearsal, distribution, listing and SDKs

Part of the t-minus skill. Read this in phase (D) after `app-store.md`, in **full**, **audit** and **store** modes, when the app ships to the App Store, Google Play, TestFlight, as a direct APK download or as an installable web app (PWA). Skip it for web-only apps that are not installable, and mark it Not applicable.

**Rules for this page.**
- Store rules, review practice, programs and deadlines change. Name the rule, then **check the current text and date before relying on it** on Apple's App Review Guidelines, Apple's developer help, the Google Play Developer Policy Center and Play Console help. Guideline numbers below are as last read; confirm them, as `app-store.md` says.
- Never submit a build, reply to App Review, change a store listing, or sign in to a developer account. You prepare; the owner submits.
- Everything runs on a local build with test accounts. Controls get Proven / Present, untested / Missing as in `proof.md`.

Put the results in the report's store section, under the headings below.

---

## 1. Store review dress rehearsal *(#153)*

**Applies when:** the app is about to be submitted or resubmitted.

Needs the toolchain: an Android emulator (Android Studio or the SDK command-line tools) for Android, and Xcode with an iOS Simulator for iOS, which only runs on macOS. If the toolchain is not installed, say so in the report, mark the rehearsal **Not run (no toolchain)** and give the owner the steps below to do themselves. Install nothing without a yes.

Steps:
1. Build the release configuration (not debug) and install it on a fresh emulator or simulator with no saved data.
2. Act as a reviewer who has 10 minutes and only the review notes: open the app cold, sign in with the demo account, and try every feature the listing mentions. Note anything that crashes, loads forever, shows placeholder text, needs data the reviewer does not have, or needs a server that only runs on the developer's machine.
3. Try the paths reviewers commonly test: account creation and in-app account deletion, permission prompts and their reasons, purchases in the store's sandbox or test mode, logging out and back in, airplane mode, and any link to a web page.
4. Write the **review notes**: the demo account (created for review, no real personal data, and not the owner's own account), steps to reach each feature, any hardware or location the feature needs, and why each sensitive permission is asked.

**Output:** a rehearsal log (step, result, screenshot path if taken) and draft review notes.
**Needs human:** creating the demo account on production and pasting the notes into App Store Connect or Play Console.

## 2. "Too thin" check *(#177)*

**Applies when:** the app is a wrapper around a website, built from a template, or does one small thing.

Steps:
1. Apple's minimum functionality rule (4.2 at last reading) rejects apps that are mostly a repackaged website or lack lasting value, and its spam rule (4.3 at last reading) targets copycat and template apps. Google Play has policies on minimum functionality and spam too. Check the current text.
2. List what the app does that a bookmarked website cannot: native features used (push, offline, camera, widgets, device storage), screens that work without a network, native navigation.
3. Look for template signs: default template screens, sample names, the starter's icon or colour scheme, many near-identical apps from the same account.
4. Judge the rejection risk (low / medium / high) and say why in one or two sentences.

**Output:** the risk with reasons and, for medium or high, the smallest native additions that would change it, or the suggestion to ship as a web app (SKILL.md Known tensions). Adding features is a product decision.

## 3. Distribution readiness *(#189)*

**Applies when:** the app is distributed outside a plain web page.

Check each channel the owner uses:
- **Google Play:** account type and identity checks done; the release is signed with an upload key and Play App Signing is set up, and the owner knows how to recover a lost upload key; the target API level meets the current Play requirement (`legal-more.md` law radar); new personal accounts are reported to need a closed test before production access (check Play Console help).
- **Android developer verification:** Google has announced that apps installed on certified Android devices, including outside Play, will need a verified developer, rolling out by region (Indonesia was reported among the early regions). Check Google's current Android developer verification page for dates and what it means for direct APKs.
- **App Store:** membership active (an expired membership removes apps from sale); certificates and provisioning profiles valid with their expiry dates recorded; the build meets Apple's current minimum Xcode and SDK requirement.
- **TestFlight:** builds expire after 90 days (check current help); external testing needs a beta review; testers know where to get the newest build.
- **Direct APK:** a stable download page on the owner's domain, the same signing key for every update (a new key means users cannot update), checksums published, and an update path inside the app.
- **PWA:** web app manifest, service worker, HTTPS, icons, and install tested on Android Chrome and on iOS Safari (Add to Home Screen behaves differently there).

**Output:** a table (channel, item, status, expiry date if any, source checked, date). Expiry dates also go to `references/extras/expiry.md` results and the law radar.
**Needs human:** account verification, signing key storage, and renewals.

## 4. Dormant features *(#255, manual part)*

**Applies when:** the app has feature flags, remote config, hidden screens or code turned off "until after review".

The `dormant` helper (`node <skill-dir>/scripts/tminus.mjs dormant <project-dir>`) lists leads. Then by hand:
1. For each lead, find out whether a remote switch, date check or server response can turn the feature on after review.
2. A hidden feature that changes what the app does, turned on after approval, is likely to break store rules (Apple's guidelines on hidden or undocumented features and on downloading code that changes features; check the current text). Either ship it in the reviewed build and describe it in the review notes, or remove it.
3. A flag that only turns a feature *off* (a kill switch) or rolls out an already reviewed feature is normally fine; note which kind each is.

**Output:** a table (feature, where, how it turns on, reviewed yes/no, action).

## 5. Store listing rules *(#256, manual part)*

**Applies when:** the app has or is about to have a store listing.

The `store-listing` helper (`node <skill-dir>/scripts/tminus.mjs store-listing <project-dir>`) checks listing text and assets kept in the repo. Then by hand:
1. Apple's accurate metadata rules (guideline 2.3 at last reading; check the current text): screenshots show the app in use, the description matches what the reviewed build does, no keyword stuffing in the name or subtitle, no other mobile platforms mentioned, no pricing words packed into the name or subtitle. Google Play's metadata policy has similar rules.
2. Compare every claim in the listing with the app (`promises.md`): features, "free", "no ads", privacy claims, ratings or awards.
3. Check the age rating questionnaire answers match the content, including user-generated content and AI chat.

**Output:** a list of listing claims with match / mismatch, and draft corrected text.
**Needs human:** editing the live listing.

## 6. SDK x-ray *(#213)*

**Applies when:** the app includes third-party SDKs (analytics, ads, crash reporting, attribution, social login, payments, AI). Extends `legal.md` 4.4.

Steps:
1. List every SDK from the lockfiles and build files (Gradle, CocoaPods, Swift Package Manager, npm for React Native or Expo), with its version and maker.
2. For each SDK, record what it adds: Android permissions in the merged manifest of the release build, iOS usage-description strings and privacy manifest entries, and the domains it calls.
3. Watch the traffic on the emulator or simulator with a local intercepting proxy, starting from a fresh install. Note every request **before** the user has agreed to anything: an SDK that starts and sends data at app launch, before consent, is a finding where consent is required (many SDKs have a setting to delay auto-start; check each SDK's docs).
4. Compare the results with the store privacy forms (`legal-more.md` section 9), the privacy policy, and the consent banner or screen. Any data type, domain or purpose missing from them is a finding.

**Output:** a sheet per SDK (name, version, permissions added, domains called, starts before consent yes/no, data types, listed in forms/policy yes/no) and the findings.
**Proof:** "no request before consent" is a control: Proven only from a captured run on a fresh install; otherwise Present, untested.
**Needs human:** removing an SDK or changing its contract is a product decision.

## 7. Battery and vitals test *(#296)*

**Applies when:** the app ships to Google Play or the App Store, especially if it uses location, background work, push, media, Bluetooth or a WebView that stays open.

Why: Google Play shows crash and ANR (app not responding) rates in Android vitals and publishes bad-behavior thresholds, overall and per phone model; apps above them are reported to lose visibility in the store. The thresholds are reported in Play Console help; read the current numbers there at run time and write the date. Apple's App Review Guidelines also ask apps to use power efficiently and not drain the battery (check the current text; specific guideline numbers have been reported for related topics, so confirm the number before citing it).

Needs an emulator (Android Studio or the SDK command-line tools) for Android, and Xcode with a simulator for iOS on macOS. Without the toolchain, mark the test **Needs human** and give the owner the steps. Install nothing without a yes. Battery numbers on an emulator are approximate: real-device measurement is Needs human.

Steps:
1. Build the release configuration and install it on a fresh emulator or simulator.
2. **Main-thread work and ANRs:** run the core flows with Android StrictMode on in a debug build (or watch the logs for "Application Not Responding" and long main-thread frames). Look for disk, network or database work on the main thread, and slow app start.
3. **Background behavior:** after the core flow, send the app to the background for 30 minutes. On Android, read `adb shell dumpsys batterystats` (reset it first with `--reset`) and `adb shell dumpsys power` for wake locks held, alarms and jobs that keep waking the phone, and location or sensor use while in the background. On iOS, use Xcode's energy and CPU tools on the simulator; field energy reports come from the owner's App Store Connect or Xcode Organizer (Needs human).
4. **Crash sweep:** walk every screen and the "No" paths (`ux-tests.md` section 17), with no network and a slow network, and rotate the screen. Record each crash with its stack trace.
5. **Field data, if the app is live:** ask the owner for the current Android vitals overview (crash rate, ANR rate, excessive wake-ups, stuck wake locks) and Xcode Organizer metrics, pasted or as screenshots. Never sign in to a developer account.

**Output:** a table (check, result on the emulator or simulator, field value if shared, threshold as read with date, finding).
**Proof:** a fixed crash or ANR is Proven when the same steps on a fresh install no longer reproduce it; a background fix is Proven when the wake-lock or alarm count drops in a repeated 30-minute run. Field rates are evidence only after the next release has been out long enough for the store to report them.
**Needs human:** real-device battery tests, field vitals, and anything in Play Console or App Store Connect.
