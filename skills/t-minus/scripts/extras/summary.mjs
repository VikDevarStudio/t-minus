// t-minus report tool: summary (idea #51, "explain to my cofounder").
// Five plain lines from the ledger: can we launch, the top 3 risks, rough effort,
// decisions needed this week, and the next step. Read-only. Zero dependencies.

import path from 'node:path';
import { args } from './_lib.mjs';
import { loadLedger, gateOf, isOpen, needsHuman, sevOf, bySeverity, redact, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'summary',
  idea: '#51',
  kind: 'report',
  summary: 'Five-line "explain to my cofounder" summary: verdict, top 3 risks, effort, decisions this week, next step',
  usage: 'node tminus.mjs summary [project-dir] [--ledger .t-minus/ledger.json] [--json]',
};

// effort: a number of hours, or text like "30m", "2h", "1.5d" (a day counts as 8 hours).
export function hoursOf(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)?\s*$/i.exec(String(v == null ? '' : v));
  if (!m) return null;
  const n = Number(m[1]); const u = (m[2] || 'h').toLowerCase();
  return u.startsWith('m') ? n / 60 : u.startsWith('d') ? n * 8 : n;
}

const plain = (f) => redact(String(f.plain || f.title || f.id || 'a finding')).replace(/\s+/g, ' ').trim().slice(0, 90);

export function make(root, opt = {}) {
  const { ledger } = loadLedger(root, opt);
  const gate = gateOf(root, opt);
  const open = ledger.findings.filter(isOpen).sort(bySeverity);
  const blockers = open.filter((f) => ['CRITICAL', 'HIGH'].includes(sevOf(f)));
  const verdict = gate.verdict === 'Go' && !/no-?go/i.test(String(ledger.verdict || '')) ? 'Go' : 'No-Go';
  const l1 = verdict === 'Go'
    ? 'Can we launch? Yes, the gate says Go' + (ledger.commit ? ' for commit ' + String(ledger.commit).slice(0, 12) : ' (the ledger names no commit)') + (open.length ? ', with ' + open.length + ' smaller item' + (open.length === 1 ? '' : 's') + ' still open.' : '.')
    : 'Can we launch? Not yet (No-Go): ' + (blockers.length ? blockers.length + ' serious problem' + (blockers.length === 1 ? '' : 's') + ' open' : (gate.reasons || []).length + ' gate reason' + ((gate.reasons || []).length === 1 ? '' : 's')) + '.';
  const top = open.slice(0, 3);
  const l2 = 'Top risks: ' + (top.length ? top.map((f, i) => (i + 1) + ') ' + plain(f) + ' [' + sevOf(f) + ']').join('; ') : 'none open') + '.';
  let hours = 0; let est = 0;
  for (const f of open) { const h = hoursOf(f.effort); if (h != null) { hours += h; est++; } }
  const l3 = 'Effort to fix: ' + (est === 0 ? 'not estimated' : 'about ' + (Math.round(hours * 10) / 10) + (Math.round(hours * 10) / 10 === 1 ? ' hour' : ' hours') + ' for ' + est + ' of ' + open.length + ' open item' + (open.length === 1 ? '' : 's') + (est < open.length ? ' (the rest not estimated)' : '')) + '.';
  const dec = ledger.findings.filter((f) => isOpen(f) && needsHuman(f)).sort(bySeverity);
  const l4 = 'Decisions this week: ' + (dec.length ? dec.slice(0, 4).map((f) => f.id + ' ' + (typeof f.decision === 'string' && f.decision.trim() ? redact(f.decision).slice(0, 70) : plain(f))).join('; ') + (dec.length > 4 ? '; and ' + (dec.length - 4) + ' more' : '') : 'none') + '.';
  let next;
  if (blockers.length) next = 'Next step: fix ' + blockers[0].id + ' (' + plain(blockers[0]) + ') first, then run t-minus verify.';
  else if (verdict !== 'Go') next = 'Next step: clear the gate: ' + String((gate.reasons || ['run the gate'])[0]).slice(0, 120) + '.';
  else if (dec.length) next = 'Next step: the owner decides ' + dec[0].id + ', then seal the report and launch.';
  else next = 'Next step: seal the report, deploy, and run t-minus live on the deployed site.';
  return { tool: 't-minus summary', verdict, lines: [l1, l2, l3, l4, next] };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const root = path.resolve(pos[0] || '.');
  let r;
  try { r = make(root, opt); } catch (e) { return fail('summary', e); }
  out(opt.json ? JSON.stringify(r, null, 2) : r.lines.join('\n'));
  return 0;
}
