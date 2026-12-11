# ID vault: ID cards, passports and selfies
**Phase:** B Security (also D Legal: data protection)
**Applies when:** the app collects ID documents or selfies (KTP, passport, driving licence, student card, KYC or verification photos) or ID numbers (NIK, passport number, tax id).
**Helper:** `node <skill-dir>/scripts/tminus.mjs id-vault <project-dir>`

Why it matters: a leaked ID card or selfie enables loan fraud and account takeover elsewhere, and it cannot be changed like a password. Data-protection laws (for example UU PDP in Indonesia and GDPR in the EU; check the current text before relying on them) treat ID numbers and biometric photos as high-risk data. Most leaks are not hacks: the files sit in a public folder with names like `ktp_12.jpg`.

## Manual steps
1. **Run the helper.** It finds ID upload points (model fields, upload handlers and form fields named ktp, nik, id_card, identity, passport, selfie, kyc, verification) and reports: media or upload folders served to anyone by a static route or public bucket, guessable file names, download routes with no owner or admin check, no deletion after verification, ID numbers in plain columns, and ID numbers or photos returned to other roles (serializers, templates, whole user rows).
2. **Prove access on a local copy with two test users.** Upload an ID as user A. Then open the file URL: signed out, as user B, and as another shop or property owner. Try the next number in the file name. Try any "download document" route with another user's file name or `../`. Only A and the admins who verify may get the file.
3. **Storage:** ID files live in private storage (not under `public/`, `static/` or a media folder that a route serves), with random names, and are handed out through a route that checks the owner or role, or as short-lived signed URLs.
4. **Who sees the number:** list every screen, API response, export and email that shows the NIK or ID photo. Other roles (sellers, landlords, drivers) normally need at most "verified: yes" and a masked number (last 4 digits). Log each admin view.
5. **Retention:** after verification, delete the file or move it to restricted archive storage with a stated period, keep only the result (verified, date, by whom), and make account deletion remove it. The privacy policy states the period.
6. **Logs and backups:** check that request logs, error trackers and analytics do not store the upload or the NIK, and that backups follow the same retention.

## Proving a fix
Re-run the helper: no public route, no unchecked download, no other-role exposure. Repeat step 2: signed out and user B get 403 or 404 for A's file and for guessed names; a verified user's file is gone after the retention step; the other role sees only a masked number.

## In the report
A table: upload point, where stored, served by (static route / bucket / checked route), name pattern, who can download (tested as signed out, user B, other role), retention, and where the ID number appears. A public or guessable ID file is Critical.
