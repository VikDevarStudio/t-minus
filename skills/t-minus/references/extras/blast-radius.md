# Breach blast radius
**Phase:** D Legal (data map, section 4.2b in `legal.md`); password and token storage feed B Security
**Applies when:** the app stores anything about people (a database, ORM models, a SQLite file, an uploads folder)
**Helper:** `node <skill-dir>/scripts/tminus.mjs blast-radius <project-dir>`

Why it matters: owners rarely know what a leak would cost their users. One plain sentence ("If this database leaked today: 412 users, ID numbers and home addresses in plain text, passwords as md5") turns vague risk into a clear fix list, and it is what a regulator and the breach notice will ask for.

The helper reads SQL `CREATE TABLE` strings, Django, Prisma, Mongoose, Sequelize, TypeORM and SQLAlchemy models, and any SQLite file read-only. It prints row counts and value shapes (bcrypt/argon2/pbkdf2 vs 32-hex md5, 40-hex sha1, plain text), never values. Severity: plain or md5/sha1 passwords CRITICAL; ID numbers, ID photos and bank/card numbers in plain text HIGH; health, location, children and stored codes/tokens MEDIUM; contact details LOW.

## Steps beyond the helper
1. Confirm each table in the code: is the password really written as shown (follow the write path to the INSERT/save)? Are "plain" fields encrypted somewhere the helper can't see (database-level encryption, a custom field class)?
2. For Postgres/MySQL or a remote database, get row counts yourself (`SELECT COUNT(*)` per table, counts only) or ask the owner. Never copy rows out.
3. Add what the helper can't see: backups and dumps in the repo or a bucket, log files with personal data, uploads in object storage, analytics or AI-provider copies (see `dataflow`).
4. Put one row per table in the data map (`legal.md` 4.2b) with the breach column filled in.
5. Show the radius shrink: list the fixes in order (hash passwords, hash and expire stored codes/tokens, encrypt or drop ID and bank numbers, drop fields the product doesn't need, delete old rows on a schedule) and the worst exposure after each one. Ask the owner which to do; dropping data is a product decision.
6. Breach readiness (Needs human): write down who decides and who notifies. Deadlines to check against the current official text: GDPR art. 33, 72 hours to the supervisory authority (art. 34: people affected without undue delay when high risk); Indonesia's UU PDP art. 46, 3 x 24 hours to the people affected and the authority. Other laws where users live (`legal.md` 4.2).
7. Draft a breach notice outline for the owner (draft only, never send): what happened and when, what data and roughly how many people, what was done, what people should do (change password, watch for phishing, block card), contact point, and the authority notified.

## Proving a fix
Re-run the helper: the table's severity drops (for example CRITICAL -> LOW after hashing). For hashing, also sign up a test user and check the stored value shape in a local database copy. For deleted columns, the migration has run and old values are gone from the local copy and from seed data.

## Report
A **Blast radius** section: the one-sentence headline, a table (table, rows, plain-text fields by kind, password scheme, severity), the shrink plan with the worst exposure after each fix, the notice deadlines marked "check current text", and the breach notice outline as a draft.
