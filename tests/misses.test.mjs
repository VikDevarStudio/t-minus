// Self-tests for the benchmark-miss helpers (benchmarks/MISSES.md M8, M9, M10):
// consistent-help, ci-inject and the notices finding in licenses. Zero dependencies.
//   node --test tests/misses.test.mjs
// Fixtures are built in a temporary folder. The last test also runs on the Marketplace
// practice app when a copy is present at /tmp/apps/marketplace (or TMINUS_MARKETPLACE).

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

function scan(check, dir) {
  const r = spawnSync(process.execPath, ['--no-warnings', TM, check, dir, '--json'], { encoding: 'utf8', env: ENV });
  assert.ok(r.stdout, check + ' printed nothing: ' + r.stderr);
  return JSON.parse(r.stdout);
}
function tmp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-misses-'));
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}
const high = (r) => r.findings.filter((f) => f.sev === 'HIGH' || f.sev === 'CRITICAL');
const has = (r, sev, re, line) => r.findings.some((f) => f.sev === sev && re.test(f.what) && (line === undefined || f.line === line));

// ---------- consistent-help (M8) ----------
const SPA = [
  '<!DOCTYPE html>', '<html lang="en">', '<body>', '<main>',
  '<section id="shop">',
  '  <div><h2>Shop</h2><a href="mailto:help@example.test">Bantuan</a></div>',
  '  <p>menu</p>', '  <p>more</p>', '  <p>more</p>', '  <p>more</p>',
  '</section>',
  '<section id="orders">',
  '  <p>orders</p>', '  <p>more</p>', '  <p>more</p>', '  <p>more</p>',
  '  <p><a href="mailto:help@example.test">Need help?</a></p>',
  '</section>',
  '</main>', '</body>', '</html>', '',
].join('\n');

const SPA_CLEAN = [
  '<!DOCTYPE html>', '<html lang="en">', '<body>',
  '<header><a href="/help">Help</a></header>',
  '<main>', '<section id="shop"><p>a</p></section>', '<section id="orders"><p>b</p></section>', '</main>',
  '</body>', '</html>', '',
].join('\n');

const PAGES_CLEAN = {
  'public/a.html': '<!DOCTYPE html>\n<html lang="en"><body><header><a href="/help">Help</a></header><main>A</main></body></html>\n',
  'public/b.html': '<!DOCTYPE html>\n<html lang="en"><body><header><a href="/help">Help</a></header><main>B</main></body></html>\n',
};

test('consistent-help flags a help link that changes label, language and place between screens', () => {
  const r = scan('consistent-help', tmp({ 'public/index.html': SPA }));
  assert.ok(has(r, 'MEDIUM', /different labels/, 6), JSON.stringify(r.findings));
  assert.ok(has(r, 'MEDIUM', /changes language/), 'language hit');
  assert.ok(has(r, 'MEDIUM', /moves between screens/), 'place hit');
  assert.ok(r.findings.some((f) => /Need help\?/.test(f.what) && /line 17/.test(f.what)), 'second link named with its line');
  assert.ok(has(r, 'LOW', /lang="en"/, 6), 'label language differs from the page');
});

test('consistent-help stays quiet when help is in one shared place', () => {
  for (const files of [{ 'public/index.html': SPA_CLEAN }, PAGES_CLEAN]) {
    const r = scan('consistent-help', tmp(files));
    assert.equal(r.findings.filter((f) => f.sev !== 'INFO').length, 0, JSON.stringify(r.findings));
  }
});

test('consistent-help flags pages that move help from header to footer', () => {
  const r = scan('consistent-help', tmp({
    'a.html': '<html lang="en"><body><header><a href="/support">Support</a></header></body></html>\n',
    'b.html': '<html lang="en"><body><main>x</main><footer><a href="/support">Support</a></footer></body></html>\n',
  }));
  assert.ok(has(r, 'MEDIUM', /header vs footer|footer vs header/), JSON.stringify(r.findings));
  assert.equal(high(r).length, 0);
});

// ---------- ci-inject (M9) ----------
const BAD_WF = [
  'name: CI',
  'on:',
  '  pull_request_target:',
  '    types: [opened]',
  'permissions: write-all',
  'jobs:',
  '  test:',
  '    runs-on: ubuntu-latest',
  '    steps:',
  '      - uses: actions/checkout@v4',
  '        with:',
  '          ref: ${{ github.event.pull_request.head.sha }}',
  '      - name: Say',
  '        run: |',
  '          echo "start"',
  '          echo "PR: ${{ github.event.pull_request.title }}"',
  '      - run: npm test',
  '        env:',
  '          API_KEY: ${{ secrets.API_KEY }}',
  '      - uses: actions/github-script@v7',
  '        with:',
  '          script: |',
  '            console.log("${{ github.event.pull_request.body }}")',
  '',
].join('\n');

const GOOD_WF = [
  'name: CI',
  'on:',
  '  pull_request:',
  'permissions:',
  '  contents: read',
  'jobs:',
  '  test:',
  '    runs-on: ubuntu-latest',
  '    steps:',
  '      - uses: actions/checkout@v4',
  '      - name: Say',
  '        env:',
  '          TITLE: ${{ github.event.pull_request.title }}',
  '        run: echo "PR: $TITLE"',
  '      - run: npm ci && npm test',
  '',
].join('\n');

test('ci-inject finds title injection, PR-head checkout, write-all and secrets given to PR code', () => {
  const r = scan('ci-inject', tmp({ '.github/workflows/ci.yml': BAD_WF }));
  assert.ok(has(r, 'CRITICAL', /pull_request_target.*checks out/, 12), JSON.stringify(r.findings));
  assert.ok(has(r, 'HIGH', /write-all/, 5), 'write-all');
  assert.ok(has(r, 'HIGH', /pull_request\.title is pasted straight into a run:/, 16), 'title in run block');
  assert.ok(has(r, 'HIGH', /Secrets API_KEY/, 19), 'secret to npm test');
  assert.ok(has(r, 'HIGH', /pull_request\.body is pasted straight into a script:/, 23), 'body in github-script');
});

test('ci-inject accepts the safe pattern (pull_request, read-only token, env var)', () => {
  const r = scan('ci-inject', tmp({ '.github/workflows/ci.yml': GOOD_WF }));
  assert.equal(r.findings.length, 0, JSON.stringify(r.findings));
});

test('ci-inject flags a missing permissions block on pull_request_target and branch names in run', () => {
  const wf = 'on: [pull_request_target]\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: git checkout ${{ github.head_ref }}\n';
  const r = scan('ci-inject', tmp({ '.github/workflows/x.yaml': wf }));
  assert.ok(has(r, 'MEDIUM', /no permissions block/, 1), JSON.stringify(r.findings));
  assert.ok(has(r, 'HIGH', /github\.head_ref/, 6), 'head_ref in run');
});

// ---------- licenses notices (M10) ----------
test('licenses makes a missing notices file a finding before packages are installed', () => {
  const pj = JSON.stringify({ name: 'x', private: true, dependencies: { express: '4.17.1', stripe: '^14.0.0' } });
  const withImage = scan('licenses', tmp({ 'package.json': pj, 'Dockerfile': 'FROM node:22\nCOPY . .\nRUN npm install\n', 'server.js': 'require("express")\n' }));
  assert.ok(withImage.findings.some((f) => f.sev === 'MEDIUM' && f.file === 'Dockerfile' && /No third-party notices file/.test(f.what)), JSON.stringify(withImage.findings));
  const serverOnly = scan('licenses', tmp({ 'package.json': pj, 'server.js': 'require("express")\n' }));
  assert.ok(serverOnly.findings.some((f) => f.sev === 'LOW' && /No third-party notices file/.test(f.what)), JSON.stringify(serverOnly.findings));
  const withNotices = scan('licenses', tmp({ 'package.json': pj, 'Dockerfile': 'FROM node:22\n', 'THIRD-PARTY-NOTICES.md': '# notices\n' }));
  assert.ok(!withNotices.findings.some((f) => /No third-party notices file/.test(f.what)), JSON.stringify(withNotices.findings));
});

// ---------- the Marketplace practice app ----------
const MARKET = process.env.TMINUS_MARKETPLACE || '/tmp/apps/marketplace';
test('all three helpers catch the Marketplace misses', { skip: fs.existsSync(path.join(MARKET, 'public', 'index.html')) ? false : 'Marketplace practice app not present (set TMINUS_MARKETPLACE to a copy); skipped' }, () => {
  const help = scan('consistent-help', MARKET);
  for (const re of [/different labels/, /changes language/, /moves between screens/]) {
    assert.ok(help.findings.some((f) => f.sev === 'MEDIUM' && re.test(f.what) && f.file === 'public/index.html' && f.line === 45 && /line 67/.test(f.what)), String(re));
  }
  const ci = scan('ci-inject', MARKET);
  const wf = '.github/workflows/ci.yml';
  assert.ok(ci.findings.some((f) => f.file === wf && f.line === 20 && f.sev === 'HIGH' && /pull_request\.title/.test(f.what)), 'C2 title at line 20');
  assert.ok(ci.findings.some((f) => f.file === wf && f.line === 15 && f.sev === 'CRITICAL' && /pull_request_target \(line 4\)/.test(f.what)), 'C1 checkout at line 15');
  assert.ok(ci.findings.some((f) => f.file === wf && f.line === 7 && /write-all/.test(f.what)), 'write-all at line 7');
  assert.ok(ci.findings.some((f) => f.file === wf && f.line === 24 && /STRIPE_SECRET_KEY/.test(f.what)), 'secrets at line 24');
  const lic = scan('licenses', MARKET);
  assert.ok(lic.findings.some((f) => f.sev === 'MEDIUM' && f.file === 'Dockerfile' && /No third-party notices file/.test(f.what)), 'notices');
});

// Windows checkouts (core.autocrlf) give every file CR LF endings; the helpers must find the same things.
test('helpers report the same findings on CR LF files as on LF files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-crlf-'));
  const files = {
    '.env': 'STRIPE_SECRET_KEY=sk_live_' + 'x'.repeat(24) + '\nOPENAI_API_KEY=sk-' + 'y'.repeat(40) + '\n',
    'server.js': "const express = require('express');\nconst app = express();\napp.get('/api/config', (req, res) => res.json({ aiKey: process.env.OPENAI_API_KEY }));\napp.listen(3000);\n",
    'settings.py': "import os\nPAYMENTS_LIVE = os.getenv('PAYMENTS_LIVE', 'false') == 'true'\n",
  };
  const out = {};
  for (const eol of ['\n', '\r\n']) {
    const root = path.join(dir, eol === '\n' ? 'lf' : 'crlf');
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text.replace(/\n/g, eol));
    }
    out[eol] = ['key-scope', 'go-public'].map((c) => spawnSync(process.execPath, [TM, c, root], { encoding: 'utf8', env: ENV }).stdout.split(root).join('ROOT')).join('\n');
  }
  assert.match(out['\n'], /aiKey/);
  assert.match(out['\n'], /PAYMENTS_LIVE/);
  assert.equal(out['\r\n'], out['\n']);
});
