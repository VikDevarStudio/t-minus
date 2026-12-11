// t-minus extra check: data-health (idea #185, "data health scan").
// Read-only health check of a local SQLite database file: orphaned rows (declared
// foreign keys and *_id columns), negative money or stock values, timestamps in the
// future, duplicate emails ignoring case, rows marked paid with no payment reference,
// and NULLs in columns the code treats as required. Works on a temporary copy opened
// read-only (node:sqlite, Node 22.5 or newer). Prints counts and one example id only;
// emails are masked and no other stored values are printed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { args, render, walk, textFiles } from './_lib.mjs';

export const meta = {
  name: 'data-health',
  idea: '#185',
  kind: 'static',
  summary: 'Read-only SQLite health check: orphans, negative money/stock, future timestamps, duplicate emails, paid without reference, NULL in required columns',
  usage: 'node tminus.mjs data-health <project-dir> [--db <file.sqlite>] [--json]',
};

const MONEY = /(^|_)(price|prices|amount|total|subtotal|stock|qty|quantity|balance|points|credit|credits|deposit|fee|cost)(_|$)|^(price|amount|total|stock|quantity|balance|points|credit)/i;
const PAST_TIME = /(^|_)(created|updated|paid|deleted|sent|logged|joined|signed|confirmed|submitted|completed|refunded|verified|last_login|date_joined)(_at|_on|_date|$)|^(created|updated|paid)/i;
const EMAIL_COL = /^(e_?mail|email_address|user_email)$/i;
const STATUS_COL = /^(status|payment_status|state|payment_state)$/i;
const REF_COL = /(payment|transaction|txn|charge|intent|midtrans|stripe|invoice|receipt|gateway|provider|snap|order)_?(id|ref|reference|token|no|number)$|^(payment_ref|transaction_id|paid_reference)$/i;
const PAID = ['paid', 'completed', 'complete', 'success', 'succeeded', 'settled', 'settlement', 'captured'];
const DB_EXT = /\.(db|sqlite|sqlite3)$/i;

const q = (n) => '"' + String(n).replace(/"/g, '""') + '"';
export function maskEmail(e) { const s = String(e || ''); const at = s.indexOf('@'); return at < 1 ? '***' : s[0] + '***' + s.slice(at); }

async function openSqlite(file) {
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) { if (/SQLite/i.test(String(w && w.message || w))) return; return orig.call(process, w, ...rest); };
  try { const mod = await import('node:sqlite'); return new mod.DatabaseSync(file, { readOnly: true }); } finally { process.emitWarning = orig; }
}

// Columns the code treats as required: Django model fields without null=True,
// and JS schema fields with required: true / allowNull: false / .notNull().
function requiredFromCode(root) {
  const req = new Map(); // table(lower) or '*' -> Set(columns)
  const put = (t, c) => { if (!req.has(t)) req.set(t, new Set()); req.get(t).add(c); };
  for (const { rel, text } of textFiles(root, (r) => /(^|\/)models\.py$|\.(m?js|ts)$/.test(r) && !/(^|\/)(public|static|tests?)\//.test(r))) {
    if (rel.endsWith('models.py')) {
      const app = rel.split('/').slice(-2, -1)[0] || '';
      for (const cm of text.matchAll(/^class\s+(\w+)\s*\(([^)]*Model[^)]*)\)\s*:([\s\S]*?)(?=^class\s|(?![\s\S]))/gm)) {
        const dt = /db_table\s*=\s*[\x27\x22](\w+)/.exec(cm[3]);
        const table = (dt ? dt[1] : app + '_' + cm[1]).toLowerCase();
        for (const f of cm[3].matchAll(/^\s+(\w+)\s*=\s*models\.(\w+)\(([^\n]*)/gm)) {
          if (/null\s*=\s*True/.test(f[3]) || /ManyToMany/.test(f[2])) continue;
          put(table, /ForeignKey|OneToOne/.test(f[2]) ? f[1] + '_id' : f[1]);
        }
      }
    } else {
      for (const m of text.matchAll(/\b(\w+)\s*:\s*\{[^{}]{0,200}?(?:required\s*:\s*true|allowNull\s*:\s*false)/g)) put('*', m[1]);
      for (const m of text.matchAll(/\b(\w+)\s*:\s*\w+\([\x27\x22]?\w*[\x27\x22]?\)[\w().]*\.notNull\(\)/g)) put('*', m[1]);
    }
  }
  return req;
}

function parseTime(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' || typeof v === 'bigint' || /^\d{9,13}$/.test(String(v))) { const n = Number(v); return n > 1e12 ? n : n * 1000; }
  const t = Date.parse(String(v).replace(' ', 'T')); return Number.isNaN(t) ? null : t;
}

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  let dbs = [];
  if (opt.db && opt.db !== true) dbs = [path.resolve(opt.db)];
  else dbs = walk(root).filter((r) => DB_EXT.test(r)).map((r) => path.join(root, r));
  if (!dbs.length) return { title: 'data-health', findings, notes: ['No SQLite file found (*.db, *.sqlite, *.sqlite3). Pass --db <file> for an export or a local copy. Postgres/MySQL: export a copy to SQLite or run the same checks as read-only SQL on a replica.'] };
  const required = requiredFromCode(root);
  for (const dbFile of dbs.slice(0, 3)) {
    const label = path.relative(root, dbFile).startsWith('..') ? path.basename(dbFile) : path.relative(root, dbFile);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-dh-'));
    const copy = path.join(tmp, 'copy.sqlite');
    let db;
    try {
      fs.copyFileSync(dbFile, copy);
      for (const sfx of ['-wal', '-shm']) if (fs.existsSync(dbFile + sfx)) fs.copyFileSync(dbFile + sfx, copy + sfx);
      db = await openSqlite(copy);
    } catch (e) {
      notes.push(label + ': could not open (' + e.message + '). node:sqlite needs Node 22.5 or newer.');
      fs.rmSync(tmp, { recursive: true, force: true }); continue;
    }
    const add = (sev, what, fix) => findings.push({ sev, file: label, what, fix });
    try {
      const tables = db.prepare('SELECT name FROM sqlite_master WHERE type = \x27table\x27 AND name NOT LIKE \x27sqlite_%\x27').all().map((r) => r.name);
      const lower = new Map(tables.map((t) => [t.toLowerCase(), t]));
      const cols = new Map(tables.map((t) => [t, db.prepare('PRAGMA table_info(' + q(t) + ')').all()]));
      const idCol = (t) => { const c = cols.get(t); const pk = c.find((x) => x.pk === 1); return pk ? pk.name : 'rowid'; };
      const one = (sql, ...p) => { try { return db.prepare(sql).get(...p); } catch { return null; } };
      let rowsTotal = 0;
      for (const t of tables) rowsTotal += Number((one('SELECT count(*) AS n FROM ' + q(t)) || {}).n || 0);
      notes.push(label + ': ' + tables.length + ' tables, ' + rowsTotal + ' rows (read from a temporary read-only copy).');
      // 1. orphans
      for (const t of tables) {
        const fks = db.prepare('PRAGMA foreign_key_list(' + q(t) + ')').all();
        const done = new Set();
        const check = (from, parent, to, declared) => {
          if (!lower.has(parent.toLowerCase())) return; const P = lower.get(parent.toLowerCase());
          const r = one('SELECT count(*) AS n, min(c.' + q(idCol(t)) + ') AS ex FROM ' + q(t) + ' c WHERE c.' + q(from) + ' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ' + q(P) + ' p WHERE p.' + q(to) + ' = c.' + q(from) + ')');
          if (r && Number(r.n) > 0) add('MEDIUM', t + '.' + from + ': ' + r.n + ' orphaned row(s) pointing at a missing ' + P + '.' + to + (declared ? ' (declared foreign key, not enforced)' : ' (no declared foreign key)') + '. Example ' + idCol(t) + ' ' + r.ex + '.', 'Find how they were created (deletes without cascade, imports), fix or remove them in a migration, then add or enforce the foreign key (PRAGMA foreign_keys = ON for SQLite, ON DELETE rules).');
        };
        for (const f of fks) { done.add(f.from); check(f.from, f.table, f.to || 'id', true); }
        for (const c of cols.get(t)) {
          const m = /^(\w+?)_?[iI]d$/.exec(c.name); if (!m || done.has(c.name) || c.pk) continue;
          const base = m[1].replace(/_$/, '').toLowerCase(); if (!base) continue;
          const cand = tables.find((x) => [base, base + 's', base + 'es'].includes(x.toLowerCase())) || tables.find((x) => new RegExp('_' + base + 's?$', 'i').test(x)) || (base === 'user' || base === 'tenant' || base === 'owner' || base === 'author' ? tables.find((x) => /(^|_)users?$/i.test(x)) : null);
          if (cand && cand !== t) check(c.name, cand, idCol(cand), false);
        }
      }
      for (const t of tables) for (const c of cols.get(t)) {
        const name = c.name; const id = idCol(t);
        // 2. negative money / stock
        if (MONEY.test(name) && !/(^|_)(id|code|type|currency)$/i.test(name)) {
          const r = one('SELECT count(*) AS n, min(' + q(id) + ') AS ex FROM ' + q(t) + ' WHERE typeof(' + q(name) + ') IN (\x27integer\x27, \x27real\x27) AND ' + q(name) + ' < 0');
          if (r && Number(r.n) > 0) add('HIGH', t + '.' + name + ': ' + r.n + ' negative value(s). Example ' + id + ' ' + r.ex + '.', 'Find the code path that allowed it (a negative quantity, a double refund, a race on stock or points), reject it on the server, and add a CHECK (' + name + ' >= 0) constraint after cleaning the rows.');
        }
        // 3. future timestamps
        if (PAST_TIME.test(name)) {
          let n = 0; let ex = null; const limit = Date.now() + 36 * 3600 * 1000;
          try { for (const row of db.prepare('SELECT ' + q(id) + ' AS i, ' + q(name) + ' AS v FROM ' + q(t) + ' WHERE ' + q(name) + ' IS NOT NULL LIMIT 50000').all()) { const ms = parseTime(row.v); if (ms && ms > limit) { n++; if (ex == null) ex = row.i; } } } catch { /* skip */ }
          if (n) add('LOW', t + '.' + name + ': ' + n + ' timestamp(s) in the future. Example ' + id + ' ' + ex + '.', 'Check for time-zone bugs or client-supplied dates; set these on the server (now) and never trust a date from the request.');
        }
        // 4. duplicate emails ignoring case
        if (EMAIL_COL.test(name)) {
          const dup = (() => { try { return db.prepare('SELECT lower(trim(' + q(name) + ')) AS e, count(*) AS n, min(' + q(id) + ') AS ex FROM ' + q(t) + ' WHERE ' + q(name) + ' IS NOT NULL AND ' + q(name) + ' <> \x27\x27 GROUP BY e HAVING n > 1').all(); } catch { return []; } })();
          if (dup.length) add('MEDIUM', t + '.' + name + ': ' + dup.length + ' email(s) used by more than one row when case is ignored (' + dup.reduce((s, d) => s + Number(d.n), 0) + ' rows). Example ' + id + ' ' + dup[0].ex + ' (' + maskEmail(dup[0].e) + ').', 'Normalise emails to lower case on signup and login, merge or contact the duplicates, then add a unique index on lower(' + name + ').');
        }
        // 6. NULL in columns the code treats as required
        const reqSet = new Set([...(required.get(t.toLowerCase()) || []), ...(required.get('*') || [])]);
        if (reqSet.has(name) && !c.pk) {
          const r = one('SELECT count(*) AS n, min(' + q(id) + ') AS ex FROM ' + q(t) + ' WHERE ' + q(name) + ' IS NULL');
          if (r && Number(r.n) > 0) add('MEDIUM', t + '.' + name + ': ' + r.n + ' NULL value(s) in a column the code treats as required. Example ' + id + ' ' + r.ex + '.', 'Find how the rows were written (raw SQL, an old version, an import), fill or remove them, then make the column NOT NULL in a migration.');
        }
      }
      // 5. paid without a payment reference
      for (const t of tables) {
        const cs = cols.get(t).map((c) => c.name);
        const st = cs.find((c) => STATUS_COL.test(c)); if (!st) continue;
        const refs = cs.filter((c) => REF_COL.test(c)); const paidAt = cs.find((c) => /^paid_(at|on|date)$/i.test(c));
        if (!refs.length && !paidAt) continue;
        const cond = refs.length ? refs.map((r) => '(' + q(r) + ' IS NULL OR ' + q(r) + ' = \x27\x27)').join(' AND ') : q(paidAt) + ' IS NULL';
        const r = one('SELECT count(*) AS n, min(' + q(idCol(t)) + ') AS ex FROM ' + q(t) + ' WHERE lower(' + q(st) + ') IN (' + PAID.map((x) => '\x27' + x + '\x27').join(', ') + ') AND ' + cond);
        if (r && Number(r.n) > 0) add('HIGH', t + ': ' + r.n + ' row(s) with ' + st + ' = paid but no ' + (refs.length ? refs.join('/') : paidAt) + '. Example ' + idCol(t) + ' ' + r.ex + '.', 'Only the verified payment webhook may set paid, and it must store the provider reference. Check these rows against the payment provider dashboard before trusting them.');
      }
    } finally { try { db.close(); } catch { /* closed */ } fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  if (dbs.length > 3) notes.push((dbs.length - 3) + ' more database file(s) not checked (pass --db).');
  notes.push('Counts and one example id only; emails are masked. Never run this against production without the owner\x27s yes, and then only on a read-only replica or an export.');
  return { title: 'data-health', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n  --db <file>  a SQLite file or export (default: *.db, *.sqlite, *.sqlite3 in the project)\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
