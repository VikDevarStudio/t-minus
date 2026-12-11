# Form Feel: Forms That Work on Phones
**Phase:** C UX and flows (also part of the accessibility pass)
**Applies when:** the app has forms: sign-in, sign-up, one-time codes, checkout, search, profile
**Helper:** `node <skill-dir>/scripts/tminus.mjs form-feel <project-dir>`

## Why it matters
Small form details decide whether people finish signing up on a phone: the right keyboard for email, phone and codes, autofill for names and addresses, one-time code autofill from SMS, labels that stay visible, and no zoom jump on iPhone when a field's text is smaller than 16px. A password field that is not `type="password"` shows the password on screen and to password managers it is invisible.
The helper reads HTML, JSX and templates and lists fields by purpose with missing labels, wrong `type`, missing `autocomplete` or `inputmode`, small text, passwords outside a form, forms with no submit button, `div` buttons used to sign in, unmarked required fields and blocked zoom.

## Manual steps
1. Fix-or-false each lead: some fields get their label from a wrapping component the helper cannot see.
2. On a real phone (or the browser's device mode as a first pass), fill each form: does the right keyboard open, does autofill offer the right values, does the SMS code fill in, does the page zoom when a field gets focus?
3. Submit with the Enter key, with a password manager, and with an empty required field: the error must say which field and why.
4. Use a screen reader on the sign-in form once: every field must announce its label.

## Proving a fix
Re-run the helper: no HIGH or MEDIUM leads left for the fixed forms. On a phone, record which keyboard opens and that autofill works. The iOS zoom check needs a real iPhone or a simulator; say so if you could not test it.

## In the report
Group by form, not by field: the form, the problems, and the one-line fix for each. Mention what was checked on a real device and what was not.
