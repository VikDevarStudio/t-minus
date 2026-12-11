// Self-tests for extra checks: ai-diff, get-writes, spam-relay, key-scope, dormant,
// form-feel, legal-lint, prod-guard, migrations, logout-leftovers. Zero dependencies.
//   node --test tests/extras-a.test.mjs
// Every fixture is built in a temporary folder with fake data; nothing touches the network.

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

function run(args) {
  const r = spawnSync(process.execPath, ['--no-warnings', TM, ...args], { encoding: 'utf8', env: ENV });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function json(args) {
  const r = run([...args, '--json']);
  assert.ok(r.out.trim().startsWith('{'), 'no JSON output: ' + r.out + r.err);
  return JSON.parse(r.out);
}
function write(dir, files) {
  for (const [rel, body] of Object.entries(files)) {
    if (body === null) { fs.rmSync(path.join(dir, rel), { force: true }); continue; }
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
}
function tmp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-xa-'));
  write(dir, files);
  return dir;
}
const lines = (r) => r.findings.map((f) => f.sev + ' ' + f.file + ':' + f.line + ' ' + f.what).join('\n');
const highs = (r) => r.findings.filter((f) => f.sev === 'HIGH' || f.sev === 'CRITICAL');
function git(dir, ...a) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@test.local', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-C', dir, ...a], { encoding: 'utf8' });
  assert.equal(r.status, 0, 'git ' + a.join(' ') + ': ' + r.stderr);
  return r.stdout;
}
const hasGit = spawnSync('git', ['--version']).status === 0;

// ---------------------------------------------------------------- ai-diff

const SERVER_V1 = [
  "const express = require('express');",
  "const { requireAuth } = require('./auth');",
  "const db = require('./db');",
  'const app = express();',
  'app.use(express.json());',
  "app.get('/api/notes', requireAuth, (req, res) => {",
  "  res.json(db.prepare('SELECT * FROM notes WHERE user_id = ?').all(req.user.id));",
  '});',
  "app.get('/api/notes/:id', requireAuth, (req, res) => {",
  "  const note = db.prepare('SELECT * FROM notes WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);",
  "  if (!note) return res.status(404).json({ error: 'Not found' });",
  '  res.json(note);',
  '});',
  "app.post('/api/notes', requireAuth, (req, res) => {",
  '  const title = String(req.body.title || \x27\x27).slice(0, 200);',
  "  if (!validateTitle(title)) return res.status(400).json({ error: 'Bad title' });",
  "  db.prepare('INSERT INTO notes (user_id, title) VALUES (?, ?)').run(req.user.id, title);",
  '  res.json({ ok: true });',
  '});',
  'module.exports = app;',
].join('\n');
const TEST_V1 = [
  "const { test } = require('node:test');",
  "const assert = require('node:assert');",
  "test('notes need a login', async () => {",
  "  const r = await call('/api/notes');",
  '  assert.equal(r.status, 401);',
  '});',
  "test('another user cannot read my note', async () => {",
  "  const r = await call('/api/notes/1', { as: 'bob' });",
  '  assert.equal(r.status, 404);',
  '});',
].join('\n');

test('ai-diff flags removed auth, string SQL, skipped tests, new deps, CORS and secrets', { skip: !hasGit }, () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'notes', scripts: { test: 'node --test' }, dependencies: { express: '^4.21.2' } }, null, 2),
    'server.js': SERVER_V1,
    'test/notes.test.js': TEST_V1,
    '.gitignore': 'node_modules\n',
  });
  git(dir, 'init', '-q'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'notes app');
  // the "AI fix": working tree changes, not committed
  write(dir, {
    'server.js': SERVER_V1
      .replace("app.get('/api/notes/:id', requireAuth, (req, res) => {", "app.get('/api/notes/:id', (req, res) => {")
      .replace("db.prepare('SELECT * FROM notes WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id)", 'db.prepare(\x60SELECT * FROM notes WHERE id = ${req.params.id}\x60).get()')
      .replace("  if (!validateTitle(title)) return res.status(400).json({ error: 'Bad title' });\n", '')
      .replace('app.use(express.json());', "app.use(express.json());\napp.use((req, res, next) => { res.setHeader('Access-Control-Allow-Origin', '*'); next(); });\napp.get('/api/admin/export', (req, res) => res.json(db.prepare('SELECT * FROM notes').all()));"),
    'test/notes.test.js': TEST_V1.replace("test('another user cannot read my note'", "test.skip('another user cannot read my note'").replace("test('notes need a login', async () => {", "// test('notes need a login', async () => {"),
    'package.json': JSON.stringify({ name: 'notes', scripts: { test: 'node --test' }, dependencies: { express: '^4.21.2', 'left-padder': '^1.0.0' } }, null, 2),
    'config.js': "module.exports = { STRIPE_SECRET_KEY: 'sk_" + "live_51FakeFakeFakeFakeFake0000' };\n",
  });
  const r = json(['ai-diff', dir]);
  const t = lines(r);
  assert.match(t, /HIGH server\.js:\d+ auth\/permission check removed: "requireAuth"/, t);
  assert.match(t, /HIGH server\.js:\d+ ownership filter removed/, t);
  assert.match(t, /HIGH server\.js:\d+ parameterized query replaced by SQL built from strings/, t);
  assert.match(t, /MEDIUM server\.js:\d+ validation\/escaping removed: "validateTitle"/, t);
  assert.match(t, /server\.js:\d+ CORS opened to any origin/, t);
  assert.match(t, /HIGH server\.js:\d+ new route \/api\/admin\/export \(no auth check/, t);
  assert.match(t, /HIGH test\/notes\.test\.js:\d+ test skipped/, t);
  assert.match(t, /HIGH test\/notes\.test\.js:\d+ 1 test line\(s\) commented out/, t);
  assert.match(t, /LOW package\.json:0 1 new dependency: left-padder/, t);
  assert.match(t, /CRITICAL config\.js:1 Stripe live secret key added/, t);
  assert.ok(!/sk_live_51Fake/.test(JSON.stringify(r)), 'secret value printed unmasked');
  // committed changes are compared too, with explicit refs
  git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'ai fix');
  const r2 = json(['ai-diff', dir, '--from', 'HEAD~1', '--to', 'HEAD']);
  assert.match(lines(r2), /auth\/permission check removed: "requireAuth"/);
  assert.match(run(['ai-diff', dir, '--from', 'no-such-ref']).out, /Unknown ref/);
});

test('ai-diff stays quiet (no HIGH) when a change only adds safety', { skip: !hasGit }, () => {
  const dir = tmp({ 'server.js': SERVER_V1.replace("app.get('/api/notes/:id', requireAuth,", "app.get('/api/notes/:id',"), 'test/notes.test.js': TEST_V1 });
  git(dir, 'init', '-q'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'one');
  write(dir, { 'server.js': SERVER_V1, 'test/notes.test.js': TEST_V1 + "\ntest('titles are trimmed', () => { assert.equal(trimTitle(' a '), 'a'); });\n" });
  const r = json(['ai-diff', dir]);
  assert.deepEqual(highs(r).map((f) => f.what), []);
  assert.match(r.notes.join(' '), /Safety added in this diff/);
  const notRepo = tmp({ 'a.js': 'x' });
  assert.match(run(['ai-diff', notRepo]).out, /Not a git repository/);
});

// ---------------------------------------------------------------- get-writes

test('get-writes finds GET routes that write, mail or sign in', () => {
  const dir = tmp({
    'server.js': [
      "const express = require('express');",
      'const app = express();',
      "app.get('/verify-email', async (req, res) => {",
      "  await db.query('UPDATE users SET email_verified = 1 WHERE verify_token = $1', [req.query.token]);",
      "  res.redirect('/welcome');",
      '});',
      "app.get('/unsubscribe/:token', unsubscribe);",
      'async function unsubscribe(req, res) {',
      '  await User.updateOne({ unsubToken: req.params.token }, { $set: { subscribed: false } });',
      "  res.send('You are unsubscribed');",
      '}',
      "app.get('/auth/magic', (req, res) => {",
      "  const row = db.prepare('SELECT * FROM magic_links WHERE token = ?').get(req.query.t);",
      '  req.session.userId = row.user_id;',
      "  res.redirect('/');",
      '});',
      "app.get('/orders/:id/paid', (req, res) => { markPaid(req.params.id); res.redirect('/thanks'); });",
      "function markPaid(id) { db.prepare(\"UPDATE orders SET status = 'paid' WHERE id = ?\").run(id); }",
      "app.get('/api/orders', (req, res) => res.json(db.prepare('SELECT * FROM orders').all()));",
      "app.post('/api/orders/:id/cancel', (req, res) => { db.prepare('DELETE FROM orders WHERE id = ?').run(req.params.id); res.json({ ok: true }); });",
    ].join('\n'),
    'shop/views.py': [
      'from django.shortcuts import redirect, render',
      'from .models import Invite',
      '',
      'def accept_invite(request, token):',
      '    invite = Invite.objects.get(token=token)',
      '    invite.accepted = True',
      '    invite.save()',
      "    return redirect('/team/')",
      '',
      'def profile(request):',
      "    if request.method == 'POST':",
      "        request.user.bio = request.POST.get('bio', '')",
      '        request.user.save()',
      "    return render(request, 'profile.html')",
    ].join('\n'),
    'shop/urls.py': "from django.urls import path\nfrom . import views\nurlpatterns = [\n    path('invite/<str:token>/', views.accept_invite),\n    path('profile/', views.profile),\n]\n",
  });
  const r = json(['get-writes', dir]);
  const t = lines(r);
  assert.match(t, /HIGH server\.js:3 \[email link\] GET \/verify-email/);
  assert.match(t, /HIGH server\.js:7 \[email link\] GET \/unsubscribe\/:token/);
  assert.match(t, /HIGH server\.js:12 \[email link\] GET \/auth\/magic .*signs someone in/);
  assert.match(t, /HIGH server\.js:17 \[money\] GET \/orders\/:id\/paid/);
  assert.match(t, /HIGH shop\/views\.py:4 \[email link\] ANY \/invite\/<str:token>\/ \(accept_invite\)/);
  assert.ok(!/\/api\/orders|profile/.test(t), 'read-only GET or POST-guarded view reported:\n' + t);
});

test('get-writes: a clean app with POST-only writes has no HIGH', () => {
  const dir = tmp({
    'app.py': [
      'from flask import Flask, request, render_template',
      'app = Flask(__name__)',
      "@app.route('/confirm/<token>')",
      'def confirm_page(token):',
      "    return render_template('confirm.html', token=token)",
      "@app.route('/confirm/<token>', methods=['POST'])",
      'def confirm(token):',
      '    user = User.query.filter_by(token=token).first()',
      '    user.confirmed = True',
      '    db.session.commit()',
      "    return 'ok'",
    ].join('\n'),
  });
  const r = json(['get-writes', dir]);
  assert.deepEqual(highs(r), []);
  assert.equal(r.findings.length, 0, lines(r));
});

// ---------------------------------------------------------------- spam-relay

test('spam-relay finds messages sent to addresses from the request', () => {
  const dir = tmp({
    'routes/share.js': [
      "const router = require('express').Router();",
      "const { sendMail } = require('../mail');",
      "router.post('/share', requireAuth, async (req, res) => {",
      '  const { to, note } = req.body;',
      "  await sendMail({ to, subject: req.user.name + ' shared a recipe with you', text: note + '\\n' + req.body.url });",
      '  res.json({ ok: true });',
      '});',
      "router.post('/contact', async (req, res) => {",
      "  await sendMail({ to: 'support@shop.test', replyTo: req.body.email, text: req.body.message });",
      '  res.json({ ok: true });',
      '});',
      "router.post('/me/copy', requireAuth, async (req, res) => {",
      "  await sendMail({ to: req.user.email, text: 'Your copy' });",
      '  res.json({ ok: true });',
      '});',
      'module.exports = router;',
    ].join('\n'),
    'accounts/api.py': [
      'from django.http import JsonResponse',
      'from django.views.decorators.http import require_POST',
      'from core.sms import send_sms',
      '',
      '@require_POST',
      'def send_code(request):',
      "    phone = request.POST.get('phone', '').strip()",
      '    code = make_code()',
      "    send_sms(phone, 'Your code is ' + code)",
      "    return JsonResponse({'sent': True})",
    ].join('\n'),
    'accounts/urls.py': "from django.urls import path\nfrom . import api\nurlpatterns = [path('api/code', api.send_code)]\n",
  });
  const r = json(['spam-relay', dir]);
  const t = lines(r);
  assert.match(t, /HIGH routes\/share\.js:3 POST \/share: sends email to to, taken from the request; message carries text the sender controls: note/);
  assert.match(t, /HIGH accounts\/api\.py:\d+ POST \/api\/code \(send_code\): sends SMS\/WhatsApp to phone/);
  assert.ok(!/\/contact|\/me\/copy/.test(t), 'fixed-recipient or own-address send reported:\n' + t);
});

test('spam-relay: limited, fixed-text sends have no HIGH', () => {
  const dir = tmp({
    'server.js': [
      "const express = require('express');",
      'const app = express();',
      "app.post('/api/invite', requireAuth, async (req, res) => {",
      "  const key = 'invite:' + req.user.id + ':' + req.body.email;",
      "  if (await redis.incr(key) > 3) return res.status(429).json({ error: 'Too many invites' });",
      "  await mailer.send(req.body.email, 'You are invited', 'Open the app to join the team.');",
      '  res.json({ ok: true });',
      '});',
    ].join('\n'),
  });
  const r = json(['spam-relay', dir]);
  assert.deepEqual(highs(r), [], lines(r));
  assert.match(lines(r), /limit seen: per recipient/);
});

// ---------------------------------------------------------------- key-scope

const FAKE_SK = 'sk_' + 'live_' + '51Hx' + 'Q'.repeat(20);
const FAKE_OPENAI = 'sk-' + 'abc123' + 'Z'.repeat(30);
test('key-scope finds public-prefixed secrets, broad keys and code fallbacks', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'shop', dependencies: { next: '15.1.0', stripe: '^17.0.0', openai: '^4.70.0', pg: '^8.13.0' } }),
    '.env': [
      'STRIPE_SECRET_KEY=' + FAKE_SK,
      'NEXT_PUBLIC_OPENAI_API_KEY=' + FAKE_OPENAI,
      'DATABASE_URL=postgres://postgres:hunter2pass@db.abcdefg.supabase.co:5432/postgres',
      'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_' + 'P'.repeat(24),
      '',
    ].join('\n'),
    'app/api/checkout/route.ts': [
      "import Stripe from 'stripe';",
      'const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);',
      'export async function POST(req: Request) {',
      '  const { priceId } = await req.json();',
      "  const s = await stripe.checkout.sessions.create({ mode: 'payment', line_items: [{ price: priceId, quantity: 1 }], success_url: 'https://shop.test/ok' });",
      '  return Response.json({ url: s.url });',
      '}',
    ].join('\n'),
    'lib/ai.ts': [
      "import OpenAI from 'openai';",
      'const openai = new OpenAI({ apiKey: process.env.NEXT_PUBLIC_OPENAI_API_KEY });',
      "export const describe = (t: string) => openai.chat.completions.create({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: t }] });",
    ].join('\n'),
    'lib/db.ts': "import { Pool } from 'pg';\nexport const pool = new Pool({ connectionString: process.env.DATABASE_URL });\n",
    'lib/mail.ts': "const key = process.env.SENDGRID_API_KEY || 'SG.liveKeyQq123.abcdefghijklmnopqrstuvwx';\nexport default key;\n",
  });
  const r = json(['key-scope', dir]);
  const t = lines(r);
  assert.match(t, /CRITICAL .*NEXT_PUBLIC_OPENAI_API_KEY.*prefix puts this secret into the browser/);
  assert.match(t, /MEDIUM .*STRIPE_SECRET_KEY.*Checkout Sessions: Write.*restricted key \(rk_\)/);
  assert.match(t, /MEDIUM .*DATABASE_URL.*user postgres/);
  assert.match(t, /HIGH .*SENDGRID_API_KEY/);
  assert.ok(!/publishable/i.test(t), 'publishable key reported: ' + t);
  assert.ok(!JSON.stringify(r).includes('51HxQQQQ'), 'key value printed beyond 4 characters');
});

test('key-scope: narrow keys and a non-admin DB user have no HIGH', () => {
  const dir = tmp({
    '.env': [
      'STRIPE_SECRET_KEY=rk_' + 'live_' + 'R'.repeat(24),
      'OPENAI_API_KEY=sk-' + 'proj-' + 'A'.repeat(30),
      'DATABASE_URL=postgres://shop_app:pw123456@db.internal:5432/shop',
      '',
    ].join('\n'),
    'server.js': [
      "const Stripe = require('stripe'); const OpenAI = require('openai'); const { Pool } = require('pg');",
      'const stripe = Stripe(process.env.STRIPE_SECRET_KEY);',
      'const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });',
      'const pool = new Pool({ connectionString: process.env.DATABASE_URL });',
      "module.exports = { pay: (p) => stripe.checkout.sessions.create(p), ask: (m) => openai.chat.completions.create({ model: 'gpt-4o-mini', messages: m }), pool };",
    ].join('\n'),
  });
  const r = json(['key-scope', dir]);
  assert.equal(highs(r).length, 0, lines(r));
  assert.match(lines(r), /INFO .*already a narrow key type/);
});

// ---------------------------------------------------------------- dormant

test('dormant finds hidden request switches, off flags and unlinked screens', () => {
  const dir = tmp({
    'server.js': [
      "const express = require('express');",
      'const app = express();',
      'app.use((req, res, next) => {',
      '  if (req.query.role) req.user = { ...req.user, role: req.query.role };',
      '  next();',
      '});',
      "app.get('/api/me', (req, res) => res.json(req.user));",
    ].join('\n'),
    'src/config.js': 'export const FEATURE_ADMIN_EXPORT = false;\nexport const SHOW_REFERRALS = false;\n',
    'src/App.jsx': [
      "import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';",
      'export default function App() {',
      '  return (<BrowserRouter><nav><Link to="/">Home</Link> <Link to="/orders">Orders</Link></nav>',
      '    <Routes><Route path="/" element={<Home />} /><Route path="/orders" element={<Orders />} />',
      '    <Route path="/admin-preview" element={<AdminPreview />} /></Routes></BrowserRouter>);',
      '}',
    ].join('\n'),
  });
  const r = json(['dormant', dir]);
  const t = lines(r);
  assert.match(t, /HIGH server\.js:4 .*role/);
  assert.match(t, /FEATURE_ADMIN_EXPORT/);
  assert.match(t, /\/admin-preview/);
  assert.ok(!/\/orders/.test(t), 'linked screen reported: ' + t);
});

test('dormant: an app with linked screens and no switches has no HIGH', () => {
  const dir = tmp({
    'server.js': "const express = require('express');\nconst app = express();\napp.get('/api/items', (req, res) => res.json([]));\napp.listen(3000);\n",
    'src/App.jsx': [
      "import { Routes, Route, Link } from 'react-router-dom';",
      'export default () => (<><Link to="/">Home</Link><Link to="/about">About</Link>',
      '  <Routes><Route path="/" element={<Home />} /><Route path="/about" element={<About />} /></Routes></>);',
    ].join('\n'),
  });
  const r = json(['dormant', dir]);
  assert.equal(highs(r).length, 0, lines(r));
  assert.equal(r.findings.filter((f) => f.sev !== 'INFO').length, 0, lines(r));
});

// ---------------------------------------------------------------- form-feel

test('form-feel finds plain-text passwords, missing labels and wrong keyboards', () => {
  const dir = tmp({
    'public/login.html': [
      '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"></head><body>',
      '<form id="login">',
      '  <input name="email" type="text" placeholder="Email">',
      '  <input name="password" type="text" placeholder="Password">',
      '  <input name="phone" placeholder="Phone number">',
      '  <input name="otp" placeholder="6-digit code">',
      '  <div class="btn" onclick="login()">Sign in</div>',
      '</form></body></html>',
    ].join('\n'),
  });
  const r = json(['form-feel', dir]);
  const t = lines(r);
  assert.match(t, /HIGH .*password.*(plain text|type=.?password)/i);
  assert.match(t, /MEDIUM .*(label|unlabel)/i);
  assert.match(t, /type=.?email/i);
  assert.match(t, /type=.?tel/i);
  assert.match(t, /one-time-code|inputmode/i);
  assert.match(t, /zoom/i);
});

test('form-feel: a labelled form with the right types has no HIGH and no MEDIUM', () => {
  const dir = tmp({
    'public/login.html': [
      '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>',
      '<form method="post" action="/login">',
      '  <label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required>',
      '  <label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required>',
      '  <label for="code">Code from SMS</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code">',
      '  <p>All fields marked * are required</p>',
      '  <button type="submit">Sign in</button>',
      '</form></body></html>',
    ].join('\n'),
  });
  const r = json(['form-feel', dir]);
  assert.equal(r.findings.filter((f) => /HIGH|MEDIUM|CRITICAL/.test(f.sev)).length, 0, lines(r));
});

// ---------------------------------------------------------------- legal-lint

test('legal-lint finds placeholders, stale dates, unnamed services and unmentioned data', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'tidyhome', dependencies: { express: '^4.21.2', stripe: '^17.0.0' } }),
    'server.js': "const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);\napp.post('/api/signup', (req, res) => { const { email, phone, password } = req.body; res.json({ ok: true }); });\n",
    'public/signup.html': '<form><input name="email" type="email"><input name="phone" type="tel"><input name="password" type="password"></form>',
    'public/privacy.html': [
      '<h1>Privacy Policy</h1>',
      '<p>Last updated: 5 January 2023</p>',
      '<p>[Company Name] ("we") collects your email address to run the service.</p>',
      '<p>Questions? Write to privacy@example.com.</p>',
    ].join('\n'),
  });
  const r = json(['legal-lint', dir, '--today', '2026-12-11']);
  const t = lines(r);
  assert.match(t, /HIGH .*\[Company Name\]/);
  assert.match(t, /example\.com/);
  assert.match(t, /Stripe/);
  assert.match(t, /phone/);
  assert.match(t, /(older|months)/i);
});

test('legal-lint: a dated policy that names its processors has no HIGH', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'tidyhome', dependencies: { express: '^4.21.2', stripe: '^17.0.0' } }),
    'server.js': "const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);\napp.post('/api/signup', (req, res) => { const { email, password } = req.body; res.json({ ok: true }); });\n",
    'public/privacy.html': [
      '<h1>Privacy Policy</h1>',
      '<p>Last updated: 2 October 2026</p>',
      '<p>TidyHome collects your email address to create your account.</p>',
      '<p>Payments are handled by Stripe, which receives your card details.</p>',
      '<p>Contact: privacy@tidyhome.app.</p>',
    ].join('\n'),
    'public/terms.html': '<h1>Terms</h1><p>Last updated: 2 October 2026</p><p>TidyHome provides cleaning bookings.</p>',
  });
  const r = json(['legal-lint', dir, '--today', '2026-12-11']);
  assert.equal(highs(r).length, 0, lines(r));
});

// ---------------------------------------------------------------- prod-guard

test('prod-guard finds remote DBs in test env, live keys in dev and unguarded resets', () => {
  const dir = tmp({
    '.env.test': 'DATABASE_URL=postgres://app:pw@prod-db.eu-west-1.rds.amazonaws.com:5432/app\n',
    '.env.development': 'STRIPE_SECRET_KEY=' + FAKE_SK + '\nPAYMENTS_LIVE=true\n',
    'package.json': JSON.stringify({ name: 'app', scripts: { test: 'jest', 'db:reset': 'prisma migrate reset --force && node seed.js' } }),
    '.github/workflows/ci.yml': [
      'name: ci',
      'on: [push]',
      'jobs:',
      '  test:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v4',
      '      - run: npm test',
      '        env:',
      '          STRIPE_SECRET_KEY: ${{ secrets.STRIPE_SECRET_KEY }}',
    ].join('\n'),
  });
  const r = json(['prod-guard', dir]);
  const t = lines(r);
  assert.match(t, /CRITICAL \.env\.test:1 /);
  assert.match(t, /CRITICAL \.env\.development:1 /);
  assert.match(t, /HIGH .*db:reset/);
  assert.match(t, /HIGH \.github\/workflows\/ci\.yml:10 .*STRIPE_SECRET_KEY/);
  assert.ok(!JSON.stringify(r).includes('51HxQQQQ'), 'key value printed');
});

test('prod-guard: local test DB, test keys and sandbox secrets have no HIGH', () => {
  const dir = tmp({
    '.env.test': 'DATABASE_URL=postgres://app:pw@localhost:5432/app_test\nSTRIPE_SECRET_KEY=sk_' + 'test_' + 'T'.repeat(24) + '\n',
    '.env.example': 'DATABASE_URL=postgres://user:pass@localhost:5432/app\nSTRIPE_SECRET_KEY=\n',
    'package.json': JSON.stringify({ name: 'app', scripts: { test: 'jest' } }),
    '.github/workflows/ci.yml': 'jobs:\n  test:\n    steps:\n      - run: npm test\n        env:\n          STRIPE_SECRET_KEY: ${{ secrets.STRIPE_TEST_KEY }}\n',
  });
  const r = json(['prod-guard', dir]);
  assert.equal(highs(r).length, 0, lines(r));
});

// ---------------------------------------------------------------- migrations

test('migrations finds drops, locking changes and irreversible data steps', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'api', dependencies: { pg: '^8.13.0' } }),
    'db/migrations/0007_orders.sql': [
      'ALTER TABLE orders DROP COLUMN legacy_total;',
      'ALTER TABLE orders ADD COLUMN currency text NOT NULL;',
      'CREATE INDEX orders_user_idx ON orders (user_id);',
      "UPDATE orders SET status = 'open';",
    ].join('\n'),
    'shop/migrations/0012_remove_coupon.py': [
      'from django.db import migrations',
      'def fill(apps, schema_editor):',
      "    apps.get_model('shop', 'Order').objects.update(flag=True)",
      'class Migration(migrations.Migration):',
      "    dependencies = [('shop', '0011_auto')]",
      '    operations = [',
      "        migrations.RemoveField(model_name='order', name='coupon'),",
      '        migrations.RunPython(fill),',
      '    ]',
    ].join('\n'),
  });
  const r = json(['migrations', dir]);
  const t = lines(r);
  assert.match(t, /HIGH db\/migrations\/0007_orders\.sql:1 .*DROP COLUMN/i);
  assert.match(t, /HIGH db\/migrations\/0007_orders\.sql:2 /);
  assert.match(t, /MEDIUM db\/migrations\/0007_orders\.sql:3 .*CONCURRENTLY/);
  assert.match(t, /HIGH db\/migrations\/0007_orders\.sql:4 /);
  assert.match(t, /HIGH shop\/migrations\/0012_remove_coupon\.py:7 .*RemoveField/);
  assert.match(t, /MEDIUM shop\/migrations\/0012_remove_coupon\.py:8 .*RunPython/);
});

test('migrations: additive, reversible migrations have no HIGH', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'api', dependencies: { pg: '^8.13.0' } }),
    'db/migrations/0008_add_notes.sql': 'ALTER TABLE orders ADD COLUMN note text;\nCREATE INDEX CONCURRENTLY orders_created_idx ON orders (created_at);\n',
    'db/migrations/0008_add_notes.down.sql': 'DROP INDEX CONCURRENTLY orders_created_idx;\nALTER TABLE orders DROP COLUMN note;\n',
    'shop/migrations/0013_order_note.py': [
      'from django.db import migrations, models',
      'class Migration(migrations.Migration):',
      "    dependencies = [('shop', '0012_remove_coupon')]",
      "    operations = [migrations.AddField(model_name='order', name='note', field=models.TextField(null=True, blank=True))]",
    ].join('\n'),
  });
  const r = json(['migrations', dir]);
  assert.equal(highs(r).length, 0, lines(r));
});

// ---------------------------------------------------------------- logout-leftovers

test('logout-leftovers finds tokens and personal data left after sign-out', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'recipes', dependencies: { express: '^4.21.2' } }),
    'server.js': [
      "const express = require('express');",
      'const app = express();',
      "app.post('/api/login', (req, res) => { res.json({ token: 'x' }); });",
      "app.post('/api/logout', (req, res) => {",
      "  res.clearCookie('sid');",
      '  res.json({ ok: true });',
      '});',
    ].join('\n'),
    'public/app.js': [
      'async function login(email, pw) {',
      "  const r = await fetch('/api/login', { method: 'POST', body: JSON.stringify({ email, pw }) }).then((x) => x.json());",
      "  localStorage.setItem('authToken', r.token);",
      "  localStorage.setItem('profile', JSON.stringify(r.user));",
      '}',
      "function addToCart(item) { const c = JSON.parse(localStorage.getItem('cart') || '[]'); c.push(item); localStorage.setItem('cart', JSON.stringify(c)); }",
      "localStorage.setItem('theme', 'dark');",
      'async function subscribePush(reg) { return reg.pushManager.subscribe({ userVisibleOnly: true }); }',
      'async function logout() {',
      "  await fetch('/api/logout', { method: 'POST' });",
      "  localStorage.removeItem('profile');",
      '  location.reload();',
      '}',
      "document.getElementById('logout').addEventListener('click', logout);",
    ].join('\n'),
  });
  const r = json(['logout-leftovers', dir]);
  const t = lines(r);
  assert.match(t, /HIGH public\/app\.js:\d+ sign-out leaves .*authToken/);
  assert.ok(!/sign-out leaves[^\n]*\btheme\b/.test(t), 'theme reported as personal: ' + t);
  assert.match(t, /MEDIUM server\.js:4 .*only clears the cookie/);
  assert.match(t, /push notifications/);
  assert.match(t, /"cart" is kept per device/);
});

test('logout-leftovers: full sign-out and no-store pages have no HIGH', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'recipes', dependencies: { express: '^4.21.2' } }),
    'server.js': [
      "const express = require('express');",
      'const app = express();',
      "app.use((req, res, next) => { if (req.session && req.session.userId) res.set('Cache-Control', 'no-store, private'); next(); });",
      "app.get('/account', requireAuth, (req, res) => res.render('account', { user: req.user }));",
      "app.post('/logout', (req, res) => { req.session.destroy(() => { res.clearCookie('sid'); res.redirect('/'); }); });",
    ].join('\n'),
    'public/app.js': [
      "localStorage.setItem('lang', 'en');",
      "sessionStorage.setItem('draftNote', document.querySelector('#note').value);",
      'async function logout() {',
      "  await fetch('/logout', { method: 'POST' });",
      '  localStorage.clear(); sessionStorage.clear();',
      "  location.href = '/';",
      '}',
    ].join('\n'),
  });
  const r = json(['logout-leftovers', dir]);
  assert.equal(highs(r).length, 0, lines(r));
  assert.equal(r.findings.filter((f) => f.sev === 'MEDIUM').length, 0, lines(r));
});
