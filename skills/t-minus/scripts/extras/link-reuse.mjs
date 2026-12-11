// link-reuse: links and codes meant to be private or one-time must behave.
// Reset links, email verification, invites, sign-in codes, private share links
// and receipts. Live mode follows a small JSON "link plan" against an app on
// this computer: use twice, use after a newer one, use as another account,
// open signed out, attempt limit, guessability, expiry. Loopback only; every
// non-GET request needs --yes-send. --static <dir> lists code leads.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { args, assertLoopback, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'link-reuse',
  idea: '#209 #77',
  kind: 'live',
  summary: 'Test reset, verify, invite, sign-in code and private share links (local app): reuse, older link, other account, signed out, attempt limit, guessable; --static lists code leads',
  usage: 'link-reuse --base http://127.0.0.1:PORT --plan plan.json [--yes-send] [--only name] [--json]  |  link-reuse --static <project-dir> [--json]',
};

const HELP = 'link-reuse (live, loopback only; non-GET requests only with --yes-send)\n\n  node tminus.mjs link-reuse --base http://127.0.0.1:3000 --plan plan.json --yes-send [--only \x22password reset\x22]\n  node tminus.mjs link-reuse --static <project-dir>\n\nplan.json:\n{\n  \x22accounts\x22: { \x22a\x22: { \x22cookie\x22: \x22sid=...\x22 }, \x22b\x22: { \x22login\x22: { \x22path\x22: \x22/api/login\x22, \x22body\x22: {...} } } },\n  \x22flows\x22: [{\n    \x22name\x22: \x22password reset\x22, \x22kind\x22: \x22one-time\x22,            // or \x22private\x22 (share link, invoice, receipt)\n    \x22issue\x22: { \x22method\x22: \x22POST\x22, \x22path\x22: \x22/api/password/forgot\x22, \x22body\x22: { \x22email\x22: \x22a@test.local\x22 },\n               \x22as\x22: \x22anonymous\x22,\n               \x22token\x22: { \x22json\x22: \x22data.token\x22 } | { \x22log\x22: \x22server.log\x22, \x22regex\x22: \x22token=([\\\\w-]+)\x22 }\n                      | { \x22bodyRegex\x22: \x22...\x22 } | { \x22header\x22: \x22location\x22, \x22regex\x22: \x22...\x22 } },\n    \x22use\x22:   { \x22method\x22: \x22POST\x22, \x22path\x22: \x22/api/password/reset\x22, \x22body\x22: { \x22token\x22: \x22{token}\x22, \x22new_password\x22: \x22...\x22 },\n               \x22as\x22: \x22anonymous\x22, \x22success\x22: { \x22status\x22: [200], \x22bodyRe\x22: \x22ok\x22 } },\n    \x22useOther\x22: { \x22as\x22: \x22b\x22, \x22body\x22: { \x22email\x22: \x22b@test.local\x22 } },   // for other-account\n    \x22tests\x22: [\x22twice\x22, \x22newer\x22, \x22other-account\x22, \x22signed-out\x22, \x22attempts\x22, \x22guess\x22, \x22expiry\x22],\n    \x22identity\x22: [\x22a@test.local\x22, \x227\x22],                         // values a token must not be derived from\n    \x22tokens\x22: [\x22...\x22]                                          // optional known tokens for guess\n  }]\n}\n\x22{token}\x22 is replaced in path, body and headers. \x22as\x22 names an account, or \x22anonymous\x22.\nAccounts take a cookie, headers, or a login block (as in role-matrix). The log source reads\nonly the new lines a log file got after the issue request (your own server output; never .env).\nTests: twice (second use must fail), newer (an older token must fail once a newer one exists),\nother-account (useOther must fail), signed-out (use as anonymous must fail; for private links),\nattempts (5 wrong tokens, then the right one: some limit should show), guess (3 tokens: length,\ncharset, clock, sequence, hash of identity, shared prefix), expiry (what the server states).\nDefault success = 2xx. Requests are capped at 80 per run.';

// ------------------------------------------------------------- live helpers

function cookieJoin(...parts) {
  const jar = new Map();
  for (const p of parts) {
    if (!p) continue;
    for (const c of String(p).split(/;\s*/)) {
      const i = c.indexOf('=');
      if (i > 0) jar.set(c.slice(0, i).trim(), c.slice(i + 1));
    }
  }
  return [...jar].map(([k, v]) => ('' + k + '=' + v)).join('; ');
}
function setCookies(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  return list.map((c) => c.split(';')[0]).filter((c) => !/=$/.test(c)).join('; ');
}
function pick(obj, dotted) {
  let cur = obj;
  for (const k of String(dotted).split('.')) { if (cur == null) return undefined; cur = cur[k]; }
  return cur;
}
const SAFE = new Set(['GET', 'HEAD']);

class Runner {
  constructor(base, opt) { this.base = base; this.opt = opt; this.count = 0; this.max = 80; this.headers = { anonymous: {} }; }

  async login(name, spec) {
    const headers = { ...(spec.headers || {}) };
    let cookie = spec.cookie || '';
    if (spec.login) {
      const l = spec.login;
      if (!this.opt['yes-send'] && !SAFE.has(String(l.method || 'POST').toUpperCase())) throw new Error(('account \x22' + name + '\x22 logs in with a POST: add --yes-send'));
      const res = await this.raw(l.method || 'POST', l.path, { 'content-type': l.form ? 'application/x-www-form-urlencoded' : 'application/json', ...(l.headers || {}) }, l.form ? new URLSearchParams(l.body || {}).toString() : JSON.stringify(l.body || {}));
      if (res.status >= 400) throw new Error(('login for \x22' + name + '\x22 failed with ' + res.status + ': ' + (res.text.slice(0, 120))));
      cookie = cookieJoin(cookie, res.cookies);
      if (l.tokenField) {
        let tok;
        try { tok = pick(JSON.parse(res.text), l.tokenField); } catch { /* not json */ }
        if (!tok) throw new Error(('login for \x22' + name + '\x22 returned no ' + l.tokenField));
        headers[l.tokenHeader || 'Authorization'] = ('' + (l.tokenPrefix ?? 'Bearer ') + tok);
      }
    }
    if (cookie) headers.cookie = cookie;
    this.headers[name] = headers;
  }

  async raw(method, p, headers, body) {
    if (++this.count > this.max) throw new Error(('request cap (' + this.max + ') reached; split the plan with --only'));
    const url = new URL(p, this.base);
    assertLoopback(url.href);
    const res = await fetch(url, { method, headers, body, redirect: 'manual' });
    const text = method === 'HEAD' ? '' : (await res.text()).slice(0, 200000);
    await new Promise((ok) => setTimeout(ok, 40));
    return { status: res.status, text, location: res.headers.get('location') || '', cookies: setCookies(res), headers: Object.fromEntries(res.headers) };
  }

  // req = { method, path, body, headers, as, form }
  async send(req, token, override = {}) {
    const r = { ...req, ...override, body: override.body ? deepMerge(req.body, override.body) : req.body };
    const method = String(r.method || 'GET').toUpperCase();
    if (!SAFE.has(method) && !this.opt['yes-send']) throw new NeedSend(('' + method + ' ' + r.path));
    const who = r.as || 'anonymous';
    if (!this.headers[who]) throw new Error(('unknown account \x22' + who + '\x22 (add it under accounts)'));
    const headers = { ...this.headers[who], ...subst(r.headers || {}, token) };
    let body;
    if (!SAFE.has(method) && r.body !== undefined) {
      const b = subst(r.body, token);
      if (r.form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(b).toString(); } else { headers['content-type'] = headers['content-type'] || 'application/json'; body = typeof b === 'string' ? b : JSON.stringify(b); }
    }
    return this.raw(method, subst(r.path, token), headers, body);
  }
}
class NeedSend extends Error {}

function deepMerge(a, b) {
  if (a && typeof a === 'object' && !Array.isArray(a) && b && typeof b === 'object') { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = deepMerge(a[k], v); return o; }
  return b === undefined ? a : b;
}
function subst(v, token) {
  if (typeof v === 'string') return token == null ? v : v.split('{token}').join(String(token));
  if (Array.isArray(v)) return v.map((x) => subst(x, token));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, subst(x, token)]));
  return v;
}

function succeeded(res, success) {
  if (success && Array.isArray(success.status)) { if (!success.status.includes(res.status)) return false; } else if (res.status < 200 || res.status >= 300) return false;
  if (success && success.bodyRe && !new RegExp(success.bodyRe, 'i').test(res.text)) return false;
  if (success && success.notBodyRe && new RegExp(success.notBodyRe, 'i').test(res.text)) return false;
  if (!success && /<input[^>]+type=[\x22\x27]?password/i.test(res.text) && /<form/i.test(res.text) && /login|sign.?in|masuk/i.test(res.text)) return false;
  return true;
}

function echoes(text, token) {
  if (token.length >= 8) return text.includes(token);
  const esc = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(('(^|[^0-9A-Za-z])' + esc + '([^0-9A-Za-z]|$)')).test(text);
}

async function issueToken(run, flow) {
  const src = { ...(flow.issue.token || {}) };
  if (typeof src.log === 'string' && src.log.startsWith('~/')) src.log = path.join(os.homedir(), src.log.slice(2));
  let before = 0;
  if (src.log) { try { before = fs.statSync(src.log).size; } catch { before = 0; } }
  const res = await run.send(flow.issue, null);
  if (res.status === 429) return { res, token: null, limited: true };
  let token = null;
  if (src.json) { try { token = pick(JSON.parse(res.text), src.json); } catch { /* not json */ } }
  if (src.bodyRegex) { const m = new RegExp(src.bodyRegex).exec(res.text); token = m && (m[1] ?? m[0]); }
  if (src.header) { const h = res.headers[String(src.header).toLowerCase()] || ''; const m = src.regex ? new RegExp(src.regex).exec(h) : [h]; token = m && (m[1] ?? m[0]); }
  if (src.log) {
    if (/(^|\/)\.env(\.|$)/.test(path.basename(src.log))) throw new Error('refusing to read an env file');
    await new Promise((ok) => setTimeout(ok, 250));
    let added = '';
    try { const fd = fs.openSync(src.log, 'r'); const size = fs.fstatSync(fd).size; const buf = Buffer.alloc(Math.max(0, size - before)); fs.readSync(fd, buf, 0, buf.length, before); fs.closeSync(fd); added = buf.toString('utf8'); } catch { /* none */ }
    const re = new RegExp(src.regex || 'token=([\\w-]+)', 'g');
    let m; while ((m = re.exec(added))) token = m[1] ?? m[0];
  }
  return { res, token: token == null ? null : String(token) };
}

// ------------------------------------------------------------- guessability

const CHARSETS = [
  ['digits', /^[0-9]+$/, 10], ['hex', /^[0-9a-f]+$/i, 16], ['base36', /^[0-9a-z]+$/, 36],
  ['alphanumeric', /^[0-9A-Za-z]+$/, 62], ['base64url', /^[0-9A-Za-z_-]+$/, 64], ['base64', /^[0-9A-Za-z+/]+=*$/, 64],
];

function charsetOf(tokens) {
  for (const [name, re, size] of CHARSETS) if (tokens.every((t) => re.test(t))) return { name, size };
  return { name: 'mixed', size: 90 };
}

function asNumbers(tokens) {
  const tries = [];
  if (tokens.every((t) => /^\d{1,16}$/.test(t))) tries.push(['decimal', tokens.map(Number)]);
  if (tokens.every((t) => /^[0-9a-f]{1,13}$/i.test(t))) tries.push(['hex', tokens.map((t) => parseInt(t, 16))]);
  if (tokens.every((t) => /^[0-9a-z]{1,11}$/.test(t))) tries.push(['base36', tokens.map((t) => parseInt(t, 36))]);
  const dec = tokens.map((t) => { try { return Buffer.from(t, 'base64').toString('utf8'); } catch { return ''; } });
  if (tokens.every((t) => /^[A-Za-z0-9+/_-]+=*$/.test(t)) && dec.every((d) => /^\d{1,16}$/.test(d))) tries.push(['base64 of a number', dec.map(Number)]);
  const tail = tokens.map((t) => /(\d{1,12})$/.exec(t));
  if (tail.every(Boolean) && new Set(tokens.map((t) => t.replace(/\d+$/, ''))).size === 1) tries.push(['trailing number', tail.map((m) => Number(m[1]))]);
  return tries;
}

export function analyzeTokens(tokens, identity = [], kind = 'one-time') {
  const out = [];
  const uniq = [...new Set(tokens)];
  if (tokens.length >= 2 && uniq.length === 1) out.push({ sev: 'HIGH', what: ('the same token came back ' + tokens.length + ' times: it is fixed, not random') });
  const len = Math.min(...uniq.map((t) => t.length));
  const cs = charsetOf(uniq);
  const bits = Math.round(len * Math.log2(cs.size));
  const shortCode = cs.name === 'digits' && len <= 8;
  if (shortCode) out.push({ sev: 'INFO', what: ('' + len + '-digit code (about ' + bits + ' bits): fine only with an attempt limit, a short expiry and one use') });
  const shortTok = !shortCode && bits < 64 ? { sev: 'MEDIUM', what: ('token is short: ' + len + ' chars of ' + cs.name + ' (at most about ' + bits + ' bits); use 128 bits from a secure random source') } : null;
  const now = Date.now();
  for (const [how, nums] of asNumbers(uniq)) {
    if (nums.some((n) => !Number.isFinite(n))) continue;
    const ms = nums.every((n) => Math.abs(n - now) < 7 * 864e5); const s = nums.every((n) => Math.abs(n * 1000 - now) < 7 * 864e5);
    if (ms || s) { out.push({ sev: 'HIGH', what: ('tokens read as ' + how + ' are the current time in ' + (ms ? 'milliseconds' : 'seconds') + ': anyone can guess them') }); break; }
    if (nums.length >= 2 && !shortCode) {
      const sorted = [...nums].sort((x, y) => x - y);
      const gaps = sorted.slice(1).map((n, i) => n - sorted[i]);
      if (gaps.every((g) => g > 0 && g <= 1000)) { out.push({ sev: 'HIGH', what: ('tokens read as ' + how + ' go up in small steps (' + (gaps.join(', ')) + '): the next one can be guessed') }); break; }
    }
    if (how === 'base64 of a number' || (how === 'trailing number' && !shortCode)) { out.push({ sev: kind === 'private' ? 'HIGH' : 'MEDIUM', what: ('tokens are ' + how + ' (' + (uniq.slice(0, 3).map((t) => ('' + (t.slice(0, 3)) + '...')).join(', ')) + '): derived from a counter or an id, not random') }); break; }
  }
  for (const id of identity) {
    const v = String(id);
    for (const x of new Set([v, v.toLowerCase()])) {
      const forms = { md5: crypto.createHash('md5').update(x).digest('hex'), sha1: crypto.createHash('sha1').update(x).digest('hex'), sha256: crypto.createHash('sha256').update(x).digest('hex'), base64: Buffer.from(x).toString('base64'), plain: x };
      for (const [how, f] of Object.entries(forms)) {
        if (f.length < 4) continue;
        if (uniq.some((t) => t === f || (how !== 'plain' && t.includes(f)) || (how === 'plain' && f.length >= 6 && t.includes(f)))) out.push({ sev: 'HIGH', what: ('a token is ' + (how === 'plain' ? 'built from' : ('the ' + how + ' of')) + ' an identity value you listed: anyone who knows it can make the token') });
      }
    }
  }
  if (uniq.length >= 2 && len >= 8) {
    let p = 0; while (p < len && uniq.every((t) => t[p] === uniq[0][p])) p++;
    if (p >= len / 2 && !out.some((f) => f.sev === 'HIGH')) out.push({ sev: 'MEDIUM', what: ('tokens share their first ' + p + ' of ' + len + ' characters: little randomness') });
  }
  if (shortTok && !out.some((f) => f.sev === 'HIGH')) out.push(shortTok);
  return { findings: out, summary: ('' + uniq.length + ' distinct of ' + tokens.length + ', length ' + len + ', ' + cs.name + ', about ' + bits + ' bits') };
}

function mutate(token, i) {
  const t = String(token);
  const pool = /^\d+$/.test(t) ? '0123456789' : /^[0-9a-f]+$/i.test(t) ? '0123456789abcdef' : 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let k = 0; k < t.length; k++) out += pool[(pool.indexOf(t[k].toLowerCase()) + 1 + i + k) % pool.length] || pool[i % pool.length];
  return out === t ? ('' + (t.slice(0, -1)) + (pool[(pool.indexOf(t.slice(-1)) + 2) % pool.length])) : out;
}

// ------------------------------------------------------------- flow tests

async function testFlow(run, flow, findings, notes) {
  const name = flow.name || 'flow';
  const tests = new Set(flow.tests || ['twice', 'newer', 'guess', 'expiry']);
  const ok = (res) => succeeded(res, flow.use.success);
  const collected = [...(flow.tokens || []).map(String)];
  const F = (sev, what, fix) => findings.push({ sev, file: name, what, fix });
  const issue = async () => {
    const r = await issueToken(run, flow);
    if (r.limited) throw new Error('issue request got 429 (rate limited); wait or restart the local app, then re-run this flow');
    if (!r.token) throw new Error(('no token found after the issue request (status ' + r.res.status + '); check issue.token in the plan'));
    collected.push(r.token);
    const anonIssue = (flow.issue.as || 'anonymous') === 'anonymous';
    if (flow.kind !== 'private' && anonIssue && echoes(r.res.text, r.token) && !flow._warnedEcho) {
      flow._warnedEcho = true;
      F('CRITICAL', 'the issue answer to a signed-out request contains the token itself: anyone can request a code for any account and read it', 'Send the token only by email or SMS; never return it in the response (remove debug fields).');
    }
    if (tests.has('expiry') && !flow._expiry) {
      flow._expiry = true;
      let j = null; try { j = JSON.parse(r.res.text); } catch { /* not json */ }
      const k = j && typeof j === 'object' ? Object.keys(j).find((x) => /expir|ttl|valid_?(for|until)/i.test(x)) : null;
      if (k) notes.push(('' + name + ': server states ' + k + '=' + (JSON.stringify(j[k])) + '; confirm it is enforced (read the code or the table, or wait and use it)'));
      else F('LOW', 'the issue answer states no expiry; check that the token row has an expiry and the use step checks it', 'Store an expiry (minutes for codes, an hour for reset links) and reject used or expired tokens.');
    }
    return r.token;
  };

  if (tests.has('twice')) {
    const t = await issue();
    const r1 = await run.send(flow.use, t);
    if (!ok(r1)) notes.push(('' + name + ': twice skipped, the first use failed (status ' + r1.status + '); fix the plan\x27s use step or success rule'));
    else {
      const r2 = await run.send(flow.use, t);
      if (ok(r2)) F(flow.kind === 'private' ? 'INFO' : 'HIGH', ('used the same token twice: both uses succeeded (statuses ' + r1.status + ', ' + r2.status + ')'), 'Delete the token or mark it used in the same step that accepts it.');
      else notes.push(('' + name + ': second use refused (status ' + r2.status + ') - good'));
    }
  }
  if (tests.has('newer')) {
    const t1 = await issue(); const t2 = await issue();
    if (t1 === t2) notes.push(('' + name + ': newer skipped, the same token came back twice'));
    else {
      const r = await run.send(flow.use, t1);
      if (ok(r)) F(/invite/i.test(name) ? 'LOW' : 'MEDIUM', ('an older token still worked after a newer one was issued (status ' + r.status + ')'), 'When issuing a new token, delete or expire the older ones for the same account.');
      else notes.push(('' + name + ': older token refused after a newer one (status ' + r.status + ') - good'));
    }
  }
  if (tests.has('other-account')) {
    if (!flow.useOther) notes.push(('' + name + ': other-account skipped, the plan has no useOther'));
    else {
      const t = await issue();
      const r = await run.send(flow.use, t, flow.useOther);
      if (ok(r)) F(flow.kind === 'private' ? 'HIGH' : 'CRITICAL', ('the token worked for another account (useOther, status ' + r.status + '): it is not bound to the account it was issued for'), flow.kind === 'private' ? 'Check that the signed-in user owns the item, or make the link a long random secret that the owner chose to share.' : 'Look the token up together with its account (email, phone, user id) and reject any mismatch.');
      else notes.push(('' + name + ': other account refused (status ' + r.status + ') - good'));
    }
  }
  if (tests.has('signed-out')) {
    const t = collected[collected.length - 1] || await issue();
    const r = await run.send(flow.use, t, { as: 'anonymous' });
    if (ok(r)) F(flow.kind === 'private' ? 'HIGH' : 'LOW', ('opened signed out (status ' + r.status + ')' + (flow.kind === 'private' ? ': a private page is readable by anyone with the address' : '')), 'Require sign-in and check ownership, or use a long random share token the owner can revoke.');
    else notes.push(('' + name + ': signed out refused (status ' + r.status + ') - good'));
  }
  if (tests.has('attempts')) {
    const t = await issue();
    const tries = Math.max(3, Math.min(10, Number(flow.attempts) || 5));
    const statuses = [];
    for (let i = 0; i < tries; i++) statuses.push((await run.send(flow.use, mutate(t, i))).status);
    const limited = statuses.some((s) => s === 429 || s === 423);
    const r = await run.send(flow.use, t);
    if (!limited && ok(r)) {
      const short = /^\d{1,8}$/.test(t);
      F(short ? 'HIGH' : 'LOW', ('' + tries + ' wrong tries (statuses ' + ([...new Set(statuses)].join(',')) + ') showed no limit and the right token still worked' + (short ? (': a ' + t.length + '-digit code can be brute forced') : '')), 'Count failed tries per account and per address; lock or expire the code after about 5.');
    } else notes.push(('' + name + ': attempts: ' + (limited ? 'a limit showed' : 'right token refused after wrong tries') + ' (statuses ' + (statuses.join(',')) + ' then ' + r.status + ')'));
  }
  if (tests.has('guess')) {
    while (collected.length < 3) await issue();
    const a = analyzeTokens(collected.slice(-6), flow.identity || [], flow.kind);
    notes.push(('' + name + ': tokens ' + a.summary));
    for (const f of a.findings) F(f.sev, f.what, f.sev === 'INFO' ? undefined : 'Make tokens from a secure random source (crypto.randomBytes(32), secrets.token_urlsafe(32)) and store only a hash.');
  }
}

async function live(opt) {
  const base = assertLoopback(String(opt.base));
  let plan;
  try { plan = JSON.parse(fs.readFileSync(String(opt.plan), 'utf8')); } catch (e) { throw new Error(('could not read plan ' + opt.plan + ': ' + e.message)); }
  const run = new Runner(base, opt);
  const findings = []; const notes = [];
  const flows = (plan.flows || []).filter((f) => !opt.only || f.name === opt.only);
  const needsWrite = flows.some((f) => [f.issue, f.use].some((r) => r && !SAFE.has(String(r.method || 'GET').toUpperCase())));
  if (needsWrite && !opt['yes-send']) {
    const list = flows.map((f) => ('' + f.name + ': ' + (String(f.issue.method || 'GET').toUpperCase()) + ' ' + f.issue.path + ' then ' + (String(f.use.method || 'GET').toUpperCase()) + ' ' + f.use.path)).join('; ');
    return { title: 'link-reuse', findings: [], notes: [('nothing sent. These flows send writes to ' + base.origin + ': ' + list + '. Re-run with --yes-send on a local copy with throwaway accounts.')], needSend: true };
  }
  for (const [n, spec] of Object.entries(plan.accounts || {})) await run.login(n, spec || {});
  for (const flow of flows) {
    try { await testFlow(run, flow, findings, notes); } catch (e) {
      if (e instanceof NeedSend) notes.push(('' + flow.name + ': ' + e.message + ' needs --yes-send'));
      else notes.push(('' + flow.name + ': stopped: ' + e.message));
    }
  }
  notes.push(('' + run.count + ' requests sent. Confirm each finding by hand with curl and a read-only look at the token table.'));
  return { title: ('link-reuse (' + flows.length + ' flows)'), findings, notes };
}

// ------------------------------------------------------------- static leads

const TOKEN_NAME = /\b(\w*(token|otp|reset|invite|verif\w*|magic|share|nonce|passcode|pin_?code|login_?code|confirm\w*)\w*)\b/i;
const WEAK_RHS = /Math\.random\(|Date\.now\(|new Date\(\)\.getTime\(|\brandom\.(randint|random|choice|choices|randrange)\(|\buuid\.?uuid1\(|\bmd5\(|createHash\(\s*[\x27\x22](md5|sha1)[\x27\x22]\)|hashlib\.(md5|sha1)\(|\btime\.time\(|\bnanoid\(\s*[1-9]\s*\)/;
const TOKEN_TABLE = /(reset|otp|invite|token|verif|magic|login_?code|passcode|one_?time)/i;

function blocks(text) {
  const re = /^(?:[ \t]*@[^\n]*\n)*(?:async\s+)?def\s+\w+\s*\([^)]*\)[^\n]*:|^\s*(?:app|router|api|server)\.(?:get|post|put|patch|delete|all)\(|^(?:export\s+)?(?:async\s+)?function\s+\w+|^\s*(?:export\s+)?const\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/gm;
  const starts = []; let m;
  while ((m = re.exec(text))) starts.push(m.index);
  starts.push(text.length);
  const out = [];
  for (let i = 0; i < starts.length - 1; i++) out.push({ start: starts[i], body: text.slice(starts[i], starts[i + 1]) });
  return out;
}

export async function scan(root) {
  const findings = []; const notes = [];
  const seen = new Set();
  const add = (sev, rel, text, idx, what, fix) => { const k = ('' + rel + '|' + what); if (seen.has(k)) return; seen.add(k); findings.push({ sev, file: rel, line: lineOf(text, idx), what, fix }); };
  const files = textFiles(root, (r) => /\.(m?[jt]sx?|cjs|py|sql|prisma|rb|php)$/.test(r) && !/(^|\/)(test|tests|__tests__|spec|e2e|fixtures?|migrations)\//.test(r) && !/\.(test|spec)\.[jt]sx?$|(^|\/)test_\w+\.py$/.test(r));
  const tokenTables = new Map(); // name -> { rel, line, hasExpiry }
  for (const { rel, text } of files) {
    // weak token generation
    const lines = text.split('\n');
    lines.forEach((ln, i) => {
      if (/^\s*(\/\/|#|\*)/.test(ln)) return;
      const asg = /\b([\w.[\]\x27\x22]+)\s*(?::\s*[\w<>]+\s*)?=\s*(.+)$/.exec(ln);
      if (!asg || /==/.test(ln.slice(asg.index, asg.index + asg[1].length + 3))) return;
      const ctx = lines.slice(Math.max(0, i - 8), i + 8).join('\n');
      if (!TOKEN_NAME.test(asg[1]) && !(/(^|[^.\w])(code|pin)$/i.test(asg[1].replace(/^(const|let|var)\s+/, '')) && /otp|verif|reset|login|sms|magic|one.?time/i.test(ctx))) return;
      const w = WEAK_RHS.exec(asg[2]);
      if (w) add('HIGH', rel, text, text.split('\n').slice(0, i).join('\n').length + 1, ('' + (excerpt(asg[1], 30)) + ' is made with ' + (w[0].replace(/\($/, '')) + ': predictable, not a secure random value'), 'Use crypto.randomBytes(32).toString(\x22base64url\x22) / secrets.token_urlsafe(32); for short codes use crypto.randomInt / secrets.randbelow.');
    });
    // codes returned in responses
    const resp = /(res\.(json|send)\(|JsonResponse\(|Response\(|resp(onse)?\s*\[\s*[\x27\x22]|return\s*\{)[^\n]{0,160}?\b(debug_?\w*|otp|otp_?code|verification_?code|reset_?(token|link|url)|magic_?(link|token)|code)\b\s*[\x27\x22]?\s*[:\]]/g;
    let m;
    while ((m = resp.exec(text))) {
      if (!/debug|otp|reset|magic|verification/i.test(m[4]) && !/otp|reset|verif|magic|login/i.test(text.slice(Math.max(0, m.index - 600), m.index))) continue;
      add('HIGH', rel, text, m.index, ('response includes \x22' + (m[4]) + '\x22: a sign-in or reset code sent back to the caller can be read by whoever asked for it'), 'Deliver codes only by email or SMS; remove debug fields (and do not rely on DEBUG being off in production).');
    }
    // codes or links logged
    const log = /(console\.(log|info|debug)|logger\.(info|debug|warning|warn)|logging\.(info|debug)|print)\(([^\n]{0,200})/g;
    while ((m = log.exec(text))) {
      const a = m[5];
      if ((/\b(otp|token|reset|magic|verif\w*|invite|link)\b/i.test(a) || /(^|[^.\w])code\b/.test(a)) && /\$\{|%s|%d|\{\w*\}|\+\s*\w|,\s*\w/.test(a) && !/error|err\b|status_code|exit code/i.test(a)) add('MEDIUM', rel, text, m.index, ('log line prints a code, token or link: ' + (excerpt(m[0], 70))), 'Never log codes, tokens or reset links; log the event and the account id only.');
    }
    if (/mail|email|notify|sms|whatsapp/i.test(path.basename(rel))) {
      const mm = /(console\.log|print|logger\.\w+)\([^\n]*\b(body|text|html|message|content)\b/.exec(text);
      if (mm) add('LOW', rel, text, mm.index, 'message sender prints the message body: reset links and codes in mails end up in logs', 'Print only the recipient and subject in development; never the body in production.');
    }
    // token tables and expiry
    const sqlRe = /CREATE TABLE(?: IF NOT EXISTS)?\s+[\x22\x60]?(\w+)[\x22\x60]?\s*\(([\s\S]*?)\);/gi;
    while ((m = sqlRe.exec(text))) if (TOKEN_TABLE.test(m[1])) tokenTables.set(m[1], { rel, text, idx: m.index, expiry: /expir|valid_?until|ttl|expires/i.test(m[2]), used: /used|consumed|redeemed/i.test(m[2]) });
    const djRe = /^class\s+(\w+)\((?:models\.Model|[\w.]*Model)\):([\s\S]*?)(?=^class\s|(?![\s\S]))/gm;
    if (rel.endsWith('.py')) while ((m = djRe.exec(text))) if (TOKEN_TABLE.test(m[1])) tokenTables.set(m[1], { rel, text, idx: m.index, expiry: /expir|valid_?until|ttl/i.test(m[2]), used: /used|consumed|redeemed/i.test(m[2]), model: true });
    const prRe = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
    if (rel.endsWith('.prisma')) while ((m = prRe.exec(text))) if (TOKEN_TABLE.test(m[1])) tokenTables.set(m[1], { rel, text, idx: m.index, expiry: /expir|validUntil|ttl/i.test(m[2]), used: /used|consumed/i.test(m[2]) });
  }
  for (const [name, t] of tokenTables) if (!t.expiry) add('MEDIUM', t.rel, t.text, t.idx, ('token table \x22' + name + '\x22 has no expiry column: tokens stay valid forever'), 'Add an expires_at column, set it on issue and reject expired tokens on use.');

  // handlers that look a token up but never delete it or mark it used; lookups by code alone
  for (const { rel, text } of files) {
    if (!/\.(m?[jt]sx?|cjs|py)$/.test(rel)) continue;
    for (const b of blocks(text)) {
      for (const [name, t] of tokenTables) {
        const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const sel = t.model ? new RegExp(('\\b' + esc + '\\.objects\\.(filter|get)\\(([^)]*)\\)')) : new RegExp(('SELECT[^\x27\x22\x60]*FROM\\s+[\x22\x60]?' + esc + '\\b([^\x27\x22\x60]*)'), 'i');
        const s = sel.exec(b.body);
        if (!s) continue;
        const consumed = t.model ? /\.delete\(\)|used\s*=\s*True|\.update\([^)]*used/.test(b.body) : new RegExp(('(DELETE\\s+FROM\\s+[\x22\x60]?' + esc + '\\b|UPDATE\\s+[\x22\x60]?' + esc + '\\b)'), 'i').test(b.body);
        const isCreate = t.model ? new RegExp(('' + esc + '\\.objects\\.create\\(')).test(b.body) : new RegExp(('INSERT\\s+INTO\\s+[\x22\x60]?' + esc + '\\b'), 'i').test(b.body);
        if (!consumed && !isCreate) add('HIGH', rel, text, b.start + s.index, ('\x22' + name + '\x22 is looked up here but never deleted or marked used in this handler: the same link or code works again'), 'Delete the row or set used_at in the same step that accepts it (inside one transaction).');
        const where = t.model ? s[2] : (s[1] || '');
        if (/otp|code|pin|passcode/i.test(name)) {
          const conds = t.model ? where.split(',').map((x) => x.split('=')[0].trim()).filter(Boolean) : (where.match(/\b(\w+)\s*=\s*\?/g) || []).map((x) => x.split('=')[0].trim());
          if (conds.length && conds.every((c) => /^(code|otp|token|pin|passcode)$/i.test(c))) add('HIGH', rel, text, b.start + s.index, ('\x22' + name + '\x22 is looked up by the code alone, not with its phone, email or user: any valid code works for any account'), 'Filter by the account and the code together, then check expiry and attempts.');
        }
      }
      // verify handlers with no attempt limit anywhere in the file
      if (/def\s+\w*(verify|confirm|validate|redeem)\w*\s*\(|[\x27\x22\x60][^\x27\x22\x60]*\/[^\x27\x22\x60]*(verify|confirm|validate|redeem)[^\x27\x22\x60]*[\x27\x22\x60]/i.test(b.body.slice(0, 200)) && /\bcode\b/.test(b.body) && /\b(req|request|res)\b/.test(b.body)) {
        const lead = b.body.length - b.body.trimStart().length;
        if (!/attempts?\s*(\+=|\+\+|[<>]=?)|(failed|max|wrong)_?(attempts|tries|count)|tries\s*(\+=|\+\+|[<>]=?)|throttl|rate.?limit|limiter|ratelimit|lockout|locked_?until|slowDown/i.test(text)) add('MEDIUM', rel, text, b.start + lead, 'code verification with no attempt limit in this file: short codes can be brute forced', 'Count failed tries per account and per address; lock the code after about 5.');
      }
    }
  }
  notes.push('Leads only: open each one and confirm, then run the live mode with a link plan.');
  return { title: 'link-reuse --static (code leads)', findings, notes };
}

export async function run(argv) {
  const { opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + HELP + '\n')); return 0; }
  try {
    if (opt.static) return render(await scan(path.resolve(String(opt.static === true ? '.' : opt.static)), opt), !!opt.json);
    if (!opt.base || !opt.plan) { process.stderr.write(('' + HELP + '\n')); return 1; }
    const result = await live(opt);
    const code = render(result, !!opt.json);
    return result.needSend ? 1 : code;
  } catch (e) {
    process.stderr.write(('link-reuse: ' + e.message + '\n'));
    return 1;
  }
}
