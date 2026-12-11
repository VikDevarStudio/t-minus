# Glance Test: What a Bystander Learns from a Notification
**Phase:** D Legal and privacy (with `legal.md` and the privacy items in `ux.md`)
**Applies when:** the app is about something sensitive: health, therapy or mental health, dating, debt or loans, fertility or pregnancy, addiction recovery, legal trouble
**Helper:** `node <skill-dir>/scripts/tminus.mjs glance <project-dir>` (add `--force` if the app is sensitive in a way the topic words miss)

Why it matters: a lock-screen push saying "Your HIV test results are ready", an SMS "Payment overdue on your loan", an email subject "Your therapy session tomorrow" or a card statement line naming a fertility clinic tells a partner, parent, employer or roommate something the user never chose to share. For some users that is embarrassing; for others it is dangerous.

## What the helper checks
- Whether the app is sensitive, from topic words in the README, app description and code. If not, it says "not applicable": write that in the notes and move on.
- Text shown where others can see it: push notification titles and bodies, SMS and chat-message text, email subjects and sender names, and card statement descriptors. Any that contain topic words are flagged.

## Manual steps
1. Confirm with the owner that the app is sensitive and who the bystanders are (family members on a shared phone, an employer-managed device, a shared card).
2. List every outward-facing message even if the helper found none in code: push campaigns in a provider dashboard, email templates in the email service, the statement descriptor in the payment provider settings, calendar invite titles, the app name and icon on the home screen.
3. Rewrite each to be neutral ("You have a new message", "Your appointment reminder", a company name that does not name the service) and keep details behind the unlocked app or a sign-in.
4. Offer a setting to hide notification previews, and tell users before their first payment what the statement will show.
5. Trigger each message on a test account and a test device to see the real lock screen and inbox. Real users and real cards are never used.

## Proving a fix
Re-run the helper (no flagged strings) and take screenshots of the lock screen, SMS preview and inbox on the test device showing the neutral text.

## In the report
A table: channel, current text (or "neutral"), what a bystander learns, fix. If the app is not sensitive, one line: "Glance test: not applicable (no sensitive topic)".
