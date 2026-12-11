# Redact: a share-safe copy of reports and logs
**Phase:** H Report (also any time a log, report or error dump is about to be shared)
**Applies when:** a report, log, error output or text export is going to someone outside the team: an issue tracker, a forum, a contractor, a support chat or a public repo.
**Helper:** `node <skill-dir>/scripts/tminus.mjs redact <file-or-folder> --out <new-path>`

Why it matters: audit reports and logs quote real values: keys from env files, customer emails and phone numbers, NIK, card numbers, server IPs, home addresses. Pasting one into an issue or a chat leaks them for good. Keys must then be rotated and people may need to be told.

## What the helper does
- Reads the file or folder and writes a redacted copy to `--out`. It never edits the original and refuses an `--out` that is the input itself or a non-empty folder (add `--force` to write into one).
- Masks, in this order: private key blocks (`-----BEGIN ... KEY-----`), passwords inside URLs, `Bearer` / `Basic` tokens, JWT-shaped strings, provider keys (`sk_live_`, `sk_test_`, `rk_`, `pk_live_`, `whsec_`, `sk-`, `AKIA`/`ASIA`, `ghp_` and other GitHub prefixes, `github_pat_`, `xox..-`, `AIza`, `glpat-`, SendGrid, npm, Midtrans server keys, Xendit keys), long values after names like key, token, secret, signature, password values, emails, labelled street addresses (`address:`, `alamat:`), card numbers that pass the Luhn check, 16-digit NIK, phone numbers (international `+..`, Indonesian `08...` and `62 8...`, and `555-123-4567` style), and IPv4 addresses except `127.x` and `0.0.0.0`.
- Each value becomes `[REDACTED:<kind>]`. The output lists the kinds and counts, and which files had hits, never the values.
- Skips images (screenshots must be redacted by hand), binary files and environment files (never opened or copied), and files over 20 MB, and says so.

## Manual steps
1. **Run it on the exact files you will share**, into a new folder, for example `redact .t-minus --out /tmp/share`.
2. **Read the copy.** Patterns miss names, free-text addresses with no label, internal hostnames, order numbers that identify a person, and secrets with no known shape. Search the copy for the project's domain, the owner's name and any customer you know appears.
3. **Screenshots:** crop or paint over names, emails, keys, NIK, addresses and tokens in the address bar by hand, and check the picture at full size. Blurring text can sometimes be reversed; use solid boxes.
4. **If a real key already left:** redaction does not help. Rotate the key at the provider, then check its usage logs.
5. **Keep the original private.** The redacted copy is what goes out; the original stays in `.t-minus/` (which should be git-ignored).

## Proving a fix
Plant known fake values (a fake `sk_live_` key, an email, `081234567890`, a Luhn-valid test card like 4111 1111 1111 1111, a 16-digit NIK, a public IP, an `alamat:` line) in a sample file, run the helper, and confirm each one is replaced and the count matches. Then search the copy for each planted value: none may remain.

## In the report
When a report or log was shared, say that a redacted copy was used, list the kinds and counts the helper printed, and note any screenshots that were redacted by hand.
