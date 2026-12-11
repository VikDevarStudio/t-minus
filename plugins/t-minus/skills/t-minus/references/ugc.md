# User-posted content checklist *(if users can post text, images, reviews, comments or messages)*

Part of the t-minus skill. Anything users can post, others will eventually abuse. Record each item as Fixed / Already OK / Not applicable (with reason) / Needs human. Moderation policy choices are product decisions: propose them, don't decide them.

## Reporting and blocking

- Every post, comment, review, message and profile has a **Report** action, available without leaving the screen.
- Reports land in a queue someone actually checks, with the reported content, who reported it and why. The user knows roughly how fast reports are handled.
- Users can **block** (and ideally mute) other users. A blocked user can't message, follow, comment on or see the blocker's content, and isn't told in a way that invites retaliation.

## Moderation tools

- Moderators or the owner can hide or remove content, suspend or ban accounts, and see a history of earlier reports and actions for that user.
- Moderator actions are logged (who did what, when, why); see `admin-and-b2b.md`.
- Removed content disappears everywhere it appeared: feeds, search, notifications, previews and caches.
- People whose content is removed are told which rule was broken and how to appeal, where the law or the platform's own rules require it.

## Limits against spam and abuse

- Rate limits on posting, commenting, messaging and following, stricter for brand-new accounts. **Each action gets its own budget** (for example 5 reviews per hour, 30 comments per hour, 20 messages per hour), not one shared "writes per hour" budget: a shared 60 per hour still lets one account post 30 spam reviews. Also limit per target (one review per user per product or shop) and per new account. Prove it: send one more than the limit for the riskiest action and confirm it is refused. *(Added after an earlier version missed it.)*
- Links in posts from new accounts are limited or reviewed; link previews don't fetch internal addresses (see SSRF in `security.md`).
- Repeated identical posts and mass messaging are caught.

## Uploads *(if users upload images or files)*

- The upload rules in `security.md` apply (type, size, storage). In addition:
- **Location data is stripped** from photos (EXIF GPS) before they're shown to others.
- Uploaded images are shown from the app's storage, never from a user-supplied URL that could change later.
- Where the content type makes it likely (public image sharing), consider automated moderation or a review step before images go public.

## Rules and the law

- Clear community rules, linked from the Terms and from the report screen.
- A takedown process for copyright complaints (`legal.md`) and a repeat-offender policy.
- Laws differ by country and size of service. For example, the EU's Digital Services Act expects hosting services to provide a way to report illegal content and to act on reports. Flag which laws are likely to apply and recommend legal review; don't claim the app is compliant.
- If minors can use the app: private-by-default profiles, direct messages off or limited by default, and no public location.

## Privacy defaults

- Public profiles don't show email addresses, phone numbers or exact locations unless the user chooses to.
- Users can delete their own posts and see what is public about them.
