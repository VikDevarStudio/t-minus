// t-minus report tool: score (idea #26, "Launch Readiness Score 0-100").
// Turns the ledger into one number with a published formula (references/extras/score.md),
// so two people running it on the same ledger and code get the same score.
// Reads .t-minus/ledger.json and runs the gate; '--save' appends one line to
// T-MINUS-HISTORY.md. Never contacts the internet. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';
import { loadLedger, gateOf, isOpen, sevOf, sourceCoverage, counts, todayOf, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'score',
  idea: '#26',
  kind: 'report',
  summary: 'Launch Readiness Score 0-100 from the ledger (open findings, proven controls, coverage); --save adds it to T-MINUS-HISTORY.md',
  usage: 'node tminus.mjs score [project-dir] [--ledger .t-minus/ledger.json] [--save] [--today YYYY-MM-DD] [--json]',
};

// Keep these numbers in step with references/extras/score.md.
export const WEIGHTS = { CRITICAL: 25, HIGH: 12, MEDIUM: 4, LOW: 1, INFO: 0 };
export const MAX = { findings: 60, proof: 25, coverage: 15 };
const PROOF_AREAS = new Set(['auth', 'payments', 'data-access']);

export function compute(root, opt = {}) {
  const { file, ledger } = loadLedger(root, opt);
  const gate = gateOf(root, opt);
  const open = ledger.findings.filter(isOpen);
  let raw = 0;
  for (const f of open) raw += WEIGHTS[sevOf(f)];
  const findingsPenalty = Math.min(MAX.findings, raw);

  const proofControls = ledger.controls.filter((c) => PROOF_AREAS.has(String(c.area || '').toLowerCase()));
  const proven = proofControls.filter((c) => /^proven$/i.test(String(c.status || '')) && c.evidence).length;
  const missingArea = (gate.reasons || []).some((r) => /lists no (auth|payments|data-access) control/.test(r));
  let proofPenalty;
  if (proofControls.length) proofPenalty = Math.round(MAX.proof * (1 - proven / proofControls.length));
  else proofPenalty = missingArea ? MAX.proof : 0;
  if (proofControls.length && missingArea) proofPenalty = MAX.proof;

  const cov = sourceCoverage(root, ledger);
  const coveragePenalty = Math.round(MAX.coverage * (1 - cov.ratio));

  const uncapped = Math.max(0, 100 - findingsPenalty - proofPenalty - coveragePenalty);
  const c = counts(ledger.findings);
  const capReasons = [];
  if (c.open.CRITICAL) capReasons.push(c.open.CRITICAL + ' open CRITICAL');
  if (c.open.HIGH) capReasons.push(c.open.HIGH + ' open HIGH');
  if (gate.verdict !== 'Go') capReasons.push('the gate says No-Go');
  const score = capReasons.length ? Math.min(49, uncapped) : uncapped;
  const band = score >= 90 ? 'ready' : score >= 70 ? 'nearly ready' : score >= 50 ? 'work needed' : 'not ready';
  return {
    tool: 't-minus score', ledger: file, score, band, uncapped, capped: capReasons.length > 0 && uncapped > 49, capReasons,
    gate: gate.verdict,
    parts: {
      findings: { penalty: findingsPenalty, raw, open: c.open },
      proof: { penalty: proofPenalty, controls: proofControls.length, proven, missingArea },
      coverage: { penalty: coveragePenalty, opened: cov.opened, total: cov.total, percent: Math.round(100 * cov.ratio) },
    },
  };
}

// Eight ASCII levels, lowest to highest, so the history stays readable everywhere.
const RAMP = '_.:-=+*#';
export function sparkline(scores) {
  return scores.map((s) => RAMP[Math.min(RAMP.length - 1, Math.floor((Math.max(0, Math.min(100, s)) / 100) * RAMP.length))]).join('');
}

const HISTORY_HEAD = '## Launch Readiness Score history';

export function save(root, r, opt = {}) {
  const file = path.join(root, 'T-MINUS-HISTORY.md');
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const past = [];
  const re = /^- \d{4}-\d{2}-\d{2} score (\d{1,3})\/100/gm;
  let m;
  while ((m = re.exec(before))) past.push(Number(m[1]));
  const series = past.concat([r.score]).slice(-20);
  const line = '- ' + todayOf(opt) + ' score ' + r.score + '/100 (' + r.band + (r.capped ? ', capped at 49: ' + r.capReasons.join(', ') : '') + '), gate ' + r.gate + '  trend [' + sparkline(series) + ']';
  let text = before;
  if (!text) text = '# t-minus history\n\n';
  if (text.indexOf(HISTORY_HEAD) === -1) text = text.replace(/\n*$/, '\n\n') + HISTORY_HEAD + '\n\n';
  text = text.replace(/\n*$/, '\n') + line + '\n';
  fs.writeFileSync(file, text);
  return { file, line, series };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const root = path.resolve(pos[0] || '.');
  let r;
  try { r = compute(root, opt); } catch (e) { return fail('score', e); }
  let saved = null;
  if (opt.save) { try { saved = save(root, r, opt); } catch (e) { return fail('score', e); } }
  if (opt.json) { out(JSON.stringify({ ...r, saved }, null, 2)); return 0; }
  const p = r.parts;
  const lines = [
    't-minus score: ' + r.score + '/100 (' + r.band + ')' + (r.capped ? ', capped at 49 because of ' + r.capReasons.join(', ') + ' (would be ' + r.uncapped + ')' : ''),
    '  open findings  -' + p.findings.penalty + '  (' + (Object.entries(p.findings.open).filter(([, v]) => v).map(([k, v]) => v + ' ' + k).join(', ') || 'none open') + (p.findings.raw > p.findings.penalty ? '; raw ' + p.findings.raw + ', capped at ' + MAX.findings : '') + ')',
    '  proof          -' + p.proof.penalty + '  (' + p.proof.proven + ' of ' + p.proof.controls + ' auth/payments/data-access controls Proven with evidence' + (p.proof.missingArea ? '; the app has one of those areas with no control in the ledger' : '') + ')',
    '  coverage       -' + p.coverage.penalty + '  (' + p.coverage.opened + ' of ' + p.coverage.total + ' source files opened, ' + p.coverage.percent + '%)',
    '  gate: ' + r.gate,
  ];
  if (saved) lines.push('  saved: ' + saved.line.slice(2) + ' -> ' + path.basename(saved.file));
  lines.push('  note: the score is a summary for tracking progress; the gate decides Go / No-Go, not the score.');
  out(lines.join('\n'));
  return 0;
}
