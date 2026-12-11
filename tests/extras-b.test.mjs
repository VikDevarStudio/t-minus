// Self-tests for the extra checks built in batch B (auth-chain, cve-reach, data-health,
// ai-editability, builder-fingerprint, data-cost, design-entropy, ai-search,
// store-listing, glance, location-leak, services). Zero dependencies.
//   node --test tests/extras-b.test.mjs
// Every fixture is built in a temporary folder with planted problems; all data is fake.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const TM = path.join(here, '..', 'plugins', 't-minus', 'skills', 't-minus', 'scripts', 'tminus.mjs');
const ENV = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' };

function run(args) {
  const r = spawnSync(process.execPath, ['--no-warnings', TM, ...args], { encoding: 'utf8', env: ENV });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function json(args) {
  const r = run([...args, '--json']);
  try { return JSON.parse(r.out); } catch { throw new Error('not JSON: ' + r.out.slice(0, 400) + r.err.slice(0, 400)); }
}
function tmp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-xb-'));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}
const highs = (r) => r.findings.filter((f) => f.sev === 'HIGH' || f.sev === 'CRITICAL');
const has = (r, re, sev) => r.findings.some((f) => re.test(f.what) && (!sev || f.sev === sev));
const L = (...lines) => lines.join('\n') + '\n';

// ---------------------------------------------------------------- auth-chain
test('auth-chain maps Express middleware order, mounts and owner filters', () => {
  const dir = tmp({
    'package.json': '{"dependencies":{"express":"4.21.2"}}',
    'server.js': L(
      "const express = require('express');",
      "const items = require('./routes/items');",
      'const app = express();',
      'app.use(express.json());',
      "app.post('/api/notes', (req, res) => { db.prepare('INSERT INTO notes (body) VALUES (?)').run(req.body.body); res.json({ ok: true }); });",
      'function auth(req, res, next) { if (!req.headers.authorization) return res.status(401).end(); req.user = { id: 1 }; next(); }',
      "app.use('/api/v2', auth, items);",
      'app.use(auth);',
      "app.get('/api/orders/:id', (req, res) => { res.json(db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id)); });",
      "app.get('/api/orders/mine/:id', (req, res) => { res.json(db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id)); });",
      "app.get('/api/admin/users', (req, res) => { if (req.query.role !== 'admin') return res.status(403).end(); res.json(db.prepare('SELECT * FROM users').all()); });",
      'app.listen(3000);'),
    'routes/items.js': L(
      "const router = require('express').Router();",
      "router.get('/items/:id', (req, res) => { res.json(db.prepare('SELECT * FROM items WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id)); });",
      'module.exports = router;'),
  });
  const r = json(['auth-chain', dir]);
  assert.ok(has(r, /POST \/api\/notes: no auth middleware/, 'HIGH'), 'route declared before app.use(auth) is public');
  assert.ok(has(r, /GET \/api\/orders\/:id: auth but no owner filter/, 'HIGH'));
  assert.ok(has(r, /\/api\/admin\/users: role read from request input/, 'HIGH'));
  assert.ok(!has(r, /orders\/mine/), 'owner-filtered route is not flagged');
  const mounted = r.routes.find((x) => x.path === '/api/v2/items/:id');
  assert.ok(mounted, 'mounted router route gets the mount prefix');
  assert.match(mounted.chain, /auth\[auth\]/);
  assert.equal(mounted.weak, 'none seen');
  assert.ok(r.notes.some((n) => /anonymous, a second ordinary user, and a user with the wrong role/.test(n)));
});

test('auth-chain reads Django/DRF defaults, get_object and csrf_exempt', () => {
  const dir = tmp({
    'manage.py': '',
    'proj/settings.py': L("ROOT_URLCONF = 'proj.urls'", "INSTALLED_APPS = ['shop']", "MIDDLEWARE = ['django.contrib.auth.middleware.AuthenticationMiddleware']",
      "REST_FRAMEWORK = { 'DEFAULT_PERMISSION_CLASSES': ['rest_framework.permissions.AllowAny'] }"),
    'proj/urls.py': L('from django.urls import path, include', "urlpatterns = [path('api/', include('shop.urls'))]"),
    'shop/urls.py': L('from django.urls import path', 'from rest_framework.routers import DefaultRouter', 'from . import api',
      'router = DefaultRouter()', "router.register('orders', api.OrderViewSet)",
      "urlpatterns = [path('profile/<int:pk>', api.profile), path('pay', api.pay)] + router.urls"),
    'shop/api.py': L(
      'from rest_framework import viewsets',
      'from rest_framework.permissions import IsAuthenticated',
      'from rest_framework.decorators import api_view',
      'from django.views.decorators.csrf import csrf_exempt',
      'from django.contrib.auth.decorators import login_required',
      'class OrderViewSet(viewsets.ModelViewSet):',
      '    permission_classes = [IsAuthenticated]',
      '    def get_queryset(self):',
      '        return Order.objects.filter(user=self.request.user)',
      '    def get_object(self):',
      "        return Order.objects.get(pk=self.kwargs['pk'])",
      '',
      "@api_view(['GET'])",
      'def profile(request, pk):',
      '    return Response(ProfileSerializer(User.objects.get(pk=pk)).data)',
      '',
      '@csrf_exempt',
      '@login_required',
      'def pay(request):',
      '    Payment.objects.create(user=request.user, amount=1)',
      '    return JsonResponse({})'),
  });
  const r = json(['auth-chain', dir]);
  assert.ok(has(r, /orders\/: get_object skips the get_queryset owner filter/, 'HIGH'));
  assert.ok(has(r, /profile\/<int:pk>: no auth middleware/, 'HIGH'), 'DRF default AllowAny means no auth');
  assert.ok(has(r, /\/api\/pay: csrf_exempt/, 'MEDIUM'));
});

test('auth-chain clean app has no false HIGH', () => {
  const dir = tmp({
    'server.js': L("const express = require('express');", 'const app = express();',
      "function requireAuth(req, res, next) { if (!req.session.userId) return res.status(401).end(); req.user = { id: req.session.userId }; next(); }",
      "function requireAdmin(req, res, next) { if (req.user.role !== 'admin') return res.status(403).end(); next(); }",
      "app.post('/api/login', (req, res) => res.json({ ok: true }));",
      "app.get('/api/products', (req, res) => res.json([]));",
      'app.use(requireAuth);',
      "app.get('/api/orders/:id', (req, res) => res.json(db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id)));",
      "app.delete('/api/admin/users/:id', requireAdmin, (req, res) => { db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id); res.json({}); });"),
  });
  const r = json(['auth-chain', dir]);
  assert.deepEqual(highs(r), []);
  assert.equal(r.routes.length, 4);
});

// ---------------------------------------------------------------- cve-reach
test('cve-reach labels request code, build-only and transitive-only packages', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ dependencies: { express: '4.0.0' }, devDependencies: { 'test-helper': '1.0.0' } }),
    'package-lock.json': JSON.stringify({ lockfileVersion: 3, packages: { '': {}, 'node_modules/express': { version: '4.0.0', dependencies: { qs: '6.0.0' } }, 'node_modules/qs': { version: '6.0.0' }, 'node_modules/test-helper': { version: '1.0.0', dev: true }, 'node_modules/left-pad': { version: '1.0.0' } } }),
    'server.js': "const express = require('express');\nexpress().listen(3000);\n",
    'tests/a.test.js': "const h = require('test-helper');\n",
  });
  const audit = path.join(dir, 'audit.json');
  fs.writeFileSync(audit, JSON.stringify({ auditReportVersion: 2, vulnerabilities: {
    qs: { name: 'qs', severity: 'high', isDirect: false, via: [{ title: 'Fake prototype issue', url: 'FAKE-1', severity: 'high' }], range: '<6.1', fixAvailable: { name: 'express', version: '4.1.0', isSemVerMajor: false } },
    express: { name: 'express', severity: 'high', isDirect: true, via: ['qs'], range: '4.0.0', fixAvailable: true },
    'test-helper': { name: 'test-helper', severity: 'critical', isDirect: true, via: [{ title: 'Fake', url: 'FAKE-2', severity: 'critical' }], range: '*', fixAvailable: false },
    'left-pad': { name: 'left-pad', severity: 'moderate', isDirect: false, via: [{ title: 'Fake', url: 'FAKE-3', severity: 'moderate' }], range: '*', fixAvailable: false },
  } }));
  const r = json(['cve-reach', dir, '--audit', audit]);
  const f = (name) => r.findings.find((x) => x.what.startsWith(name + ' '));
  assert.match(f('qs').what, /used in request-handling code via express/);
  assert.equal(f('qs').sev, 'HIGH');
  assert.match(f('qs').fix, /express@4\.1\.0/);
  assert.match(f('test-helper').what, /used only in scripts\/tests\/build/);
  assert.equal(f('test-helper').sev, 'LOW');
  assert.match(f('left-pad').what, /not imported \(transitive only\)/);
  assert.equal(f('left-pad').sev, 'INFO');
  assert.ok(!f('express'), 'a package only "via" another is reported on that package');
});

test('cve-reach reads pip-audit JSON and needs an advisory file', () => {
  const dir = tmp({ 'requirements.txt': 'PyYAML\nrequests\n', 'app/views.py': 'import yaml\n', 'scripts/sync.py': 'import requests\n' });
  const audit = path.join(dir, 'pip.json');
  fs.writeFileSync(audit, JSON.stringify({ dependencies: [{ name: 'PyYAML', version: '5.0', vulns: [{ id: 'FAKE-PY-1', fix_versions: ['6.0'] }] }, { name: 'requests', version: '2.0', vulns: [{ id: 'FAKE-PY-2', fix_versions: [] }] }] }));
  const r = json(['cve-reach', dir, '--audit', audit]);
  assert.match(r.findings.find((x) => /PyYAML/.test(x.what)).what, /used in request-handling code/);
  assert.match(r.findings.find((x) => /requests/.test(x.what)).what, /scripts\/tests\/build/);
  const none = json(['cve-reach', dir]);
  assert.equal(none.findings.length, 0);
  assert.ok(none.notes.some((n) => /never contacts the internet/.test(n)));
});

// ---------------------------------------------------------------- data-health
const [maj, min] = process.versions.node.split('.').map(Number);
const hasSqlite = maj > 22 || (maj === 22 && min >= 5);
async function sqlite() { // load node:sqlite without its experimental-feature notice
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) { if (/SQLite/i.test(String(w && w.message || w))) return; return orig.call(process, w, ...rest); };
  try { return await import('node:sqlite'); } finally { process.emitWarning = orig; }
}
test('data-health finds planted data problems on a read-only copy', { skip: !hasSqlite && 'node:sqlite needs Node 22.5+' }, async () => {
  const { DatabaseSync } = await sqlite();
  const dir = tmp({ 'models.js': "const User = { name: { type: String, required: true } };\n" });
  const dbFile = path.join(dir, 'app.db');
  const db = new DatabaseSync(dbFile, { enableForeignKeyConstraints: false });
  db.exec(L(
    'CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, name TEXT, created_at TEXT);',
    'CREATE TABLE products (id INTEGER PRIMARY KEY, title TEXT, stock INTEGER, price REAL);',
    'CREATE TABLE orders (id INTEGER PRIMARY KEY, user_id INTEGER, product_id INTEGER REFERENCES products(id), status TEXT, payment_ref TEXT, total INTEGER);',
    "INSERT INTO users VALUES (1, 'Bob@Example.com', 'Bob', '2024-01-01T00:00:00Z'), (2, 'bob@example.com', 'Bobby', '2099-01-01T00:00:00Z'), (3, 'c@example.com', NULL, '2024-01-01');",
    "INSERT INTO products VALUES (1, 'Mug', -3, 9.5), (2, 'Cup', 4, 3);",
    "INSERT INTO orders VALUES (1, 1, 1, 'paid', 'pi_1', 10), (2, 99, 1, 'paid', NULL, 10), (3, 2, 42, 'pending', NULL, 5);"));
  db.close();
  const before = crypto.createHash('sha256').update(fs.readFileSync(dbFile)).digest('hex');
  const r = json(['data-health', dir]);
  const out = JSON.stringify(r);
  assert.ok(has(r, /orders\.user_id: 1 orphaned row/));
  assert.ok(has(r, /orders\.product_id: 1 orphaned row.*declared foreign key/));
  assert.ok(has(r, /products\.stock: 1 negative/, 'HIGH'));
  assert.ok(has(r, /users\.created_at: 1 timestamp\(s\) in the future/));
  assert.ok(has(r, /users\.email: 1 email\(s\) used by more than one row/));
  assert.ok(has(r, /orders: 1 row\(s\) with status = paid but no payment_ref/, 'HIGH'));
  assert.ok(has(r, /users\.name: 1 NULL value/));
  assert.ok(!/Bob@Example\.com|bob@example\.com/.test(out), 'emails are masked');
  assert.match(out, /b\*\*\*@example\.com/);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(dbFile)).digest('hex'), before, 'original file unchanged');
});

test('data-health clean database has no findings', { skip: !hasSqlite && 'node:sqlite needs Node 22.5+' }, async () => {
  const { DatabaseSync } = await sqlite();
  const dir = tmp({});
  const db = new DatabaseSync(path.join(dir, 'data.sqlite3'));
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT); CREATE TABLE orders (id INTEGER PRIMARY KEY, user_id INTEGER, status TEXT, payment_ref TEXT, total INTEGER); INSERT INTO users VALUES (1, 'a@example.com'); INSERT INTO orders VALUES (1, 1, 'paid', 'pi_1', 10);");
  db.close();
  const r = json(['data-health', dir]);
  assert.equal(r.findings.length, 0);
  assert.ok(r.notes.some((n) => /2 tables, 2 rows/.test(n)));
});

// ---------------------------------------------------------------- ai-editability
test('ai-editability finds duplicated rules, float money, long functions and co-change', () => {
  const long = Array.from({ length: 70 }, (_, i) => '  const step' + i + ' = ' + i + ';').join('\n');
  const dir = tmp({
    'a.js': L("function canEdit(user) { return user.role === 'admin'; }", 'function total(req) { const data2 = 1; return parseFloat(req.body.price) * 1.11; }', 'function huge() {', long, '}'),
    'b.js': L("function canDelete(req) { if (req.user.role === 'admin') return true; }", 'const fee = 3; function f(req) { return req.body.amount * 1.11; }'),
  });
  const git = (...a) => spawnSync('git', ['-C', dir, '-c', 'user.email=t@example.com', '-c', 'user.name=t', ...a], { encoding: 'utf8' });
  const gitOk = git('init', '-q').status === 0;
  if (gitOk) for (let i = 0; i < 5; i++) { fs.appendFileSync(path.join(dir, 'a.js'), '// ' + i + '\n'); fs.appendFileSync(path.join(dir, 'b.js'), '// ' + i + '\n'); git('add', '.'); git('commit', '-q', '-m', 'c' + i); }
  const r = json(['ai-editability', dir]);
  assert.ok(has(r, /same role check "admin" is written in 2 files/, 'MEDIUM'));
  assert.ok(has(r, /same money rule x 1\.11 is written in 2 files/, 'MEDIUM'));
  assert.ok(has(r, /Money stored or computed as a float/, 'MEDIUM'));
  const top = r.findings.find((f) => f.sev === 'INFO' && f.file === 'a.js');
  assert.ok(top && /function huge is 7\d lines/.test(top.what) && /vague names: data2/.test(top.what));
  if (gitOk) assert.ok(r.findings.some((f) => /changes together with b\.js/.test(f.what)), 'co-change from git log');
  assert.deepEqual(highs(r), []);
});

test('ai-editability tidy project has no MEDIUM', () => {
  const dir = tmp({ 'lib/price.js': 'export function priceCents(qty, unitCents) { return qty * unitCents; }\n', 'tests/price.test.js': "import { priceCents } from '../lib/price.js';\n" });
  const r = json(['ai-editability', dir]);
  assert.deepEqual(r.findings.filter((f) => f.sev !== 'INFO' && f.sev !== 'LOW'), []);
});

// ---------------------------------------------------------------- builder-fingerprint
test('builder-fingerprint prints markers and confirms stack checks', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'app', dependencies: { '@supabase/supabase-js': '2', react: '18' }, devDependencies: { 'lovable-tagger': '1', vite: '5' } }),
    'supabase/migrations/001_init.sql': L('create table public.notes (id uuid primary key, body text);', 'create table public.todos (id uuid primary key);', 'alter table public.todos enable row level security;'),
    'src/lib/ai.ts': 'const key = import.meta.env.VITE_OPENAI_API_KEY;\n',
    'firestore.rules': "rules_version = '2';\nservice cloud.firestore { match /databases/{d}/documents { match /{doc=**} { allow read, write: if true; } } }\n",
  });
  const r = json(['builder-fingerprint', dir]);
  assert.ok(r.markers.some((m) => m.who === 'Lovable' && m.file === 'package.json'));
  assert.ok(r.stack.includes('supabase') && r.stack.includes('vite'));
  assert.ok(has(r, /Table notes is created without row level security/, 'HIGH'));
  assert.ok(!has(r, /Table todos/), 'table with RLS is not flagged');
  assert.ok(has(r, /VITE_OPENAI_API_KEY has a secret-looking name/, 'HIGH'));
  assert.ok(has(r, /Security rules allow access to everyone/, 'HIGH'));
  assert.ok(r.notes.some((n) => /check first \[supabase\]: Row level security/.test(n)));
  assert.ok(r.notes.some((n) => /never that it has a flaw/.test(n)));
});

test('builder-fingerprint plain Express app has no HIGH', () => {
  const dir = tmp({ 'package.json': JSON.stringify({ dependencies: { express: '4' } }), 'server.js': "require('express')().listen(3000);\n" });
  const r = json(['builder-fingerprint', dir]);
  assert.deepEqual(highs(r), []);
  assert.ok(r.markers.some((m) => m.who === 'Express'));
});

// ---------------------------------------------------------------- data-cost
test('data-cost weighs the entry page and flags heavy assets', () => {
  const dir = tmp({
    'dist/index.html': '<html><head><link rel="stylesheet" href="/assets/app.css"><script src="/assets/app.js"></script></head><body><img src="/assets/hero.png"><script src="https://cdn.example.com/x.js"></script></body></html>',
    'dist/assets/app.css': '@font-face { font-family: X; src: url(./font.ttf); }',
  });
  fs.writeFileSync(path.join(dir, 'dist/assets/app.js'), Buffer.alloc(400 * 1024, 97));
  fs.writeFileSync(path.join(dir, 'dist/assets/hero.png'), Buffer.alloc(600 * 1024, 1));
  fs.writeFileSync(path.join(dir, 'dist/assets/font.ttf'), Buffer.alloc(50 * 1024, 1));
  const r = json(['data-cost', dir, '--price-per-gb', '2', '--currency', 'usd']);
  assert.equal(r.pages[0].page, 'dist/index.html');
  assert.equal(r.pages[0].files, 5, 'html, css, js, image and the font from the css');
  assert.ok(r.pages[0].bytes > 1000 * 1024);
  assert.ok(has(r, /1 image\(s\) over 300 KB/, 'MEDIUM'));
  assert.ok(has(r, /1 script file\(s\) over 300 KB/, 'MEDIUM'));
  assert.ok(has(r, /not in woff2/, 'LOW'));
  assert.ok(r.notes.some((n) => /per GB: 0\.00\d+ USD/.test(n) && /per 1000 visits/.test(n)));
  assert.ok(r.notes.some((n) => /cdn\.example\.com/.test(n)), 'external hosts listed, not counted');
  const noPrice = json(['data-cost', dir]);
  assert.ok(noPrice.notes.some((n) => /No cost computed/.test(n)));
});

test('data-cost light site has no findings', () => {
  const dir = tmp({ 'public/index.html': '<html><head><link rel="stylesheet" href="s.css"></head><body><h1>Hi</h1></body></html>', 'public/s.css': 'h1{color:red}' });
  const r = json(['data-cost', dir]);
  assert.equal(r.findings.length, 0);
});

// ---------------------------------------------------------------- design-entropy
test('design-entropy counts one-off values and proposes tokens', () => {
  const colours = Array.from({ length: 30 }, (_, i) => '.c' + i + ' { color: #' + (0x102030 + i * 0x050403).toString(16).padStart(6, '0') + '; font-size: ' + (10 + i) + 'px; }').join('\n');
  const dir = tmp({
    'src/a.css': colours + '\n.x { color: #333333; } .y { color: #343434; } .btn { padding: 8px 12px; border-radius: 4px; } button { padding: 9px; border-radius: 5px; }',
    'src/App.jsx': 'export default () => <div className="bg-blue-500 text-sm p-4 rounded-lg shadow-md" style={{ fontSize: 13, color: \x27#ff0000\x27 }}>x</div>;\n',
  });
  const r = json(['design-entropy', dir]);
  assert.ok(r.score > 20);
  assert.ok(r.stats.colour.distinct >= 30);
  assert.ok(r.stats['font size'].distinct >= 30);
  assert.ok(has(r, /distinct colour values/, 'LOW'));
  assert.ok(has(r, /near-identical colours: .*#333333~#343434/));
  assert.ok(r.stats.radius.top.some(([v]) => v === 'tw:lg'), 'Tailwind classes counted');
  assert.ok(r.notes.some((n) => /^Proposed tokens/.test(n)));
});

test('design-entropy tidy styles score 0 with no findings', () => {
  const dir = tmp({ 'style.css': ':root { --c: #111111; } body { color: #111111; background: #ffffff; font-size: 16px; padding: 8px; } h1 { font-size: 24px; color: #0055cc; }' });
  const r = json(['design-entropy', dir]);
  assert.equal(r.score, 0);
  assert.equal(r.findings.length, 0);
});

// ---------------------------------------------------------------- ai-search
test('ai-search reads robots.txt for AI crawlers and finds JS-only pages', () => {
  const dir = tmp({
    'public/robots.txt': L('User-agent: GPTBot', 'Disallow: /', '', 'User-agent: *', 'Disallow: /admin'),
    'public/index.html': '<!doctype html><html><head><title>React App</title></head><body><div id="root"></div><script src="/main.js"></script></body></html>',
  });
  const r = json(['ai-search', dir, '--want', 'allow']);
  assert.ok(r.notes.some((n) => /GPTBot blocked/.test(n) && /ClaudeBot partly blocked \(User-agent \*\)/.test(n)));
  assert.ok(has(r, /wants AI crawlers allowed.*GPTBot blocked/, 'MEDIUM'));
  assert.ok(has(r, /empty root div/, 'MEDIUM'));
  assert.ok(has(r, /starter title/, 'LOW'));
  assert.ok(has(r, /No sitemap/, 'LOW'));
  assert.ok(r.notes.some((n) => /Manual step \(not tested/.test(n)));
});

test('ai-search ready site has no findings', () => {
  const dir = tmp({
    'public/robots.txt': L('User-agent: *', 'Allow: /', 'Sitemap: https://example.com/sitemap.xml'),
    'public/sitemap.xml': '<urlset></urlset>',
    'public/llms.txt': '# Example\n',
    'public/index.html': '<html><head><title>Kopi Example: fresh coffee</title><meta name="description" content="Order coffee for pickup."><script type="application/ld+json">{}</script></head><body><h1>Fresh coffee near you</h1><p>Order ahead and pick up in five minutes.</p></body></html>',
  });
  const r = json(['ai-search', dir, '--want', 'allow']);
  assert.equal(r.findings.length, 0);
});

// ---------------------------------------------------------------- store-listing
test('store-listing flags prices, claims, other platforms, competitor names, counts and lengths', () => {
  const dir = tmp({
    'fastlane/metadata/en-US/subtitle.txt': 'The #1 budget app, now 50% off today\n',
    'fastlane/metadata/en-US/keywords.txt': 'budget,money,whatsapp,android\n',
    'fastlane/metadata/en-US/name.txt': 'Budgetly\n',
    'fastlane/metadata/android/en-US/short_description.txt': 'Track spending. Also available on iPhone and on the web for every device you own.\n',
    'fastlane/metadata/android/en-US/images/phoneScreenshots/1.png': 'x',
  });
  const r = json(['store-listing', dir]);
  assert.ok(has(r, /ios subtitle is 3\d characters; the usual limit is 30/, 'MEDIUM'));
  assert.ok(has(r, /Price or discount in the subtitle/));
  assert.ok(has(r, /Unverifiable claim "#1"/));
  assert.ok(has(r, /iOS listing keywords names another platform/));
  assert.ok(has(r, /Another app or brand name \("whatsapp"\) in the keywords/));
  assert.ok(has(r, /Google Play listing short_description names another platform \("iPhone"\)/));
  assert.ok(has(r, /android short_description is \d+ characters; the usual limit is 80/));
  assert.ok(has(r, /Only 1 screenshot\(s\) for phoneScreenshots/, 'LOW'));
  assert.ok(r.notes.some((n) => /check the current/.test(n)));
});

test('store-listing clean listing has no findings, none found is not applicable', () => {
  const dir = tmp({
    'fastlane/metadata/en-US/subtitle.txt': 'Plan your monthly budget\n',
    'fastlane/metadata/en-US/keywords.txt': 'budget,money,savings,planner\n',
    'fastlane/metadata/android/en-US/short_description.txt': 'Plan your monthly budget in minutes.\n',
    'fastlane/metadata/android/en-US/images/phoneScreenshots/1.png': 'x',
    'fastlane/metadata/android/en-US/images/phoneScreenshots/2.png': 'x',
  });
  assert.equal(json(['store-listing', dir]).findings.length, 0);
  const none = json(['store-listing', tmp({ 'a.js': '1' })]);
  assert.equal(none.findings.length, 0);
  assert.ok(none.notes.some((n) => /Not applicable/.test(n)));
});

// ---------------------------------------------------------------- glance
test('glance flags revealing notification, subject and descriptor text in a sensitive app', () => {
  const dir = tmp({
    'README.md': '# MindCare\nOnline therapy sessions with licensed counsellors.\n',
    'server/notify.js': L("async function remind(user) { await sendPush(user, { title: 'Your therapy session starts in 10 minutes', body: 'Open the app' }); }",
      "mailer.send({ to: user.email, subject: 'Your depression screening results', from: 'MindCare <hi@example.com>' });",
      "stripe.paymentIntents.create({ amount: 5000, statement_descriptor: 'THERAPY SESSION' });"),
  });
  const r = json(['glance', dir]);
  assert.ok(has(r, /push notification reveals mental health/, 'HIGH'));
  assert.ok(has(r, /email subject reveals mental health/, 'HIGH'));
  assert.ok(has(r, /card statement descriptor reveals mental health/, 'HIGH'));
  assert.ok(!has(r, /Open the app/), 'neutral body is fine');
});

test('glance is not applicable for a non-sensitive app and quiet on neutral text', () => {
  const plain = json(['glance', tmp({ 'README.md': '# Coffee ordering\n', 'a.js': "sendPush(u, { title: 'Your latte is ready' });\n" })]);
  assert.equal(plain.findings.length, 0);
  assert.ok(plain.notes.some((n) => /^Not applicable/.test(n)));
  const neutral = json(['glance', tmp({ 'README.md': '# Therapy app\n', 'a.js': "sendPush(u, { title: 'You have a new message', body: 'Open the app to read it' });\n" })]);
  assert.deepEqual(highs(neutral), []);
});

// ---------------------------------------------------------------- location-leak
test('location-leak finds raw coordinates, unrounded distances, endless sharing and per-request storage', () => {
  const dir = tmp({
    'db.js': "db.exec('CREATE TABLE drivers (id INTEGER PRIMARY KEY, name TEXT, lat REAL, lng REAL)');\n",
    'server.js': L(
      "app.use((req, res, next) => { if (req.user) db.prepare('UPDATE drivers SET lat = ?, lng = ? WHERE id = ?').run(req.body.lat, req.body.lng, req.user.id); next(); });",
      "app.get('/api/drivers/nearby', (req, res) => { const rows = db.prepare('SELECT * FROM drivers').all(); res.json(rows); });",
      "app.get('/api/drivers/:id/distance', (req, res) => { const R = 6371; const distance = haversine(req.query, db.prepare('SELECT lat, lng FROM drivers WHERE id = ?').get(req.params.id)); res.json({ distance }); });",
      "app.post('/api/share', (req, res) => { db.prepare('UPDATE drivers SET live_location = 1').run(); res.json({ ok: true }); });"),
  });
  const r = json(['location-leak', dir]);
  assert.ok(has(r, /\/api\/drivers\/nearby: returns whole rows/, 'HIGH'), 'drivers are people; raw coordinates');
  assert.ok(has(r, /distance unrounded/, 'MEDIUM'));
  assert.ok(has(r, /Live location sharing \(live_location\) with no end condition/, 'MEDIUM'));
  assert.ok(has(r, /Middleware stores location/, 'MEDIUM'));
});

test('location-leak ignores places and rounded output', () => {
  const dir = tmp({
    'db.js': "db.exec('CREATE TABLE shops (id INTEGER PRIMARY KEY, lat REAL, lng REAL)'); db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT)');\n",
    'server.js': "app.get('/api/shops', (req, res) => res.json(db.prepare('SELECT * FROM shops').all()));\n",
  });
  const r = json(['location-leak', dir]);
  assert.equal(r.findings.length, 0);
});

// ---------------------------------------------------------------- services
test('services maps services and finds seams', () => {
  const dir = tmp({
    'docker-compose.yml': L('services:', '  api:', '    build: ./api', '    ports:', '      - "8080:8080"', '    environment:', '      - DATABASE_URL=postgres://app:pw@db:5432/app',
      '  worker:', '    build: ./worker', '    environment:', '      DATABASE_URL: postgres://app:pw@db:5432/app',
      '  db:', '    image: postgres:16', '    ports: ["5432:5432"]', '  admin:', '    build: ./admin', '    ports:', '      - "9000:9000"'),
    'api/package.json': '{"name":"api"}',
    'api/server.js': "app.get('/internal/users', (req, res) => { const uid = req.headers['x-user-id']; res.json(db.users(uid)); });\n",
    'worker/package.json': '{"name":"worker"}',
    'worker/index.js': "fetch('http://api:8080/internal/users');\n",
    'admin/Dockerfile': 'FROM node:22\n',
  });
  const r = json(['services', dir]);
  assert.equal(r.services.length, 3);
  assert.deepEqual(Object.keys(r.compose).sort(), ['admin', 'api', 'db', 'worker']);
  assert.ok(has(r, /identity header x-user-id with no signature check/, 'HIGH'));
  assert.ok(has(r, /publishes Postgres port 5432:5432/, 'HIGH'));
  assert.ok(has(r, /Internal service admin publishes port 9000:9000/, 'MEDIUM'));
  assert.ok(has(r, /same database setting DATABASE_URL is used by 2 services/, 'MEDIUM'));
  assert.ok(has(r, /Route \/internal\/users looks internal/, 'MEDIUM'));
  assert.ok(r.notes.some((n) => /worker -> http:\/\/api:8080/.test(n)));
});

test('services clean setup has no HIGH', () => {
  const dir = tmp({
    'docker-compose.yml': L('services:', '  api:', '    build: .', '    ports:', '      - "8080:8080"', '  db:', '    image: postgres:16', '  pgadmin:', '    image: dpage/pgadmin4', '    ports:', '      - "127.0.0.1:5050:80"'),
    'package.json': '{"name":"api"}',
    'server.js': "const crypto = require('crypto');\nfunction verify(req) { const sig = crypto.createHmac('sha256', process.env.K).update(req.headers['x-user-id']).digest('hex'); return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(req.headers['x-signature'])); }\n",
  });
  const r = json(['services', dir]);
  assert.deepEqual(highs(r), []);
});

// ---------------------------------------------------------------- shared
test('batch B checks are listed and each has a reference page', () => {
  const names = ['auth-chain', 'cve-reach', 'data-health', 'ai-editability', 'builder-fingerprint', 'data-cost', 'design-entropy', 'ai-search', 'store-listing', 'glance', 'location-leak', 'services'];
  const list = run(['extras']).out;
  for (const n of names) {
    assert.match(list, new RegExp('\\b' + n + '\\b'), n + ' listed');
    const page = fs.readFileSync(path.join(here, '..', 'plugins', 't-minus', 'skills', 't-minus', 'references', 'extras', n + '.md'), 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts use CR LF
    assert.match(page, /^# .+\n\*\*Phase:\*\* .+\n\*\*Applies when:\*\* .+\n\*\*Helper:\*\* .+tminus\.mjs /);
    assert.equal(run([n, '--help']).code, 0);
  }
});
