// Self-tests for the extra checks in plugins/t-minus/skills/t-minus/scripts/extras/. Zero dependencies.
//   node --test tests/*.test.mjs   (Node 22 does not accept a bare folder here)
// Every fixture is built in a temporary folder; live tests use a server on 127.0.0.1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const TM = path.join(here, '..', 'plugins', 't-minus', 'skills', 't-minus', 'scripts', 'tminus.mjs');
const REPO = path.join(here, '..');

function run(args, opts = {}) {
  const r = spawnSync(process.execPath, ['--no-warnings', TM, ...args], { encoding: 'utf8', ...opts });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function runAsync(args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ['--no-warnings', TM, ...args]);
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err }));
  });
}
function tmp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-extras-'));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}

// A small app with one planted problem per check, all fake data.
const APP = {
  'package.json': JSON.stringify({ name: 'shop', engines: { node: '>=18' }, dependencies: { express: '^4.17.1' } }, null, 2),
  'Dockerfile': 'FROM node:18-alpine\nCOPY . .\nRUN npm install\nCMD ["node", "server.js"]\n',
  '.github/workflows/ci.yml': 'on: push\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@main\n      - run: npm install\n',
  'db.js': [
    "const db = require('./sqlite');",
    "db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password TEXT, birth_date TEXT, role TEXT)');",
    "db.prepare('INSERT INTO users (email, password, role) VALUES (?, ?, ?)').run('admin@example.com', 'admin123', 'admin');",
    'module.exports = db;',
  ].join('\n'),
  'server.js': [
    "const express = require('express');",
    "const db = require('./db');",
    'const app = express();',
    'app.use(express.json());',
    "app.use((req, res, next) => { res.setHeader('Access-Control-Allow-Origin', '*'); next(); });",
    "app.post('/api/signup', (req, res) => {",
    '  const { email, password, birth_date } = req.body;',
    "  db.prepare('INSERT INTO users (email, password, birth_date) VALUES (?, ?, ?)').run(email, password, birth_date);",
    '  res.json({ ok: true });',
    '});',
    "app.post('/api/otp/request', (req, res) => {",
    '  const code = String(Math.floor(Math.random() * 10000));',
    '  res.json({ sent: true, debug_code: code });',
    '});',
    "app.get('/api/admin/export', (req, res) => res.json(db.prepare('SELECT * FROM users').all()));",
    "app.use((err, req, res, next) => res.status(500).json({ error: err.message, stack: err.stack }));",
    "app.listen(3000, '127.0.0.1');",
  ].join('\n'),
  'public/index.html': [
    '<!doctype html>',
    '<html>',
    '<head><title>React App</title></head>',
    '<body>',
    '<header><img src="logo.svg"> Shop</header>',
    '<form id="signup"><input id="email"><input id="password" type="password">',
    '<label><input type="checkbox" id="marketing" checked> Send me offers and share my data with partners</label>',
    '<button>Sign up</button></form>',
    '<footer>&copy; 2024 Shop</footer>',
    '<script src="app.js"></script>',
    '</body></html>',
  ].join('\n'),
  'public/app.js': [
    "document.getElementById('signup').onsubmit = async (e) => {",
    '  e.preventDefault();',
    "  await fetch('/api/signup', { method: 'POST', body: JSON.stringify({ email: 'x' }) });",
    "  alert('Signed up sucessfully!');",
    '};',
  ].join('\n'),
  'public/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
};

function allResults(dir) {
  const r = run(['extras', 'all', dir, '--json']);
  return { code: r.code, results: JSON.parse(r.out) };
}

test('extras lists every check with its kind', () => {
  const r = run(['extras']);
  assert.equal(r.code, 0);
  for (const name of ['blast-radius', 'go-public', 'role-matrix', 'double-submit', 'seal', 'standards']) assert.match(r.out, new RegExp(`\\b${name}\\b`));
  const n = r.out.split('\n').filter((l) => /^ {2}[a-z]/.test(l)).length;
  assert.ok(n >= 25, `expected at least 25 checks, got ${n}`);
});

test('an unknown command still prints the help and exits 1', () => {
  const r = run(['no-such-check']);
  assert.equal(r.code, 1);
  assert.match(r.out, /Commands:/);
});

test('extras all finds the planted problems', () => {
  const dir = tmp(APP);
  const { code, results } = allResults(dir);
  assert.equal(code, 2);
  const text = results.flatMap((x) => (x.findings || []).map((f) => `${x.title} ${f.sev} ${f.file}:${f.line} ${f.what}`)).join('\n');
  const expect = [
    [/go-public.*admin/i, 'seeded admin with a known password'],
    [/CORS/i, 'CORS open to every origin'],
    [/debug_code/, 'debug field with the sign-in code'],
    [/React App/, 'template page title'],
    [/no alt text/i, 'logo without alt text'],
    [/[Pp]re-ticked/, 'pre-ticked sharing box'],
    [/no lang attribute/i, 'missing html lang'],
    [/Node\.js 18/, 'end-of-life Node in the Dockerfile'],
    [/actions\/checkout.*main/, 'action pinned to a branch'],
    [/birth_date/, 'personal field collected and never used'],
    [/stack/i, 'stack trace sent to users'],
  ];
  for (const [re, what] of expect) assert.match(text, re, `missed: ${what}`);
  for (const x of results) assert.ok(!x.error, `${x.title} failed: ${x.error}`);
});

test('extras all on the t-minus repo itself reports nothing from its own files', () => {
  const { results } = allResults(REPO);
  const own = results.flatMap((x) => (x.findings || []).filter((f) => /(^|\/)skills\/t-minus\//.test(f.file || '')).map((f) => `${x.title}: ${f.file}`));
  assert.deepEqual(own, []);
});

test('live checks refuse a non-loopback address', () => {
  const dir = tmp({
    'routes.json': JSON.stringify([{ method: 'GET', path: '/a', expect: { guest: 'deny' } }]),
    'roles.json': JSON.stringify({ guest: {} }),
    'plan.json': JSON.stringify({ links: [] }),
  });
  const B = 'http://10.0.0.5:3000';
  const calls = {
    'double-submit': ['--path', '/x', '--body', '{}', '--check-url', '/y', '--yes-send'],
    'role-matrix': ['--routes', path.join(dir, 'routes.json'), '--roles', path.join(dir, 'roles.json')],
    'cache-leak': ['--paths', '/a', '--as-a', '{}', '--as-b', '{}'],
    'link-reuse': ['--plan', path.join(dir, 'plan.json'), '--yes-send'],
    'names-deck': ['--path', '/s', '--field', 'name', '--template', '{"name":"{{value}}"}', '--yes-send'],
  };
  for (const [name, rest] of Object.entries(calls)) {
    const r = run([name, '--base', B, ...rest]);
    assert.equal(r.code, 1, `${name} exit code`);
    assert.match(r.err, /is not on this computer/, `${name} did not refuse the address`);
  }
});

test('live checks send nothing to another host named in a path, route or login block', async () => {
  const hits = [];
  const srv = http.createServer((req, res) => { hits.push(req.headers.host + req.url); res.setHeader('content-type', 'application/json'); res.end('[]'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  // The base is one loopback port; every path points at a second listener on
  // another origin (localhost instead of 127.0.0.1), which must stay silent.
  const base = 'http://127.0.0.1:' + port;
  const other = 'http://localhost:' + port;
  const dir = tmp({
    'routes.json': JSON.stringify([{ method: 'GET', path: '//localhost:' + port + '/route-leak', expect: { guest: 'deny' } }]),
    'roles.json': JSON.stringify({ guest: {} }),
    'roles-login.json': JSON.stringify({ member: { login: { path: other + '/login-leak', body: { email: 'a@b.c', password: 'pw' } } } }),
    'routes-ok.json': JSON.stringify([{ method: 'GET', path: '/fine', expect: { member: 'allow' } }]),
  });
  try {
    const calls = [
      ['role-matrix', '--base', base, '--routes', path.join(dir, 'routes.json'), '--roles', path.join(dir, 'roles.json')],
      ['role-matrix', '--base', base, '--routes', path.join(dir, 'routes-ok.json'), '--roles', path.join(dir, 'roles-login.json')],
      ['cache-leak', '--base', base, '--paths', other + '/cache-leak', '--as-a', '{"cookie":"sid=A"}', '--as-b', '{}'],
      ['double-submit', '--base', base, '--path', other + '/order', '--body', '{}', '--check-url', '/orders', '--yes-send'],
      ['double-submit', '--base', base, '--path', '/order', '--body', '{}', '--check-url', other + '/orders', '--yes-send'],
      ['names-deck', '--base', base, '--path', other + '/signup', '--field', 'name', '--template', '{"name":"{{value}}"}', '--yes-send'],
    ];
    for (const c of calls) await runAsync(c);
    assert.deepEqual(hits.filter((h) => h.startsWith('localhost:')), [], 'a request went to another origin');
  } finally { srv.close(); }
});

test('double-submit counts duplicate effects on a local server', async () => {
  const rows = [];
  const srv = http.createServer((req, res) => {
    if (req.method === 'POST') { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { rows.push(b); res.end('{"ok":true}'); }); return; }
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(rows));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const dry = await runAsync(['double-submit', '--base', base, '--path', '/order', '--body', '{"a":1}', '--check-url', '/orders']);
    assert.equal(rows.length, 0, 'sent writes without --yes-send');
    assert.notEqual(dry.code, 0);
    const r = await runAsync(['double-submit', '--base', base, '--path', '/order', '--body', '{"a":1}', '--check-url', '/orders', '--mode', 'parallel', '--yes-send']);
    assert.equal(r.code, 2);
    assert.match(r.out, /took effect 2 times/);
    assert.equal(rows.length, 2);
  } finally { srv.close(); }
});

test('standards maps ledger findings to OWASP, ASVS, WCAG and GDPR', () => {
  const dir = tmp({
    '.t-minus/ledger.json': JSON.stringify({ findings: [
      { id: 'SEC-001', title: 'Any logged-in user can read any order (IDOR)' },
      { id: 'SEC-002', title: 'Passwords stored in plain text' },
      { id: 'UX-001', title: 'Logo image has no alt text' },
      { id: 'PRI-001', title: 'Marketing box pre-ticked' },
      { id: 'UX-002', title: 'Typo on the order page' },
    ] }),
  });
  const r = run(['standards', dir, '--json']);
  assert.equal(r.code, 0);
  const rows = Object.fromEntries(JSON.parse(r.out).rows.map((x) => [x.id, x.refs]));
  assert.deepEqual(rows['SEC-001'].owasp, ['A01:2025 Broken Access Control']);
  assert.ok(rows['SEC-002'].owasp.includes('A04:2025 Cryptographic Failures'));
  assert.deepEqual(rows['UX-001'].wcag, ['1.1.1 Non-text Content']);
  assert.ok(rows['PRI-001'].gdpr.includes('Art. 7'));
  assert.ok(Object.values(rows['UX-002']).every((v) => v.length === 0), 'a typo should map to no standard');
  assert.equal(run(['standards', tmp({})]).code, 1);
});

test('seal notices an edited report and changed code, and ignores committing the seal', () => {
  const dir = tmp({ 'server.js': 'console.log(1)\n', 'LAUNCH_AUDIT_REPORT.md': '# Report\n\n**Verdict: No-Go**\n' });
  const s = run(['seal', dir]);
  assert.equal(s.code, 0, s.err);
  assert.match(s.out, /verdict No-Go/);
  assert.equal(run(['seal', dir, '--verify']).code, 0);
  fs.appendFileSync(path.join(dir, 'server.js'), 'console.log(2)\n');
  const v = run(['seal', dir, '--verify']);
  assert.equal(v.code, 2);
  assert.match(v.out, /server\.js/);
  fs.writeFileSync(path.join(dir, 'server.js'), 'console.log(1)\n');
  assert.equal(run(['seal', dir, '--verify']).code, 0);
  fs.appendFileSync(path.join(dir, 'LAUNCH_AUDIT_REPORT.md'), 'Go\n');
  assert.match(run(['seal', dir, '--verify']).out, /report .* was edited/);
  const git = spawnSync('git', ['--version']);
  if (git.status === 0) {
    const g = (...a) => spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' });
    fs.writeFileSync(path.join(dir, 'LAUNCH_AUDIT_REPORT.md'), '# Report\n\n**Verdict: No-Go**\n');
    g('init', '-q'); g('add', 'server.js'); g('commit', '-qm', 'app');
    assert.equal(run(['seal', dir]).code, 0);
    g('add', '-A'); g('commit', '-qm', 'audit report and seal');
    assert.equal(run(['seal', dir, '--verify']).code, 0, 'committing the report and seal must not break the seal');
  }
});
