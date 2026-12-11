// t-minus report tool: owners (idea #84, team mode: an owner per finding).
// Suggests who should look at each finding from the git history of the files it
// names: 'git blame' on the named line when there is one, otherwise the person with
// the most commits to that file. Groups findings by author name. Emails are never
// read into the output. Read-only git. Never contacts the internet. Zero dependencies.

import path from 'node:path';
import { args } from './_lib.mjs';
import { loadLedger, isOpen, bySeverity, git, inGitRoot, sevOf, isSecretPath, redact, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'owners',
  idea: '#84',
  kind: 'report',
  summary: 'Suggest an owner per finding from the git history of the files it names, grouped by author name (no emails)',
  usage: 'node tminus.mjs owners [project-dir] [--ledger .t-minus/ledger.json] [--all] [--json]',
};

const NO_HISTORY = 'no history';

function splitRef(ref) {
  const m = /^(.*?):(\d+)(?:-\d+)?$/.exec(String(ref).replace(/\\/g, '/'));
  return m ? { file: m[1], line: Number(m[2]) } : { file: String(ref).replace(/\\/g, '/'), line: 0 };
}

// Only plain relative paths inside the project go to git.
function safeRel(p) {
  const s = p.replace(/^\.\//, '');
  if (!s || path.isAbsolute(s) || /^[A-Za-z]:/.test(s) || s.split('/').includes('..') || s.startsWith('-')) return null;
  return s;
}

function blameAuthor(root, file, line) {
  const t = git(root, ['blame', '--porcelain', '-L', line + ',' + line, '--', file]);
  if (!t) return null;
  const m = /^author (.+)$/m.exec(t);
  if (!m || /^Not Committed Yet$/.test(m[1])) return null;
  return m[1].trim();
}

function topAuthor(root, file) {
  const t = git(root, ['log', '--no-merges', '--format=%aN', '--', file]);
  if (!t) return null;
  const n = {};
  for (const a of t.split('\n').map((x) => x.trim()).filter(Boolean)) n[a] = (n[a] || 0) + 1;
  const best = Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? { name: best[0], commits: best[1] } : null;
}

export function suggest(root, opt = {}) {
  const { ledger } = loadLedger(root, opt);
  const hasGit = inGitRoot(root);
  const findings = ledger.findings.filter((f) => opt.all || isOpen(f)).sort(bySeverity);
  const rows = [];
  for (const f of findings) {
    let owner = null; let how = '';
    if (hasGit) {
      for (const ref of [].concat(f.files || [])) {
        const { file, line } = splitRef(ref);
        const rel = safeRel(file);
        if (!rel || isSecretPath(rel)) continue;
        if (line) { const a = blameAuthor(root, rel, line); if (a) { owner = a; how = 'last changed ' + rel + ':' + line; break; } }
        const t = topAuthor(root, rel);
        if (t) { owner = t.name; how = t.commits + ' commit' + (t.commits === 1 ? '' : 's') + ' to ' + rel; break; }
      }
    }
    rows.push({ id: f.id, title: redact(f.title || '').slice(0, 90), severity: sevOf(f), owner: owner || NO_HISTORY, how: how || (hasGit ? 'no commits touch the files it names' : 'not a git repository') });
  }
  const groups = {};
  for (const r of rows) (groups[r.owner] = groups[r.owner] || []).push(r);
  return { tool: 't-minus owners', git: hasGit, rows, groups };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) return help(meta);
  const root = path.resolve(pos[0] || '.');
  let r;
  try { r = suggest(root, opt); } catch (e) { return fail('owners', e); }
  if (opt.json) { out(JSON.stringify(r, null, 2)); return 0; }
  const names = Object.keys(r.groups).sort((a, b) => (a === NO_HISTORY) - (b === NO_HISTORY) || r.groups[b].length - r.groups[a].length || a.localeCompare(b));
  const lines = ['t-minus owners: ' + r.rows.length + ' finding' + (r.rows.length === 1 ? '' : 's') + (r.git ? '' : ' (this folder is not a git repository, so there is no history)')];
  for (const n of names) {
    lines.push('  ' + n + ' (' + r.groups[n].length + ')');
    for (const x of r.groups[n]) lines.push('    ' + x.id + ' [' + x.severity + '] ' + x.title + '  (' + x.how + ')');
  }
  lines.push('  note: a suggestion from git history, not a judgement of who caused it. The team decides who takes each one.');
  out(lines.join('\n'));
  return 0;
}
