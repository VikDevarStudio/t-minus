// t-minus report tool: catalog (idea #172, a structured check catalog).
// Indexes every checklist bullet in the skill's own references (lines starting with
// "- " under a heading in references/**/*.md) with a stable id:
//   <file slug>.<heading slug>.<first 6 hex of SHA-256 of the bullet text>
// (idea numbers like "(#30)" are left out of the heading slug, so renumbering doesn't move ids)
// so a finding or control can name the check it came from ("check": "<id>").
//   catalog [list] [skill-dir]          JSON index on stdout
//   catalog stats [skill-dir]           totals per file
//   catalog count --ledger <file>       how many catalog items the ledger gives a status to
// Runs on the skill folder (default: this skill), not on an app. Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';
import { SKILL_DIR, sha256, slug, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'catalog',
  idea: '#172',
  kind: 'report',
  summary: 'Index every checklist bullet in the skill\x27s references with a stable id; stats per file; count how many the ledger covers',
  usage: 'node tminus.mjs catalog [list|stats] [skill-dir] [--json] | catalog count [skill-dir] --ledger <ledger.json> [--json]',
};

function mdFiles(dir) {
  const outList = [];
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stack.push(r);
      else if (e.isFile() && e.name.endsWith('.md')) outList.push(r);
    }
  }
  return outList.sort();
}

export const normBullet = (s) => String(s).replace(/\s+/g, ' ').trim();

export function build(skillDir) {
  const refDir = path.join(skillDir, 'references');
  if (!fs.existsSync(refDir)) throw new Error('no references folder in ' + skillDir + ' (pass the skill folder, the one with SKILL.md)');
  const items = [];
  const files = {};
  for (const rel of mdFiles(refDir)) {
    const text = fs.readFileSync(path.join(refDir, rel), 'utf8');
    const fileSlug = slug(rel.replace(/\.md$/, '').replace(/\//g, '-'), 60);
    const appliesLine = /^\*\*Applies when:\*\*\s*(.+)$/m.exec(text);
    const applies = appliesLine ? appliesLine[1].trim() : null;
    let heading = null; let fence = false;
    const used = new Set();
    files[rel] = { items: 0, applies };
    text.split(/\r?\n/).forEach((line, i) => {
      if (/^\s*\x60\x60\x60/.test(line)) { fence = !fence; return; }
      if (fence) return;
      const h = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
      if (h) { heading = h[1]; return; }
      if (!heading || !line.startsWith('- ')) return;
      const body = normBullet(line.slice(2));
      if (!body) return;
      let id = fileSlug + '.' + slug(heading.replace(/\(#[^)]*\)/g, ''), 40) + '.' + sha256(body).slice(0, 6);
      if (used.has(id)) { let n = 2; while (used.has(id + '-' + n)) n++; id = id + '-' + n; }
      used.add(id);
      items.push({ id, file: 'references/' + rel, line: i + 1, heading, text: body.length > 240 ? body.slice(0, 240) + '...' : body, applies });
      files[rel].items++;
    });
  }
  return { tool: 't-minus catalog', root: skillDir, total: items.length, files, items };
}

export function count(cat, ledgerFile) {
  if (!fs.existsSync(ledgerFile)) throw new Error('no ledger at ' + ledgerFile);
  const l = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
  const ids = new Set(cat.items.map((x) => x.id));
  const named = new Set(); const unknown = new Set(); let entries = 0;
  for (const x of [].concat(l.findings || [], l.controls || [])) {
    if (!x || !x.check) continue;
    for (const c of [].concat(x.check)) {
      entries++;
      if (ids.has(String(c))) named.add(String(c)); else unknown.add(String(c));
    }
  }
  return { tool: 't-minus catalog count', catalog: cat.total, covered: named.size, percent: cat.total ? Math.round((1000 * named.size) / cat.total) / 10 : 0, entriesWithCheck: entries, unknown: [...unknown].sort() };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const subs = new Set(['list', 'stats', 'count']);
  const sub = subs.has(pos[0]) ? pos[0] : 'list';
  const dir = path.resolve((subs.has(pos[0]) ? pos[1] : pos[0]) || SKILL_DIR);
  try {
    const cat = build(dir);
    if (sub === 'list') { out(JSON.stringify(cat, null, 2)); return 0; }
    if (sub === 'stats') {
      if (opt.json) { out(JSON.stringify({ tool: cat.tool, total: cat.total, files: cat.files }, null, 2)); return 0; }
      const rows = Object.entries(cat.files).filter(([, v]) => v.items).sort((a, b) => b[1].items - a[1].items || a[0].localeCompare(b[0]));
      const l = ['t-minus catalog: ' + cat.total + ' checklist items in ' + rows.length + ' reference files (' + Object.keys(cat.files).length + ' files read)'];
      for (const [f, v] of rows) l.push('  ' + String(v.items).padStart(4) + '  ' + f + (v.applies ? '  (applies when: ' + v.applies.slice(0, 60) + ')' : ''));
      out(l.join('\n'));
      return 0;
    }
    if (!opt.ledger || opt.ledger === true) { process.stderr.write('catalog: count needs --ledger <ledger.json>\n'); return 1; }
    const r = count(cat, path.resolve(String(opt.ledger)));
    if (opt.json) { out(JSON.stringify(r, null, 2)); return 0; }
    const l = ['t-minus catalog count: the ledger gives a status to ' + r.covered + ' of ' + r.catalog + ' catalog items (' + r.percent + '%), from ' + r.entriesWithCheck + ' findings/controls with a "check" field'];
    if (r.unknown.length) l.push('  ' + r.unknown.length + ' check id' + (r.unknown.length === 1 ? ' is' : 's are') + ' not in the catalog (renamed or edited bullet?): ' + r.unknown.slice(0, 10).join(', ') + (r.unknown.length > 10 ? ', ...' : ''));
    if (!r.entriesWithCheck) l.push('  note: no finding or control has a "check" field, so nothing can be counted yet.');
    out(l.join('\n'));
    return 0;
  } catch (e) { return fail('catalog', e); }
}
