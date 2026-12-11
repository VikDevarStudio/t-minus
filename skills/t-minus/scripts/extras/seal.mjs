// t-minus extra check: seal (idea #52, "tamper-evident reports").
// 'seal' records SHA-256 hashes of the report, the ledger and the audited code
// (git commit and tree, or every file's hash when there is no git) in
// .t-minus/seal.json. 'seal --verify' recomputes them and says whether the
// report was edited or the code changed since, so an old Go can't pass for the
// current code. This is tamper-evident, not a signature: anyone who can edit the
// files can also rewrite seal.json. Commit seal.json, or publish its hash, to
// make that visible.
// Writes only .t-minus/seal.json (or the --out file); everything else is read.
// Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { args, walk } from './_lib.mjs';

export const meta = {
  name: 'seal',
  idea: '#52',
  kind: 'tool',
  summary: 'Seal a report to the exact code it audited (SHA-256 of report, ledger and code); --verify says if either changed since',
  usage: 'node tminus.mjs seal [project-dir] [--report LAUNCH_AUDIT_REPORT.md] [--out .t-minus/seal.json] [--verify] [--json]',
};

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const fileHash = (abs) => (fs.existsSync(abs) ? sha(fs.readFileSync(abs)) : null);

function git(root, argv) {
  try { return execFileSync('git', ['-C', root, ...argv], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}

// Files that describe the audit, not the app: they change when the report is written.
const AUDIT_FILE = /^(\.t-minus\/|LAUNCH_AUDIT_REPORT\.md$|LAUNCH_DAY\.md$|T-MINUS-HISTORY\.md$|REVIEW_REPORT\.md$)/;

const RUNTIME_DATA = /\.(db|sqlite3?|db-journal|db-wal|db-shm|log)$|(^|\/)(uploads|media|tmp|logs)\//i;

function codeState(root, reportRel) {
  // Every file of the app is hashed by its content, so committing the report or the
  // seal later doesn't count as a code change, and neither does committing a file
  // that was already sealed as uncommitted. With git, the file list follows .gitignore.
  const top = git(root, ['rev-parse', '--show-toplevel']);
  const inGit = top && path.resolve(top) === path.resolve(root);
  const list = inGit
    ? (git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']) || '').split('\0').filter(Boolean)
    : walk(root);
  const files = {};
  for (const rel of [...new Set(list)].sort()) {
    if (AUDIT_FILE.test(rel) || rel === reportRel || /^\.env(\.|$)/.test(path.basename(rel))) continue;
    // Without git there is no .gitignore: skip data the running app writes (databases, logs, uploads).
    if (!inGit && RUNTIME_DATA.test(rel)) continue;
    files[rel] = fileHash(path.join(root, rel)) || 'deleted';
  }
  const state = { kind: inGit ? 'git' : 'files', files, digest: sha(JSON.stringify(Object.entries(files))) };
  if (inGit) state.commit = git(root, ['rev-parse', 'HEAD']);
  return state;
}

function verdictOf(text) {
  const m = /(?:^|\n)[#*\s>-]*(?:Verdict|Launch verdict)[^\n]*?\b(No-Go|Go)\b/i.exec(text) || /\b(No-Go)\b/.exec(text);
  return m ? m[1] : null;
}

function diffState(a, b) {
  const changed = [];
  const keys = new Set([...Object.keys(a.files || {}), ...Object.keys(b.files || {})]);
  for (const k of [...keys].sort()) {
    if (!(k in b.files) || b.files[k] === 'deleted') { if (a.files[k] !== 'deleted') changed.push(('' + k + ' (deleted)')); } else if (!(k in a.files)) changed.push(('' + k + ' (new)'));
    else if (a.files[k] !== b.files[k]) changed.push(k);
  }
  return { changed };
}

export function make(root, opt = {}) {
  const reportRel = String(opt.report || 'LAUNCH_AUDIT_REPORT.md');
  const reportAbs = path.resolve(root, reportRel);
  if (!fs.existsSync(reportAbs)) throw new Error(('no report at ' + reportAbs + ' (pass --report <file>)'));
  const text = fs.readFileSync(reportAbs, 'utf8');
  const ledgerAbs = path.join(root, '.t-minus', 'ledger.json');
  return {
    tool: 't-minus seal',
    sealed_at: new Date().toISOString(),
    report: { path: reportRel, sha256: sha(Buffer.from(text)), verdict: verdictOf(text) },
    ledger: fs.existsSync(ledgerAbs) ? { path: '.t-minus/ledger.json', sha256: fileHash(ledgerAbs) } : null,
    code: codeState(root, reportRel),
  };
}

export function verify(root, opt = {}) {
  const sealAbs = path.resolve(root, String(opt.out || '.t-minus/seal.json'));
  if (!fs.existsSync(sealAbs)) throw new Error(('no seal at ' + sealAbs + '; run seal first'));
  const old = JSON.parse(fs.readFileSync(sealAbs, 'utf8'));
  const now = make(root, { report: old.report && old.report.path });
  const problems = [];
  if (old.report.sha256 !== now.report.sha256) problems.push(('The report ' + old.report.path + ' was edited after it was sealed.'));
  if ((old.ledger && old.ledger.sha256) !== (now.ledger && now.ledger.sha256)) problems.push('The ledger (.t-minus/ledger.json) changed after the seal.');
  const d = diffState(old.code, now.code);
  if (d.changed.length) problems.push(('The code changed since the audit (' + d.changed.length + '): ' + (d.changed.slice(0, 12).join(', ')) + (d.changed.length > 12 ? ', ...' : '') + '.'));
  return { tool: 't-minus seal --verify', sealed_at: old.sealed_at, verdict: old.report.verdict, intact: problems.length === 0, problems, changed: d.changed };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  try {
    if (opt.verify) {
      const r = verify(root, opt);
      if (opt.json) process.stdout.write(('' + (JSON.stringify(r, null, 2)) + '\n'));
      else {
        const head = r.intact
          ? ('t-minus seal: intact. The ' + (r.verdict || 'report') + ' sealed at ' + r.sealed_at + ' still matches this code and report.')
          : ('t-minus seal: BROKEN. The ' + (r.verdict || 'report') + ' sealed at ' + r.sealed_at + ' no longer describes this code; run verify or diff mode before trusting it.');
        process.stdout.write(('' + ([head, ...r.problems.map((p) => ('  - ' + p))].join('\n')) + '\n'));
      }
      return r.intact ? 0 : 2;
    }
    const s = make(root, opt);
    const outAbs = path.resolve(root, String(opt.out || '.t-minus/seal.json'));
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, ('' + (JSON.stringify(s, null, 2)) + '\n'));
    const pin = ('' + (Object.keys(s.code.files).length) + ' files hashed' + (s.code.commit ? (' (git commit ' + (String(s.code.commit).slice(0, 12)) + ', uncommitted changes included)') : ' (no git)') + ', digest ' + (s.code.digest.slice(0, 12)));
    if (opt.json) process.stdout.write(('' + (JSON.stringify(s, null, 2)) + '\n'));
    else {
      process.stdout.write(('t-minus seal: wrote ' + (path.relative(root, outAbs)) + '\n  report ' + s.report.path + ' sha256 ' + (s.report.sha256.slice(0, 16)) + '... verdict ' + (s.report.verdict || 'not found') + '\n  code: ' + pin + '\n')
        + '  note: this makes changes visible, it is not a signature. Commit .t-minus/seal.json (or publish its report hash) so a rewritten seal shows up too.\n');
    }
    return 0;
  } catch (e) {
    process.stderr.write(('seal: ' + e.message + '\n'));
    return 1;
  }
}
