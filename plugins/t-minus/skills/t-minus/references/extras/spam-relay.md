# Spam Relay: Your App Sends Messages for Strangers
**Phase:** B Security
**Applies when:** the app sends email, SMS or WhatsApp messages (sign-up, invites, share, contact forms, one-time codes)
**Helper:** `node <skill-dir>/scripts/tminus.mjs spam-relay <project-dir>`

## Why it matters
If anyone can choose the recipient and some of the text, your app becomes a free, trusted sender for spam and phishing. Your domain lands on block lists, your SMS bill grows overnight (SMS pumping), and real mail stops arriving.
The helper finds send calls whose recipient comes from the request (body, query, params) and says whether the message carries user-chosen text, profile fields or links, and whether a rate limit is visible and keyed per recipient, per IP or per account. A per-IP limit that reads `X-Forwarded-For` directly is noted as spoofable.

## Manual steps
1. Open each lead and decide: can a stranger (or a fresh free account) pick the recipient? Is their text, name or link in the message?
2. On a local copy with a fake mail or SMS sink, send the request 20 times to one address and 20 times to 20 addresses. Count what gets through.
3. Put a link and a long phishing-style sentence in every free-text field (name, note, shop name) and see what arrives.
4. For one-time codes by SMS or WhatsApp, check limits per phone number and per day, and that unknown country codes are refused if the app does not serve them.

## Proving a fix
The repeat test is cut off after the limit (429), the limit is keyed by recipient and by account, user text is removed or shown only after the recipient confirms, and the helper no longer reports HIGH.

## In the report
One finding per send route: who can trigger it, what text they control, the limit seen, the counts from step 2, and the fix (fixed templates, per-recipient and per-account limits, signed-in senders, CAPTCHA on public forms where needed).
