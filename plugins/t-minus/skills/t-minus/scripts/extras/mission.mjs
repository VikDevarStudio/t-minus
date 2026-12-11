// t-minus report tool: mission (idea #147, mission control page).
// Writes .t-minus/mission.html, a self-contained static page (no scripts, no outside
// files) from .t-minus/ledger.json and the optional .t-minus/progress.json. The agent
// runs this after each step; the page reloads itself every 15 seconds, so an open
// browser tab follows the audit. A file page can't talk to the agent, so the
// "stop and report" box tells the owner what to type in the chat.
// Writes only .t-minus/mission.html. Never contacts the internet. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';
import { ledgerPath, gateOf, isOpen, sevOf, bySeverity, sourceCoverage, readJsonIf, redact, esc, writeInside, SEVS, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'mission',
  idea: '#147',
  kind: 'report',
  summary: 'Write .t-minus/mission.html, a self-refreshing local status page (phase, coverage, findings, red-team) from the ledger and progress.json',
  usage: 'node tminus.mjs mission [project-dir] [--ledger .t-minus/ledger.json] [--json]',
};

const COLORS = { CRITICAL: '#9b1c1c', HIGH: '#b45309', MEDIUM: '#1d4ed8', LOW: '#4b5563', INFO: '#6b7280' };
const t = (s, n) => esc(redact(String(s == null ? '' : s)).replace(/\s+/g, ' ').trim().slice(0, n || 160));

export function make(root, opt = {}) {
  const lp = ledgerPath(root, opt);
  const ledger = readJsonIf(lp) || {};
  const hasLedger = fs.existsSync(lp);
  const findings = Array.isArray(ledger.findings) ? ledger.findings.filter((f) => f && typeof f === 'object') : [];
  const progress = readJsonIf(path.join(root, '.t-minus', 'progress.json')) || {};
  const gate = hasLedger ? gateOf(root, opt) : { verdict: 'not judged yet', reasons: [] };
  const cov = sourceCoverage(root, { opened: ledger.opened || [] });
  const rt = Array.isArray(ledger.redteam) ? ledger.redteam.filter((x) => x && typeof x === 'object') : [];
  const rtSeen = findings.filter((f) => [].concat(f.seen_by || []).includes('red-team')).length;
  const rtPlanned = Number((progress.redteam && progress.redteam.planned) || rt.length || 0);
  const rtTried = Number((progress.redteam && progress.redteam.tried) || rt.length || 0);
  const open = findings.filter(isOpen).sort(bySeverity);
  const closed = findings.length - open.length;
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const notes = Array.isArray(progress.notes) ? progress.notes.slice(-8) : [];
  const card = (f) => '<div class="card" style="border-left-color:' + COLORS[sevOf(f)] + '"><b>' + t(f.id, 30) + '</b> <span class="sev" style="background:' + COLORS[sevOf(f)] + '">' + sevOf(f) + '</span> <span class="muted">' + t(f.area, 30) + ' &middot; ' + t(f.status || 'Open', 30) + '</span><div>' + t(f.title, 160) + '</div></div>';
  const bySev = SEVS.map((s) => {
    const list = open.filter((f) => sevOf(f) === s);
    return list.length ? '<h3>' + s + ' (' + list.length + ')</h3>' + list.slice(0, 40).map(card).join('') + (list.length > 40 ? '<p class="muted">and ' + (list.length - 40) + ' more in the report</p>' : '') : '';
  }).join('');
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const bar = (a, b) => '<div class="bar"><div style="width:' + pct(a, b) + '%"></div></div>';
  const html = [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta http-equiv="refresh" content="15">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>t-minus mission control</title>',
    '<style>',
    'body{font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f6f7f9;color:#111827}',
    'main{max-width:980px;margin:0 auto;padding:20px}',
    'h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:22px 0 8px}h3{font-size:14px;margin:14px 0 6px}',
    '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}',
    '.box{background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:12px}',
    '.big{font-size:26px;font-weight:700}.muted{color:#4b5563;font-size:13px}',
    '.card{background:#fff;border:1px solid #e5e7eb;border-left:5px solid;border-radius:6px;padding:8px 10px;margin:6px 0}',
    '.sev{color:#fff;border-radius:4px;padding:1px 6px;font-size:12px}',
    '.bar{height:8px;background:#e5e7eb;border-radius:4px;overflow:hidden;margin-top:6px}.bar div{height:100%;background:#047857}',
    '.stop{background:#fff7ed;border:2px solid #b45309;border-radius:8px;padding:12px}',
    'code{background:#f3f4f6;padding:1px 5px;border-radius:4px}',
    '</style></head><body><main>',
    '<h1>t-minus mission control</h1>',
    '<p class="muted">Built from .t-minus/ledger.json' + (Object.keys(progress).length ? ' and .t-minus/progress.json' : '') + ' at ' + esc(now) + '. This page reloads every 15 seconds; it shows the files as of the last time the agent updated them.</p>',
    hasLedger ? '' : '<p class="box">No ledger yet. The audit has not written .t-minus/ledger.json; the numbers below fill in as it does.</p>',
    '<div class="grid">',
    '<div class="box"><div class="muted">Phase</div><div class="big">' + t(progress.phase || ledger.mode || 'not started', 40) + '</div><div>' + t(progress.step || '', 120) + '</div>' + (progress.started ? '<div class="muted">started ' + t(progress.started, 40) + '</div>' : '') + '</div>',
    '<div class="box"><div class="muted">Gate so far</div><div class="big">' + esc(gate.verdict) + '</div><div class="muted">' + ((gate.reasons || []).length) + ' reason' + ((gate.reasons || []).length === 1 ? '' : 's') + ' (see the report)</div></div>',
    '<div class="box"><div class="muted">Coverage</div><div class="big">' + cov.opened + ' / ' + cov.total + '</div><div class="muted">source files opened</div>' + bar(cov.opened, cov.total) + '</div>',
    '<div class="box"><div class="muted">Findings</div><div class="big">' + open.length + ' open</div><div class="muted">' + closed + ' closed (fixed, accepted or not applicable)</div></div>',
    '<div class="box"><div class="muted">Red-team</div><div class="big">' + rtTried + (rtPlanned ? ' / ' + rtPlanned : '') + '</div><div class="muted">attempts, ' + rt.filter((x) => /through|partly|worked/i.test(String(x.result || ''))).length + ' got through; ' + rtSeen + ' finding' + (rtSeen === 1 ? '' : 's') + ' seen by the red-team</div>' + (rtPlanned ? bar(rtTried, rtPlanned) : '') + '</div>',
    '</div>',
    '<h2>Stop and report</h2>',
    '<div class="stop">This page can\x27t send anything to the agent. To stop, type <code>stop and report</code> in the chat with Claude. It finishes the step it is on, saves the ledger, and writes the report with what was checked so far and what was not.</div>',
    notes.length ? '<h2>Latest notes</h2><ul>' + notes.map((n) => '<li>' + t(n, 200) + '</li>').join('') + '</ul>' : '',
    rt.length ? '<h2>Red-team attempts</h2><ul>' + rt.slice(-15).map((x) => '<li><b>' + t(x.result || 'tried', 30) + '</b> ' + t(x.scenario || x.title, 140) + (x.control ? ' <span class="muted">(' + t(x.control, 20) + ')</span>' : '') + '</li>').join('') + '</ul>' : '',
    '<h2>Open findings by severity</h2>',
    bySev || '<p class="muted">None open.</p>',
    '<p class="muted">Local page, nothing is sent anywhere. Finding text is shortened and key-like strings and emails are hidden.</p>',
    '</main></body></html>',
    '',
  ].join('\n');
  return { tool: 't-minus mission', phase: progress.phase || null, open: open.length, coverage: cov, redteam: { tried: rtTried, planned: rtPlanned }, html };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const root = path.resolve(pos[0] || '.');
  let r;
  try { r = make(root, opt); } catch (e) { return fail('mission', e); }
  const file = writeInside(root, 'mission.html', r.html);
  const { html, ...rest } = r;
  if (opt.json) out(JSON.stringify({ ...rest, file }, null, 2));
  else out('t-minus mission: wrote ' + path.relative(root, file) + ' (' + r.open + ' open findings, ' + r.coverage.opened + '/' + r.coverage.total + ' source files opened). Open it in a browser; it reloads every 15 seconds. Run this command again after each step to update it.');
  return 0;
}
