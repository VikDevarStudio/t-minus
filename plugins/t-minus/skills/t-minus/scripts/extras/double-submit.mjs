// double-submit: the impatient user test. Sends the same state-changing request
// N times at once and N times in quick succession to an app on this computer,
// then measures how many times its effect happened. Live check, loopback only.
// Sends nothing unless --yes-send is given.

import fs from 'node:fs';
import { args, assertLoopback, sameOrigin, render } from './_lib.mjs';

export const meta = {
  name: 'double-submit',
  idea: '#156',
  kind: 'live',
  summary: 'Send one write request 2-5 times at once and in a row (local app) and count how many times it took effect',
  usage: 'double-submit --base http://127.0.0.1:PORT --path /api/orders --body \x27{...}\x27 (--cookie ... | --headers \x27{...}\x27) (--check-url /api/orders/mine | --db app.db --table orders) --yes-send [--count 2] [--json]',
};

const HELP = 'double-submit (live, loopback only; sends writes only with --yes-send)\n\n  node tminus.mjs double-submit --base http://127.0.0.1:3000 --path /api/orders \\\n    --body \x27{\x22product_id\x22:1}\x27 --cookie \x27sid=...\x27 --check-url /api/orders/mine --yes-send\n\nRequest:  --method POST (default) --path <path> --body <json or text> | --body-file <file>\n          --headers \x27{\x22Authorization\x22:\x22Bearer ...\x22}\x27 --cookie \x27name=value\x27 --form (send the body as a form)\n          --count N (default 2, max 5) --mode both|parallel|sequential (default both) --gap-ms 60\nEffect probe (pick one):\n  --check-url <path> [--check-field a.b]   GET before and after; counts the JSON array length,\n                                           or the number or array at --check-field. Same credentials.\n  --db <sqlite file> --table <name> [--where \x22user_id = 3\x22]   row count, database opened read-only (Node 22+)\n  --db <sqlite file> --query \x22SELECT points FROM users WHERE id = 3\x22   first value of one SELECT (read-only)\n  --per-request <n>   expected change for one request (default 1; e.g. -100 for points spent)\nVerdict per round: created once / created N times / no effect seen.\nUse a local copy with throwaway data: every round really writes.';

function pick(obj, dotted) {
  let cur = obj;
  for (const k of String(dotted).split('.')) { if (cur == null) return undefined; cur = cur[k]; }
  return cur;
}

async function openDb(file) {
  try {
    const { DatabaseSync } = await import('node:sqlite');
    return new DatabaseSync(file, { readOnly: true });
  } catch (e) {
    throw new Error(('could not open ' + file + ' read-only with node:sqlite (needs Node 22+): ' + e.message));
  }
}

export async function run(argv) {
  const { opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + HELP + '\n')); return 0; }
  try {
    if (!opt.base || !opt.path || (!opt['check-url'] && !(opt.db && (opt.table || opt.query)))) { process.stderr.write(('' + HELP + '\n')); return 1; }
    const base = assertLoopback(String(opt.base));
    sameOrigin(String(opt.path), base);
    const method = String(opt.method || 'POST').toUpperCase();
    const count = Math.max(1, Math.min(5, parseInt(opt.count || '2', 10) || 2));
    const mode = String(opt.mode || 'both');
    const gap = Math.max(0, Math.min(2000, parseInt(opt['gap-ms'] || '60', 10) || 0));
    const per = Number(opt['per-request'] || 1) || 1;
    if (!opt['yes-send']) {
      process.stdout.write(('double-submit: nothing sent. This sends ' + method + ' ' + opt.path + ' ' + (mode === 'both' ? count * 2 : count) + ' times to ' + base.origin + ' and really writes. Re-run with --yes-send on a local copy with throwaway data.\n'));
      return 1;
    }
    if (opt.check && typeof opt.check === 'string') opt['check-url'] = opt.check;
    if (opt['check-url']) sameOrigin(String(opt['check-url']), base);

    const headers = {};
    if (opt.headers) Object.assign(headers, JSON.parse(String(opt.headers)));
    if (opt.cookie) headers.cookie = String(opt.cookie);
    let body;
    const raw = opt['body-file'] ? fs.readFileSync(String(opt['body-file']), 'utf8') : (typeof opt.body === 'string' ? opt.body : undefined);
    if (raw !== undefined && !['GET', 'HEAD'].includes(method)) {
      if (opt.form) { headers['content-type'] = headers['content-type'] || 'application/x-www-form-urlencoded'; body = raw.trim().startsWith('{') ? new URLSearchParams(JSON.parse(raw)).toString() : raw; } else { headers['content-type'] = headers['content-type'] || 'application/json'; body = raw; }
    }

    const probeHeaders = Object.fromEntries(Object.entries(headers).filter(([k]) => k.toLowerCase() !== 'content-type'));
    let db = null;
    if (opt.db) db = await openDb(String(opt.db));
    const where = opt.where ? (' WHERE ' + opt.where) : '';
    if (opt.query && !/^\s*select\b/i.test(String(opt.query))) throw new Error('--query must be one SELECT');
    if (opt.table && !/^[A-Za-z_][\w]*$/.test(String(opt.table))) throw new Error('--table must be a plain table name');
    const probe = async () => {
      if (db && opt.query) { const row = db.prepare(String(opt.query)).get(); return Number(row ? Object.values(row)[0] : NaN); }
      if (db) return Number(db.prepare(('SELECT COUNT(*) AS n FROM ' + opt.table + where)).get().n);
      const res = await fetch(sameOrigin(String(opt['check-url']), base), { headers: probeHeaders, redirect: 'manual' });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch { throw new Error(('--check-url returned ' + res.status + ', not JSON: ' + (text.slice(0, 100)))); }
      const v = opt['check-field'] ? pick(data, opt['check-field']) : data;
      if (Array.isArray(v)) return v.length;
      if (typeof v === 'number') return v;
      if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
      throw new Error(('--check-url gave ' + (Array.isArray(data) ? 'an array' : typeof data) + '; use --check-field to point at an array or a number'));
    };
    const send = async () => {
      const t0 = Date.now();
      try {
        const res = await fetch(sameOrigin(String(opt.path), base), { method, headers, body, redirect: 'manual' });
        const text = await res.text();
        return { status: res.status, ms: Date.now() - t0, body: text.slice(0, 120) };
      } catch (e) { return { status: 0, ms: Date.now() - t0, body: e.message }; }
    };

    const rounds = [];
    const doRound = async (kind) => {
      const before = await probe();
      let results = [];
      if (kind === 'parallel') results = await Promise.all(Array.from({ length: count }, send));
      else for (let i = 0; i < count; i++) { results.push(await send()); if (i < count - 1) await new Promise((ok) => setTimeout(ok, gap)); }
      await new Promise((ok) => setTimeout(ok, 300));
      const after = await probe();
      const delta = after - before;
      const times = Math.round((delta / per) * 100) / 100;
      const ok2xx = results.filter((r) => r.status >= 200 && r.status < 300).length;
      let verdict;
      if (times === 0) verdict = 'no effect seen';
      else if (times === 1) verdict = 'created once';
      else verdict = ('created ' + times + ' times');
      rounds.push({ kind, sent: count, statuses: results.map((r) => r.status), ok2xx, before, after, delta, times, verdict, sample: results[0].body });
    };
    if (mode === 'both' || mode === 'parallel') await doRound('parallel');
    if (mode === 'both' || mode === 'sequential') await doRound('sequential');

    const findings = []; const notes = [];
    for (const r of rounds) {
      const line = ('' + r.kind + ': sent ' + r.sent + ', statuses ' + (r.statuses.join(',')) + ', effect ' + r.before + ' -> ' + r.after + ' (delta ' + r.delta + '), verdict: ' + r.verdict);
      notes.push(line);
      if (r.times > 1) {
        findings.push({
          sev: r.kind === 'parallel' ? 'HIGH' : 'MEDIUM',
          file: ('' + method + ' ' + opt.path),
          what: ('' + (r.kind === 'parallel' ? ('' + r.sent + ' requests at once') : ('' + r.sent + ' requests ' + gap + ' ms apart')) + ' took effect ' + r.times + ' times (' + r.ok2xx + ' got 2xx)'),
          fix: r.kind === 'parallel'
            ? 'Make the write atomic: an idempotency key or unique constraint, or a conditional update (UPDATE ... WHERE balance >= x) inside one transaction.'
            : 'Accept an idempotency key (or dedupe on user + payload for a short window) and disable the button while the request runs.',
        });
      } else if (r.times === 0 && r.ok2xx > 0) {
        notes.push(('' + r.kind + ': the server answered 2xx but the probe saw no change; check that the probe counts the right thing (sample reply: ' + r.sample + ')'));
      }
      if (r.statuses.includes(0)) {
        findings.push({ sev: 'HIGH', file: ('' + method + ' ' + opt.path), what: ('' + r.kind + ': ' + (r.statuses.filter((x) => x === 0).length) + ' request(s) got no reply at all; the server may have crashed (check its log)'), fix: 'Find the crash in the server log; an async route that throws must not take the process down.' });
      } else if (r.ok2xx === 0) {
        notes.push(('' + r.kind + ': no request got 2xx (sample reply: ' + r.sample + '); fix the request (credentials, body) before reading the verdict'));
      }
    }
    if (db) db.close();
    notes.push('Repeats can be fine for some actions (two reviews, two messages): decide per endpoint. Confirm any duplicate in the database yourself.');
    return render({ title: ('double-submit ' + method + ' ' + opt.path), findings, notes, rounds }, !!opt.json);
  } catch (e) {
    process.stderr.write(('double-submit: ' + e.message + '\n'));
    return 1;
  }
}
