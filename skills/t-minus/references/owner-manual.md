# Owner's manual: a plain-language guide to this app

Part of the t-minus skill. Read this when the owner runs **manual** mode, or asks "how does my app actually work?"

Many AI-built apps have an owner who never read most of the code. When something breaks, a price changes or a new developer joins, they don't know where to look, which files are dangerous to touch, or what they pay for. This mode writes a short manual from the code, in plain words.

## What this mode may change

- **Reads** the code and config. Changes no code.
- **Writes** `OWNER_MANUAL.md` at the repo root (or `docs/`, or where the owner asks).
- **Needs the owner's yes:** adding a pointer to the manual or the "careful files" list into `CLAUDE.md` or `AGENTS.md` (show the exact lines first).
- Never writes secret values, real user data, or personal contact details into the manual. Env variables appear by name only.

## How to write it

- Every statement points to a file (`server.js:40`) so it can be checked. If you're not sure, write "not sure" and why; never fill a gap with a guess.
- Plain words first, the technical word in brackets the first time, then in the glossary.
- Date and commit at the top; the manual describes that commit.
- Write in the language the owner writes to you in.
- Aim for 2 to 4 pages. Link to `LAUNCH_AUDIT_REPORT.md` for problems instead of repeating them.

## Sections

1. **What this app is** in three sentences: who uses it, what they do, how it makes money.
2. **One-page picture:** a Mermaid diagram of users, the app's parts, the data stores and the outside services. Keep it under about 15 boxes.

```mermaid
flowchart LR
  Customer -->|browser| Web[Web app]
  Owner -->|browser| Admin[Admin pages]
  Web --> API[Server: server.js]
  Admin --> API
  API --> DB[(Database: SQLite file)]
  API --> Pay[Payment provider]
  API --> Mail[Email service]
```

3. **The parts:** a table of folder or file, what it does in plain words, and who it serves (customers, owner, staff, background job).
4. **Who can do what:** each role and its powers, and where that is checked in the code.
5. **Where the data lives:** each store (database, file storage, the provider's dashboard, browser storage, logs), what is kept there, which region if the config says, how it is backed up, and how long it is kept.
6. **Outside services and their costs:** name, what it does here, the env variable names it uses, who pays, a cost estimate from the provider's official pricing page with the date (or "Unverified"), and what breaks if it goes down or the bill isn't paid. Use the `services` extra as a starting list and `unit-economics.md` for numbers.
7. **Five files never to let an AI rewrite carelessly.** Pick the five most dangerous for this app, usually from: login and sessions, payments and webhooks, data-access rules (ownership checks, row-level policies, security rules), database schema and migrations, and deploy or secret configuration. For each: what it protects, what a careless rewrite could break (in one sentence), and the safe way to change it ("ask for a test that tries the attack first; run the proof tests after").
8. **To change X, look here:** a table of everyday changes and where they live. Pick what applies: prices and plans, email text, logo, colours and fonts, opening hours or delivery areas, terms and privacy pages, adding an admin, adding a form field, a new language.
9. **Running, deploying and rolling back:** the exact commands to run it locally and run the tests (in the owner's shell; see Windows-first commands in `run-control.md`), how a change reaches the live site, and how to go back to the last good version.
10. **When something breaks:** where the logs are, who to tell, and that **incident** mode exists.
11. **Glossary:** up to 20 terms that appear in this manual or the report, each in one plain sentence (for example environment variable, migration, webhook, row-level security, API key, deploy, rollback).

## Done when

Every section is filled or marked not applicable, every claim has a file reference, the diagram matches the parts table, and the owner can answer "where do I change the price?" from the manual alone.
