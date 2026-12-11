# Open-source release check: full git history
**Phase:** B Security (and H before a repo goes public)
**Applies when:** the project is a git repository that is or may become public, is shared with outside people, or was ever pushed to a shared host.
**Helper:** `node <skill-dir>/scripts/tminus.mjs history-scan <repo-dir>`

Why it matters: deleting a file does not delete it from git. Anyone who clones a public repo can check out every old commit, including the one with the environment file (.env), the database or the customer list.

`security.md` asks for a full-history secret scan; this file adds the release decision and the cleanup plan.

## Steps
1. Run the helper. It reads `git log -p --all` (read-only) and reports secrets (known key formats and high-entropy values for *_KEY / *_SECRET / *_TOKEN / password, plus fallback values in code), .env, database, dump, key, credential and ID-document files ever committed, files in upload folders, personal data in added lines (emails that are not example/noreply, phone numbers, ID-like and card-like numbers) and author emails that are not noreply. Each hit has the commit, file and "still at HEAD". Values show only their first 4 characters and length.
2. Also run gitleaks or trufflehog on the full history if available; the helper's rules are a floor, not a full rule set.
3. Open every hit. Mark test fixtures and obvious fake data as false positives; seed data that looks like real people counts until the user says it is fake.
4. Verdict "safe to make public" only when all of these hold: no secret anywhere in history (rotated ones count as fixed only after rotation is confirmed), no .env, database, dump or upload files in history, no real personal data, the user accepts the author emails shown, and the license check below passes. Otherwise the verdict is "not yet" with the list.
5. Cleanup plan (ask the user before any step; it rewrites history): (a) rotate every exposed key at its provider first, because clones and forks keep the old history; (b) remove files and values with `git filter-repo` (`--path <file> --invert-paths`, `--replace-text`), on a fresh clone; (c) force-push every branch and tag, and ask collaborators to re-clone; (d) ask the git host to clear cached views and pull-request refs if the repo was ever public; (e) add the patterns to .gitignore and turn on secret scanning with push protection.
6. Add SECURITY.md (how to report a vulnerability, which versions get fixes) and a LICENSE file the user chose; check third-party licenses with the `licenses` helper.
7. CI: workflows that run on `pull_request_target` or that pass secrets to jobs triggered by fork pull requests leak them to anyone who opens a PR. Secrets go only to trusted events, and fork PRs run without them.

## Proving a fix
- Re-run the helper on a fresh clone after the rewrite: no secret or sensitive-file hits.
- Each rotated key: the old value is rejected by the provider (ask the user to confirm in the dashboard).

## In the report
A "History scan" table: commit, file, kind, still at HEAD, action (rotate / remove / accept), status; then the verdict line ("safe to make public: yes / not yet"). Never write full secret values in the report.
