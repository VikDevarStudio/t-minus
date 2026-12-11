# Store Listing Text: Will the Words and Screenshots Pass Review?
**Phase:** D Store submission (with `app-store.md` and `store-more.md`)
**Applies when:** the app ships to the App Store or Google Play and the listing text lives in the repo (fastlane metadata, a store/ folder or listing files)
**Helper:** `node <skill-dir>/scripts/tminus.mjs store-listing <project-dir>`

Why it matters: listings get rejected or pulled for small text problems: a price in the subtitle, "the #1 app" with no proof, the other platform named in the description, a competitor's name in the keywords, too few screenshots, or a field over its length limit.

## What the helper checks
- fastlane `metadata/<locale>/*.txt` (iOS) and `metadata/android/<locale>/*.txt` (Google Play), screenshot caption `.strings` files, and `store/` or listing files with "Field: value" lines or "## Field" sections.
- Prices or discounts in short fields and captions (name, subtitle, keywords, promotional text, title, short description).
- Unverifiable claims: best, #1, number one, top-rated, free forever, guaranteed.
- The other platform named: Android or Google Play in iOS text, iPhone or App Store in Play text.
- Other apps' or brands' names in keywords, titles and subtitles.
- Too few screenshots per device folder (Google Play asks for at least 2 phone screenshots; Apple needs at least 1 per device size, and 3 or more is usual to show the main flows).
- Fields over the commonly documented limits: Apple name 30, subtitle 30, keywords 100, promotional text 170; Play title 30, short description 80; descriptions 4000.

## Manual steps
1. Check the current store guidelines and help pages before relying on any number or rule above; limits and rules change. Note the date you checked.
2. If the listing lives only in App Store Connect or Play Console, copy the text into a file (for example `store/listing.md`) and run the helper on it.
3. Look at the screenshots themselves: text baked into images (prices, other platforms' devices or buttons, "#1") is not read by the helper.
4. Rewrite flagged text with the owner; claims need proof the owner can show (an award name and year, a measured number with a source).

## Proving a fix
Re-run the helper with no findings, and record the guideline version or date checked.

## In the report
A table of listing fields with status, the screenshot counts per device, and the date the store rules were checked. Store review itself is **Needs human** (only a real submission proves it).
