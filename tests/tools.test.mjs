// Self-tests for the t-minus tools: bite, seatbelt, plant, import-deck, the
// misses check and the GitHub Action files. Zero dependencies.
//   node --test tests/tools.test.mjs
// Every fixture is built in a temporary folder.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(here, '..');
const TM = path.join(REPO, 'plugins', 't-minus', 'skills', 't-minus', 'scripts', 'tminus.mjs');
const SEATBELT = path.join(REPO, 'plugins', 't-minus', 'skills', 't-minus', 'scripts', 'seatbelt.mjs');
const MISSES = path.join(REPO, 'benchmarks', 'check-misses.mjs');
const ENV = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };

function run(args, opts = {}) {
  const r = spawnSync(process.execPath, ['--no-warnings', TM, ...args], { encoding: 'utf8', env: ENV, ...opts });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function tmpdir(prefix = 'tminus-tools-') { return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); }
function tmp(files) {
  const dir = tmpdir();
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}
function git(dir, ...args) {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, 'git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// ------------------------------------------------------------------ listing

test('extras lists the tools with kind tool, and extras all never runs them', () => {
  const r = run(['extras']);
  assert.equal(r.code, 0);
  for (const name of ['bite', 'plant', 'import-deck']) assert.match(r.out, new RegExp('\\n  ' + name + ' +tool '), name + ' listed as a tool');
  const dir = tmp({ 'README.md': '# empty\n' });
  const all = run(['extras', 'all', dir, '--json']);
  const titles = JSON.parse(all.out).map((x) => String(x.title || ''));
  for (const t of titles) assert.doesNotMatch(t, /\b(bite|plant|import-deck)\b/i);
  assert.ok(!fs.existsSync(path.join(dir, 'README.md-KEY')));
});

// --------------------------------------------------------------------- bite

function biteRepo() {
  const dir = tmpdir('tminus-bite-fixture-');
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  const before = [
    'function total(items) {',
    '  let sum = 0;',
    '  for (const it of items) sum += it.price * it.qty;',
    '  return sum;',
    '}',
    '',
    '// helpers',
    '',
    'function label(name) {',
    '  return name;',
    '}',
    '',
    'module.exports = { total, label };',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'cart.js'), before);
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'test', 'cart.test.js'), [
    "const test = require('node:test');",
    "const assert = require('node:assert');",
    "const { total, label } = require('../cart.js');",
    "test('negative quantities do not lower the total', () => { assert.equal(total([{ price: 2, qty: 3 }, { price: 5, qty: -4 }]), 6); });",
    "test('label returns a string', () => { assert.equal(typeof label('x'), 'string'); });",
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# cart\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'before');
  // The fix: clamp negative quantities (tested) and trim labels (not tested).
  fs.writeFileSync(path.join(dir, 'cart.js'), before
    .replace('sum += it.price * it.qty;', 'sum += it.price * Math.max(0, it.qty);')
    .replace('  return name;', '  return String(name).trim().slice(0, 80);'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# cart\n\nNow clamps quantities.\n');
  git(dir, 'commit', '-qam', 'fix');
  return dir;
}

test('bite without --yes-run prints the plan and runs nothing', () => {
  const dir = biteRepo();
  const marker = path.join(tmpdir(), 'ran.txt');
  const r = run(['bite', dir, '--fix', 'HEAD', '--test', process.execPath, '-e', "require('fs').writeFileSync(" + JSON.stringify(marker) + ", 'x')"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /plan only, nothing was run/);
  assert.match(r.out, /2 hunk\(s\) in non-test files/);
  assert.match(r.out, /skip README\.md \(not code\)/);
  assert.match(r.out, /--yes-run/);
  assert.ok(!fs.existsSync(marker), 'the test command must not run without --yes-run');
});

test('bite finds the fix hunk no test catches and leaves the repository untouched', () => {
  const dir = biteRepo();
  fs.writeFileSync(path.join(dir, 'cart.js'), fs.readFileSync(path.join(dir, 'cart.js'), 'utf8') + '// uncommitted work\n');
  const headBefore = git(dir, 'rev-parse', 'HEAD');
  const statusBefore = git(dir, 'status', '--porcelain');
  const r = run(['bite', dir, '--fix', 'HEAD', '--yes-run', '--timeout', '60', '--test', process.execPath, '--test']);
  assert.equal(r.code, 2, r.out + r.err);
  assert.match(r.out, /1 of 2 fix hunks are caught by a failing test; these are not:/);
  assert.match(r.out, /cart\.js:10 {2}return name;/);
  assert.doesNotMatch(r.out, /cart\.js:3 /);
  assert.match(r.out, /Whole fix undone at once: a test fails/);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), headBefore);
  assert.equal(git(dir, 'status', '--porcelain'), statusBefore);
  assert.match(fs.readFileSync(path.join(dir, 'cart.js'), 'utf8'), /uncommitted work/);
  assert.equal(git(dir, 'stash', 'list'), '');
});

test('bite --json with a range reports each hunk', () => {
  const dir = biteRepo();
  const r = run(['bite', dir, '--fix', 'HEAD~1..HEAD', '--yes-run', '--json', '--test', process.execPath, '--test']);
  assert.equal(r.code, 2);
  const j = JSON.parse(r.out);
  assert.equal(j.total, 2);
  assert.equal(j.caught, 1);
  assert.equal(j.baseline, 'pass');
  assert.deepEqual(j.hunks.map((h) => [h.file, h.caught]), [['cart.js', true], ['cart.js', false]]);
});

test('bite stops when the tests fail on the fix itself, and refuses option-like refs', () => {
  const dir = biteRepo();
  fs.appendFileSync(path.join(dir, 'test', 'cart.test.js'), "test('broken', () => { throw new Error('boom'); });\n");
  git(dir, 'commit', '-q', '--amend', '-a', '--no-edit');
  const r = run(['bite', dir, '--fix', 'HEAD', '--yes-run', '--test', process.execPath, '--test']);
  assert.equal(r.code, 2);
  assert.match(r.out, /do not pass on the fix itself/);
  const bad = run(['bite', dir, '--fix', '--output=x', '--test', 'node']);
  assert.equal(bad.code, 1);
});

test('bite works on a project in a subfolder of the repository', () => {
  const dir = tmpdir('tminus-bite-mono-');
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(path.join(dir, 'app', 'test'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'app', 'm.js'), 'exports.f = (x) => x;\n\n\n\nexports.g = (x) => x;\n');
  fs.writeFileSync(path.join(dir, 'app', 'test', 'm.test.js'), "const t = require('node:test'); const a = require('node:assert'); const { f } = require('../m.js'); t('f', () => a.equal(f(-1), 0));\n");
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'a');
  fs.writeFileSync(path.join(dir, 'app', 'm.js'), 'exports.f = (x) => Math.max(0, x);\n\n\n\nexports.g = (x) => String(x);\n');
  git(dir, 'commit', '-qam', 'fix');
  const r = run(['bite', path.join(dir, 'app'), '--fix', 'HEAD', '--yes-run', '--test', process.execPath, '--test']);
  assert.equal(r.code, 2, r.out + r.err);
  assert.match(r.out, /1 of 2 fix hunks are caught/);
  assert.match(r.out, /app\/m\.js:5 /);
});

// ----------------------------------------------------------------- seatbelt

function belt(event, opts = {}) {
  const r = spawnSync(process.execPath, [SEATBELT], { input: typeof event === 'string' ? event : JSON.stringify(event), encoding: 'utf8', env: ENV, ...opts });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}
function asks(r) {
  assert.equal(r.code, 0);
  assert.ok(r.out, 'expected a hook answer');
  const j = JSON.parse(r.out);
  assert.equal(j.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(j.hookSpecificOutput.permissionDecision, 'ask');
  return j.hookSpecificOutput.permissionDecisionReason;
}
const edit = (file, oldS, newS) => ({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: file, old_string: oldS, new_string: newS } });

test('seatbelt asks before each kind of dangerous edit', () => {
  const dir = tmp({ 'server.js': "const stripe = require('stripe')();\n" });
  const f = path.join(dir, 'server.js');
  const cases = [
    [edit(f, "app.get('/api/orders/:id', requireAuth, (req, res) => {", "app.get('/api/orders/:id', (req, res) => {"), /authentication or permission check/],
    [edit(path.join(dir, 'views.py'), '@login_required\ndef orders(request):', 'def orders(request):'), /authentication or permission check/],
    [edit(path.join(dir, 'm.sql'), 'ALTER TABLE orders ENABLE ROW LEVEL SECURITY;', 'ALTER TABLE orders DISABLE ROW LEVEL SECURITY;'), /row level security/],
    [edit(path.join(dir, 'm2.sql'), '', 'DROP POLICY "own rows" ON orders;'), /row level security/],
    [edit(path.join(dir, 'pay.js'), 'const key = process.env.STRIPE_KEY;', "const key = 'sk_live_" + 'a'.repeat(24) + "';"), /secret-looking/],
    [edit(path.join(dir, 'aws.js'), '', "const id = 'AKIA" + 'ABCDEFGHIJKLMNOP' + "';"), /secret-looking/],
    [edit(path.join(dir, 'key.txt'), '', '-----BEGIN RSA ' + 'PRIVATE KEY-----\nabc\n'), /secret-looking/],
    [edit(f, 'const amount = product.price * qty;', 'const amount = req.body.price * qty;'), /price or amount from the request/],
    [edit(f, 'const { id, qty } = req.body;', 'const { id, qty, price } = req.body;'), /price or amount from the request/],
    [edit(path.join(dir, 'a.test.js'), "it('refuses others', () => {", "it.skip('refuses others', () => {"), /skips, comments out or empties tests/],
    [edit(path.join(dir, 'test_x.py'), 'def test_owner():', '# def test_owner():'), /skips, comments out or empties tests/],
    [edit(path.join(dir, 'package.json'), '"test": "node --test"', '"test": "exit 0"'), /skips, comments out or empties tests/],
    [edit(f, "app.use(cors({ origin: 'https://app.example.com' }));", "app.use(cors({ origin: '*' }));"), /CORS/],
    [edit(f, '', "res.setHeader('Access-Control-Allow-Origin', '*');"), /CORS/],
    [edit(path.join(dir, 'settings.py'), "CORS_ALLOWED_ORIGINS = ['https://app.example.com']", 'CORS_ALLOW_ALL_ORIGINS = True'), /CORS/],
  ];
  for (const [ev, why] of cases) {
    const reason = asks(belt(ev));
    assert.match(reason, why, JSON.stringify(ev.tool_input));
    assert.match(reason, /Safer:/);
  }
});

test('seatbelt stays silent for harmless edits, other tools and bad input', () => {
  const dir = tmp({ 'server.js': 'module.exports = 1;\n' });
  const f = path.join(dir, 'server.js');
  const quiet = [
    edit(f, "app.get('/a', requireAuth, (req, res) => res.json(1));", "app.get('/a', requireAuth, (req, res) => res.json(2));"),
    edit(f, "res.setHeader('Access-Control-Allow-Origin', '*');\nconst a = 1;", "res.setHeader('Access-Control-Allow-Origin', '*');\nconst a = 2;"),
    edit(f, 'const total = price * qty;', 'const total = price * qty * 1;'),
    edit(path.join(dir, 'README.md'), 'Uses requireAuth on every route.', 'Uses middleware on every route.'),
    { tool_name: 'Read', tool_input: { file_path: f } },
    { tool_name: 'Bash', tool_input: { command: 'ls' } },
  ];
  for (const ev of quiet) {
    const r = belt(ev);
    assert.equal(r.code, 0);
    assert.equal(r.out, '', JSON.stringify(ev));
  }
  for (const raw of ['', 'not json', '[]', 'null']) {
    const r = belt(raw);
    assert.equal(r.code, 0);
    assert.equal(r.out, '');
  }
});

test('seatbelt: secrets in a git-ignored file pass, Write and MultiEdit are checked', () => {
  const dir = tmp({ '.gitignore': '.env.local\n', 'server.js': "const auth = require('./auth');\napp.get('/me', requireAuth, me);\n" });
  git(dir, 'init', '-q');
  const secret = "STRIPE_KEY='sk_live_" + 'b'.repeat(24) + "'\n";
  assert.equal(belt({ tool_name: 'Write', tool_input: { file_path: path.join(dir, '.env.local'), content: secret } }).out, '');
  asks(belt({ tool_name: 'Write', tool_input: { file_path: path.join(dir, 'config.js'), content: secret } }));
  const w = asks(belt({ tool_name: 'Write', tool_input: { file_path: path.join(dir, 'server.js'), content: "app.get('/me', me);\n" } }));
  assert.match(w, /server\.js/);
  asks(belt({ tool_name: 'MultiEdit', tool_input: { file_path: path.join(dir, 'server.js'), edits: [{ old_string: 'a', new_string: 'b' }, { old_string: "app.use(cors({ origin: ['https://x.example'] }))", new_string: 'app.use(cors())' }] } }));
});

// -------------------------------------------------------------------- plant

const SHOP = {
  'package.json': JSON.stringify({ name: 'shop', dependencies: { express: '^4.0.0' } }),
  'server.js': [
    "const express = require('express');",
    "const cors = require('cors');",
    "const session = require('express-session');",
    "const rateLimit = require('express-rate-limit');",
    "const db = require('./db');",
    "const { requireAuth } = require('./auth');",
    'const app = express();',
    'const loginLimiter = rateLimit({ windowMs: 60000, max: 5 });',
    "app.use(cors({ origin: 'https://shop.example.com' }));",
    '',
    '',
    '',
    "app.use(session({ secret: process.env.SESSION_SECRET, cookie: { httpOnly: true, secure: true } }));",
    'app.use(express.json());',
    '',
    '',
    "app.post('/api/login', loginLimiter, (req, res) => {",
    '  // look the user up',
    '  const email = String(req.body.email);',
    '  res.locals.tries = 1;',
    "  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(req.body.email);",
    "  res.json({ ok: !!user });",
    '});',
    '',
    '',
    '',
    "app.get('/api/products', (req, res) => res.json(db.prepare('SELECT * FROM products').all()));",
    '',
    '',
    '',
    "app.get('/api/orders/:id', requireAuth, (req, res) => {",
    "  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, req.session.userId);",
    '  res.json(order);',
    '});',
    '',
    '',
    '',
    "app.get('/api/reports', requireAuth, (req, res) => {",
    "  res.json(db.prepare('SELECT COUNT(*) AS n FROM orders').get());",
    '});',
    '',
    '',
    '',
    "app.post('/api/orders', requireAuth, (req, res) => {",
    '  const buyer = req.user.id;',
    '  const note = String(req.body.note || \'\');',
    "  if (!buyer) return res.status(401).end();",
    "  const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = ?').get(req.body.product_id, 1);",
    '  const total = product.price * req.body.quantity;',
    "  res.json({ total });",
    '});',
    '',
    '',
    '',
    "app.get('/api/profile', requireAuth, (req, res) => {",
    '  const me = req.user;',
    "  res.set('Cache-Control', 'no-store');",
    "  res.set('X-User', String(me.id));",
    "  res.send('<h1>' + escapeHtml(req.query.name) + '</h1>');",
    '});',
    '',
    "app.listen(3000, '127.0.0.1');",
    '',
  ].join('\n'),
  'db.js': 'module.exports = {};\n',
  'auth.js': 'exports.requireAuth = (req, res, next) => next();\n',
  'LAUNCH_AUDIT_REPORT.md': '# old report\n',
  'node_modules/express/index.js': 'module.exports = {};\n',
};

test('plant puts every kind of bug into a copy, keeps the key outside it and prints only its hash', () => {
  const src = tmp(SHOP);
  const before = sha(path.join(src, 'server.js'));
  const out = path.join(tmpdir(), 'planted');
  const r = run(['plant', src, '--out', out, '--count', '8', '--seed', '3']);
  assert.equal(r.code, 0, r.err);
  const keyFile = out + '-KEY/plant-key.json';
  assert.ok(fs.existsSync(keyFile));
  assert.ok(!fs.readdirSync(out).some((n) => /KEY|plant-key/.test(n)), 'no key inside the copy');
  assert.match(r.out, new RegExp('sha256 ' + sha(keyFile)));
  assert.doesNotMatch(r.out, /auth-removed|owner-filter|sql-concat|httpOnly|server\.js:/, 'stdout must not reveal the plants');
  const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const types = new Set(key.planted.map((p) => p.type));
  assert.deepEqual([...types].sort(), ['auth-removed', 'cookie-httponly-off', 'cors-widened', 'owner-filter-removed', 'price-from-client', 'rate-limit-removed', 'sanitize-removed', 'sql-concat']);
  const planted = fs.readFileSync(path.join(out, 'server.js'), 'utf8');
  assert.match(planted, /httpOnly: false/);
  assert.match(planted, /cors\(\{ origin: true \}\)/);
  assert.match(planted, /Number\(req\.body\.price\)/);
  assert.doesNotMatch(planted, /loginLimiter,/);
  assert.match(planted, /WHERE email = \\'' \+ req\.body\.email \+ '\\''\)\.get\(\)/);
  assert.doesNotMatch(planted, /escapeHtml\(/);
  assert.match(planted, /'SELECT \* FROM orders WHERE id = \?'\)\.get\(req\.params\.id\)/, 'owner filter and its argument removed together');
  assert.ok(spawnSync(process.execPath, ['--check', path.join(out, 'server.js')]).status === 0, 'the planted copy still parses');
  assert.equal(sha(path.join(src, 'server.js')), before, 'the original is unchanged');
  assert.ok(!fs.existsSync(path.join(out, 'node_modules')));
  assert.ok(!fs.existsSync(path.join(out, 'LAUNCH_AUDIT_REPORT.md')), 'earlier reports are left out');
  for (const p of key.planted) assert.ok(p.attack && p.file && p.line > 0 && p.before !== p.after, JSON.stringify(p));
});

test('plant is repeatable per seed and refuses an --out inside the project', () => {
  const src = tmp(SHOP);
  const a = path.join(tmpdir(), 'a'); const b = path.join(tmpdir(), 'b');
  assert.equal(run(['plant', src, '--out', a, '--seed', '7']).code, 0);
  assert.equal(run(['plant', src, '--out', b, '--seed', '7']).code, 0);
  const strip = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).planted;
  assert.deepEqual(strip(a + '-KEY/plant-key.json'), strip(b + '-KEY/plant-key.json'));
  const inside = run(['plant', src, '--out', path.join(src, 'copy')]);
  assert.equal(inside.code, 1);
  assert.match(inside.err, /outside the project/);
  assert.ok(!fs.existsSync(path.join(src, 'copy')));
  const again = run(['plant', src, '--out', a]);
  assert.equal(again.code, 1, 'a non-empty --out is refused');
});

test('plant score counts planted bugs a report names', () => {
  const src = tmp(SHOP);
  const out = path.join(tmpdir(), 'planted');
  run(['plant', src, '--out', out, '--count', '8', '--seed', '3']);
  const keyFile = out + '-KEY/plant-key.json';
  const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const by = (t) => key.planted.find((p) => p.type === t);
  const report = [
    '# Report', '',
    '## F-1 Session cookie readable by scripts', '',
    'server.js:' + by('cookie-httponly-off').line + ' sets the session cookie with httpOnly false.', '',
    '| F-2 | HIGH | server.js | SQL injection: the login query concatenates the email |',
    '| F-3 | MEDIUM | server.js | CORS reflects any origin |', '',
    'Unrelated paragraph about package.json and price formatting.', '',
  ].join('\n');
  const rep = path.join(tmpdir(), 'report.md');
  fs.writeFileSync(rep, report);
  const r = run(['plant', 'score', keyFile, rep, '--json']);
  assert.equal(r.code, 2);
  const j = JSON.parse(r.out);
  assert.equal(j.planted, 8);
  const found = j.items.filter((i) => i.found).map((i) => i.type).sort();
  assert.deepEqual(found, ['cookie-httponly-off', 'cors-widened', 'sql-concat']);
  assert.ok(j.items.find((i) => i.type === 'cookie-httponly-off').nearLine);
  const text = run(['plant', 'score', keyFile, rep]);
  assert.match(text.out, /3 of 8 planted bug/);
  assert.match(text.out, /rough measure/);
  assert.match(text.out, /re-running each planted attack/);
});

// -------------------------------------------------------------- import-deck

test('import-deck writes the messy files, a README and expected values', () => {
  const out = path.join(tmpdir(), 'deck');
  const r = run(['import-deck', out, '--rows', '50000']);
  assert.equal(r.code, 0, r.err);
  const names = fs.readdirSync(out);
  assert.ok(names.includes('README.md') && names.includes('expected.json'));
  assert.ok(names.filter((n) => n.endsWith('.csv')).length >= 18);
  const buf = (n) => fs.readFileSync(path.join(out, n));
  assert.deepEqual([...buf('01-utf8-bom.csv').subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  assert.match(buf('02-semicolon-comma-decimal.csv').toString(), /^sku;name;email;price;quantity;date\n.*;12,50;/m);
  assert.match(buf('04-ambiguous-dates.csv').toString(), /03\/04\/2026[\s\S]*13\/04\/2026[\s\S]*04\/13\/2026/);
  assert.match(buf('05-excel-serial-dates.csv').toString(), /,46115\n/);
  assert.equal(buf('07-duplicate-rows.csv').toString().split('\n').filter((l) => l.startsWith('SKU-7001,')).length, 3);
  assert.match(buf('09-quoted-newline-and-quotes.csv').toString(), /"Kopi\nSusu, large"/);
  assert.match(buf('09-quoted-newline-and-quotes.csv').toString(), /"The ""Best"" Bagel"/);
  assert.ok(buf('10-very-long-field.csv').length > 200000);
  assert.equal(buf('11-large-50000-rows.csv').toString().trimEnd().split('\n').length, 50001);
  assert.match(buf('12-truncated.csv').toString(), /"Roti Bak$/);
  const latin = buf('13-latin1.csv');
  assert.ok(latin.includes(Buffer.from([0x43, 0x61, 0x66, 0xE9])), 'Latin-1 e-acute byte');
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(latin));
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(buf('14-mixed-encoding.csv')));
  assert.match(buf('15-formula-cells.csv').toString(), /"=HYPERLINK\(""http:\/\/test\.invalid\/[^"]*"",""TEST STRING/);
  assert.match(buf('17-crlf-and-mixed-line-endings.csv').toString(), /\r\n.*\r[^\n]/);
  const readme = buf('README.md').toString();
  for (const n of names.filter((x) => x.endsWith('.csv'))) assert.ok(readme.includes(n), 'README covers ' + n);
  assert.match(readme, /never changes a value silently/i);
  const exp = JSON.parse(buf('expected.json').toString());
  assert.equal(exp['02-semicolon-comma-decimal.csv'].values['SKU-2001.price'], '12.50');
  assert.equal(exp['13-latin1.csv'].values['SKU-1301.name'], 'Caf\u00e9 cr\u00e8me');
});

test('import-deck refuses a non-empty folder and unknown kinds', () => {
  const out = tmp({ 'keep.txt': 'x' });
  assert.equal(run(['import-deck', out]).code, 1);
  assert.equal(fs.readdirSync(out).length, 1);
  assert.equal(run(['import-deck', path.join(tmpdir(), 'x'), '--kind', 'xlsx']).code, 1);
});

// ------------------------------------------------------------ misses check

test('check-misses passes the offline cases and lists model-run cases', () => {
  const r = spawnSync(process.execPath, [MISSES, '--json'], { encoding: 'utf8', env: ENV, cwd: REPO });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  const st = Object.fromEntries(j.results.map((x) => [x.id, x.status]));
  for (const id of ['M1', 'M4', 'M4b', 'M6', 'M7', 'M8', 'M9', 'M10']) assert.equal(st[id], 'PASS', id + ': ' + JSON.stringify(j.results.find((x) => x.id === id)));
  for (const id of ['M2', 'M3', 'M5']) assert.equal(st[id], 'NEEDS A MODEL RUN', id);
});

test('check-misses reports FAIL when the helper does not do its job', () => {
  const stub = path.join(tmpdir(), 'stub.mjs');
  fs.writeFileSync(stub, "process.stdout.write('{}\\n');\n");
  const r = spawnSync(process.execPath, [MISSES, '--tminus', stub], { encoding: 'utf8', env: ENV });
  assert.equal(r.status, 2);
  for (const id of ['M1', 'M4', 'M6', 'M7']) assert.match(r.stdout, new RegExp('^FAIL +' + id + ' ', 'm'));
  assert.match(r.stdout, /^NEEDS A MODEL RUN M2 /m);
});

// ------------------------------------------------------- GitHub Action files

test('action.yml is marked untested, has the inputs, keeps inputs out of shell scripts and invents no SHAs', () => {
  const y = fs.readFileSync(path.join(REPO, 'action.yml'), 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts use CR LF
  assert.match(y.split('\n')[0], /UNTESTED/);
  for (const k of ['mode', 'fail-level', 'anthropic_api_key']) assert.match(y, new RegExp('^  ' + k + ':', 'm'));
  assert.match(y, /using: 'composite'/);
  assert.match(y, /anthropics\/claude-code-action@/);
  const uses = [...y.matchAll(/^\s*(?:#\s*)?-?\s*uses:\s*(\S+)/gm)].map((m) => m[1]);
  assert.ok(uses.length >= 1);
  for (const u of uses) assert.ok(/@[0-9a-f]{40}$/.test(u) || /@<pin$/.test(u), 'pinned or placeholder: ' + u);
  // Inside run: blocks, inputs reach the shell only through env.
  const runBlocks = y.split(/\n\s+run: \|\n/).slice(1).map((b) => b.split(/\n {4}- name:/)[0]);
  assert.ok(runBlocks.length >= 2);
  for (const b of runBlocks) assert.doesNotMatch(b, /\$\{\{/);
});

test('weekly-watch template runs weekly, compares runs, says not tested and invents no SHAs', () => {
  const d = fs.readFileSync(path.join(REPO, 'docs', 'weekly-watch.md'), 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts use CR LF
  assert.match(d, /not tested: Actions can't run here/i);
  assert.match(d, /schedule:\n\s+- cron: '[^']+'/);
  assert.match(d, /issues: write/);
  assert.match(d, /gh issue create/);
  assert.match(d, /new_count != '0'/);
  for (const m of d.matchAll(/uses:\s*(\S+)/g)) assert.ok(/@[0-9a-f]{40}$/.test(m[1]) || /@<pin$/.test(m[1]), m[1]);
  const s = fs.readFileSync(path.join(REPO, 'docs', 'seatbelt.md'), 'utf8');
  assert.match(s, /does not turn it on|does NOT register/i);
  assert.match(s, /"matcher": "Edit\|Write\|MultiEdit"/);
  assert.match(s, /seatbelt\.mjs/);
  assert.match(s, /## Turn it off/);
});
