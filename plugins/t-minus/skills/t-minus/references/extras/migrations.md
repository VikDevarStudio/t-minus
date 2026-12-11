# Migrations: Changes That Lose Data or Lock Tables
**Phase:** C Production readiness (with `operations.md` section 2 Database)
**Applies when:** the project has database migrations (SQL files, Django, Alembic, Prisma, Knex, Sequelize, TypeORM, Rails, Supabase, Flyway)
**Helper:** `node <skill-dir>/scripts/tminus.mjs migrations <project-dir>`

## Why it matters
A migration runs once, on real data, often during a deploy. Dropping a column, adding a required column with no default, or building an index the slow way can lose data or lock a busy table for minutes. A migration with no way back turns a bad deploy into a restore from backup.
The helper reads migration files and lists drops (database, schema, table, column), renames and type changes, `NOT NULL` without a default, Postgres index builds without `CONCURRENTLY`, foreign keys without `NOT VALID`, `UPDATE` or `DELETE` with no `WHERE`, `TRUNCATE`, row level security turned off or policies dropped, Django and Alembic data steps with no reverse, and missing or empty down migrations.

## Manual steps
1. For each drop or rename: is the old column still read by the running code? Deploy in steps (stop using it, deploy, then drop).
2. For required columns and type changes: count rows on a production-sized copy and test the migration time there, never on production.
3. Check that a recent backup exists and that a restore has been tried (see `operations.md`).
4. Run the newest migrations forward and back on a local copy with realistic data.

## Proving a fix
Forward and backward runs succeed on a local copy; the data count before and after matches; the helper no longer reports HIGH for the changed files.

## In the report
One finding per risky operation: file and line, what can be lost or locked, and the safer sequence. Note which migrations already ran in production (they cannot be edited, only followed by a new one).
