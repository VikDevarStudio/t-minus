// t-minus report tool: dossier (idea #118, an app dossier that carries over between runs).
//   dossier init <dir>    writes .t-minus/dossier.md with the standard sections (never overwrites without --force)
//   dossier check <dir>   flags missing sections, accepted risks past expiry, and claims older than 90 days
// Claims carry a date as "(verified YYYY-MM-DD)"; accepted risks carry "expires YYYY-MM-DD".
// Writes only .t-minus/dossier.md. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';
import { readJsonIf, ledgerPath, isDate, daysBetween, todayOf, redact, writeInside, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'dossier',
  idea: '#118',
  kind: 'report',
  summary: 'Keep .t-minus/dossier.md (architecture, roles, data, decisions, accepted risks, proven-false findings); check flags gaps, expired risks and claims over 90 days old',
  usage: 'node tminus.mjs dossier init <project-dir> [--force] | check <project-dir> [--today YYYY-MM-DD] [--max-age 90] [--json]',
};

export const SECTIONS = ['Architecture', 'Roles', 'Data', 'Owner decisions', 'Accepted risks', 'Proven false findings', 'Settled questions'];
const HINT = {
  'Architecture': 'Stack, entry points, where auth, payments and data access live. One claim per line.',
  'Roles': 'Who can do what (visitor, user, shop owner, admin) and where that is enforced.',
  'Data': 'Tables or collections that hold personal or money data, and who may read each.',
  'Owner decisions': 'Product choices the owner made, with the date (for example: guest checkout stays off).',
  'Accepted risks': 'Each line: <finding id>: <reason> (expires YYYY-MM-DD, verified YYYY-MM-DD). Expired risks come back as open.',
  'Proven false findings': 'Findings shown not to be real, and the evidence (test, request and response). They are not raised again unless the code changes.',
  'Settled questions': 'Questions already answered, so the next run does not ask again.',
};

export function template(root, opt = {}) {
  const today = todayOf(opt);
  const ledger = readJsonIf(ledgerPath(root, opt)) || {};
  const findings = Array.isArray(ledger.findings) ? ledger.findings : [];
  const store = readJsonIf(path.join(root, '.t-minus', 'decisions.json'));
  const accepted = [];
  for (const d of (store && Array.isArray(store.decisions) ? store.decisions : [])) if (d.choice === 'accept') accepted.push('- ' + d.id + ': ' + redact(d.reason || 'no reason given') + ' (expires ' + (d.expires || 'not set') + ', verified ' + (d.decided || today) + ')');
  for (const f of findings) if (/^accepted$/i.test(String(f.status || '')) && !accepted.some((l) => l.startsWith('- ' + f.id + ':'))) accepted.push('- ' + f.id + ': ' + redact(f.reason || f.title || '') + ' (expires ' + (f.expires || 'not set') + ', verified ' + (ledger.date || today) + ')');
  const falses = findings.filter((f) => /false/i.test(String(f.status || '')) || f.proven_false).map((f) => '- ' + f.id + ': ' + redact(f.title || '') + ' -- ' + redact(f.evidence || f.reason || 'add the evidence') + ' (verified ' + (ledger.date || today) + ')');
  const body = ['# App dossier', '', 'Part of the t-minus record for this app. The audit reads this first and updates it at the end. Every claim ends with "(verified YYYY-MM-DD)"; claims older than 90 days are checked again before they are trusted.', ''];
  for (const s of SECTIONS) {
    body.push('## ' + s, '', '<!-- ' + HINT[s] + ' -->');
    if (s === 'Accepted risks' && accepted.length) body.push(...accepted);
    if (s === 'Proven false findings' && falses.length) body.push(...falses);
    body.push('');
  }
  return body.join('\n');
}

export function check(root, opt = {}) {
  const today = todayOf(opt);
  const maxAge = Number(opt['max-age'] || 90);
  const file = path.join(root, '.t-minus', 'dossier.md');
  if (!fs.existsSync(file)) throw new Error('no dossier at ' + file + '; run dossier init first');
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const found = new Set(); const expired = []; const old = []; const undated = []; let section = ''; let fence = false;
  lines.forEach((line, i) => {
    if (/^\s*\x60\x60\x60/.test(line)) { fence = !fence; return; }
    if (fence) return;
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) { section = h[1]; const k = SECTIONS.find((s) => s.toLowerCase() === section.toLowerCase()); if (k) found.add(k); return; }
    if (!/^\s*[-*]\s+\S/.test(line)) return;
    const n = i + 1;
    const text = line.replace(/^\s*[-*]\s+/, '').slice(0, 120);
    const ex = /expires\s+(\d{4}-\d{2}-\d{2})/i.exec(line);
    if (/^accepted risks$/i.test(section)) {
      if (!ex || !isDate(ex[1])) expired.push({ line: n, text, why: 'no expiry date' });
      else if (ex[1] < today) expired.push({ line: n, text, why: 'expired ' + ex[1] });
    }
    const v = /verified\s+(\d{4}-\d{2}-\d{2})/i.exec(line) || /\((\d{4}-\d{2}-\d{2})\)/.exec(line);
    if (v && isDate(v[1])) { const age = daysBetween(v[1], today); if (age > maxAge) old.push({ line: n, text, verified: v[1], age }); } else undated.push({ line: n, text });
  });
  const missing = SECTIONS.filter((s) => !found.has(s));
  return { tool: 't-minus dossier check', today, missing, expired, old, undated, ok: !missing.length && !expired.length && !old.length };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help || !pos[0]) { help(meta); return opt.help ? 0 : 1; }
  try {
    const root = path.resolve(pos[1] || '.');
    if (pos[0] === 'init') {
      const file = path.join(root, '.t-minus', 'dossier.md');
      if (fs.existsSync(file) && !opt.force) { out('t-minus dossier: ' + path.relative(root, file) + ' already exists; it was left as it is (pass --force to start it again).'); return 0; }
      writeInside(root, 'dossier.md', template(root, opt));
      out('t-minus dossier: wrote ' + path.relative(root, file) + ' with ' + SECTIONS.length + ' sections. Fill in each one at the end of the audit.');
      return 0;
    }
    if (pos[0] === 'check') {
      const r = check(root, opt);
      if (opt.json) { out(JSON.stringify(r, null, 2)); return r.ok ? 0 : 2; }
      const l = ['t-minus dossier check: ' + (r.ok ? 'up to date' : 'needs attention') + ' (' + r.today + ')'];
      if (r.missing.length) l.push('  missing sections: ' + r.missing.join(', '));
      for (const x of r.expired) l.push('  accepted risk, line ' + x.line + ': ' + x.why + ' -- ' + x.text + ' (it counts as open again until re-decided)');
      for (const x of r.old.slice(0, 20)) l.push('  re-verify, line ' + x.line + ' (' + x.age + ' days old): ' + x.text);
      if (r.old.length > 20) l.push('  and ' + (r.old.length - 20) + ' more claims to re-verify');
      if (r.undated.length) l.push('  note: ' + r.undated.length + ' claim' + (r.undated.length === 1 ? ' has' : 's have') + ' no "(verified YYYY-MM-DD)" date; add one when you confirm them.');
      out(l.join('\n'));
      return r.ok ? 0 : 2;
    }
    process.stderr.write('dossier: unknown subcommand ' + pos[0] + '. Use init or check.\n');
    return 1;
  } catch (e) { return fail('dossier', e); }
}
