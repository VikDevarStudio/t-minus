// Self-tests for the extras redact, impersonation, webhook-order, id-vault and stale-client.
//   node --test tests/extras-d.test.mjs
// Every fixture is built in a temporary folder with fake data only.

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
  return { code: r.code, j: JSON.parse(r.out), err: r.err };
}
function tmp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-extras-d-'));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}
const sevs = (j) => j.findings.map((f) => f.sev);
const serious = (j) => j.findings.filter((f) => ['CRITICAL', 'HIGH'].includes(f.sev));

// ---------------- redact ----------------
const FAKE = {
  stripe: 'sk_live_' + 'Ab12'.repeat(6),
  rk: 'rk_test_' + 'Zz9'.repeat(8),
  aws: 'AKIA' + 'ABCDEFGHIJKLMNOP',
  gh: 'ghp_' + 'x1Y2'.repeat(9),
  goog: 'AIza' + 'Sy0'.repeat(12),
  jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJlLXRlc3QtdmFsdWU',
  hex: '0123456789abcdef0123456789abcdef',
  email: 'budi.tester@example.co.id',
  idPhone: '081234567890',
  intlPhone: '+62 812-3456-7890',
  nik: '3201234567890001',
  card: '4111 1111 1111 1111',
  ip: '203.0.113.42',
  street: 'Jl. Contoh Raya No. 10, Bandung',
  seedpw: 'kopiPass77',
};
const REPORT = [
  '# Audit report',
  'STRIPE_SECRET_KEY=' + FAKE.stripe,
  'restricted ' + FAKE.rk + ' aws ' + FAKE.aws,
  'token ' + FAKE.gh + ' maps ' + FAKE.goog,
  'Authorization: Bearer ' + FAKE.jwt,
  'cookie value ' + FAKE.jwt,
  'session_secret=' + FAKE.hex,
  '-----BEGIN ' + 'PRIVATE KEY-----', 'MIIBVwIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEA', '-----END PRIVATE KEY-----',
  'user ' + FAKE.email + ' phone ' + FAKE.idPhone + ' or ' + FAKE.intlPhone,
  'NIK: ' + FAKE.nik + ' card ' + FAKE.card,
  'login from ' + FAKE.ip + ' (dev server 127.0.0.1)',
  'alamat: ' + FAKE.street,
  'db postgres://app:hunter2pass@db.internal:5432/app',
  'Seeded admin with a guessable password "' + FAKE.seedpw + '": password=make_password(\x27' + FAKE.seedpw + '\x27)',
  'SELECT * FROM users WHERE email = ? AND password = ?',
].join('\n') + '\n';
const CLEAN_TEXT = 'Release 2026-12-11: order 12345 total 15000, retries 3, port 3000, localhost 127.0.0.1, see docs/guide.md\n';

test('redact: hides every planted kind, keeps the original, prints no values', () => {
  const dir = tmp({ 'reports/report.md': REPORT, 'reports/shot.png': 'fakepng', 'reports/.env.local': 'SECRET=x', 'reports/notes.txt': CLEAN_TEXT });
  const out = path.join(dir, 'shared');
  const r = run(['redact', path.join(dir, 'reports'), '--out', out]);
  assert.equal(r.code, 0, r.err);
  const red = fs.readFileSync(path.join(out, 'report.md'), 'utf8');
  for (const [k, v] of Object.entries(FAKE)) {
    assert.ok(!red.includes(v), 'value of kind ' + k + ' left in the copy');
    assert.ok(!r.out.includes(v), 'value of kind ' + k + ' printed');
  }
  assert.ok(!red.includes('hunter2pass') && !red.includes('MIIBVwIBADAN'));
  assert.ok(red.includes('127.0.0.1'), '127.x must be kept');
  assert.ok(red.includes('password = ?'), 'SQL placeholders are not secrets');
  assert.equal(fs.readFileSync(path.join(dir, 'reports', 'report.md'), 'utf8'), REPORT, 'original changed');
  assert.equal(fs.readFileSync(path.join(out, 'notes.txt'), 'utf8'), CLEAN_TEXT, 'clean text must be copied unchanged');
  assert.ok(!fs.existsSync(path.join(out, 'shot.png')) && !fs.existsSync(path.join(out, '.env.local')));
  assert.match(r.out, /screenshots must be redacted by hand/);
  assert.match(r.out, /Hidden by kind/);
});

test('redact: --json counts per kind, file mode, and refuses to edit in place', () => {
  const dir = tmp({ 'log.txt': REPORT, 'clean.txt': CLEAN_TEXT });
  const { code, j } = json(['redact', path.join(dir, 'log.txt'), '--out', path.join(dir, 'log.redacted.txt')]);
  assert.equal(code, 0);
  for (const k of ['API key', 'JWT', 'bearer token', 'password in URL', 'secret value', 'email', 'phone', 'NIK', 'card number', 'IP address', 'street address', 'private key']) assert.ok(j.totals[k] >= 1, 'missing kind ' + k);
  assert.ok(j.totals.phone >= 2);
  const same = run(['redact', path.join(dir, 'log.txt'), '--out', path.join(dir, 'log.txt')]);
  assert.equal(same.code, 1);
  assert.match(same.err, /never edits in place/);
  const again = run(['redact', path.join(dir, 'log.txt'), '--out', path.join(dir, 'log.redacted.txt')]);
  assert.equal(again.code, 1, 'existing output must not be replaced without --force');
  const c = json(['redact', path.join(dir, 'clean.txt'), '--out', path.join(dir, 'clean.out.txt')]);
  assert.deepEqual(c.j.totals, {}, 'clean text must not be redacted');
});

// ---------------- impersonation ----------------
test('impersonation: flags a signup with no name guards and a self-set verified flag', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'kopiku', dependencies: { express: '^4.19.0' } }),
    'server.js': [
      "const express = require('express');",
      'const app = express();',
      "app.post('/api/register', (req, res) => {",
      '  const { email, username, password } = req.body;',
      "  db.prepare('INSERT INTO users (email, username, password) VALUES (?, ?, ?)').run(email, username, password);",
      '  res.json({ ok: true });',
      '});',
      "const editable = ['display_name', 'bio', 'is_verified'];",
      "app.patch('/api/me', (req, res) => {",
      '  for (const k of Object.keys(req.body).filter((k) => editable.includes(k))) db.update(k, req.body[k]);',
      '  res.json({ ok: true });',
      '});',
    ].join('\n'),
  });
  const { code, j } = json(['impersonation', dir]);
  assert.equal(code, 2);
  const reg = j.findings.find((f) => /\/api\/register/.test(f.what));
  assert.ok(reg && reg.sev === 'MEDIUM', JSON.stringify(j.findings));
  assert.match(reg.what, /reserved-name list/);
  assert.match(reg.fix, /kopiku/);
  assert.ok(j.findings.some((f) => f.sev === 'HIGH' && /is_verified/.test(f.what)));
});

test('impersonation: Django serializer that writes the whole user model', () => {
  const dir = tmp({
    'accounts/models.py': 'from django.db import models\nfrom django.contrib.auth.models import AbstractUser\n\nclass User(AbstractUser):\n    full_name = models.CharField(max_length=120)\n    is_verified = models.BooleanField(default=False)\n',
    'accounts/serializers.py': 'from rest_framework import serializers\nfrom .models import User\n\nclass ProfileSerializer(serializers.ModelSerializer):\n    class Meta:\n        model = User\n        exclude = [\x27password\x27]\n',
    'accounts/api.py': 'def me(request):\n    ser = ProfileSerializer(request.user, data=request.data, partial=True)\n    ser.is_valid(raise_exception=True)\n    ser.save()\n',
  });
  const { j } = json(['impersonation', dir]);
  assert.ok(j.findings.some((f) => f.sev === 'HIGH' && /is_verified/.test(f.what)), JSON.stringify(j.findings));
  assert.ok(j.findings.some((f) => /full_name/.test(f.what)));
});

test('impersonation: guarded signup gives no finding', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'kopiku', dependencies: { express: '^4.19.0' } }),
    'names.js': [
      "const RESERVED = new Set(['admin', 'support', 'staff', 'official', 'kopiku']);",
      'function cleanName(s) {',
      "  const n = String(s).normalize('NFKC').replace(/[\\u200B-\\u200D\\u2060\\uFEFF]/g, '').trim();",
      "  if (n.length < 2 || n.length > 32) throw new Error('length');",
      "  if (RESERVED.has(skeleton(n))) throw new Error('reserved');",
      '  return n;',
      '}',
      'module.exports = { cleanName };',
    ].join('\n'),
    'server.js': [
      "app.post('/api/register', (req, res) => {",
      '  const username = cleanName(req.body.username);',
      '  if (username.length > 32) return res.status(400).end();',
      "  db.prepare('INSERT INTO users (username) VALUES (?)').run(username);",
      '  res.json({ ok: true });',
      '});',
    ].join('\n'),
  });
  const { code, j } = json(['impersonation', dir]);
  assert.equal(serious(j).length, 0, JSON.stringify(j.findings));
  assert.equal(j.findings.length, 0, JSON.stringify(j.findings));
  assert.equal(code, 0);
});

// ---------------- webhook-order ----------------
test('webhook-order: unsigned Stripe hook that overwrites status from the event', () => {
  const dir = tmp({
    'server.js': [
      "app.post('/api/webhooks/stripe', (req, res) => {",
      '  const event = req.body;',
      "  if (event.type === 'checkout.session.completed') {",
      "    db.prepare(\x22UPDATE orders SET status = 'paid' WHERE id = ?\x22).run(event.data.object.metadata.order_id);",
      "  } else if (event.type === 'checkout.session.expired') {",
      "    db.prepare(\x22UPDATE orders SET status = 'expired' WHERE id = ?\x22).run(event.data.object.metadata.order_id);",
      '  }',
      '  res.json({ received: true });',
      '});',
    ].join('\n'),
  });
  const { code, j } = json(['webhook-order', dir]);
  assert.equal(code, 2);
  assert.ok(j.findings.some((f) => f.sev === 'CRITICAL' && /signature/.test(f.what)), JSON.stringify(j.findings));
  assert.ok(j.findings.some((f) => f.sev === 'HIGH' && /without comparing the current state/.test(f.what)));
  assert.ok(j.findings.some((f) => /no event id/.test(f.what)));
  assert.ok(j.findings.some((f) => /fetched again/.test(f.what)));
});

test('webhook-order: Midtrans handler leaves the signature to id-pack but flags the order problem', () => {
  const dir = tmp({
    'payments/urls.py': 'from django.urls import path\nfrom . import webhooks\nurlpatterns = [path(\x27payments/notification\x27, webhooks.notify)]\n',
    'payments/webhooks.py': 'import json\n\ndef notify(request):\n    data = json.loads(request.body)\n    booking = Booking.objects.get(code=data[\x27order_id\x27])\n    status = data.get(\x27transaction_status\x27)\n    if status == \x27settlement\x27:\n        booking.status = \x27paid\x27\n    elif status in (\x27expire\x27, \x27cancel\x27):\n        booking.status = \x27cancelled\x27\n    booking.save()\n',
  });
  const { j } = json(['webhook-order', dir]);
  assert.ok(j.findings.some((f) => f.sev === 'HIGH' && /Midtrans/.test(f.what)), JSON.stringify(j.findings));
  assert.ok(!j.findings.some((f) => /signature/.test(f.what)));
  assert.ok(j.notes.some((n) => /id-pack/.test(n)));
});

test('webhook-order: signed, idempotent, state-guarded hook is clean', () => {
  const dir = tmp({
    'server.js': [
      "app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {",
      "  const event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.WHSEC);",
      "  const fresh = db.prepare('INSERT INTO webhook_events (id) VALUES (?) ON CONFLICT DO NOTHING').run(event.id);",
      '  if (!fresh.changes) return res.json({ duplicate: true });',
      '  const session = await stripe.checkout.sessions.retrieve(event.data.object.id);',
      "  if (session.payment_status === 'paid') db.prepare(\x22UPDATE orders SET status = 'paid' WHERE id = ? AND status = 'pending'\x22).run(session.metadata.order_id);",
      '  res.json({ received: true });',
      '});',
    ].join('\n'),
  });
  const { code, j } = json(['webhook-order', dir]);
  assert.equal(j.findings.length, 0, JSON.stringify(j.findings));
  assert.equal(code, 0);
});

// ---------------- id-vault ----------------
test('id-vault: public media route, guessable KTP names, open download, NIK to other role', () => {
  const dir = tmp({
    'accounts/models.py': [
      'from django.db import models',
      'def ktp_path(instance, filename):',
      "    return f'ktp/ktp_{instance.pk}.jpg'",
      'class User(models.Model):',
      "    nik = models.CharField('NIK', max_length=16)",
      '    ktp_photo = models.FileField(upload_to=ktp_path)',
    ].join('\n'),
    'app/urls.py': "from django.views.static import serve\nurlpatterns = [re_path(r'^media/(?P<path>.*)$', serve, {'document_root': settings.MEDIA_ROOT})]\n",
    'app/views.py': "def document(request):\n    path = os.path.join(settings.MEDIA_ROOT, request.GET.get('f'))\n    return FileResponse(open(path, 'rb'))\n",
    'bookings/serializers.py': "class OwnerBookingSerializer(serializers.ModelSerializer):\n    tenant_nik = serializers.CharField(source='tenant.nik', read_only=True)\n    class Meta:\n        model = Booking\n        fields = '__all__'\n",
  });
  const { code, j } = json(['id-vault', dir]);
  assert.equal(code, 2);
  assert.ok(j.findings.some((f) => f.sev === 'CRITICAL' && /guessable/.test(f.what)), JSON.stringify(j.findings));
  assert.ok(j.findings.some((f) => f.sev === 'CRITICAL' && /document\(\)/.test(f.what)));
  assert.ok(j.findings.some((f) => f.sev === 'HIGH' && /OwnerBookingSerializer/.test(f.what)));
  assert.ok(j.findings.some((f) => /kept forever/.test(f.what)));
});

test('id-vault: private storage, owner-checked download and deletion after verification is clean', () => {
  const dir = tmp({
    'kyc/models.py': [
      'import uuid',
      'from django.db import models',
      'def kyc_path(instance, filename):',
      "    return f'kyc/{uuid.uuid4().hex}.jpg'",
      'class Verification(models.Model):',
      '    user = models.ForeignKey(User, on_delete=models.CASCADE)',
      '    selfie_photo = models.ImageField(upload_to=kyc_path, storage=private_storage)',
      '    is_verified = models.BooleanField(default=False)',
    ].join('\n'),
    'kyc/views.py': [
      '@login_required',
      'def selfie_file(request, pk):',
      '    v = get_object_or_404(Verification, pk=pk)',
      '    if v.user != request.user and not request.user.is_staff:',
      '        raise Http404',
      '    return FileResponse(v.selfie_photo.open())',
      '',
      'def approve(request, pk):',
      '    v = Verification.objects.get(pk=pk)',
      '    v.is_verified = True',
      '    v.selfie_photo.delete(save=False)',
      '    v.save()',
    ].join('\n'),
  });
  const { j } = json(['id-vault', dir]);
  assert.equal(serious(j).length, 0, JSON.stringify(j.findings));
  assert.ok(!j.findings.some((f) => /kept forever/.test(f.what)), JSON.stringify(j.findings));
});

// ---------------- stale-client ----------------
test('stale-client: cache-first service worker with a fixed cache name and an Expo app with no minimum version', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'kedai', dependencies: { expo: '^51.0.0', 'react-native': '0.74.0' } }),
    'web/sw.js': [
      "const CACHE = 'kedai-cache';",
      "self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/app.js']))));",
      "self.addEventListener('fetch', (e) => {",
      '  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));',
      '});',
    ].join('\n'),
    'App.js': "export default function App() { return fetch('https://api.example.com/menu'); }\n",
  });
  const { code, j } = json(['stale-client', dir]);
  assert.equal(code, 2);
  assert.ok(j.findings.some((f) => f.sev === 'MEDIUM' && /cache first/.test(f.what)), JSON.stringify(j.findings));
  assert.ok(j.findings.some((f) => f.sev === 'MEDIUM' && /minimum-version/.test(f.what)));
  assert.ok(j.findings.some((f) => /waits until every tab/.test(f.what)));
});

test('stale-client: versioned service worker with cleanup and update prompt is clean', () => {
  const dir = tmp({
    'package.json': JSON.stringify({ name: 'kedai', dependencies: { react: '^18.0.0' } }),
    'public/sw.js': [
      "const VERSION = '2026.12.1';",
      "const CACHE = 'kedai-' + VERSION;",
      "self.addEventListener('install', () => self.skipWaiting());",
      "self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))));",
      "self.addEventListener('fetch', (e) => {",
      '  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));',
      '});',
    ].join('\n'),
    'src/main.jsx': "const APP_VERSION = import.meta.env.VITE_BUILD_ID;\nfetch('/api/version').then((r) => r.json()).then((v) => { if (v.build !== APP_VERSION) showReload(); });\n",
  });
  const { code, j } = json(['stale-client', dir]);
  assert.equal(j.findings.filter((f) => f.sev !== 'INFO').length, 0, JSON.stringify(j.findings));
  assert.equal(code, 0);
});
