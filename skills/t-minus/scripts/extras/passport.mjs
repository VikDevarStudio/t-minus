// t-minus report tool: passport (idea #42) with badge (idea #8).
// Writes .t-minus/PASSPORT.md, a one-page summary that is safe to share: verdict,
// date, versions, commit, score, what was checked and how many findings are open
// by severity. It holds no finding text, no file paths and no personal data.
// The "checked by t-minus" badge line is printed only when the verdict is Go and
// .t-minus/seal.json still matches the current commit and code (seal --verify).
// Writes only .t-minus/PASSPORT.md. Never contacts the internet. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';
import { loadLedger, gateOf, counts, headCommit, helperJson, readJsonIf, writeInside, git, SEVS, help, out, fail } from './_report.mjs';
import { compute as scoreOf } from './score.mjs';

export const meta = {
  name: 'passport',
  idea: '#42',
  kind: 'report',
  summary: 'Write .t-minus/PASSPORT.md, a shareable one-page launch summary; prints a "checked by t-minus" badge only for a sealed Go',
  usage: 'node tminus.mjs passport [project-dir] [--ledger .t-minus/ledger.json] [--json]',
};

// shields.io static badge: /badge/<label>-<message>-<color>. A dash inside a part is written
// as two dashes, a space as %20 and | as %7C. The tool prints the text; it fetches nothing.
function badgePart(s) { return String(s).replace(/-/g, '--').replace(/_/g, '__').replace(/ /g, '%20').replace(/\|/g, '%7C'); }
export function badgeLine(date) {
  const url = 'https://img.shields.io/badge/' + badgePart('checked by t-minus') + '-' + badgePart('Go | ' + date) + '-brightgreen';
  return '[![checked by t-minus | Go | ' + date + '](' + url + ')](.t-minus/PASSPORT.md)';
}

function checkSeal(root, verdict) {
  const sealFile = path.join(root, '.t-minus', 'seal.json');
  const why = [];
  if (verdict !== 'Go') why.push('the verdict is ' + verdict + ', and a badge is only for a Go');
  const seal = readJsonIf(sealFile);
  if (!seal) { why.push('there is no .t-minus/seal.json; run seal after the report is final'); return { ok: false, why, seal: null }; }
  const head = headCommit(root);
  const sealed = seal.code && seal.code.commit;
  // Committing the report and seal afterwards moves HEAD on; that is fine as long as the sealed
  // commit is an ancestor of HEAD and seal --verify (which hashes every file) is intact.
  if (head && sealed !== head) {
    const ancestor = sealed && git(root, ['merge-base', '--is-ancestor', sealed, head]) !== null;
    if (!ancestor) why.push('the seal is for commit ' + String(sealed || 'none').slice(0, 12) + ', which is not part of the current commit ' + head.slice(0, 12) + '\x27s history');
  }
  const v = helperJson('seal', root, ['--verify']);
  if (!v) why.push('seal --verify could not run');
  else if (!v.intact) why.push('seal --verify says the seal is broken: ' + v.problems.join(' '));
  return { ok: why.length === 0, why, seal, head };
}

export function make(root, opt = {}) {
  const { ledger } = loadLedger(root, opt);
  const gate = gateOf(root, opt);
  // The stricter of the gate and the verdict written in the ledger counts.
  const written = /no-?go/i.test(String(ledger.verdict || '')) ? 'No-Go' : null;
  const verdict = gate.verdict === 'Go' && !written ? 'Go' : 'No-Go';
  const sc = scoreOf(root, opt);
  const c = counts(ledger.findings);
  const areas = [...new Set(ledger.findings.map((f) => f.area).concat(ledger.controls.map((x) => x.area)).filter(Boolean).map((a) => String(a).toLowerCase().replace(/[^a-z0-9 -]/g, '')))].sort();
  const tally = gate.controls || {};
  const fixed = ledger.findings.filter((f) => /^fixed$/i.test(String(f.status || ''))).length;
  const s = checkSeal(root, verdict);
  const date = String(ledger.date || (s.seal && String(s.seal.sealed_at || '').slice(0, 10)) || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const commit = String(ledger.commit || s.head || 'not recorded').slice(0, 12);
  const lines = [
    '# Launch passport',
    '',
    'A one-page summary of a t-minus audit, safe to share. It has no finding details, file paths or personal data; the full report stays with the team.',
    '',
    '| | |',
    '|---|---|',
    '| Verdict | **' + verdict + '** |',
    '| Date | ' + date + ' |',
    '| Commit | ' + commit + ' |',
    '| t-minus version | ' + String(ledger.tminus || 'not recorded').replace(/[^0-9A-Za-z.+-]/g, '') + ' |',
    '| Mode | ' + String(ledger.mode || 'not recorded').replace(/[^a-z-]/gi, '') + ' |',
    '| Launch Readiness Score | ' + sc.score + '/100 (' + sc.band + ') |',
    '| Sealed to this code | ' + (s.ok ? 'yes' : 'no') + ' |',
    '',
    '## What was checked',
    '',
    '- Areas with findings or controls: ' + (areas.length ? areas.join(', ') : 'none recorded') + '.',
    '- Source files opened: ' + sc.parts.coverage.opened + ' of ' + sc.parts.coverage.total + ' (' + sc.parts.coverage.percent + '%).',
    '- Controls: ' + (tally.Proven || 0) + ' proven by a test or attack, ' + (tally.Present || 0) + ' present but untested, ' + (tally.Missing || 0) + ' missing.',
    '- Findings fixed during the audit: ' + fixed + '.',
    '',
    '## Open findings by severity',
    '',
    '| Severity | Open |',
    '|---|---|',
    ...SEVS.map((k) => '| ' + k + ' | ' + c.open[k] + ' |'),
    '',
    '## Limits',
    '',
    '- This describes commit ' + commit + ' on ' + date + '. Any later change needs a new check.',
    '- An audit finds problems; it does not prove there are none. Nothing here is a certification or legal advice.',
  ];
  if (s.ok) lines.push('', badgeLine(date));
  return { tool: 't-minus passport', verdict, date, commit, score: sc.score, open: c.open, badge: s.ok ? badgeLine(date) : null, noBadge: s.ok ? [] : s.why, text: lines.join('\n') + '\n' };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const root = path.resolve(pos[0] || '.');
  let r;
  try { r = make(root, opt); } catch (e) { return fail('passport', e); }
  const file = writeInside(root, 'PASSPORT.md', r.text);
  if (opt.json) { const { text, ...rest } = r; out(JSON.stringify({ ...rest, file }, null, 2)); return r.badge ? 0 : 2; }
  const lines = ['t-minus passport: wrote ' + path.relative(root, file) + ' (verdict ' + r.verdict + ', score ' + r.score + '/100, commit ' + r.commit + ')'];
  if (r.badge) lines.push('  Badge for the README (paste only if you want it public):', '  ' + r.badge);
  else { lines.push('  No badge:'); for (const w of r.noBadge) lines.push('  - ' + w); }
  out(lines.join('\n'));
  if (!fs.existsSync(file)) return 1;
  return r.badge ? 0 : 2;
}
