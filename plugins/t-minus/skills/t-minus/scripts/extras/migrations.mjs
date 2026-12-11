// migrations: migration safety. Reads migration files (plain SQL, Prisma, Supabase, Django,
// Knex, Sequelize, TypeORM, Rails, Alembic, golang-migrate style up/down pairs) and flags
// steps that lose data, lock big tables or cannot be undone: DROP TABLE/COLUMN, RENAME,
// column type changes, NOT NULL added with no default, CREATE INDEX without CONCURRENTLY
// on Postgres, UPDATE/DELETE with no WHERE, RLS turned off, irreversible RunPython or
// RunSQL, and missing or empty down migrations. Static and read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';
import { matchClose } from './get-writes.mjs';

export const meta = {
  name: 'migrations',
  idea: '#53',
  kind: 'static',
  summary: 'Migration safety: DROP/RENAME/type change, NOT NULL without default, index without CONCURRENTLY, UPDATE/DELETE without WHERE, irreversible or missing down steps',
  usage: 'node tminus.mjs migrations <project-dir> [--json]',
};

const MIG = /(^|\/)(migrations?|migrate|alembic\/versions|versions|supabase\/migrations|prisma\/migrations|db\/migrate|database\/migrations|drizzle|sql\/migrations)\/|(^|\/)V\d+(?:_\d+)*__[\w-]+\.sql$|\.(up|down)\.sql$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|fixtures?|scripts\/extras)\//i;

function sqlOnly(t) { return t.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, ''); }

function sqlRules(sql, pg, created, at, add, ctx) {
  const stmts = [];
  let start = 0;
  for (let i = 0; i <= sql.length; i++) if (i === sql.length || sql[i] === ';') { const s = sql.slice(start, i); if (s.trim()) stmts.push({ s, idx: start + s.search(/\S/) }); start = i + 1; }
  for (const { s, idx } of stmts) {
    const one = s.replace(/\s+/g, ' ').trim();
    const line = at(idx);
    const show = excerpt(one, 80);
    let m;
    if ((m = /^DROP\s+(DATABASE|SCHEMA)\b/i.exec(one))) add('CRITICAL', line, ctx + 'drops a whole ' + m[1].toLowerCase() + ': ' + show, 'Never drop schemas in a migration; take a backup and do it by hand if it is really meant.');
    else if ((m = /^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([\w.\x22\x60]+)/i.exec(one)) && !created.has(m[1].replace(/[\x22\x60]/g, '').split('.').pop().toLowerCase())) add('HIGH', line, ctx + 'drops table ' + m[1] + ': every row is gone, and code still running from the last release breaks', 'Stop using the table in code first (one release), back it up, then drop it in a later release.');
    if (/\bDROP\s+COLUMN\b/i.test(one)) add('HIGH', line, ctx + 'drops a column (data lost, old code still reading it errors): ' + show, 'Release code that no longer reads or writes the column first; drop it in a later migration after a backup.');
    if (/\bRENAME\s+(COLUMN|TO)\b/i.test(one)) add('MEDIUM', line, ctx + 'renames a column or table (the running release still uses the old name during deploy): ' + show, 'Add the new column, write to both, backfill, switch reads, then drop the old one later (expand and contract).');
    if (/\bALTER\s+COLUMN\s+[\w\x22\x60]+\s+(?:SET\s+DATA\s+)?TYPE\b|\bMODIFY\s+(?:COLUMN\s+)?[\w\x22\x60]+\s+\w+|\bCHANGE\s+COLUMN\b/i.test(one)) add('MEDIUM', line, ctx + 'changes a column type (can rewrite and lock the whole table, and may fail or cut values): ' + show, 'Add a new column of the new type, backfill in batches, switch code, drop the old column later.');
    if (/\bSET\s+NOT\s+NULL\b/i.test(one)) add('MEDIUM', line, ctx + 'adds NOT NULL to an existing column (fails if any row is null, scans the table under lock): ' + show, 'Backfill nulls first; on Postgres add a CHECK (col IS NOT NULL) NOT VALID constraint, VALIDATE it, then set NOT NULL.');
    if ((m = /^ALTER\s+TABLE\s+(?:ONLY\s+)?(?:IF\s+EXISTS\s+)?([\w.\x22\x60]+)\s+ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?[\w\x22\x60]+\s+[^,]*\bNOT\s+NULL\b/i.exec(one)) && !/\bDEFAULT\b/i.test(one) && !created.has(m[1].replace(/[\x22\x60]/g, '').split('.').pop().toLowerCase())) add('HIGH', line, ctx + 'adds a NOT NULL column with no default to an existing table (fails on a table that has rows): ' + show, 'Add it nullable (or with a DEFAULT), backfill, then add NOT NULL.');
    if ((m = /^CREATE\s+(UNIQUE\s+)?INDEX\s+(?!CONCURRENTLY)(?:IF\s+NOT\s+EXISTS\s+)?[\w\x22\x60]*\s*ON\s+(?:ONLY\s+)?([\w.\x22\x60]+)/i.exec(one)) && pg && !created.has(m[2].replace(/[\x22\x60]/g, '').split('.').pop().toLowerCase())) add('MEDIUM', line, ctx + 'creates an index without CONCURRENTLY on an existing Postgres table (writes are blocked while it builds): ' + show, 'Use CREATE INDEX CONCURRENTLY in its own migration without a transaction (Prisma/Django/Rails each have a way to turn the transaction off).');
    if (/^ALTER\s+TABLE\b.*\bADD\s+CONSTRAINT\b.*\bFOREIGN\s+KEY\b/i.test(one) && pg && !/NOT\s+VALID/i.test(one)) add('LOW', line, ctx + 'adds a foreign key that is checked against every row under lock: ' + show, 'Add it NOT VALID, then VALIDATE CONSTRAINT in a second step.');
    if (/^(UPDATE\s+[\w.\x22\x60]+\s+SET\b|DELETE\s+FROM\s+[\w.\x22\x60]+)/i.test(one) && !/\bWHERE\b/i.test(one)) add('HIGH', line, ctx + 'changes or deletes every row (no WHERE): ' + show, 'Add the WHERE you meant, run it on a copy first, and back up before deploying.');
    if (/^TRUNCATE\b/i.test(one)) add('HIGH', line, ctx + 'empties a table: ' + show, 'Never truncate in a migration that runs in production; back up and do it by hand if needed.');
    if (/DISABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(one)) add('HIGH', line, ctx + 'turns row level security off: ' + show, 'Keep RLS on and fix the policy instead.');
    if (/^DROP\s+POLICY\b/i.test(one)) add('MEDIUM', line, ctx + 'drops an RLS policy (check a replacement is created): ' + show, 'Create the new policy in the same migration before dropping the old one.');
  }
}

export async function scan(root) {
  const findings = []; const notes = [];
  const all = textFiles(root, (rel) => !SKIP.test(rel) && /\.(sql|py|m?js|cjs|ts|rb|prisma|toml|json|ya?ml|cfg|ini)$/i.test(rel));
  const blob = all.filter((f) => /(^|\/)(package\.json|requirements[\w.-]*\.txt|schema\.prisma|settings\.py|knexfile\.\w+|config\.toml|database\.yml|alembic\.ini|docker-compose[\w.-]*\.ya?ml|ormconfig\.\w+|drizzle\.config\.\w+)$/.test(f.rel)).map((f) => f.text).join('\n');
  const pg = /provider\s*=\s*[\x22\x27]postgres|postgresql|psycopg|[\x22\x27]pg[\x22\x27]\s*:|client\s*:\s*[\x22\x27](pg|postgres)|adapter:\s*postgres|image:\s*postgres|supabase/i.test(blob) || all.some((f) => /(^|\/)supabase\/migrations\//.test(f.rel));
  const migs = all.filter((f) => MIG.test(f.rel) && !/(^|\/)__init__\.py$|migration_lock\.toml$/.test(f.rel));
  const mk = (f) => (sev, line, what, fix) => findings.push({ sev, file: f.rel, line, what, fix });
  const upFiles = new Set(migs.filter((f) => /\.up\.sql$/.test(f.rel)).map((f) => f.rel.replace(/\.up\.sql$/, '')));
  const downFiles = new Set(migs.filter((f) => /\.down\.sql$/.test(f.rel)).map((f) => f.rel.replace(/\.down\.sql$/, '')));
  for (const f of migs) {
    const add = mk(f); const t = f.text; const at = (i) => lineOf(t, i);
    if (f.rel.endsWith('.sql')) {
      if (/\.down\.sql$/.test(f.rel)) continue;
      const sql = sqlOnly(t);
      const created = new Set([...sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([\w.\x22\x60]+)/gi)].map((m) => m[1].replace(/[\x22\x60]/g, '').split('.').pop().toLowerCase()));
      sqlRules(sql, pg, created, at, add, '');
      if (/\.up\.sql$/.test(f.rel) && !downFiles.has(f.rel.replace(/\.up\.sql$/, ''))) add('LOW', 1, 'up migration with no matching .down.sql', 'Write the down step (or note why it cannot be undone and how to restore from backup).');
      continue;
    }
    if (f.rel.endsWith('.py') && /from\s+django\.db\s+import\s+migrations|class\s+Migration\(\s*migrations\.Migration/.test(t)) {
      const created = new Set([...t.matchAll(/CreateModel\(\s*name\s*=\s*[\x27\x22](\w+)/g)].map((m) => m[1].toLowerCase()));
      for (const m of t.matchAll(/migrations\.(RemoveField|DeleteModel|RenameField|RenameModel|AlterField|AddField|RunPython|RunSQL|AddIndex|AddConstraint)\(/g)) {
        const open = m.index + m[0].length - 1; const body = t.slice(open + 1, matchClose(t, open)); const all1 = m[0] + body + ')';
        const op = m[1]; const line = at(m.index); const model = ((/model_name\s*=\s*[\x27\x22](\w+)/.exec(body) || [])[1] || '').toLowerCase();
        if (op === 'RemoveField') add('HIGH', line, 'RemoveField drops a column and its data: ' + excerpt(all1, 80), 'Stop using the field in code first (one release), back up, then remove it.');
        if (op === 'DeleteModel') add('HIGH', line, 'DeleteModel drops a table and its data: ' + excerpt(all1, 80), 'Stop using the model first, back up, then delete it in a later release.');
        if (op === 'RenameField' || op === 'RenameModel') add('MEDIUM', line, op + ' renames in place (the running release breaks during deploy): ' + excerpt(all1, 80), 'Add, copy, switch, then remove (expand and contract), or deploy with downtime on purpose.');
        if (op === 'AlterField') add('LOW', line, 'AlterField may change type or nullability (can lock or rewrite the table): ' + excerpt(all1, 80), 'Run sqlmigrate on it and read the SQL; split risky changes into steps.');
        if (op === 'AddField' && !created.has(model) && !/null\s*=\s*True|default\s*=|ManyToManyField|preserve_default/.test(body)) add('HIGH', line, 'AddField adds a required column with no default to an existing table: ' + excerpt(all1, 80), 'Add it with null=True or a default, backfill, then make it required.');
        if ((op === 'AddIndex' || /db_index\s*=\s*True|unique\s*=\s*True/.test(op === 'AddField' ? body : '')) && pg && !created.has(model)) add('MEDIUM', line, 'index added on an existing Postgres table without AddIndexConcurrently: ' + excerpt(all1, 80), 'Use django.contrib.postgres.operations.AddIndexConcurrently in a migration with atomic = False.');
        if (op === 'RunPython') {
          const parts = body.split(/,(?![^(]*\))/).map((x) => x.trim()).filter((x) => x && !/^(hints|elidable|atomic)\s*=/.test(x));
          if (parts.length < 2 && !/reverse_code\s*=/.test(body)) add('MEDIUM', line, 'RunPython with no reverse function: this migration cannot be rolled back', 'Pass a reverse function (or migrations.RunPython.noop if undoing is truly a no-op).');
          else if (/RunPython\.noop/.test(body)) add('INFO', line, 'RunPython reverse is a no-op: rolling back leaves its rows and changes in place (' + excerpt(all1, 60) + ')', 'Fine for pure additions; if it seeds or rewrites data, write a real reverse.');
        }
        if (op === 'RunSQL') {
          if (!/reverse_sql\s*=/.test(body) && body.split(',').length < 2) add('MEDIUM', line, 'RunSQL with no reverse_sql: cannot be rolled back', 'Pass reverse_sql (or RunSQL.noop where that is honest).');
          const sql = [...body.matchAll(/[\x27\x22]{1,3}([\s\S]*?)[\x27\x22]{1,3}/g)].map((x) => x[1]).join(';\n');
          sqlRules(sql, pg, created, () => line, add, 'RunSQL ');
        }
      }
      continue;
    }
    if (/\.(m?js|cjs|ts)$/.test(f.rel) && /exports\.up|export\s+(?:async\s+)?function\s+up|async\s+up\s*\(|up\s*:\s*(?:async\s*)?\(|public\s+async\s+up\(/.test(t)) {
      for (const m of t.matchAll(/\.(dropTable|dropTableIfExists|dropColumn|dropColumns|removeColumn|renameColumn|renameTable|changeColumn|dropSchema)\s*\(/g)) {
        const sev = /drop|remove/i.test(m[1]) ? 'HIGH' : 'MEDIUM';
        const downAt = t.search(/exports\.down|export\s+(?:async\s+)?function\s+down|async\s+down\s*\(|down\s*:\s*(?:async\s*)?\(|public\s+async\s+down\(/);
        if (downAt >= 0 && m.index > downAt) continue; // inside down()
        add(sev, at(m.index), m[1] + ' ' + (sev === 'HIGH' ? 'removes data' : 'changes a column or name in place') + ': ' + excerpt(t.slice(m.index, m.index + 80).split('\n')[0], 70), sev === 'HIGH' ? 'Stop using it in code first, back up, then drop it in a later release.' : 'Use add-copy-switch-remove steps so the running release keeps working.');
      }
      for (const m of t.matchAll(/(?:knex\.raw|queryInterface\.sequelize\.query|queryRunner\.query|sql)\s*\(?\s*[\x27\x22\x60]([\s\S]*?)[\x27\x22\x60]/g)) sqlRules(m[1], pg, new Set(), () => at(m.index), add, 'raw SQL ');
      const down = /(?:exports\.down\s*=\s*(?:async\s*)?(?:function\s*)?\([^)]*\)\s*(?:=>)?\s*\{([\s\S]*?)\n\}|async\s+down\s*\([^)]*\)\s*(?::\s*Promise<void>)?\s*\{([\s\S]*?)\n\s*\})/.exec(t);
      if (!down && !/down/.test(t)) add('MEDIUM', 1, 'migration has no down step', 'Write the down step so a bad deploy can be rolled back.');
      else if (down && !(down[1] || down[2] || '').replace(/\/\/[^\n]*/g, '').trim().replace(/^return\s+Promise\.resolve\(\);?$/, '')) add('MEDIUM', at(down.index), 'down step is empty: rolling back does nothing', 'Undo what up() does, or throw with a message that says how to restore.');
      continue;
    }
    if (f.rel.endsWith('.rb') && /ActiveRecord::Migration/.test(t)) {
      for (const m of t.matchAll(/\b(remove_column|drop_table|rename_column|rename_table|change_column|change_column_null)\b[^\n]*/g)) add(/remove|drop/.test(m[1]) ? 'HIGH' : 'MEDIUM', at(m.index), m[0].trim(), 'Stop using it in code first and back up; use expand and contract for renames and type changes.');
      for (const m of t.matchAll(/\badd_index\b[^\n]*/g)) if (pg && !/algorithm:\s*:concurrently/.test(m[0])) add('MEDIUM', at(m.index), 'add_index without algorithm: :concurrently on Postgres: ' + m[0].trim(), 'Use algorithm: :concurrently with disable_ddl_transaction!.');
      for (const m of t.matchAll(/\badd_column\b[^\n]*null:\s*false[^\n]*/g)) if (!/default:/.test(m[0])) add('HIGH', at(m.index), 'add_column null: false with no default: ' + m[0].trim(), 'Add it nullable or with a default, backfill, then change_column_null.');
      if (/def\s+change/.test(t) && /remove_column\s+:\w+,\s*:\w+\s*$/m.test(t)) add('MEDIUM', 1, 'remove_column inside change without a type: cannot be reversed', 'Give remove_column the column type, or write up/down.');
      continue;
    }
    if (f.rel.endsWith('.py') && /def\s+upgrade\s*\(/.test(t)) {
      for (const m of t.matchAll(/op\.(drop_column|drop_table|alter_column|rename_table)\([^\n]*/g)) add(/drop/.test(m[1]) ? 'HIGH' : 'MEDIUM', at(m.index), m[0].trim(), 'Back up, stop using it in code first, and split renames/type changes into steps.');
      for (const m of t.matchAll(/op\.execute\(\s*[\x27\x22]{1,3}([\s\S]*?)[\x27\x22]{1,3}/g)) sqlRules(m[1], pg, new Set(), () => at(m.index), add, 'op.execute ');
      const dn = /def\s+downgrade\s*\([^)]*\)[^:]*:\s*\n((?:\s+[^\n]*\n?)*)/.exec(t);
      if (!dn || /^\s*(pass|\.\.\.)?\s*$/.test(dn[1].replace(/#[^\n]*/g, '').replace(/\x22\x22\x22[\s\S]*?\x22\x22\x22/g, ''))) add('MEDIUM', dn ? at(dn.index) : 1, 'downgrade() is empty: this migration cannot be rolled back', 'Write the downgrade, or raise with a note on restoring from backup.');
    }
  }
  if (!migs.length) notes.push('No migration files found. If the app changes its schema at start-up (CREATE TABLE IF NOT EXISTS, sync, db.create_all), adding or changing a column has no safe path: move to a migration tool before launch.');
  else notes.push('Migration files read: ' + migs.length + (pg ? ' (Postgres detected: lock rules applied)' : ' (no Postgres detected: CONCURRENTLY rules skipped)') + '. Prisma and Supabase migrations have no down step by design: keep a backup and a tested restore instead.');
  return { title: 'migrations (data-losing, locking and irreversible steps)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
