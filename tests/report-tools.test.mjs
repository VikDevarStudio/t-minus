// Self-tests for the t-minus report tools (score, passport, issues, owners, summary,
// mission, decisions, dossier, flightlog, catalog, sources, checkpoint). Zero dependencies.
//   node --test tests/report-tools.test.mjs
// Every fixture is built in a temporary folder; git repos are made with spawnSync('git', [...]).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const TM = path.join(here, '..', 'plugins', 't-minus', 'skills', 't-minus', 'scripts', 'tminus.mjs');
const ENV = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };
const HAS_GIT = spawnSync('git', ['--version']).status === 0;

function run(args) {
  const r = spawnSync(process.execPath, ['--no-warnings', TM, ...args], { encoding: 'utf8', env: ENV });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const json = (args) => { const r = run([...args, '--json']); return { ...r, data: JSON.parse(r.out) }; };
function tmp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-report-'));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  }
  return dir;
}
function gitIn(dir, name = 'Ana Dev', email = 'ana@example.com') {
  return (...a) => {
    const r = spawnSync('git', ['-C', dir, '-c', 'user.name=' + name, '-c', 'user.email=' + email, '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
}
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

// A ledger with a planted mix: an open HIGH (with a secret-looking string and an email in its
// title), a Needs-human MEDIUM, a fixed CRITICAL and an untested data-access control.
const BAD_LEDGER = {
  version: 1, tminus: '3.2.0', mode: 'full', commit: 'abc1234', date: '2026-12-11', opened: ['server.js'],
  findings: [
    { id: 'SEC-001', title: 'Any user can read any order; key sk_' + 'live_abcdefgh12345 owner admin@example.com', area: 'security', severity: 'HIGH', status: 'Open', files: ['server.js:2'], effort: '2h', steps: ['log in as B', 'GET /orders/1'] },
    { id: 'PRI-002', title: 'Marketing box pre-ticked', area: 'privacy', severity: 'MEDIUM', status: 'Needs human', decision: 'keep or drop the newsletter box', files: ['public/signup.html', '.env'] },
    { id: 'SEC-003', title: 'Passwords stored in plain text', area: 'security', severity: 'CRITICAL', status: 'Fixed', files: ['db.js:4'] },
  ],
  controls: [{ id: 'CTL-1', area: 'data-access', claim: 'a user reads only their own orders', status: 'Present, untested' }],
};
const BAD_APP = {
  'server.js': "const db = require('./db');\napp.get('/orders/:id', (req, res) => res.json(db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id)));\n",
  'util.js': 'module.exports = 1;\n',
  '.t-minus/ledger.json': BAD_LEDGER,
};
// A clean app: no sensitive code, everything opened, one LOW open. The gate says Go.
const GOOD_LEDGER = { version: 1, tminus: '3.2.0', mode: 'full', date: '2026-12-11', opened: ['server.js'], findings: [{ id: 'UX-1', title: 'Button label is vague', area: 'ux', severity: 'LOW', status: 'Open' }], controls: [] };
const GOOD_APP = { 'server.js': "console.log('hello');\n", 'LAUNCH_AUDIT_REPORT.md': '# Report\n\n**Verdict: Go**\n', '.t-minus/ledger.json': GOOD_LEDGER };

test('every report tool is listed with kind report', () => {
  const r = run(['extras']);
  for (const n of ['score', 'passport', 'issues', 'owners', 'summary', 'mission', 'decisions', 'dossier', 'flightlog', 'catalog', 'sources', 'checkpoint']) {
    assert.match(r.out, new RegExp('\\b' + n + '\\s+report\\b'), n);
  }
});

test('score follows the published formula and caps at 49 with an open HIGH', () => {
  const dir = tmp(BAD_APP);
  const { code, data } = json(['score', dir]);
  assert.equal(code, 0);
  // findings: HIGH 12 + MEDIUM 4 = 16; proof: 0 of 1 proven = 25; coverage: 1 of 2 files = round(7.5) = 8
  assert.equal(data.parts.findings.penalty, 16);
  assert.equal(data.parts.proof.penalty, 25);
  assert.equal(data.parts.coverage.penalty, 8);
  assert.equal(data.uncapped, 51);
  assert.equal(data.score, 49);
  assert.ok(data.capReasons.some((x) => /open HIGH/.test(x)));
  const good = json(['score', tmp(GOOD_APP)]).data;
  assert.equal(good.gate, 'Go');
  assert.equal(good.score, 99);
  assert.equal(run(['score', tmp({})]).code, 1, 'no ledger is a usage error');
});

test('score --save appends a dated line with a trend to T-MINUS-HISTORY.md', () => {
  const dir = tmp({ ...BAD_APP, 'T-MINUS-HISTORY.md': '# t-minus history\n\n## Launch Readiness Score history\n\n- 2026-11-01 score 20/100 (not ready), gate No-Go  trend [:]\n' });
  assert.equal(run(['score', dir, '--save', '--today', '2026-12-11']).code, 0);
  const h = read(dir, 'T-MINUS-HISTORY.md');
  assert.match(h, /- 2026-12-11 score 49\/100 \(not ready/);
  assert.match(h, /trend \[\.-\]/, 'trend uses the old score (20) and the new one (49)');
  assert.equal((h.match(/## Launch Readiness Score history/g) || []).length, 1);
});

test('passport: sealed Go prints a badge; changed code or No-Go gives no badge', { skip: !HAS_GIT }, () => {
  const dir = tmp(GOOD_APP);
  const g = gitIn(dir);
  g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'app');
  assert.equal(run(['seal', dir]).code, 0);
  const ok = run(['passport', dir]);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(ok.out, /img\.shields\.io\/badge\/checked%20by%20t--minus-Go%20%7C%202026--12--11-brightgreen/);
  const pass = read(dir, '.t-minus/PASSPORT.md');
  assert.match(pass, /\| Verdict \| \*\*Go\*\* \|/);
  assert.doesNotMatch(pass, /server\.js|Button label/, 'no file paths or finding text');
  // Committing the report and seal afterwards keeps the badge.
  g('add', '-A'); g('commit', '-qm', 'report and seal');
  assert.equal(run(['passport', dir]).code, 0);
  // A code change breaks the seal: no badge, and the reason is given.
  fs.appendFileSync(path.join(dir, 'server.js'), "console.log('changed');\n");
  const no = run(['passport', dir]);
  assert.equal(no.code, 2);
  assert.match(no.out, /No badge/);
  assert.match(no.out, /seal is broken/);
  assert.doesNotMatch(read(dir, '.t-minus/PASSPORT.md'), /shields\.io/);
});

test('passport refuses a badge for a No-Go and never leaks secrets or emails', () => {
  const dir = tmp(BAD_APP);
  const r = run(['passport', dir]);
  assert.equal(r.code, 2);
  assert.match(r.out, /verdict is No-Go/);
  assert.match(r.out, /no \.t-minus\/seal\.json/);
  const p = read(dir, '.t-minus/PASSPORT.md');
  assert.match(p, /\| HIGH \| 1 \|/);
  assert.doesNotMatch(p, /sk_live|example\.com|server\.js|\.env/);
});

test('issues writes drafts and prints gh commands for bash and PowerShell without running them', () => {
  const dir = tmp(BAD_APP);
  const r = run(['issues', dir]);
  assert.equal(r.code, 0, r.err);
  const files = fs.readdirSync(path.join(dir, '.t-minus', 'issues')).sort();
  assert.deepEqual(files, ['PRI-002.md', 'SEC-001.md'], 'the fixed CRITICAL gets no issue');
  const sec = read(dir, '.t-minus/issues/SEC-001.md');
  assert.match(sec, /## Why it matters/);
  assert.match(sec, /## How to prove the fix/);
  assert.match(sec, /1\. log in as B/);
  assert.match(sec, /severity-high/);
  assert.doesNotMatch(sec, /sk_live|admin@example\.com/);
  assert.doesNotMatch(read(dir, '.t-minus/issues/PRI-002.md'), /\.env/, 'paths to secret files are left out');
  assert.match(r.out, /gh issue create --title \x27SEC-001: .*\x27 --body-file \x27\.t-minus\/issues\/SEC-001\.md\x27/);
  assert.match(r.out, /PowerShell:/);
  assert.match(r.out, /owner says yes/);
  const q = tmp({ '.t-minus/ledger.json': { findings: [{ id: 'X-1', title: "Owner\x27s page", severity: 'LOW' }] } });
  const out = run(['issues', q]).out;
  assert.ok(out.includes("--title \x27X-1: Owner\x27\\\x27\x27s page\x27"), 'bash quote escaping');
  assert.ok(out.includes("--title \x27X-1: Owner\x27\x27s page\x27"), 'PowerShell quote escaping');
});

test('owners groups findings by author name from git history, never emails', { skip: !HAS_GIT }, () => {
  const dir = tmp({
    'server.js': 'line1\nline2\nline3\n', 'db.js': 'a\n', 'new.js': 'n\n',
    '.t-minus/ledger.json': { findings: [
      { id: 'A-1', title: 'In server', severity: 'HIGH', files: ['server.js:2'] },
      { id: 'A-2', title: 'In db', severity: 'LOW', files: ['db.js'] },
      { id: 'A-3', title: 'Nobody', severity: 'LOW', files: ['missing.js'] },
      { id: 'A-4', title: 'Closed', severity: 'LOW', status: 'Fixed', files: ['db.js'] },
    ] },
  });
  const ana = gitIn(dir, 'Ana Dev', 'ana@example.com');
  const budi = gitIn(dir, 'Budi Ops', 'budi@example.com');
  ana('init', '-q'); ana('add', 'server.js'); ana('commit', '-qm', 'server');
  budi('add', 'db.js'); budi('commit', '-qm', 'db');
  fs.writeFileSync(path.join(dir, 'server.js'), 'line1\nline2 changed\nline3\n');
  budi('commit', '-qam', 'change line 2');
  const { data } = json(['owners', dir]);
  const by = Object.fromEntries(data.rows.map((x) => [x.id, x.owner]));
  assert.equal(by['A-1'], 'Budi Ops', 'blame of the named line');
  assert.equal(by['A-2'], 'Budi Ops');
  assert.equal(by['A-3'], 'no history');
  assert.ok(!('A-4' in by), 'closed findings are left out without --all');
  const text = run(['owners', dir]).out;
  assert.match(text, /Budi Ops \(2\)/);
  assert.doesNotMatch(text, /@example\.com/);
});

test('summary prints five lines with verdict, risks, effort, decisions and next step', () => {
  const r = run(['summary', tmp(BAD_APP)]);
  assert.equal(r.code, 0);
  const lines = r.out.trim().split('\n');
  assert.equal(lines.length, 5);
  assert.match(lines[0], /^Can we launch\? Not yet \(No-Go\)/);
  assert.match(lines[1], /1\) Any user can read any order.*\[HIGH\]/);
  assert.doesNotMatch(lines[1], /sk_live|admin@/);
  assert.match(lines[2], /about 2 hours for 1 of 2 open items/);
  assert.match(lines[3], /PRI-002 keep or drop the newsletter box/);
  assert.match(lines[4], /fix SEC-001/);
  const good = run(['summary', tmp(GOOD_APP)]).out.trim().split('\n');
  assert.match(good[0], /Yes, the gate says Go/);
  assert.match(good[2], /not estimated/);
});

test('mission writes a self-contained page that refreshes every 15 seconds', () => {
  const dir = tmp({ ...BAD_APP, '.t-minus/progress.json': { phase: 'C Security', step: 'testing <orders>', notes: ['recon done'], redteam: { planned: 10, tried: 4 } } });
  assert.equal(run(['mission', dir]).code, 0);
  const html = read(dir, '.t-minus/mission.html');
  assert.match(html, /<meta http-equiv="refresh" content="15">/);
  assert.doesNotMatch(html, /<script|src=|href="http/i, 'no scripts or outside files');
  assert.match(html, /C Security/);
  assert.match(html, /testing &lt;orders&gt;/, 'progress text is escaped');
  assert.match(html, /4 \/ 10/);
  assert.match(html, /stop and report/);
  assert.match(html, /SEC-001/);
  assert.doesNotMatch(html, /sk_live|admin@example\.com/);
});

test('decisions: page, import with validation, merge, and due', () => {
  const dir = tmp(BAD_APP);
  assert.equal(run(['decisions', 'page', dir]).code, 0);
  const html = read(dir, '.t-minus/decisions.html');
  assert.match(html, /new Blob\(/);
  assert.doesNotMatch(html, /fetch\(|XMLHttpRequest|sendBeacon|https?:\/\//, 'no network code');
  assert.match(html, /value="accept"/);
  const good = path.join(dir, 'dl.json');
  fs.writeFileSync(good, JSON.stringify({ version: 1, decisions: [{ id: 'SEC-001', choice: 'fix', reason: '' }, { id: 'PRI-002', choice: 'accept', reason: 'legal said fine for now', expires: '2027-01-15' }] }));
  const imp = run(['decisions', 'import', good, dir, '--today', '2026-12-11']);
  assert.equal(imp.code, 0, imp.out + imp.err);
  assert.equal(JSON.parse(read(dir, '.t-minus/decisions.json')).decisions.length, 2);
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify({ decisions: [{ id: 'NOPE', choice: 'fix' }, { id: 'SEC-001', choice: 'accept', reason: '', expires: '2020-01-01' }, { id: 'PRI-002', choice: 'disagree' }] }));
  const rej = run(['decisions', 'import', bad, dir, '--today', '2026-12-11']);
  assert.equal(rej.code, 1);
  assert.match(rej.out, /NOPE is not a finding/);
  assert.match(rej.out, /needs a reason/);
  assert.match(rej.out, /not in the future/);
  assert.equal(JSON.parse(read(dir, '.t-minus/decisions.json')).decisions.length, 2, 'a bad file changes nothing');
  assert.match(run(['decisions', 'page', dir]).code === 0 && read(dir, '.t-minus/decisions.html'), /legal said fine for now/, 'earlier decisions are filled in');
  assert.equal(run(['decisions', 'due', dir, '--today', '2026-12-20']).code, 0);
  const due = run(['decisions', 'due', dir, '--today', '2027-02-01']);
  assert.equal(due.code, 2);
  assert.match(due.out, /PRI-002 expired 2027-01-15/);
});

test('dossier: init writes the sections, check flags missing sections, expired risks and old claims', () => {
  const dir = tmp({ ...BAD_APP, '.t-minus/decisions.json': { version: 1, decisions: [{ id: 'PRI-002', choice: 'accept', reason: 'ok for beta', expires: '2027-01-15', decided: '2026-12-11' }] } });
  assert.equal(run(['dossier', 'init', dir, '--today', '2026-12-11']).code, 0);
  const d = read(dir, '.t-minus/dossier.md');
  for (const s of ['Architecture', 'Roles', 'Data', 'Owner decisions', 'Accepted risks', 'Proven false findings', 'Settled questions']) assert.match(d, new RegExp('## ' + s));
  assert.match(d, /- PRI-002: ok for beta \(expires 2027-01-15, verified 2026-12-11\)/);
  assert.equal(run(['dossier', 'check', dir, '--today', '2026-12-20']).code, 0);
  assert.match(run(['dossier', 'init', dir]).out, /already exists/);
  const late = json(['dossier', 'check', dir, '--today', '2027-04-01']);
  assert.equal(late.code, 2);
  assert.equal(late.data.expired.length, 1);
  assert.equal(late.data.old.length, 1);
  fs.writeFileSync(path.join(dir, '.t-minus', 'dossier.md'), '# App dossier\n\n## Architecture\n\n- Express app (verified 2026-12-01)\n');
  const miss = json(['dossier', 'check', dir, '--today', '2026-12-11']);
  assert.equal(miss.code, 2);
  assert.ok(miss.data.missing.includes('Accepted risks'));
});

test('flightlog: chain verifies, tampering is found at the right line, files are listed', () => {
  const dir = tmp({});
  for (const [k, t] of [['read', 'server.js -- routes'], ['command', 'npm test'], ['write', 'server.js'], ['request', 'GET /orders/2 as B -> 403'], ['note', 'phase C done']]) {
    assert.equal(run(['flightlog', 'add', dir, k, t]).code, 0);
  }
  const ok = json(['flightlog', 'verify', dir]);
  assert.equal(ok.code, 0);
  assert.equal(ok.data.lines, 5);
  const head = ok.data.head;
  const files = json(['flightlog', 'files', dir]).data.files;
  assert.deepEqual(files, [{ file: 'server.js', read: 1, write: 1 }]);
  const logFile = path.join(dir, '.t-minus', 'flightlog.jsonl');
  const original = fs.readFileSync(logFile, 'utf8');
  // Edit line 2's text.
  fs.writeFileSync(logFile, original.replace('npm test', 'npm run deploy'));
  let v = json(['flightlog', 'verify', dir]);
  assert.equal(v.code, 2);
  assert.equal(v.data.broken, 2);
  assert.match(v.data.why, /edited/);
  // Remove line 3.
  fs.writeFileSync(logFile, original.split('\n').filter((_, i) => i !== 2).join('\n'));
  v = json(['flightlog', 'verify', dir]);
  assert.equal(v.data.broken, 3);
  // Cut off the last line: only visible against the head hash.
  fs.writeFileSync(logFile, original.split('\n').slice(0, 4).join('\n') + '\n');
  assert.equal(run(['flightlog', 'verify', dir]).code, 0);
  assert.equal(run(['flightlog', 'verify', dir, '--head', head]).code, 2);
  fs.writeFileSync(logFile, original);
  assert.equal(run(['flightlog', 'verify', dir, '--head', head]).code, 0);
  assert.equal(run(['flightlog', 'add', dir, 'hack', 'x']).code, 1, 'unknown kinds are refused');
  run(['flightlog', 'add', dir, 'note', 'token sk_' + 'live_abcdefgh12345']);
  assert.doesNotMatch(fs.readFileSync(logFile, 'utf8'), /sk_live_abcdefgh/);
});

test('catalog indexes bullets with stable ids, counts ledger coverage and gives stats', () => {
  const skill = tmp({
    'references/security.md': '# Security\n\n**Applies when:** the app has login\n\n## Login (#12)\n\n- Rate limit the login form.\n- Hash passwords.\n  - nested, not counted\n\n```\n- in a code block, not counted\n```\n',
    'references/extras/brand.md': '# Brand\n\n- Logo has alt text.\n',
    'references/notes.md': '- a bullet before any heading is not counted\n',
  });
  const cat = JSON.parse(run(['catalog', skill]).out);
  assert.equal(cat.total, 3);
  const login = cat.items.filter((x) => x.heading === 'Login (#12)');
  assert.equal(login.length, 2);
  assert.match(login[0].id, /^security\.login\.[0-9a-f]{6}$/);
  assert.equal(login[0].applies, 'the app has login');
  assert.equal(JSON.parse(run(['catalog', skill]).out).items[0].id, cat.items[0].id, 'ids are stable');
  assert.ok(cat.items.some((x) => /^extras-brand\.brand\./.test(x.id)));
  const ledger = path.join(skill, 'ledger.json');
  fs.writeFileSync(ledger, JSON.stringify({ findings: [{ id: 'S-1', check: login[0].id }, { id: 'S-2', check: 'security.login.000000' }], controls: [{ id: 'C-1', check: [login[1].id] }] }));
  const c = json(['catalog', 'count', skill, '--ledger', ledger]).data;
  assert.equal(c.covered, 2);
  assert.equal(c.catalog, 3);
  assert.deepEqual(c.unknown, ['security.login.000000']);
  assert.match(run(['catalog', 'stats', skill]).out, /2\s+security\.md/);
  // The real skill folder indexes without error.
  const real = run(['catalog', 'stats']);
  assert.equal(real.code, 0);
  assert.match(real.out, /checklist items/);
});

test('sources sorts rule lines by source and date and exits 2 when a date is stale', () => {
  const skill = tmp({
    'references/legal.md': [
      '# Legal', '',
      '- GDPR consent must be freely given (source: https://eur-lex.europa.eu/eli/reg/2016/679/oj, verified 2026-11).',
      '- COPPA applies to children under 13.',
      '- App Store Review Guideline 5.1.1 asks for account deletion (verified 2025-01).',
      '- A plain line with no rule name.',
    ].join('\n'),
    'references/a11y.md': '# A11y\n\nSources (read 2026-12-01): w3.org/TR/WCAG22/\n\n- Meet WCAG 2.2 AA.\n',
  });
  const r = json(['sources', skill, '--today', '2026-12-11']);
  assert.equal(r.code, 2);
  const by = Object.fromEntries(r.data.rows.map((x) => [x.rule, x]));
  assert.equal(by['GDPR'].status, 'sourced and dated');
  assert.equal(by['COPPA'].status, 'no source');
  assert.equal(by['WCAG'].status, 'file-level source');
  assert.equal(r.data.stale.length, 1);
  assert.match(r.data.stale[0].file, /legal\.md/);
  const fresh = tmp({ 'references/x.md': '# X\n\n- GDPR rule (source: https://eur-lex.europa.eu/, verified 2026-10).\n' });
  assert.equal(run(['sources', fresh, '--today', '2026-12-11']).code, 0);
  assert.equal(run(['sources', fresh, '--today', '2027-06-11']).code, 2);
});

test('checkpoint: resume passes on unchanged code and refuses after a change', { skip: !HAS_GIT }, () => {
  const dir = tmp({ 'app.js': 'x\n', '.t-minus/ledger.json': BAD_LEDGER });
  const g = gitIn(dir);
  g('init', '-q'); g('add', 'app.js'); g('commit', '-qm', 'init');
  assert.equal(run(['checkpoint', 'save', dir, '--step', 'recon done', '--next', 'phase C']).code, 0);
  assert.equal(run(['checkpoint', 'save', dir, '--step', 'C started', '--next', 'webhooks']).code, 0);
  const cp = JSON.parse(read(dir, '.t-minus/checkpoint.json'));
  assert.equal(cp.steps.length, 2);
  assert.equal(cp.findings.open, 2);
  assert.match(cp.tree, /^[0-9a-f]{64}$/);
  // Writing audit files (report, other .t-minus files) is not a code change.
  fs.writeFileSync(path.join(dir, 'LAUNCH_AUDIT_REPORT.md'), '# draft\n');
  const ok = run(['checkpoint', 'resume', dir]);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /next: webhooks/);
  assert.match(ok.out, /recon done/);
  // A code change is refused, and --accept-changes lets it through with a warning.
  fs.appendFileSync(path.join(dir, 'app.js'), 'y\n');
  const no = run(['checkpoint', 'resume', dir]);
  assert.equal(no.code, 2);
  assert.match(no.out, /REFUSED/);
  assert.match(no.out, /app\.js/);
  const acc = run(['checkpoint', 'resume', dir, '--accept-changes']);
  assert.equal(acc.code, 0);
  assert.match(acc.out, /WARNING/);
  // A new commit of the change is still a change; a new untracked file is too.
  g('commit', '-qam', 'edit');
  assert.equal(run(['checkpoint', 'resume', dir]).code, 2);
  assert.equal(run(['checkpoint', 'save', dir, '--step', 's', '--next', 'n']).code, 0);
  fs.writeFileSync(path.join(dir, 'extra.js'), 'z\n');
  assert.equal(run(['checkpoint', 'resume', dir]).code, 2);
  assert.equal(run(['checkpoint', 'save', dir, '--step', 'only step']).code, 1, '--next is required');
});

test('checkpoint works without git by hashing files', () => {
  const dir = tmp({ 'app.py': 'print(1)\n' });
  assert.equal(run(['checkpoint', 'save', dir, '--step', 'a', '--next', 'b']).code, 0);
  assert.equal(run(['checkpoint', 'resume', dir]).code, 0);
  fs.writeFileSync(path.join(dir, 'app.py'), 'print(2)\n');
  const r = run(['checkpoint', 'resume', dir]);
  assert.equal(r.code, 2);
  assert.match(r.out, /app\.py/);
  assert.equal(run(['checkpoint', 'resume', tmp({})]).code, 1, 'no checkpoint is a usage error');
});
