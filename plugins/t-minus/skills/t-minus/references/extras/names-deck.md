# Names Deck: the World User Test
**Phase:** C Reliability and edge cases
**Applies when:** the app has forms or APIs that take names, addresses, phone numbers, postcodes or emails
**Helper:** `node <skill-dir>/scripts/tminus.mjs names-deck --static <project-dir>` (code) and `names-deck --base http://127.0.0.1:PORT --path <path> --field <field> --yes-send` (running app)

Why it matters: real users are called Sukarno, O'Brien, José or 李小龙, live at "RT 03/RW 05" with no postcode, and type phone numbers as 0812-..., +62 812 ... or +1 (555) ....
If the form refuses them or stores them garbled, they can't sign up, and nobody files a bug.

## Steps
1. Run `--static` first. It finds validation patterns near name, phone, email, postcode and address code (JS and Python regexes, HTML `pattern=`, Python `isalpha()`, short Django `max_length` on names) and tests each against the deck. Open every hit and check the field it guards.
2. Start a local copy with throwaway data. For each field in sign-up, profile, checkout and address forms, run the live mode with the matching kind (guessed from the field name; `--kind` to set it):
   - `--template` holds the full body with `{{value}}` for the field and `{{n}}` for unique emails;
   - `--readback-url` and `--readback-field` read the stored value back (cookies from the reply, such as a new session after sign-up, are used; `--token-field` for a bearer token);
   - for Django or other CSRF-checked forms, pass the CSRF cookie and header with `--cookie` and `--headers`.
3. Read each outcome: rejected (status and message), mangled (stored value differs), crashed (5xx), normalized (trimmed, case or Unicode form changed: usually fine).
4. If every value fails the same way, fix the request first; the cause is the template, not the value.
5. Look past the helper: the value shows correctly on every screen, email and export that uses it (CSV, PDF invoices); search and login still find the user after a format change (a phone saved as "+62 812..." but looked up as "0812..."); long values don't break the layout (`polish-and-flows.md`).
6. Values marked "rejecting can be fair" (emoji, non-ASCII email) are judgment calls: note them, don't flag them.

## How to prove a fix
Re-run the same command: the realistic values are accepted and read back unchanged, and `--static` no longer flags the pattern.

## Report
Per field: the outcome table (or its failures), each rejected group with the message the user sees, each mangled value with what was stored, each crash with the log line, and the static hits you confirmed with file and line.
