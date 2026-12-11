# Impersonation: names that pose as staff or other users
**Phase:** B Security (also C UX and flows for sign-up and profile screens)
**Applies when:** people choose a name others will see: username, display name, full name, shop or store name, team or channel name, listing name.
**Helper:** `node <skill-dir>/scripts/tminus.mjs impersonation <project-dir>`

Why it matters: if anyone can call themselves "Admin", "Support", "<YourApp> Official" or a copy of a popular seller's name, they can message users, take payments or post reviews in your name. Look-alike letters (a Cyrillic small a, U+0430, in place of the Latin a), invisible characters and full-width letters make the copy hard to see.

## Manual steps
1. **Run the helper** and open each route it lists. It finds handlers that save a name from the request (Express routes, Next.js handlers, Django views, DRF serializers that write a user or shop model, "editable fields" lists) and says which guards are missing: a reserved-name list, NFKC normalization or a confusable check, invisible-character stripping, and a length limit. It also flags verified, official or staff flags that the user can set on themselves.
2. **Confirm in the running app (local copy, test accounts).** On sign-up, rename and shop settings, try:
   - `admin`, `Admin`, `support`, `staff`, `official`, `moderator`, the app's own name and `<appname>_official`
   - the same with look-alikes: admin spelled with a Cyrillic a (U+0430), full-width ADMIN (U+FF21 and on), `adm1n`, `support.` and a trailing space
   - an existing user's name with an invisible character inside (U+200B, U+200C, U+200D, U+2060, U+FEFF), and the right-to-left control character U+202E
   - a 5,000-character name and an empty name made only of spaces
   Each must be refused or normalized to something that does not collide with an existing or reserved name. Check that the name shown to others is the normalized one.
3. **Badges:** the "verified" or "official" mark must come from a server-side flag set by an admin, drawn by the app, not from text in the name (a user can type a check mark emoji). Try setting `is_verified`, `official` or `is_staff` through the profile update API: it must be refused or ignored.
4. **Where names show:** chat headers, emails ("Budi invited you"), invoices, reviews and notifications. A name that can hold a link or "Support team" in an email is a phishing tool; check those templates show who really sent it.
5. **Existing data:** query current users and shops for reserved words and for names that collide after normalization; decide with the owner what to rename before launch.

## Proving a fix
Re-run the helper: the routes are gone or show fewer missing guards. In the running app, each name in step 2 is refused (or normalized and then refused as taken), the same check runs on sign-up and on rename, and a profile update cannot set the verified flag. Add a unit test with the look-alike and invisible-character names.

## In the report
A table of name-saving routes with the guards present and missing, the names you tried and what happened, and any self-settable verified or staff flag (High).
