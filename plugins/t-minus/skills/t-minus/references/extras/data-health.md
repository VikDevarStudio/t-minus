# Data Health: Is the Data Already Broken?
**Phase:** C Production readiness (with `operations.md` section 2 Database)
**Applies when:** the project has a SQLite file (or the user can give an export or a local copy of the database)
**Helper:** `node <skill-dir>/scripts/tminus.mjs data-health <project-dir>` (or `--db <file.sqlite>` for an export)

Why it matters: code reviews find the bug, the data shows whether it already happened. Orphaned rows, negative stock, "paid" orders with no payment reference and duplicate accounts are often the first proof of a race, a missing check or a fake payment path.

## Safety first
- Never run this on production without the owner's yes, and then only on a read-only replica or an export. The helper copies the file to a temporary folder and opens the copy read-only; it never writes to the original.
- It prints counts and one example id only. Emails are masked (a***@example.com) and no other stored values are printed. Keep it that way in the report.
- Needs Node 22.5 or newer (built-in `node:sqlite`). Postgres/MySQL: export to SQLite, or run the same checks as read-only SQL on a replica.

## What the helper checks
- Orphaned rows: declared foreign keys (often not enforced in SQLite) and `*_id` columns whose matching table has no such row.
- Negative values in money and stock columns (price, amount, total, stock, quantity, balance, points, credit, deposit, fee).
- Timestamps in the future in created/updated/paid-style columns.
- Duplicate emails when case is ignored.
- Rows with status paid/completed/success but no payment reference (or no paid time).
- NULLs in columns the code treats as required (Django fields without `null=True`, JS schemas with `required: true` / `allowNull: false`).

## Manual steps
1. Run the helper. For each finding, find the code path that could have produced it (a double refund, a race on stock, signup without lower-casing emails, a test page that marks bookings paid).
2. Ask the owner whether the database is demo data, a test copy or real data. Real data with "paid but no reference" must be checked against the payment provider dashboard by the owner.
3. Write the cleanup as a migration or a script the owner runs, never by hand on production.

## Proving a fix
- The code path is closed (a test shows the bad write is refused).
- A constraint stops it at the database level (`CHECK (stock >= 0)`, a unique index on `lower(email)`, `NOT NULL`, an enforced foreign key).
- Re-run the helper on a fresh export: the count is zero.

## In the report
A table: check, table.column, count, example id, likely cause, fix. Mark which counts come from demo data. Never paste stored personal values.
