// t-minus report tool: sources (idea #181, dated sources for rules).
// Maintenance for t-minus itself: finds lines in the skill's references that name a
// law, regulation, store guideline or platform rule, and reports which carry a source
// link and a "verified YYYY-MM" (or "as of" / "read") date, which carry none, and
// which dates are more than 6 months old. Exit 2 if any are stale.
// Runs on the skill folder (default: this skill). Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';
import { SKILL_DIR, todayOf, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'sources',
  idea: '#181',
  kind: 'report',
  summary: 'Find rules in the skill\x27s references that name a law or store rule and check each has a source link and a recent verified date',
  usage: 'node tminus.mjs sources [skill-dir] [--today YYYY-MM-DD] [--months 6] [--json]',
};

// Names of laws, regulations, standards and store rules. Matching a name does not mean
// the line is wrong; it means the line should say where the rule comes from and when it was read.
const RULE = new RegExp([
  '\\bGDPR\\b', '\\bUK GDPR\\b', '\\bUU ?PDP\\b', '\\bUU ITE\\b', '\\bCCPA\\b', '\\bCPRA\\b', '\\bCOPPA\\b', '\\bFERPA\\b', '\\bHIPAA\\b',
  '\\bEAA\\b', 'European Accessibility Act', '\\bADA\\b', '\\bWCAG\\b', '\\bePrivacy\\b', '\\bDSA\\b', '\\bDigital Services Act',
  'App Store (Review )?Guidelines?', '\\b[Gg]uideline \\d+(\\.\\d+)+', 'Google Play (Developer )?(Program )?[Pp]olic', '\\bPlay Console\\b',
  '\\bPCI[- ]?DSS\\b', '\\bPCI\\b', '\\bOJK\\b', '\\bPOJK\\b', '\\bPP (No\\.? ?)?\\d+(/\\d{4})?\\b', '\\bPermen\\w*', '\\bLaw \\d+ of \\d{4}',
  '\\bRegulation \\(EU\\)', '\\bDirective \\d{4}/\\d+', '\\bCAN-SPAM\\b', '\\bTCPA\\b', '\\bLGPD\\b', '\\bPIPEDA\\b', '\\bPDPA\\b', '\\bAPPI\\b',
].join('|'));
const LINK = /https?:\/\/\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:org|gov|eu|int|go\.id|gov\.uk|com|io|dev)\/\S*/i;
const DATE = /\b(?:verified|as of|read|checked|updated)\s*:?\s*(\d{4})-(\d{2})(?:-\d{2})?\b/i;
const MONTH = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const DATE_WORDS = /\bas of\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/i;

function dateOf(line) {
  const m = DATE.exec(line);
  if (m) return { y: Number(m[1]), m: Number(m[2]) };
  const w = DATE_WORDS.exec(line);
  if (w) return { y: Number(w[2]), m: MONTH[w[1].toLowerCase()] };
  return null;
}

function mdFiles(dir) {
  const list = []; const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) stack.push(r); else if (e.isFile() && e.name.endsWith('.md')) list.push(r);
    }
  }
  return list.sort();
}

export function scan(skillDir, opt = {}) {
  const today = todayOf(opt);
  const months = Number(opt.months || 6);
  const [ty, tm] = today.split('-').map(Number);
  const age = (d) => (ty - d.y) * 12 + (tm - d.m);
  const refDir = path.join(skillDir, 'references');
  if (!fs.existsSync(refDir)) throw new Error('no references folder in ' + skillDir);
  const rows = [];
  for (const rel of mdFiles(refDir)) {
    if (rel === 'extras/sources.md') continue; // this tool's own page lists rule names as examples
    const lines = fs.readFileSync(path.join(refDir, rel), 'utf8').split(/\r?\n/);
    // A "Sources" line in the file (with a link or a date) covers the file's rules as a fallback.
    const srcLine = lines.find((l) => /^\s*(?:\*\*)?Sources?\b/i.test(l) && (LINK.test(l) || dateOf(l)));
    const fileDate = srcLine ? dateOf(srcLine) : null;
    let fence = false;
    lines.forEach((line, i) => {
      if (/^\s*\x60\x60\x60/.test(line)) { fence = !fence; return; }
      if (fence || !RULE.test(line)) return;
      const name = RULE.exec(line)[0];
      const link = LINK.test(line);
      const d = dateOf(line);
      let status;
      if (link && d) status = 'sourced and dated';
      else if (link) status = 'link, no date';
      else if (d) status = 'date, no link';
      else if (srcLine) status = 'file-level source';
      else status = 'no source';
      const when = d || (status === 'file-level source' ? fileDate : null);
      const stale = !!when && age(when) > months;
      rows.push({ file: 'references/' + rel, line: i + 1, rule: name, status, date: when ? when.y + '-' + String(when.m).padStart(2, '0') : null, stale });
    });
  }
  const totals = {};
  for (const r of rows) totals[r.status] = (totals[r.status] || 0) + 1;
  const stale = rows.filter((r) => r.stale);
  return { tool: 't-minus sources', today, months, lines: rows.length, totals, stale, rows };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const dir = path.resolve(pos[0] || SKILL_DIR);
  let r;
  try { r = scan(dir, opt); } catch (e) { return fail('sources', e); }
  if (opt.json) { out(JSON.stringify(r, null, 2)); return r.stale.length ? 2 : 0; }
  const l = ['t-minus sources: ' + r.lines + ' lines name a law, standard or store rule (as of ' + r.today + ')'];
  for (const k of ['sourced and dated', 'link, no date', 'date, no link', 'file-level source', 'no source']) if (r.totals[k]) l.push('  ' + String(r.totals[k]).padStart(4) + '  ' + k);
  const byFile = {};
  for (const x of r.rows.filter((y) => y.status === 'no source')) byFile[x.file] = (byFile[x.file] || 0) + 1;
  const top = Object.entries(byFile).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (top.length) { l.push('  files with the most unsourced rule lines:'); for (const [f, n] of top) l.push('    ' + String(n).padStart(3) + '  ' + f); }
  if (r.stale.length) {
    l.push('  STALE (older than ' + r.months + ' months; read the current text and update the date):');
    for (const x of r.stale.slice(0, 25)) l.push('    ' + x.file + ':' + x.line + '  ' + x.rule + ' (' + x.status + ', ' + x.date + ')');
    if (r.stale.length > 25) l.push('    and ' + (r.stale.length - 25) + ' more');
  }
  l.push('  note: add "(source: <url>, verified YYYY-MM)" to a rule line after reading the rule\x27s current text.');
  out(l.join('\n'));
  return r.stale.length ? 2 : 0;
}
