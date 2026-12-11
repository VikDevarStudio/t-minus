// t-minus report tool: issues (idea #34, "fix it later" GitHub issues).
// Writes one draft issue per open or Needs-human finding to .t-minus/issues/<id>.md
// and prints the 'gh issue create' commands for PowerShell and bash. It never runs
// them: creating issues is shared and visible, so the owner says yes first.
// Writes only inside .t-minus/issues/. Never contacts the internet. Zero dependencies.

import path from 'node:path';
import { args } from './_lib.mjs';
import { loadLedger, isOpen, needsHuman, sevOf, bySeverity, redact, isSecretPath, safeId, writeInside, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'issues',
  idea: '#34',
  kind: 'report',
  summary: 'Draft one GitHub issue per open / Needs-human finding in .t-minus/issues/ and print the gh commands (never runs them)',
  usage: 'node tminus.mjs issues [project-dir] [--ledger .t-minus/ledger.json] [--json]',
};

const WHY = {
  CRITICAL: 'Someone could do serious harm today (take over accounts, read other people\x27s data, or move money). This blocks launch.',
  HIGH: 'A real attack or failure path that a motivated person or a common mistake will hit. This blocks a Go.',
  MEDIUM: 'It will hurt some users or make a worse problem easier. Fix it soon after launch at the latest.',
  LOW: 'A small risk or rough edge. Fix it when you are next in this code.',
  INFO: 'Worth knowing; no direct risk was shown.',
};

const one = (s, n = 200) => redact(String(s == null ? '' : s)).replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v) => (Array.isArray(v) ? v : (v ? [v] : [])).map((x) => one(x, 400)).filter(Boolean);

export function draft(f) {
  const sev = sevOf(f);
  const id = safeId(f.id);
  const title = one((f.id ? f.id + ': ' : '') + (f.title || 'Untitled finding'), 120);
  const labels = ['t-minus', 'severity-' + sev.toLowerCase()];
  if (f.area) labels.push('area-' + String(f.area).toLowerCase().replace(/[^a-z0-9-]/g, '-'));
  if (needsHuman(f)) labels.push('needs-human');
  const where = list(f.files).filter((p) => !isSecretPath(p));
  const steps = list(f.steps || f.repro);
  const proof = list(f.proof || f.prove || f.verify);
  const body = [
    '<!-- Draft written by t-minus from .t-minus/ledger.json. Review it before posting: an issue in a public repo is public. -->',
    '**Finding:** ' + one(f.id || 'no id') + ' | **Severity:** ' + sev + (f.area ? ' | **Area:** ' + one(f.area, 40) : '') + ' | **Status:** ' + one(f.status || 'Open', 40),
    '',
    '## Why it matters',
    '',
    one(f.why || f.impact, 600) || WHY[sev],
    '',
    '## Steps (on a local copy with test accounts only)',
    '',
    ...(steps.length ? steps.map((s, i) => (i + 1) + '. ' + s) : ['1. See finding ' + one(f.id || '') + ' in LAUNCH_AUDIT_REPORT.md for the exact request or steps.']),
    ...(where.length ? ['', 'Where: ' + where.join(', ')] : []),
    ...(needsHuman(f) ? ['', 'This needs a decision or action from a person (an account, a setting, a product choice), not only a code change.'] : []),
    '',
    '## How to prove the fix',
    '',
    ...(proof.length ? proof.map((s) => '- ' + s) : [
      '- Write a test that does the steps above and expects them to fail (for example in tests/t-minus/proof.test.*).',
      '- Run it before the fix (it must fail) and after (it must pass), and note both results here.',
      '- Re-run t-minus verify mode so the ledger records the new status.',
    ]),
    '',
    '## Labels',
    '',
    labels.join(', '),
    '',
  ].join('\n');
  return { id, title, labels, body, file: 'issues/' + id + '.md' };
}

const bashQ = (s) => '\x27' + String(s).replace(/\x27/g, '\x27\\\x27\x27') + '\x27';
const psQ = (s) => '\x27' + String(s).replace(/\x27/g, '\x27\x27') + '\x27';

export function commands(d) {
  const rel = '.t-minus/' + d.file;
  return {
    bash: 'gh issue create --title ' + bashQ(d.title) + ' --body-file ' + bashQ(rel),
    powershell: 'gh issue create --title ' + psQ(d.title) + ' --body-file ' + psQ(rel),
  };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const root = path.resolve(pos[0] || '.');
  let ledger;
  try { ({ ledger } = loadLedger(root, opt)); } catch (e) { return fail('issues', e); }
  const picked = ledger.findings.filter((f) => isOpen(f) || needsHuman(f)).sort(bySeverity);
  const seen = new Set();
  const drafts = [];
  for (const f of picked) {
    const d = draft(f);
    let id = d.id; let n = 2;
    while (seen.has(id)) id = d.id + '-' + (n++);
    seen.add(id);
    if (id !== d.id) { d.id = id; d.file = 'issues/' + id + '.md'; }
    writeInside(root, d.file, d.body);
    drafts.push({ ...d, ...commands(d) });
  }
  if (opt.json) { out(JSON.stringify({ tool: 't-minus issues', count: drafts.length, drafts: drafts.map(({ body, ...x }) => x) }, null, 2)); return 0; }
  if (!drafts.length) { out('t-minus issues: no open or Needs-human findings in the ledger, so no drafts were written.'); return 0; }
  const lines = ['t-minus issues: wrote ' + drafts.length + ' draft issue' + (drafts.length === 1 ? '' : 's') + ' in .t-minus/issues/. Nothing was posted.',
    '  Read each draft first. Run these only if the owner says yes (they create public issues in a public repo):', '', '  bash:'];
  for (const d of drafts) lines.push('    ' + d.bash);
  lines.push('', '  PowerShell:');
  for (const d of drafts) lines.push('    ' + d.powershell);
  lines.push('', '  note: labels are listed inside each draft; add --label <name> once those labels exist in the repo.');
  out(lines.join('\n'));
  return 0;
}
