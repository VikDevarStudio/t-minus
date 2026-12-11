# One brand everywhere
**Phase:** E (Accessibility and design)
**Applies when:** the app has pages users see (web, PWA, or a mobile app with a store listing)
**Helper:** `node <skill-dir>/scripts/tminus.mjs brand <project-dir>` (add `--all` to list every touchpoint)

People recognise an app by its name and icon in tabs, bookmarks, home screens, link previews, inbox sender lines and card statements, often before they see a single page.
A "React App" tab, a missing favicon or three spellings of the name make a real product look unfinished or fake, and a bank statement with an unknown name causes chargebacks.

## Steps
1. Run the helper. It reads page titles, Open Graph and Twitter tags, favicon, touch and mask icons, the web manifest, theme-color, header brand text and logo alt, copyright lines, email senders, package/app/store names and Stripe statement descriptors, and checks referenced icon files exist.
2. Agree the one official spelling with the user (casing and spacing included). Fix every spelling the helper lists, plus places it can't read: images with text, emails built from templates, push notification titles, PDF invoices, error pages, the app store listing.
3. Open the running app: check the tab title and icon on the main pages, a 404 page and the login page. Titles should read "Page - App" or similar, never a framework default.
4. Paste a public page URL into a link-preview tool or a chat app on a staging URL: name, description and image should appear. og:image must be an absolute https URL.
5. Phones: add to home screen on iOS and Android (or check the manifest): icon, short name and splash look right. Needs 180x180 apple-touch-icon, 192 and 512 PNGs and a maskable icon.
6. Email: send each kind of mail to yourself. The sender reads "App Name <address@own-domain>", not a bare or personal address.
7. Payments: check the statement descriptor (code or provider dashboard) shows the app name customers know.
8. Store builds: package name, display name and store listing name match the agreed spelling.

## Proving a fix
- Re-run the helper: no default titles, no missing icon files, one spelling.
- Screenshot the tab, a link preview and an inbox line before and after.

## Report
- The official name and the list of touchpoints, each marked OK / fixed / missing.
- Missing assets the user has to provide (logo source, 512px icon, og image).
