// t-minus report tool: decisions (idea #219, a report you can act on).
//   decisions page <dir>           writes .t-minus/decisions.html: Fix / Accept risk / Disagree per open finding
//   decisions import <file> <dir>  checks a downloaded decisions.json and merges it into .t-minus/decisions.json
//   decisions due <dir>            lists accepted risks past their expiry date (--today for tests)
// The page has no network code: its button saves decisions.json through the browser's
// own download. Writes only inside .t-minus/. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';
import { loadLedger, isOpen, sevOf, bySeverity, readJsonIf, redact, esc, isDate, todayOf, writeInside, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'decisions',
  idea: '#219',
  kind: 'report',
  summary: 'Local page to mark each open finding Fix / Accept risk (reason + expiry) / Disagree; import the saved decisions.json; list expired risks',
  usage: 'node tminus.mjs decisions page <project-dir> | import <decisions.json> <project-dir> | due <project-dir> [--today YYYY-MM-DD] [--json]',
};

const CHOICES = new Set(['fix', 'accept', 'disagree']);
const STORE = 'decisions.json';

export function loadStore(root) {
  const s = readJsonIf(path.join(root, '.t-minus', STORE));
  return s && Array.isArray(s.decisions) ? s : { version: 1, decisions: [] };
}

const t = (s, n) => esc(redact(String(s == null ? '' : s)).replace(/\s+/g, ' ').trim().slice(0, n || 160));

// Client script: plain ES5, no network calls. It builds decisions.json and hands it to the browser as a download.
const CLIENT = [
  '(function () {',
  '  var data = JSON.parse(document.getElementById("tm-data").textContent);',
  '  function collect() {',
  '    var list = []; var errs = [];',
  '    data.findings.forEach(function (f, i) {',
  '      var c = document.querySelector("input[name=c" + i + "]:checked");',
  '      if (!c || c.value === "none") return;',
  '      var reason = document.getElementById("r" + i).value.trim();',
  '      var exp = document.getElementById("e" + i).value;',
  '      var d = { id: f.id, choice: c.value, reason: reason };',
  '      if (c.value === "accept") { d.expires = exp; if (!reason || !exp) errs.push(f.id + ": Accept risk needs a reason and an expiry date"); }',
  '      if (c.value === "disagree" && !reason) errs.push(f.id + ": Disagree needs a reason");',
  '      list.push(d);',
  '    });',
  '    return { list: list, errs: errs };',
  '  }',
  '  document.getElementById("dl").addEventListener("click", function () {',
  '    var r = collect(); var msg = document.getElementById("msg");',
  '    if (r.errs.length) { msg.textContent = r.errs.join(" | "); return; }',
  '    var doc = { version: 1, tool: "t-minus decisions", ledger_commit: data.commit, made: new Date().toISOString().slice(0, 10), decisions: r.list };',
  '    var blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });',
  '    var a = document.createElement("a");',
  '    a.href = URL.createObjectURL(blob); a.download = "decisions.json";',
  '    document.body.appendChild(a); a.click();',
  '    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);',
  '    msg.textContent = "Saved " + r.list.length + " decision(s) as decisions.json in your downloads. Tell Claude in the chat, or run the import command shown above.";',
  '  });',
  '})();',
].join('\n');

export function page(root, opt = {}) {
  const { ledger } = loadLedger(root, opt);
  const open = ledger.findings.filter(isOpen).sort(bySeverity);
  const prev = new Map(loadStore(root).decisions.map((d) => [String(d.id), d]));
  const data = { commit: String(ledger.commit || ''), findings: open.map((f) => ({ id: String(f.id || '') })) };
  const rows = open.map((f, i) => {
    const p = prev.get(String(f.id)) || {};
    const radio = (v, label) => '<label><input type="radio" name="c' + i + '" value="' + v + '"' + ((p.choice || 'none') === v ? ' checked' : '') + '> ' + label + '</label>';
    return '<tr><td><b>' + t(f.id, 30) + '</b><br><span class="sev">' + sevOf(f) + '</span></td><td>' + t(f.title, 200) + '<div class="muted">' + t(f.area, 30) + ' &middot; ' + t(f.status || 'Open', 30) + '</div></td>'
      + '<td class="ch">' + radio('none', 'Undecided') + radio('fix', 'Fix') + radio('accept', 'Accept risk') + radio('disagree', 'Disagree') + '</td>'
      + '<td><input id="r' + i + '" type="text" placeholder="Reason (needed for Accept and Disagree)" value="' + esc(p.reason || '') + '" maxlength="500">'
      + '<label class="muted">Accept until <input id="e' + i + '" type="date" value="' + esc(isDate(p.expires) ? p.expires : '') + '"></label></td></tr>';
  }).join('\n');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const html = [
    '<!doctype html>', '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>t-minus decisions</title>',
    '<style>body{font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f6f7f9;color:#111827}main{max-width:1100px;margin:0 auto;padding:20px}',
    'table{border-collapse:collapse;width:100%;background:#fff}td{border:1px solid #e5e7eb;padding:8px;vertical-align:top}.muted{color:#4b5563;font-size:13px;display:block;margin-top:4px}',
    '.sev{font-size:12px;color:#4b5563}.ch label{display:block;white-space:nowrap}input[type=text]{width:100%;box-sizing:border-box;padding:4px}',
    'button{font-size:16px;padding:8px 16px;margin:14px 0;cursor:pointer}#msg{font-weight:600}code{background:#eef;padding:1px 4px}</style></head><body><main>',
    '<h1>Decide on each open finding</h1>',
    '<p>For each finding pick <b>Fix</b> (fix mode will fix it), <b>Accept risk</b> (give a reason and a date when it comes back for review), or <b>Disagree</b> (say why; the next run re-tests the claim and records what it saw). Leave it Undecided to skip it.</p>',
    '<p class="muted">This page sends nothing anywhere. The button saves a decisions.json file through your browser. Then tell Claude, or run <code>node &lt;skill-dir&gt;/scripts/tminus.mjs decisions import &lt;downloaded decisions.json&gt; &lt;project-dir&gt;</code>.</p>',
    open.length ? '<table><tr><td><b>Finding</b></td><td><b>What</b></td><td><b>Decision</b></td><td><b>Reason and date</b></td></tr>\n' + rows + '\n</table>' : '<p>No open findings in the ledger.</p>',
    '<button id="dl" type="button">Save decisions.json</button> <span id="msg" role="status"></span>',
    '<script type="application/json" id="tm-data">' + json + '</script>',
    '<script>\n' + CLIENT + '\n</script>',
    '</main></body></html>', '',
  ].join('\n');
  return { count: open.length, html };
}

export function validate(doc, ledger, today) {
  const errors = []; const warnings = [];
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.decisions)) return { errors: ['the file is not a decisions.json (it needs a "decisions" list)'], warnings, list: [] };
  if (doc.decisions.length > 2000) return { errors: ['too many decisions in one file (over 2000)'], warnings, list: [] };
  const byId = new Map(ledger.findings.map((f) => [String(f.id), f]));
  const list = [];
  doc.decisions.forEach((d, i) => {
    const where = 'decision ' + (i + 1);
    if (!d || typeof d !== 'object') { errors.push(where + ' is not an object'); return; }
    const id = String(d.id || '');
    const choice = String(d.choice || '').toLowerCase();
    const reason = typeof d.reason === 'string' ? d.reason.trim().slice(0, 1000) : '';
    if (!byId.has(id)) { errors.push(where + ': ' + (id || 'no id') + ' is not a finding in the ledger'); return; }
    if (!CHOICES.has(choice)) { errors.push(id + ': choice must be fix, accept or disagree'); return; }
    const row = { id, choice, reason };
    if (choice === 'accept') {
      if (!reason) errors.push(id + ': Accept risk needs a reason');
      if (!isDate(d.expires)) errors.push(id + ': Accept risk needs an expiry date like 2027-03-01');
      else if (d.expires <= today) errors.push(id + ': the expiry date ' + d.expires + ' is not in the future');
      row.expires = d.expires;
      if (sevOf(byId.get(id)) === 'CRITICAL') warnings.push(id + ' is CRITICAL; the gate never allows a Go with an accepted CRITICAL, so this stays a No-Go.');
    }
    if (choice === 'disagree' && !reason) errors.push(id + ': Disagree needs a reason');
    list.push(row);
  });
  return { errors, warnings, list };
}

export function importFile(file, root, opt = {}) {
  const { ledger } = loadLedger(root, opt);
  const today = todayOf(opt);
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error('no file at ' + abs);
  if (fs.statSync(abs).size > 1000000) throw new Error('the file is over 1 MB; a decisions.json is much smaller');
  let doc;
  try { doc = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch (e) { throw new Error('the file is not valid JSON (' + e.message + ')'); }
  const v = validate(doc, ledger, today);
  if (v.errors.length) return { ok: false, ...v };
  const store = loadStore(root);
  const map = new Map(store.decisions.map((d) => [String(d.id), d]));
  for (const d of v.list) map.set(d.id, { ...d, decided: today });
  const merged = { version: 1, updated: today, decisions: [...map.values()].sort((a, b) => String(a.id).localeCompare(String(b.id))) };
  writeInside(root, STORE, JSON.stringify(merged, null, 2) + '\n');
  return { ok: true, ...v, merged: merged.decisions.length };
}

export function due(root, opt = {}) {
  const today = todayOf(opt);
  const rows = [];
  for (const d of loadStore(root).decisions) if (d.choice === 'accept' && isDate(d.expires) && d.expires < today) rows.push({ id: d.id, expires: d.expires, reason: d.reason || '', from: STORE });
  try {
    const { ledger } = loadLedger(root, opt);
    for (const f of ledger.findings) if (/^accepted$/i.test(String(f.status || '')) && isDate(f.expires) && f.expires < today && !rows.some((r) => r.id === f.id)) rows.push({ id: f.id, expires: f.expires, reason: f.reason || '', from: 'ledger' });
  } catch { /* no ledger: decisions.json alone */ }
  return { today, expired: rows };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help || !pos[0]) { help(meta); return opt.help ? 0 : 1; }
  const sub = pos[0];
  try {
    if (sub === 'page') {
      const root = path.resolve(pos[1] || '.');
      const r = page(root, opt);
      const file = writeInside(root, 'decisions.html', r.html);
      out(opt.json ? JSON.stringify({ tool: 't-minus decisions', file, open: r.count }, null, 2)
        : 't-minus decisions: wrote ' + path.relative(root, file) + ' with ' + r.count + ' open finding' + (r.count === 1 ? '' : 's') + '. Open it in a browser, decide, and press "Save decisions.json".');
      return 0;
    }
    if (sub === 'import') {
      if (!pos[1]) { process.stderr.write('decisions: usage: decisions import <decisions.json> <project-dir>\n'); return 1; }
      const root = path.resolve(pos[2] || '.');
      const r = importFile(pos[1], root, opt);
      if (opt.json) { out(JSON.stringify({ tool: 't-minus decisions import', ...r }, null, 2)); return r.ok ? 0 : 1; }
      if (!r.ok) { out(['t-minus decisions: nothing was saved; fix these and save again:', ...r.errors.map((e) => '  - ' + e)].join('\n')); return 1; }
      const c = { fix: 0, accept: 0, disagree: 0 };
      for (const d of r.list) c[d.choice]++;
      out(['t-minus decisions: merged ' + r.list.length + ' decision' + (r.list.length === 1 ? '' : 's') + ' into .t-minus/decisions.json (' + c.fix + ' fix, ' + c.accept + ' accept, ' + c.disagree + ' disagree; ' + r.merged + ' stored in all).', ...r.warnings.map((w) => '  warning: ' + w)].join('\n'));
      return 0;
    }
    if (sub === 'due') {
      const root = path.resolve(pos[1] || '.');
      const r = due(root, opt);
      if (opt.json) out(JSON.stringify({ tool: 't-minus decisions due', ...r }, null, 2));
      else if (!r.expired.length) out('t-minus decisions: no accepted risk is past its expiry date (' + r.today + ').');
      else out(['t-minus decisions: ' + r.expired.length + ' accepted risk' + (r.expired.length === 1 ? ' is past expiry and counts' : 's are past expiry and count') + ' as open again:', ...r.expired.map((x) => '  ' + x.id + ' expired ' + x.expires + (x.reason ? ' (accepted because: ' + redact(x.reason).slice(0, 100) + ')' : ''))].join('\n'));
      return r.expired.length ? 2 : 0;
    }
    process.stderr.write('decisions: unknown subcommand ' + sub + '. Use page, import or due.\n');
    return 1;
  } catch (e) { return fail('decisions', e); }
}
