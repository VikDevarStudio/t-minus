// t-minus report tool: checkpoint (idea #179, runs that survive a usage limit).
//   checkpoint save <dir> --step <done> --next <todo>   writes .t-minus/checkpoint.json
//   checkpoint resume <dir> [--accept-changes]          prints what was done and what is next
// The checkpoint records the time, the commit and a SHA-256 of the working tree (git
// status, staged and unstaged diffs, and the content of new files; without git, every
// file's hash). Resume refuses (exit 2) when the code changed since, because findings and
// Proven controls from before may no longer hold, unless --accept-changes is given.
// Read-only git; writes only .t-minus/checkpoint.json. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args, walk } from './_lib.mjs';
import { git, inGitRoot, sha256, readJsonIf, ledgerPath, isOpen, writeInside, help, out, fail } from './_report.mjs';

export const meta = {
  name: 'checkpoint',
  idea: '#179',
  kind: 'report',
  summary: 'Save where an audit is (steps done, next step, commit, working-tree hash); resume refuses if the code changed since',
  usage: 'node tminus.mjs checkpoint save <project-dir> --step <text> --next <text> | resume <project-dir> [--accept-changes] [--json]',
};

// Audit output, not app code: writing it must not count as a code change.
const AUDIT = ['.t-minus', 'LAUNCH_AUDIT_REPORT.md', 'LAUNCH_DAY.md', 'T-MINUS-HISTORY.md', 'REVIEW_REPORT.md', 'INVARIANTS.md'];
const AUDIT_RE = /^(\.t-minus\/|LAUNCH_AUDIT_REPORT\.md$|LAUNCH_DAY\.md$|T-MINUS-HISTORY\.md$|REVIEW_REPORT\.md$|INVARIANTS\.md$)/;
const EXCLUDE = AUDIT.map((p) => ':(exclude)' + p);

export function state(root) {
  if (inGitRoot(root)) {
    const commit = git(root, ['rev-parse', '--verify', '-q', 'HEAD']) || null;
    const status = git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.', ...EXCLUDE]) || '';
    const unstaged = git(root, ['diff', '--binary', '--', '.', ...EXCLUDE], { binary: true }) || Buffer.alloc(0);
    const staged = git(root, ['diff', '--cached', '--binary', '--', '.', ...EXCLUDE], { binary: true }) || Buffer.alloc(0);
    const others = (git(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', '.', ...EXCLUDE]) || '').split('\0').filter(Boolean).sort();
    const parts = [status, sha256(unstaged), sha256(staged)];
    for (const rel of others) { try { parts.push(rel + ':' + sha256(fs.readFileSync(path.join(root, rel)))); } catch { parts.push(rel + ':unreadable'); } }
    const dirty = [...new Set(status.split('\0').filter(Boolean).map((s) => s.slice(3)).filter(Boolean))].sort();
    return { kind: 'git', commit, tree: sha256(parts.join('\n')), dirty };
  }
  const files = {};
  for (const rel of walk(root)) {
    if (AUDIT_RE.test(rel) || /^\.env(\.|$)/.test(path.basename(rel))) continue;
    try { files[rel] = sha256(fs.readFileSync(path.join(root, rel))); } catch { /* unreadable: skip */ }
  }
  return { kind: 'files', commit: null, tree: sha256(JSON.stringify(Object.entries(files))), files };
}

function findingsCount(root) {
  const l = readJsonIf(ledgerPath(root));
  if (!l || !Array.isArray(l.findings)) return null;
  return { total: l.findings.length, open: l.findings.filter(isOpen).length };
}

export function save(root, opt = {}) {
  const step = opt.step && opt.step !== true ? String(opt.step).slice(0, 500) : '';
  const next = opt.next && opt.next !== true ? String(opt.next).slice(0, 500) : '';
  if (!step || !next) throw new Error('give both --step <what was just done> and --next <what comes next>');
  const prev = readJsonIf(path.join(root, '.t-minus', 'checkpoint.json'));
  const s = state(root);
  const doc = {
    tool: 't-minus checkpoint', version: 1,
    time: new Date().toISOString(), commit: s.commit, kind: s.kind, tree: s.tree,
    dirty: s.dirty || undefined, files: s.files || undefined,
    steps: [...((prev && Array.isArray(prev.steps)) ? prev.steps : []), { time: new Date().toISOString(), done: step }].slice(-200),
    next, findings: findingsCount(root),
  };
  writeInside(root, 'checkpoint.json', JSON.stringify(doc, null, 2) + '\n');
  return doc;
}

export function resume(root, opt = {}) {
  const cp = readJsonIf(path.join(root, '.t-minus', 'checkpoint.json'));
  if (!cp) throw new Error('no checkpoint at .t-minus/checkpoint.json; start the audit from the beginning');
  const now = state(root);
  const changes = [];
  if (cp.kind !== now.kind) changes.push('the folder was ' + cp.kind + '-tracked at the checkpoint and is ' + now.kind + '-tracked now');
  else if (now.kind === 'git') {
    if (cp.commit !== now.commit) {
      const names = cp.commit && now.commit ? (git(root, ['diff', '--name-only', cp.commit, now.commit, '--', '.', ...EXCLUDE]) || '').split('\n').filter(Boolean) : [];
      // A commit that only adds audit files (report, ledger) is not a code change.
      const auditOnly = cp.commit && now.commit && !names.length && git(root, ['merge-base', '--is-ancestor', cp.commit, now.commit]) !== null;
      if (!auditOnly) changes.push('new commit: ' + String(cp.commit || 'none').slice(0, 12) + ' -> ' + String(now.commit || 'none').slice(0, 12) + (names.length ? ' (' + names.length + ' file' + (names.length === 1 ? '' : 's') + ': ' + names.slice(0, 8).join(', ') + (names.length > 8 ? ', ...' : '') + ')' : ''));
    }
    if (cp.tree !== now.tree) changes.push('uncommitted changes differ from the checkpoint' + (now.dirty && now.dirty.length ? ' (now: ' + now.dirty.slice(0, 8).join(', ') + (now.dirty.length > 8 ? ', ...' : '') + ')' : ' (the working tree is clean now)'));
  } else if (cp.tree !== now.tree) {
    const a = cp.files || {}; const b = now.files || {};
    const diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
    changes.push(diff.length + ' file' + (diff.length === 1 ? '' : 's') + ' changed: ' + diff.slice(0, 8).join(', ') + (diff.length > 8 ? ', ...' : ''));
  }
  return { checkpoint: cp, changed: changes.length > 0, changes, accepted: !!opt['accept-changes'], findingsNow: findingsCount(root) };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help || !pos[0]) { help(meta); return opt.help ? 0 : 1; }
  const root = path.resolve(pos[1] || '.');
  try {
    if (pos[0] === 'save') {
      const d = save(root, opt);
      out(opt.json ? JSON.stringify(d, null, 2) : 't-minus checkpoint: saved step ' + d.steps.length + ' at ' + (d.commit ? 'commit ' + d.commit.slice(0, 12) : 'no commit') + ', tree ' + d.tree.slice(0, 12) + '. Next: ' + d.next);
      return 0;
    }
    if (pos[0] === 'resume') {
      const r = resume(root, opt);
      const refuse = r.changed && !r.accepted;
      if (opt.json) { out(JSON.stringify({ tool: 't-minus checkpoint resume', refused: refuse, ...r }, null, 2)); return refuse ? 2 : 0; }
      const cp = r.checkpoint;
      const l = ['t-minus checkpoint: saved ' + cp.time + (cp.commit ? ' at commit ' + String(cp.commit).slice(0, 12) : '')];
      l.push('  done (' + (cp.steps || []).length + '):');
      for (const s of (cp.steps || []).slice(-15)) l.push('    - ' + s.done);
      if ((cp.steps || []).length > 15) l.push('    (' + ((cp.steps || []).length - 15) + ' earlier steps in .t-minus/checkpoint.json)');
      l.push('  next: ' + cp.next);
      if (cp.findings) l.push('  findings at the checkpoint: ' + cp.findings.total + ' (' + cp.findings.open + ' open)' + (r.findingsNow ? '; in the ledger now: ' + r.findingsNow.total + ' (' + r.findingsNow.open + ' open)' : ''));
      if (r.changed) {
        l.push(refuse ? '  REFUSED: the code changed since this checkpoint:' : '  WARNING: the code changed since this checkpoint (accepted with --accept-changes):');
        for (const c of r.changes) l.push('    - ' + c);
        l.push(refuse
          ? '  Findings and Proven controls recorded before may no longer hold. Re-check the changed files first (t-minus diff mode), or resume with --accept-changes if the changes are known and outside the audited areas.'
          : '  Re-check the changed files before trusting earlier results; auth, payments and data-access controls in them drop back to Present, untested.');
      } else l.push('  code: unchanged since the checkpoint; safe to continue with the next step.');
      out(l.join('\n'));
      return refuse ? 2 : 0;
    }
    process.stderr.write('checkpoint: unknown subcommand ' + pos[0] + '. Use save or resume.\n');
    return 1;
  } catch (e) { return fail('checkpoint', e); }
}
