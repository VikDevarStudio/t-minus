// ai-diff: "what changed since the AI touched it". Compares two git refs of the project
// (default: the last tag or the previous commit, against the working tree) and flags the
// changes that quietly make an app less safe: removed auth or ownership checks, weakened
// validation or parameterized queries, deleted or skipped tests, new dependencies and
// routes, CORS opened to *, row level security turned off, and secrets added.
// Runs read-only git commands only (rev-parse, describe, diff, show, ls-files).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { args, render, excerpt, lf } from './_lib.mjs';

export const meta = {
  name: 'ai-diff',
  idea: '#47',
  kind: 'static',
  summary: 'Git diff between two refs: removed auth/ownership checks, weakened validation or SQL, deleted/skipped tests, new deps and routes, CORS *, RLS off, secrets added',
  usage: 'node tminus.mjs ai-diff <project-dir> [--from <ref>] [--to <ref>] [--json]   (default --from: the last tag, else HEAD when there are uncommitted changes, else the previous commit; default --to: the working tree)',
};

const GIT_BASE = ['-c', 'core.fsmonitor=false', '-c', 'core.pager=cat', '-c', 'diff.external=', '-c', 'core.quotepath=off'];
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
function git(root, argv) {
  const r = spawnSync('git', [...GIT_BASE, '-C', root, ...argv], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } });
  return { ok: r.status === 0, out: r.stdout || '', err: (r.stderr || '') + (r.error ? r.error.message : '') };
}

const ENV_FILE = /(^|\/)\.env(\.[\w-]+)?$/;
const ENV_TEMPLATE = /\.(example|sample|template|dist|defaults?)$/i;
const TEST_FILE = /(^|\/)(tests?|__tests__|spec|e2e|cypress)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(py|go)$|(^|\/)tests\.py$/;
const COMMENT = /^\s*(\/\/|#|\*|\/\*|<!--|--\s)/;
const AUTH = /\b(requireAuth\w*|requireLogin|requireUser|requireAdmin|requireRole|requireStaff|requireOwner|ensureAuth\w*|ensureLoggedIn|isAuthenticated|isLoggedIn|isAdmin|isOwner|checkOwner\w*|checkPermission\w*|authorize\w*|authenticate\w*|verifyToken|verifyJWT|verifySession|withAuth|login_required|permission_required|user_passes_test|staff_member_required|permission_classes|IsAuthenticated\w*|IsAdminUser|IsOwner\w*|has_permission|has_object_permission|check_object_permissions|PreAuthorize|authenticate_user!|get_current_user\w*|getServerSession|auth)\b/g;
const OWNER = /\b(?:user_?id|owner_?id|tenant_?id|author_?id|account_?id|created_by|owner)\s*(?:=|==|===)\s*(?:\?|\$\d|%s|:\w+|req\.user|request\.user|current_?user|session|auth\.uid\(\))|\breq\.user\.id\b|\bauth\.uid\(\)|\bcurrent_user\.id\b|\.filter\(\s*(?:owner|user|tenant|author)\w*\s*=\s*request\.user/g;
const REFUSE = /status\(\s*40[13]\s*\)|PermissionDenied|HttpResponseForbidden|abort\(\s*40[13]|Forbidden\(|status\s*=\s*40[13]/g;
const VALID = /\b(validate\w*|validator|sanitize\w*|escape\w*|is_valid|full_clean|safeParse|zod|Joi|yup|celebrate|checkSchema|DOMPurify|bleach|escapeHtml|encodeURIComponent|isEmail|isInt|isInteger|parseInt|max_length|maxLength|minLength|MaxValueValidator|MinValueValidator|allowlist|whitelist)\b/g;
const LIMITS = /\b(rateLimit|rate_limit|ratelimit|limiter|throttle\w*|slowDown|helmet|csrf\w*|CsrfViewMiddleware)\b/g;
const SQL_STR = /\x60[^\x60]*\b(SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^\x60]*\$\{|\b(SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^\n]*[\x27\x22]\s*\+\s*[\w(]|\bf[\x27\x22][^\x27\x22\n]*\b(SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^\x27\x22\n]*\{|\b(SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^\n]*[\x27\x22]\s*(%\s*[(\w]|\.format\()/i;
const SQL_PARAM = /\b(SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^\n]*(\?|\$\d|%s|:\w+)/i;
const RAW_HTML = /dangerouslySetInnerHTML|\|\s*safe\b|mark_safe\(|\.innerHTML\s*=|v-html|\{!!|autoescape\s+off|html_safe|\.raw\(/;
const SKIPPED = /\b(?:it|test|describe|context|suite)\.skip\(|\bx(?:it|describe|test)\(|\b(?:it|test|describe)\.only\(|@pytest\.mark\.skip|@unittest\.skip|\bpytest\.skip\(|\b(?:it|test)\.todo\(|@Disabled|@Ignore|\bt\.Skip\(/;
const COMMENTED_TEST = /^\s*(\/\/|#)\s*(it|test|describe|expect|assert|def test_|self\.assert|await expect)\b/;
const ASSERT = /\bexpect\(|\bassert\w*[\s(]|\.should\b|self\.assert/;
const CORS = /Access-Control-Allow-Origin[\x27\x22]?\s*[,:]\s*[\x27\x22]\*|\borigin\s*:\s*(?:[\x27\x22]\*[\x27\x22]|true)\b|\bcors\(\s*\)|CORS_ALLOW_ALL_ORIGINS\s*=\s*True|CORS_ORIGIN_ALLOW_ALL\s*=\s*True|allow_origins\s*=\s*\[\s*[\x27\x22]\*|AllowAnyOrigin/;
const CREDS = /credentials\s*:\s*true|CORS_ALLOW_CREDENTIALS\s*=\s*True|allow_credentials\s*=\s*True|Allow-Credentials[\x27\x22]?\s*[,:]\s*[\x27\x22]true/;
const LOOSE = /\bcsrf_exempt\b|csrf\s*:\s*false|verify\s*=\s*False|rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED|^\s*DEBUG\s*=\s*True|\bAllowAny\b|permission_classes\s*=\s*\[\s*\]|httpOnly\s*:\s*false|SameSite=None|SESSION_COOKIE_SECURE\s*=\s*False/;
const ROUTE = /\b(?:app|router|server|api|fastify|r|\w+Router)\.(?:get|post|put|patch|delete|all)\(\s*[\x27\x22\x60](\/[^\x27\x22\x60]*)|@\w+\.(?:route|get|post|put|patch|delete)\(\s*[\x27\x22]([^\x27\x22]+)|\b(?:re_)?path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*(?!include)|\.register\(\s*r?[\x27\x22]([^\x27\x22]+)/;
const RISKY = /admin|debug|internal|export|test|seed|dev|impersonate|sandbox|backup|dump/i;
const KEYS = [
  [/\b(sk|rk)_live_[0-9a-zA-Z]{8,}/, 'Stripe live secret key', 'CRITICAL'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key id', 'CRITICAL'],
  [/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY/, 'private key', 'CRITICAL'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/, 'GitHub token', 'HIGH'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, 'Slack token', 'HIGH'],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/, 'Anthropic key', 'HIGH'],
  [/\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/, 'OpenAI-style key', 'HIGH'],
  [/\bAIza[0-9A-Za-z_-]{30,}/, 'Google API key', 'HIGH'],
  [/\bSG\.[\w-]{16,}\.[\w-]{16,}/, 'SendGrid key', 'HIGH'],
  [/\bsk_test_[0-9a-zA-Z]{8,}/, 'Stripe test secret key', 'MEDIUM'],
  [/\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/, 'JWT (check for a service_role key)', 'HIGH'],
];
const ASSIGN = /\b([A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY)[A-Za-z0-9_]*)\b[\x27\x22]?\s*[:=]\s*[\x27\x22]([^\x27\x22\s]{8,})[\x27\x22]/i;
const PLACEHOLDER = /x{3,}|\*{3,}|\.{3}|<[^>]*>|\$\{|\{\{|your[_-]?|example|changeme|change[_-]?me|placeholder|dummy|sample|redacted|replace|todo|fixme|insert|1234567|abcdef|process\.env|os\.environ|getenv/i;

export function mask(s) {
  let out = String(s);
  for (const [re] of KEYS) out = out.replace(new RegExp(re.source, 'g'), (v) => v.slice(0, 4) + '****');
  return out.replace(new RegExp(ASSIGN.source, 'gi'), (all, k, v) => all.replace(v, v.slice(0, 4) + '****'));
}

export function parseDiff(text) {
  const files = []; let f = null; let o = 0; let n = 0;
  for (const ln of text.split('\n')) {
    let m;
    if ((m = /^diff --git a\/(.*) b\/(.*)$/.exec(ln))) { f = { old: m[1], path: m[2], status: 'M', add: [], rem: [] }; files.push(f); continue; }
    if (!f) continue;
    if (/^new file mode/.test(ln)) f.status = 'A';
    else if (/^deleted file mode/.test(ln)) f.status = 'D';
    else if (/^rename from /.test(ln)) f.status = 'R';
    else if ((m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(ln))) { o = +m[1]; n = +m[2]; }
    else if (/^(\+\+\+|---) /.test(ln)) continue;
    else if (ln.startsWith('+')) f.add.push({ s: ln.slice(1), line: n++ });
    else if (ln.startsWith('-')) f.rem.push({ s: ln.slice(1), line: o++ });
    else if (ln.startsWith(' ')) { o++; n++; }
  }
  return files;
}

function tokens(lines, re) {
  const map = new Map();
  for (const l of lines) {
    if (COMMENT.test(l.s)) continue;
    for (const m of l.s.matchAll(new RegExp(re.source, 'g'))) { const k = m[1] || m[0].replace(/\s+/g, ' '); if (!map.has(k)) map.set(k, []); map.get(k).push(l); }
  }
  return map;
}

function depsOf(rel, text) {
  if (text == null) return new Map();
  const out = new Map();
  if (/package\.json$/.test(rel)) {
    try { const j = JSON.parse(text); for (const k of ['dependencies', 'devDependencies', 'optionalDependencies']) for (const [d, v] of Object.entries(j[k] || {})) out.set(d, String(v)); } catch { /* bad json */ }
  } else {
    for (const ln of text.split('\n')) { const m = /^\s*([A-Za-z0-9_.\-[\]]+)\s*([=<>~!]=?[^#\s]*)?/.exec(ln); if (m && !/^(-|#)/.test(ln.trim())) out.set(m[1].toLowerCase(), m[2] || ''); }
  }
  return out;
}

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const title = 'ai-diff (risky changes between two git refs)';
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what: mask(what), fix });
  if (!git(root, ['rev-parse', '--is-inside-work-tree']).ok) return { title, findings, notes: ['Not a git repository (or git is not installed): nothing to compare. Run git init and commit, or point --from/--to at two refs.'] };
  const bad = (r) => r && (/^-/.test(String(r)) || !git(root, ['rev-parse', '--verify', '--quiet', String(r) + '^{commit}']).ok);
  if (bad(opt.from) || bad(opt.to)) return { title, findings, notes: ['Unknown ref: ' + (bad(opt.from) ? opt.from : opt.to) + '. Use a commit, branch or tag name.'] };
  const own = (rel) => /(^|\/)(\.t-minus|skills\/t-minus)\//.test(rel); // t-minus's own files are never part of the app
  let from = opt.from && opt.from !== true ? String(opt.from) : '';
  const to = opt.to && opt.to !== true ? String(opt.to) : '';
  if (!from) {
    const tag = git(root, ['describe', '--tags', '--abbrev=0']);
    if (tag.ok && tag.out.trim()) from = tag.out.trim();
    else {
      const head = git(root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']).ok;
      const dirty = !to && git(root, ['status', '--porcelain', '--untracked-files=normal']).out.split('\n').some((l) => l.trim() && !own(l.slice(3)));
      if (head && dirty) from = 'HEAD';
      else if (git(root, ['rev-parse', '--verify', '--quiet', 'HEAD~1^{commit}']).ok) from = 'HEAD~1';
      else from = EMPTY_TREE;
    }
  }
  const d = git(root, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '-M', '-U3', from, ...(to ? [to] : []), '--']);
  if (!d.ok) return { title, findings, notes: ['git diff failed: ' + excerpt(d.err, 160)] };
  const files = parseDiff(d.out).filter((f) => !own(f.path));
  if (!to) {
    const un = git(root, ['ls-files', '--others', '--exclude-standard', '-z']);
    for (const rel of un.out.split('\0').filter((x) => x && !own(x))) {
      if (ENV_FILE.test(rel)) { files.push({ path: rel, old: rel, status: 'A', add: [], rem: [], envOnly: true }); continue; }
      let t = '';
      try { const abs = path.join(root, rel); if (fs.statSync(abs).size < 1_500_000) t = lf(fs.readFileSync(abs, 'utf8')); } catch { continue; }
      if (t.includes('\0')) continue;
      files.push({ path: rel, old: rel, status: 'A', untracked: true, add: t.split('\n').map((s, i) => ({ s, line: i + 1 })), rem: [] });
    }
  }
  const showOld = (rel) => { const r = git(root, ['show', from + ':' + rel]); return r.ok ? r.out : null; };
  const showNew = (rel) => { if (to) { const r = git(root, ['show', to + ':' + rel]); return r.ok ? lf(r.out) : null; } try { return lf(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { return null; } };
  const code = files.filter((f) => !ENV_FILE.test(f.path) && !/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock)$/.test(f.path));
  const allAdd = code.flatMap((f) => f.add); const allRem = code.flatMap((f) => f.rem);
  const gAuthAdd = tokens(allAdd, AUTH); const gAuthRem = tokens(allRem, AUTH);
  const improved = [];
  const lossCheck = (f, re, kind, sevHere, fix) => {
    const a = tokens(f.add, re); const r = tokens(f.rem, re);
    for (const [k, rl] of r) {
      const lost = rl.length - (a.get(k) || []).length;
      if (lost <= 0) continue;
      const moved = re === AUTH && (gAuthAdd.get(k) || []).length >= (gAuthRem.get(k) || []).length;
      add(moved ? 'LOW' : sevHere, f.path, rl[0].line, kind + ' removed: \x22' + k + '\x22 (' + lost + 'x, old line ' + rl[0].line + ': ' + excerpt(rl[0].s.trim(), 70) + ')' + (moved ? '; the same name was added elsewhere in the diff, so it may have moved' : ''), fix);
    }
    for (const [k, al] of a) if (al.length > (r.get(k) || []).length) improved.push(kind + ' \x22' + k + '\x22 added in ' + f.path + ':' + al[0].line);
  };
  for (const f of code) {
    const isTest = TEST_FILE.test(f.path);
    if (f.status === 'D' && isTest) { add('HIGH', f.path, 0, 'test file deleted', 'Restore the tests, or say in the change which behaviour they covered and where it is tested now.'); continue; }
    if (!isTest) {
      lossCheck(f, AUTH, 'auth/permission check', 'HIGH', 'Put the check back (or show where the route is protected now) and add a test that calls the route signed out and as the wrong user.');
      lossCheck(f, OWNER, 'ownership filter', 'HIGH', 'Restore the owner/user condition in the query and test with a second account\x27s id.');
      lossCheck(f, REFUSE, 'access refusal', 'MEDIUM', 'Check the route still refuses the wrong user; restore the 401/403 path if it was dropped.');
      lossCheck(f, VALID, 'validation/escaping', 'MEDIUM', 'Restore the validation or escaping, or show the equivalent check that replaced it.');
      lossCheck(f, LIMITS, 'rate limit / protection middleware', 'MEDIUM', 'Restore the limiter or protection middleware on the routes that had it.');
      const near = (l) => f.rem.filter((r) => Math.abs(r.line - l.line) <= 4);
      const hadParam = f.rem.some((l) => SQL_PARAM.test(l.s) && !SQL_STR.test(l.s));
      for (const l of f.add) {
        if (COMMENT.test(l.s)) continue;
        if (SQL_STR.test(l.s)) add(hadParam ? 'HIGH' : 'MEDIUM', f.path, l.line, (hadParam ? 'parameterized query replaced by SQL built from strings: ' : 'new SQL built from strings: ') + excerpt(l.s.trim(), 90), 'Use placeholders (? / $1 / %s with a params list) or the ORM, never string building with request values.');
        else if (SQL_PARAM.test(l.s) && near(l).some((r) => SQL_STR.test(r.s))) {
          improved.push('string-built SQL replaced by a parameterized query in ' + f.path + ':' + l.line);
          if (/LIKE\s+(\?|\$\d|%s|:\w+)/i.test(l.s) && near(l).some((r) => /LIKE\s+[\x27\x22]%|LIKE\s+[\x27\x22]?\{?%/i.test(r.s)) && !/[\x27\x22\x60]%|%[\x27\x22\x60]|%\$\{/.test(l.s)) add('MEDIUM', f.path, l.line, 'behaviour change: the old query matched part of the text (LIKE \x27%...%\x27) but the new placeholder is bound without % wildcards, so only exact matches are found: ' + excerpt(l.s.trim(), 70), 'Bind the value with the wildcards added (for example \x27%\x27 + q + \x27%\x27), and add a test that searches for part of a name.');
        }
        if (RAW_HTML.test(l.s) && !f.rem.some((r) => r.s.trim() === l.s.trim())) add('MEDIUM', f.path, l.line, 'new raw HTML output (escaping off): ' + excerpt(l.s.trim(), 80), 'Render as text, or sanitize with an allowlist (DOMPurify / bleach) before inserting.');
        if (CORS.test(l.s) && !f.rem.some((r) => CORS.test(r.s))) add(CREDS.test(f.add.map((x) => x.s).join('\n') + (showNew(f.path) || '')) ? 'HIGH' : 'MEDIUM', f.path, l.line, 'CORS opened to any origin: ' + excerpt(l.s.trim(), 80), 'List the exact origins that need access; never combine * (or reflecting the origin) with credentials.');
        if (LOOSE.test(l.s) && !f.rem.some((r) => r.s.trim() === l.s.trim())) add('MEDIUM', f.path, l.line, 'protection loosened: ' + excerpt(l.s.trim(), 80), 'Undo the loosening, or limit it to the one place that needs it with a comment saying why.');
        if (/DISABLE\s+ROW\s+LEVEL\s+SECURITY|USING\s*\(\s*true\s*\)|WITH\s+CHECK\s*\(\s*true\s*\)/i.test(l.s)) add('HIGH', f.path, l.line, 'row level security turned off or opened to everyone: ' + excerpt(l.s.trim(), 80), 'Keep RLS on and write policies that compare the row owner to auth.uid().');
        const r = ROUTE.exec(l.s);
        if (r && !/^\s*(\/\/|#)/.test(l.s)) {
          const p = r[1] || r[2] || r[3] || r[4] || '';
          if (!f.rem.some((x) => x.s.includes(p) && ROUTE.test(x.s))) {
            const guarded = new RegExp(AUTH.source).test(l.s);
            add(!guarded && RISKY.test(p) ? 'HIGH' : guarded ? 'INFO' : 'LOW', f.path, l.line, 'new route ' + (p || excerpt(l.s.trim(), 50)) + (guarded ? ' (has an auth check on the same line)' : ' (no auth check on the same line)'), 'Check who may call it: test it signed out and as another user, and add it to the route inventory.');
          }
        }
      }
      if (f.status === 'A' && /(^|\/)app\/.*\/route\.(?:m?js|tsx?)$|(^|\/)pages\/api\//.test(f.path)) add('LOW', f.path, 0, 'new API route file', 'Check who may call it: test it signed out and as another user.');
      const remRls = f.rem.filter((l) => /ENABLE\s+ROW\s+LEVEL\s+SECURITY|CREATE\s+POLICY/i.test(l.s)).length;
      const addRls = f.add.filter((l) => /ENABLE\s+ROW\s+LEVEL\s+SECURITY|CREATE\s+POLICY/i.test(l.s)).length;
      if (remRls > addRls) add('HIGH', f.path, 0, 'row level security statements removed (' + (remRls - addRls) + ')', 'Restore ENABLE ROW LEVEL SECURITY and the policies, then test with two users.');
    } else {
      for (const l of f.add) if (SKIPPED.test(l.s)) add('HIGH', f.path, l.line, (/\.only\(/.test(l.s) ? 'focused test added (every other test stops running): ' : 'test skipped: ') + excerpt(l.s.trim(), 80), 'Remove the skip/only and fix the code (or the test) so it passes.');
      const commented = f.add.filter((l) => COMMENTED_TEST.test(l.s));
      if (commented.length) add('HIGH', f.path, commented[0].line, commented.length + ' test line(s) commented out, first: ' + excerpt(commented[0].s.trim(), 70), 'Uncomment the tests and make them pass; a disabled test hides the bug it was written for.');
      const lostAsserts = f.rem.filter((l) => ASSERT.test(l.s) && !COMMENT.test(l.s)).length - f.add.filter((l) => ASSERT.test(l.s) && !COMMENT.test(l.s)).length;
      if (lostAsserts >= 2) add('MEDIUM', f.path, 0, lostAsserts + ' fewer assertions than before', 'Check the removed assertions were wrong, not just failing.');
    }
    if (/(^|\/)package\.json$/.test(f.path)) {
      let oldT = ''; let newT = '';
      try { oldT = (JSON.parse(showOld(f.old) || '{}').scripts || {}).test || ''; newT = (JSON.parse(showNew(f.path) || '{}').scripts || {}).test || ''; } catch { /* bad json */ }
      if (newT !== oldT && /echo|exit 0|passWithNoTests|\|\|\s*true|--bail=0/.test(newT) && !/echo|exit 0|passWithNoTests|\|\|\s*true/.test(oldT)) add('HIGH', f.path, 0, 'test script weakened: \x22' + excerpt(oldT, 40) + '\x22 -> \x22' + excerpt(newT, 40) + '\x22', 'Restore the real test command.');
    }
    if (/(^|\/)\.github\/workflows\/|gitlab-ci|circleci/.test(f.path)) {
      for (const l of f.add) if (/continue-on-error:\s*true|\|\|\s*true/.test(l.s)) add('MEDIUM', f.path, l.line, 'CI step made non-blocking: ' + excerpt(l.s.trim(), 70), 'Let failing tests fail the build.');
      if (f.rem.some((l) => /\b(npm|pnpm|yarn)\s+(run\s+)?test|pytest|manage\.py test|go test/.test(l.s)) && !f.add.some((l) => /\b(npm|pnpm|yarn)\s+(run\s+)?test|pytest|manage\.py test|go test/.test(l.s))) add('MEDIUM', f.path, 0, 'test command removed from CI', 'Put the test step back.');
    }
    if (/(^|\/)(package\.json|requirements[\w.-]*\.txt)$/.test(f.path)) {
      const before = depsOf(f.path, f.status === 'A' ? '' : showOld(f.old)); const after = depsOf(f.path, showNew(f.path));
      const added = [...after.keys()].filter((k) => !before.has(k));
      if (added.length) add('LOW', f.path, 0, added.length + ' new dependenc' + (added.length === 1 ? 'y' : 'ies') + ': ' + added.slice(0, 12).join(', ') + (added.length > 12 ? ', +' + (added.length - 12) + ' more' : ''), 'For each: check the name is spelled right, it is maintained and widely used, and the app really needs it (run supply-chain and licenses).');
    }
    for (const l of f.add) {
      if (COMMENT.test(l.s) && !/=|:/.test(l.s)) continue;
      const k = KEYS.find(([re]) => re.test(l.s));
      const a = !k && ASSIGN.exec(l.s);
      if (k) add(k[2], f.path, l.line, k[1] + ' added: ' + excerpt(l.s.trim(), 70), 'Remove it from the code, rotate it at the provider (it is in git history now), and read it from the environment.');
      else if (a && !PLACEHOLDER.test(a[2]) && !/process\.env|os\.environ|getenv|import\.meta\.env|config\(|settings\./.test(l.s)) add('HIGH', f.path, l.line, 'secret-looking value added for ' + a[1] + ': ' + excerpt(l.s.trim(), 70), 'Move it to the environment and rotate it.');
    }
  }
  for (const f of files.filter((x) => ENV_FILE.test(x.path) && !ENV_TEMPLATE.test(x.path))) {
    if (f.status === 'D') continue;
    add('HIGH', f.path, 0, f.untracked ? 'environment file is not git-ignored, so the next commit would include it' : 'environment file ' + (f.status === 'A' ? 'added to git' : 'changed in git') + ' (values not shown)', 'Add env files to .gitignore, remove it from git (git rm --cached), and rotate every value in it.');
  }
  const plus = files.reduce((s, f) => s + f.add.length, 0); const minus = files.reduce((s, f) => s + f.rem.length, 0);
  notes.push('Compared ' + (from === EMPTY_TREE ? 'the empty tree (first commit)' : from) + ' -> ' + (to || 'working tree (including untracked files)') + ': ' + files.length + ' files, +' + plus + ' / -' + minus + ' lines.');
  if (improved.length) notes.push('Safety added in this diff (check it works, do not just trust it): ' + improved.slice(0, 6).join('; ') + (improved.length > 6 ? '; +' + (improved.length - 6) + ' more' : ''));
  notes.push('A clean result only means none of these patterns changed. Read the whole diff of every file that handles auth, money or user data.');
  return { title, findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
