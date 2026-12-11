# Legal Lint: Policy Pages That Match the App
**Phase:** D Legal (with `legal.md`)
**Applies when:** the app has a privacy policy or terms page, or collects personal data or has accounts and does not have them yet
**Helper:** `node <skill-dir>/scripts/tminus.mjs legal-lint <project-dir>` (add `--today YYYY-MM-DD` to fix the date used for age checks)

## Why it matters
AI-written policy pages often keep template placeholders, example addresses, the wrong company name, an old date, or name none of the services the app really sends data to. A policy that does not match the app is worse than a short honest one: it is a false statement to users and reviewers.
The helper compares the legal pages with the code: placeholders and example domains, dead legal links (`href="#"`), missing pages while the app has sign-up, last-updated dates (missing, older than 12 months, in the future), very long sentences, no contact, services found in the code but not named (and named but not used), and data the app collects (phone, birth date, location, health, ID numbers) that the policy never mentions. It is a text lint, not legal advice.

## Manual steps
1. Read the whole policy once next to the data map from `legal.md`. Each data category and processor in the code should appear in plain words.
2. Confirm the company name, address and contact with the owner. Never invent them.
3. Check where users are. Laws differ by country and state (for example the EU GDPR or California's CCPA as amended by the CPRA); describe the requirement and say "check the current text before relying on it". Anything binding is Needs human: the owner or a lawyer signs off.

## Proving a fix
Re-run the helper: no placeholders, dates current, every service and data category named. Show the diff of the policy text.

## In the report
List the mismatches (what the code does, what the policy says) and the suggested wording. State clearly that this is not legal advice.
