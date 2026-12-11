// t-minus tool: bite (idea #130, "tests that bite").
// Checks whether the project's own tests would notice if a fix were undone.
// It copies the project at the fix commit into a new temporary folder outside
// the project (git archive), then, one hunk at a time, puts back the pre-fix
// lines of each changed non-test file in that copy and runs the test command.
// A hunk whose revert leaves every test passing is a fix no test protects.
// The user's working tree, index, branches and stash are never touched.
// Running the test command runs the project's own code, so it needs --yes-run;
// without it the tool prints the plan only. Zero dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { excerpt } from './_lib.mjs';

export const meta = {
  name: 'bite',
  idea: '#130',
  kind: 'tool',
  summary: 'Tests that bite: undo each hunk of a fix in a temp copy and check that a test fails',
  usage: 'node tminus.mjs bite <project-dir> --fix <commit-or-range> [--timeout 120] [--yes-run] [--keep] [--json] --test <command words...>',
};

const TEST_FILE = /(^|\/)(tests?|__tests__|spec|specs|e2e|cypress|playwright)\/|\.(test|spec)\.[a-z0-9]+$|(^|\/)test_[^/]+\.py$|_test\.(py|go|rb)$|(^|\/)conftest\.py$/i;
const NOT_CODE = /\.(md|mdx|txt|rst|lock|log|png|jpe?g|gif|svg|ico|pdf)$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|CHANGELOG[^/]*|LICENSE[^/]*)$/i;
// The project's own git config can name programs to run; these settings keep git from starting any.
const GIT_SAFE = ['-c', 'core.fsmonitor=false', '-c', 'core.pager=cat'];

// --test takes every word after it, so the test command can carry its own --flags.
function parse(argv) {
  const out = { pos: [], fix: null, test: [], yesRun: false, keep: false, json: false, timeout: 120, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--test') { out.test = argv.slice(i + 1); break; }
    if (a === '--fix') { out.fix = argv[++i]; continue; }
    if (a === '--timeout') { out.timeout = Number(argv[++i]); continue; }
    if (a === '--yes-run') { out.yesRun = true; continue; }
    if (a === '--keep') { out.keep = true; continue; }
    if (a === '--json') { out.json = true; continue; }
    if (a === '--help' || a === '-h') { out.help = true; continue; }
    out.pos.push(a);
  }
  return out;
}

function git(dir, gitArgs, opts = {}) {
  const r = spawnSync('git', [...GIT_SAFE, '-C', dir, ...gitArgs], { encoding: opts.buffer ? 'buffer' : 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (r.error) throw new Error('could not run git: ' + r.error.message);
  return r;
}

function resolveCommit(dir, ref) {
  const r = git(dir, ['rev-parse', '--verify', '--quiet', ref + '^{commit}']);
  const sha = (r.stdout || '').trim();
  if (r.status !== 0 || !/^[0-9a-f]{40,64}$/.test(sha)) throw new Error('not a commit in ' + dir + ': ' + ref);
  return sha;
}

export function resolveFix(dir, fix) {
  if (!fix || /^-/.test(fix) || /\s/.test(fix)) throw new Error('--fix needs a commit or a range like abc123..def456');
  const m = fix.match(/^(.+?)\.\.\.?(.+)$/);
  if (m) return { base: resolveCommit(dir, m[1]), head: resolveCommit(dir, m[2]) };
  const head = resolveCommit(dir, fix);
  const base = resolveCommit(dir, head + '^');
  return { base, head };
}

// Parses "git diff -U0" output into hunks: the pre-fix lines and where the
// post-fix lines sit in the file at the fix commit.
export function parseHunks(diffText) {
  const files = [];
  let cur = null;
  const lines = diffText.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (ln.startsWith('diff --git ')) { cur = { oldPath: null, newPath: null, binary: false, hunks: [] }; files.push(cur); continue; }
    if (!cur) continue;
    if (ln.startsWith('Binary files ')) { cur.binary = true; continue; }
    if (ln.startsWith('--- ')) { cur.oldPath = ln === '--- /dev/null' ? null : ln.slice(6); continue; }
    if (ln.startsWith('+++ ')) { cur.newPath = ln === '+++ /dev/null' ? null : ln.slice(6); continue; }
    const h = ln.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (h) {
      const hunk = { oldStart: Number(h[1]), oldCount: h[2] === undefined ? 1 : Number(h[2]), newStart: Number(h[3]), newCount: h[4] === undefined ? 1 : Number(h[4]), minus: [], plus: [] };
      for (let j = i + 1; j < lines.length; j++) {
        const l2 = lines[j];
        if (l2.startsWith('-')) hunk.minus.push(l2.slice(1));
        else if (l2.startsWith('+')) hunk.plus.push(l2.slice(1));
        else if (l2.startsWith('\\')) continue; // "\ No newline at end of file"
        else { i = j - 1; break; }
        i = j;
      }
      cur.hunks.push(hunk);
    }
  }
  return files;
}

function splitKeep(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const endsNl = text.endsWith('\n');
  const body = endsNl ? text.slice(0, text.length - (text.endsWith('\r\n') ? 2 : 1)) : text;
  return { lines: body === '' ? [] : body.split(/\r?\n/), eol, endsNl };
}

// Returns the file text with one hunk put back to its pre-fix lines, or null to delete the file.
export function revertHunk(text, hunk, fileGone) {
  if (fileGone) return null;
  const { lines, eol, endsNl } = splitKeep(text == null ? '' : text);
  // With -U0, a pure deletion reports newStart as the line before the gap.
  const at = hunk.newCount === 0 ? hunk.newStart : hunk.newStart - 1;
  lines.splice(at, hunk.newCount, ...hunk.minus);
  return lines.join(eol) + (endsNl || text == null ? eol : '');
}

function hunkLabel(file, h) {
  const where = file.newPath || file.oldPath;
  const line = h.newStart;
  const sample = (h.minus.find((l) => l.trim()) || h.plus.find((l) => l.trim()) || '').trim();
  return { file: where, line, removed: h.plus.length, restored: h.minus.length, sample: excerpt(sample, 90) };
}

// A test runner that started bite (NODE_TEST_CONTEXT) must not leak into the project's own run.
function testEnv() {
  const env = { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1' };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function runTests(cwd, cmd, timeoutSec) {
  const started = Date.now();
  const r = spawnSync(cmd[0], cmd.slice(1), {
    cwd, shell: false, encoding: 'utf8', timeout: timeoutSec * 1000, maxBuffer: 64 * 1024 * 1024,
    env: testEnv(),
  });
  const ms = Date.now() - started;
  if (r.error && r.error.code === 'ETIMEDOUT') return { result: 'timeout', code: null, ms, tail: '' };
  if (r.error) return { result: 'error', code: null, ms, tail: r.error.message };
  const tail = excerpt(((r.stdout || '') + '\n' + (r.stderr || '')).split('\n').filter((l) => /fail|error|assert|not ok/i.test(l)).slice(-3).join(' | '), 200);
  return { result: r.status === 0 ? 'pass' : 'fail', code: r.status, ms, tail };
}

function exportTree(dir, head, dest) {
  const tarFile = path.join(dest, '..', path.basename(dest) + '.tar');
  const a = git(dir, ['archive', '--format=tar', '-o', tarFile, head]);
  if (a.status !== 0) throw new Error('git archive failed: ' + excerpt(a.stderr, 200));
  const t = spawnSync('tar', ['-xf', tarFile, '-C', dest], { encoding: 'utf8' });
  try { fs.unlinkSync(tarFile); } catch { /* already gone */ }
  if (t.error || t.status !== 0) throw new Error('could not unpack the copy with tar: ' + excerpt((t.error && t.error.message) || t.stderr, 200));
}

export function plan(root, fix) {
  const { base, head } = resolveFix(root, fix);
  const d = git(root, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '-U0', base, head]);
  if (d.status !== 0) throw new Error('git diff failed: ' + excerpt(d.stderr, 200));
  const files = parseHunks(d.stdout);
  const targets = []; const skipped = [];
  for (const f of files) {
    const rel = f.newPath || f.oldPath;
    if (!rel) continue;
    if (f.binary) { skipped.push({ file: rel, why: 'binary' }); continue; }
    if (TEST_FILE.test(rel)) { skipped.push({ file: rel, why: 'test file' }); continue; }
    if (NOT_CODE.test(rel)) { skipped.push({ file: rel, why: 'not code' }); continue; }
    f.hunks.forEach((h, i) => targets.push({ f, h, idx: i, label: hunkLabel(f, h) }));
  }
  return { base, head, targets, skipped };
}

export async function run(argv) {
  const o = parse(argv);
  if (o.help || !o.pos[0]) {
    process.stdout.write(meta.usage + '\n' + meta.summary + '\nWithout --yes-run it only prints the plan. With it, the test command runs once on the fix, once per hunk with that hunk undone, and once with the whole fix undone, in a temporary copy outside the project.\n');
    return o.help ? 0 : 1;
  }
  const root = path.resolve(o.pos[0]);
  if (!o.fix || !o.test.length) { process.stderr.write('bite needs --fix <commit-or-range> and --test <command words...> (put --test last)\n'); return 1; }
  if (!Number.isFinite(o.timeout) || o.timeout <= 0) o.timeout = 120;
  let p;
  try { p = plan(root, o.fix); } catch (e) { process.stderr.write('bite: ' + e.message + '\n'); return 1; }
  const short = (s) => s.slice(0, 10);
  const head = 't-minus bite: fix ' + short(p.base) + '..' + short(p.head) + ', ' + p.targets.length + ' hunk(s) in non-test files';
  if (!o.yesRun) {
    const lines = [head + ' (plan only, nothing was run)'];
    for (const t of p.targets.slice(0, 40)) lines.push('  hunk ' + t.label.file + ':' + t.label.line + '  ' + t.label.sample);
    if (p.targets.length > 40) lines.push('  ... and ' + (p.targets.length - 40) + ' more');
    for (const s of p.skipped.slice(0, 20)) lines.push('  skip ' + s.file + ' (' + s.why + ')');
    lines.push('  test command: ' + o.test.join(' ') + ' (no shell, timeout ' + o.timeout + 's each)');
    lines.push('  It would run ' + (p.targets.length + 2) + ' times in a temporary copy outside the project. That runs the project\x27s own code.');
    lines.push('  Add --yes-run (before --test) once you have read the test command and trust the project.');
    if (o.json) process.stdout.write(JSON.stringify({ tool: 'bite', ran: false, base: p.base, head: p.head, hunks: p.targets.map((t) => t.label), skipped: p.skipped, test: o.test }, null, 2) + '\n');
    else process.stdout.write(lines.join('\n') + '\n');
    return 0;
  }
  if (!p.targets.length) { process.stdout.write(head + ': nothing to check (the fix only touches tests, docs or binaries).\n'); return 0; }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-bite-'));
  const copy = path.join(work, 'copy');
  if (copy === root || copy.startsWith(root + path.sep)) throw new Error('the temporary folder would be inside the project');
  fs.mkdirSync(copy);
  const rows = [];
  let baseline; let whole;
  try {
    // git archive run inside a subfolder exports only that subfolder, so export from the repository root.
    const top = (git(root, ['rev-parse', '--show-toplevel']).stdout || '').trim() || root;
    exportTree(top, p.head, copy);
    // Installed dependencies are linked (read from, not changed) so the tests can load them.
    for (const base of [...new Set([fs.realpathSync(root), top].filter(Boolean))]) {
      const rel = path.relative(top, base);
      for (const dep of ['node_modules', '.venv', 'venv']) {
        const src = path.join(base, dep); const dst = path.join(copy, rel, dep);
        if (fs.existsSync(src) && !fs.existsSync(dst)) { try { fs.symlinkSync(src, dst, 'junction'); } catch { /* tests may still run */ } }
      }
    }
    // In a monorepo the project folder can be below the repository root; tests run from the same place in the copy.
    const prefix = (git(root, ['rev-parse', '--show-prefix']).stdout || '').trim();
    const cwd = path.join(copy, prefix);
    baseline = runTests(cwd, o.test, o.timeout);
    if (baseline.result === 'pass') {
      for (const t of p.targets) {
        const rel = t.label.file;
        const abs = path.join(copy, rel);
        const had = fs.existsSync(abs);
        const before = had ? fs.readFileSync(abs, 'utf8') : null;
        const gone = t.f.oldPath === null; // the fix added this whole file
        const after = revertHunk(before, t.h, gone);
        if (after === null) fs.rmSync(abs, { force: true });
        else { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, after); }
        const r = runTests(cwd, o.test, o.timeout);
        if (had) fs.writeFileSync(abs, before); else fs.rmSync(abs, { force: true });
        rows.push({ ...t.label, result: r.result, caught: r.result === 'fail', tail: r.tail });
      }
      // The whole fix undone at once: if even this passes, no test covers the fix at all.
      const byFile = new Map();
      for (const t of p.targets) { if (!byFile.has(t.label.file)) byFile.set(t.label.file, []); byFile.get(t.label.file).push(t); }
      for (const [rel, ts] of byFile) {
        const abs = path.join(copy, rel);
        let text = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
        if (ts[0].f.oldPath === null) { fs.rmSync(abs, { force: true }); continue; }
        for (const t of [...ts].sort((a, b) => b.h.newStart - a.h.newStart)) text = revertHunk(text, t.h, false);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, text);
      }
      whole = runTests(cwd, o.test, o.timeout);
    }
  } finally {
    if (!o.keep) fs.rmSync(work, { recursive: true, force: true });
  }

  const caught = rows.filter((r) => r.caught);
  const missed = rows.filter((r) => !r.caught);
  const result = { tool: 'bite', ran: true, base: p.base, head: p.head, test: o.test, baseline: baseline.result, total: rows.length, caught: caught.length, wholeFix: whole ? whole.result : null, hunks: rows, skipped: p.skipped, copy: o.keep ? copy : null };
  if (o.json) { process.stdout.write(JSON.stringify(result, null, 2) + '\n'); return baseline.result !== 'pass' || missed.length ? 2 : 0; }
  const out = [head];
  if (baseline.result !== 'pass') {
    out.push('  The tests do not pass on the fix itself (' + baseline.result + (baseline.tail ? ': ' + baseline.tail : '') + '), so nothing can be measured. Make the suite pass first; check that the test command works from a fresh checkout (dependencies, env vars, a database).');
    process.stdout.write(out.join('\n') + '\n');
    return 2;
  }
  out.push('  ' + caught.length + ' of ' + rows.length + ' fix hunks are caught by a failing test' + (missed.length ? '; these are not:' : '.'));
  for (const r of missed.slice(0, 30)) out.push('    ' + r.file + ':' + r.line + '  ' + (r.result === 'timeout' ? '(timed out, not counted as caught) ' : '') + r.sample);
  if (missed.length > 30) out.push('    ... and ' + (missed.length - 30) + ' more');
  out.push('  Whole fix undone at once: ' + (whole.result === 'fail' ? 'a test fails (good).' : 'tests still ' + whole.result + ': no test covers this fix at all.'));
  if (missed.length) out.push('  For each hunk listed, write a test that fails with that hunk undone and passes with it, then run bite again.');
  if (o.keep) out.push('  Copy kept at ' + copy);
  process.stdout.write(out.join('\n') + '\n');
  return missed.length ? 2 : 0;
}
