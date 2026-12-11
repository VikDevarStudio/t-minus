// role-matrix: call every route as every role against an app running on this
// computer and print expected vs actual access. Live check, loopback only.
// GET/HEAD by default; other methods only with --allow-writes.
// --from-code builds a starter routes file from Express or Django route code.

import fs from 'node:fs';
import path from 'node:path';
import { args, assertLoopback, sameOrigin, render, textFiles, lineOf, readText, walk } from './_lib.mjs';

export const meta = {
  name: 'role-matrix',
  idea: '#63',
  kind: 'live',
  summary: 'Call every route as every role (local app) and flag access that differs from what you expect',
  usage: 'role-matrix --base http://127.0.0.1:PORT --routes routes.json --roles roles.json [--allow-writes] [--json]  |  role-matrix --from-code <project-dir> [--roles roles.json] [--out routes.json]',
};

const HELP = 'role-matrix (live, loopback only)\n\n  node tminus.mjs role-matrix --base http://127.0.0.1:3000 --routes routes.json --roles roles.json [--json]\n  node tminus.mjs role-matrix --from-code <project-dir> [--roles roles.json] [--out routes.json]\n\nroutes.json: [{ \x22method\x22: \x22GET\x22, \x22path\x22: \x22/api/admin/orders\x22, \x22expect\x22: { \x22anonymous\x22: \x22deny\x22, \x22admin\x22: \x22allow\x22 } }]\n  Fill path parameters with real ids (a path that still has :id, <id> or {id} is skipped).\nroles.json:  { \x22anonymous\x22: {}, \x22customer\x22: { \x22cookie\x22: \x22sid=...\x22 }, \x22admin\x22: { \x22headers\x22: { \x22Authorization\x22: \x22Bearer ...\x22 } } }\n  A role may instead log in first: { \x22login\x22: { \x22path\x22: \x22/api/login\x22, \x22body\x22: { ... }, \x22tokenField\x22: \x22token\x22,\n  \x22tokenHeader\x22: \x22Authorization\x22, \x22tokenPrefix\x22: \x22Bearer \x22 } } (cookies from the login response are kept).\n  \x22anonymous\x22 (no credentials) is always added.\n\nOutcomes: 2xx = allow, 401/403, a redirect to a login page or a 200 login page = deny,\n404 = not-found, 5xx = error, other 3xx = redirect, other 4xx = other.\nOnly GET and HEAD routes are called unless you pass --allow-writes (then the other methods\nare sent too, still only to the loopback --base). Use throwaway local data.\nMismatch: deny expected but allowed = HIGH; allow expected but denied = MEDIUM.\n--login-re <regex> changes what counts as a login page address (default: login|signin|sign-in|masuk|auth).';

const SAFE = new Set(['GET', 'HEAD']);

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

async function prepareRole(base, name, spec) {
  const headers = { ...(spec.headers || {}) };
  let cookie = spec.cookie || '';
  if (spec.login) {
    const l = spec.login;
    const res = await fetch(sameOrigin(l.path, base), {
      method: l.method || 'POST', redirect: 'manual',
      headers: { 'content-type': l.form ? 'application/x-www-form-urlencoded' : 'application/json', ...(l.headers || {}) },
      body: l.form ? new URLSearchParams(l.body || {}).toString() : JSON.stringify(l.body || {}),
    });
    const text = await res.text();
    if (res.status >= 400) throw new Error(('login for role \x22' + name + '\x22 failed with ' + res.status + ': ' + (text.slice(0, 120))));
    cookie = cookieJoin(cookie, setCookies(res));
    if (l.tokenField) {
      let tok;
      try { tok = pick(JSON.parse(text), l.tokenField); } catch { /* not json */ }
      if (!tok) throw new Error(('login for role \x22' + name + '\x22 returned no ' + l.tokenField));
      headers[l.tokenHeader || 'Authorization'] = ('' + (l.tokenPrefix ?? 'Bearer ') + tok);
    }
  }
  if (cookie) headers.cookie = cookie;
  return headers;
}

function classify(status, location, ctype, body, loginRe) {
  if (status >= 200 && status < 300) {
    if (/html/i.test(ctype) && /<input[^>]+type=[\x22\x27]?password/i.test(body)) return 'deny';
    return 'allow';
  }
  if (status === 401 || status === 403) return 'deny';
  if (status >= 300 && status < 400) return loginRe.test(location || '') ? 'deny' : 'redirect';
  if (status === 404) return 'not-found';
  if (status >= 500) return 'error';
  return 'other';
}

function judge(expect, got) {
  if (!expect || expect === '?') return null;
  if (expect === 'deny') {
    if (got === 'allow') return { sev: 'HIGH', why: 'deny expected but the request was allowed' };
    if (got === 'other') return { sev: 'LOW', why: 'deny expected; got another 4xx, the request may have passed the access check and failed validation' };
    if (got === 'error') return { sev: 'MEDIUM', why: 'deny expected; got a server error (the access check may run after the crash point)' };
    return null;
  }
  if (expect === 'allow') {
    if (got === 'deny') return { sev: 'MEDIUM', why: 'allow expected but the request was denied' };
    if (got === 'error') return { sev: 'MEDIUM', why: 'allow expected; got a server error' };
    if (got === 'not-found' || got === 'redirect' || got === 'other') return { sev: 'LOW', why: ('allow expected; got ' + got + ', check the path and the role setup') };
  }
  return null;
}

function table(rows, roles) {
  const head = ['route', ...roles];
  const data = rows.map((r) => [r.label, ...roles.map((n) => r.cells[n] || '-')]);
  const w = head.map((h, i) => Math.min(60, Math.max(h.length, ...data.map((d) => d[i].length))));
  const fmt = (cols) => cols.map((c, i) => (c.length > w[i] ? ('' + (c.slice(0, w[i] - 3)) + '...') : c.padEnd(w[i]))).join(' | ');
  return [fmt(head), w.map((x) => '-'.repeat(x)).join('-+-'), ...data.map(fmt)].join('\n');
}

// ----------------------------------------------------------- route extractor

function extractExpress(root) {
  const out = [];
  const re = /\b([A-Za-z_$][\w$]*)\.(get|post|put|patch|delete|all|head)\(\s*([\x27\x22\x60])(\/[^\x27\x22\x60]*)\3\s*,([^\n]*)/g;
  for (const { rel, text } of textFiles(root, (r) => /\.(m?js|cjs|ts)$/.test(r) && !/\.(test|spec)\./.test(r))) {
    if (!/\b(express|Router)\b/.test(text)) continue;
    let m;
    while ((m = re.exec(text))) {
      if (!/^(app|router|api|server|[a-z]\w*Router|routes?)$/i.test(m[1])) continue;
      const guards = m[5].split(',').map((s) => s.trim()).filter((s) => /^[A-Za-z_$][\w$.]*(\(.*\))?$/.test(s)).join(', ');
      out.push({ method: m[2].toUpperCase() === 'ALL' ? 'GET' : m[2].toUpperCase(), path: m[4], guards, source: ('' + rel + ':' + (lineOf(text, m.index))) });
    }
  }
  return out;
}

function djangoRoot(root) {
  for (const rel of walk(root)) if (path.basename(rel) === 'manage.py') return path.join(root, path.dirname(rel));
  return null;
}

// Reads the view's decorators (@api_view(['POST']), @require_POST) to guess its method.
function djangoMethod(proj, dir, view) {
  const m = /^([\w]+)\.(\w+)$/.exec(view);
  if (!m) return null;
  const text = readText(proj, path.join(dir, ('' + (m[1]) + '.py')));
  if (!text) return null;
  const d = new RegExp(('((?:\\n@[^\\n]*)+)\\n(?:async\\s+)?def\\s+' + (m[2]) + '\\b')).exec(('\n' + text));
  if (!d) return null;
  const api = /@api_view\(\s*\[([^\]]*)\]/.exec(d[1]);
  if (api) return api[1].replace(/[\x27\x22\s]/g, '').toUpperCase().split(',')[0] || null;
  if (/@require_POST\b/.test(d[1])) return 'POST';
  if (/@require_GET\b/.test(d[1])) return 'GET';
  const rh = /@require_http_methods\(\s*\[([^\]]*)\]/.exec(d[1]);
  if (rh) return rh[1].replace(/[\x27\x22\s]/g, '').toUpperCase().split(',')[0] || null;
  return null;
}

function extractDjango(root) {
  const proj = djangoRoot(root);
  if (!proj) return [];
  const out = [];
  let rootConf = null;
  for (const rel of walk(proj)) {
    if (!rel.endsWith('settings.py') && !/settings\/[^/]+\.py$/.test(rel)) continue;
    const m = /ROOT_URLCONF\s*=\s*[\x27\x22]([\w.]+)[\x27\x22]/.exec(readText(proj, rel) || '');
    if (m) { rootConf = m[1]; break; }
  }
  const seen = new Set();
  const expand = (mod, prefix, depth) => {
    if (depth > 6 || seen.has(('' + mod + '|' + prefix))) return;
    seen.add(('' + mod + '|' + prefix));
    const rel = ('' + (mod.replace(/\./g, '/')) + '.py');
    const text = readText(proj, rel);
    if (text == null) return;
    const routerPrefix = {};
    const trailing = /DefaultRouter\(\s*trailing_slash\s*=\s*False/.test(text) || /SimpleRouter\(\s*trailing_slash\s*=\s*False/.test(text) ? '' : '/';
    const reg = /\.register\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*([\w.]+)/g;
    let m;
    while ((m = reg.exec(text))) {
      const p = ('' + prefix + (m[1]));
      out.push({ method: 'GET', path: ('/' + p + trailing).replace(/\/+/g, '/'), guards: m[2], source: ('' + rel + ':' + (lineOf(text, m.index))) });
      out.push({ method: 'GET', path: ('/' + p + '/<pk>' + trailing).replace(/\/+/g, '/'), guards: m[2], source: ('' + rel + ':' + (lineOf(text, m.index))) });
    }
    const pre = /\b(re_)?path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*([^\n]*)/g;
    while ((m = pre.exec(text))) {
      let p = m[2];
      if (m[1]) p = p.replace(/^\^/, '').replace(/\$$/, '').replace(/\(\?P<(\w+)>[^)]*\)/g, '<$1>');
      const target = m[3];
      const inc = /include\(\s*[\x27\x22]([\w.]+)[\x27\x22]/.exec(target);
      if (inc) { expand(inc[1], prefix + p, depth + 1); continue; }
      if (/include\(/.test(target)) {
        out.push({ method: 'GET', path: ('/' + prefix + p).replace(/\/+/g, '/'), guards: target.replace(/\)*,?\s*$/, '').slice(0, 60), source: ('' + rel + ':' + (lineOf(text, m.index))), note: 'included urls (expand by hand)' });
        continue;
      }
      const view = target.split(/,\s*name\s*=/)[0].replace(/[),\s]+$/, '');
      const method = djangoMethod(proj, path.dirname(rel), view);
      out.push({ method: method || 'GET', path: ('/' + prefix + p).replace(/\/+/g, '/'), guards: view.slice(0, 60), source: ('' + rel + ':' + (lineOf(text, m.index))), ...(method ? {} : { note: 'method not declared; GET assumed, check the view' }) });
    }
    if (/router\.urls/.test(text) && !Object.keys(routerPrefix).length) { /* router urls already added above */ }
  };
  if (rootConf) expand(rootConf, '', 0);
  else for (const rel of walk(proj)) if (path.basename(rel) === 'urls.py') expand(rel.replace(/\.py$/, '').replace(/\//g, '.'), '', 0);
  return out;
}

export function extractRoutes(root) {
  const all = [...extractExpress(root), ...extractDjango(root)];
  const seen = new Set();
  return all.filter((r) => { const k = ('' + r.method + ' ' + r.path); if (seen.has(k)) return false; seen.add(k); return true; });
}

// ----------------------------------------------------------------- main

function readJson(file, what) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(('could not read ' + what + ' file ' + file + ': ' + e.message)); }
}

export async function run(argv) {
  const { opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + HELP + '\n')); return 0; }
  try {
    if (opt['from-code']) {
      const root = path.resolve(String(opt['from-code']));
      const roles = opt.roles ? Object.keys(readJson(opt.roles, 'roles')) : ['anonymous'];
      if (!roles.includes('anonymous')) roles.unshift('anonymous');
      const routes = extractRoutes(root).map((r) => ({ ...r, expect: Object.fromEntries(roles.map((n) => [n, '?'])) }));
      const body = ('' + (JSON.stringify(routes, null, 2)) + '\n');
      if (opt.out) { fs.writeFileSync(String(opt.out), body); process.stdout.write(('wrote ' + routes.length + ' routes to ' + opt.out + '. Fill in real ids for path parameters and replace each \x22?\x22 with \x22allow\x22 or \x22deny\x22.\n')); }
      else process.stdout.write(body);
      if (!routes.length) process.stderr.write('note: no Express or Django routes found; write the routes file by hand.\n');
      return 0;
    }
    if (!opt.base || !opt.routes || !opt.roles) { process.stderr.write(('' + HELP + '\n')); return 1; }
    const base = assertLoopback(String(opt.base));
    const routes = readJson(opt.routes, 'routes');
    const roleSpecs = readJson(opt.roles, 'roles');
    for (const r of routes) sameOrigin(r.path, base);
    for (const n of Object.keys(roleSpecs)) if (roleSpecs[n] && roleSpecs[n].login) sameOrigin(roleSpecs[n].login.path, base);
    if (!roleSpecs.anonymous) roleSpecs.anonymous = {};
    const loginRe = new RegExp(opt['login-re'] || 'login|signin|sign-in|masuk|auth', 'i');
    const roleNames = ['anonymous', ...Object.keys(roleSpecs).filter((n) => n !== 'anonymous')];
    const roleHeaders = {};
    for (const n of roleNames) roleHeaders[n] = await prepareRole(base, n, roleSpecs[n] || {});

    const findings = []; const notes = []; const rows = []; const skipped = [];
    for (const r of routes) {
      const method = String(r.method || 'GET').toUpperCase();
      const label = ('' + method + ' ' + r.path);
      if (/:[A-Za-z_]\w*|<[^>]+>|\{[^}]+\}/.test(r.path)) { skipped.push(('' + label + ' (fill in path parameters)')); continue; }
      if (!SAFE.has(method) && !opt['allow-writes']) { skipped.push(('' + label + ' (needs --allow-writes)')); continue; }
      const row = { label, method, path: r.path, cells: {}, results: {} };
      for (const n of roleNames) {
        const headers = { ...roleHeaders[n], ...(r.headers || {}) };
        let body;
        if (!SAFE.has(method) && r.body !== undefined) { headers['content-type'] = headers['content-type'] || 'application/json'; body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body); }
        let status = 0; let location = ''; let ctype = ''; let text = ''; let got;
        try {
          const res = await fetch(sameOrigin(r.path, base), { method, headers, body, redirect: 'manual' });
          status = res.status; location = res.headers.get('location') || ''; ctype = res.headers.get('content-type') || '';
          text = method === 'HEAD' ? '' : (await res.text()).slice(0, 20000);
          got = classify(status, location, ctype, text, loginRe);
        } catch (e) { got = 'error'; text = e.message; }
        const expect = r.expect ? r.expect[n] : undefined;
        const verdict = judge(expect, got);
        row.results[n] = { status, outcome: got, expect: expect ?? null, location: location || undefined, mismatch: verdict ? verdict.sev : null };
        row.cells[n] = ('' + (status || 'ERR') + ' ' + got + (location && got !== 'allow' ? ('>' + location) : '') + (expect && expect !== '?' ? (' (exp ' + expect + ')') : '') + (verdict ? (' !' + verdict.sev) : ''));
        if (verdict) findings.push({ sev: verdict.sev, file: label, what: ('role \x22' + n + '\x22: ' + verdict.why + ' (status ' + status + (location ? (', to ' + location) : '') + ')'), fix: verdict.sev === 'HIGH' ? 'Check the role on the server for this route, then re-run; confirm by hand with curl first.' : 'Confirm by hand with curl; fix the route or correct the expectation.' });
        await new Promise((ok) => setTimeout(ok, 15));
      }
      rows.push(row);
    }
    if (skipped.length) notes.push(('skipped ' + skipped.length + ': ' + (skipped.slice(0, 8).join('; ')) + (skipped.length > 8 ? '; ...' : '')));
    const unknown = rows.filter((r) => roleNames.some((n) => !r.results[n].expect || r.results[n].expect === '?')).length;
    if (unknown) notes.push(('' + unknown + ' route(s) have roles with no expectation (\x22?\x22): read the table and decide.'));
    notes.push('A 2xx is only \x22allow\x22 by status; open any surprising cell and check the body really holds the data.');
    const result = { title: ('role-matrix (' + rows.length + ' routes x ' + roleNames.length + ' roles)'), findings, notes, matrix: rows.map(({ cells, ...r }) => r) };
    if (!opt.json) process.stdout.write(('' + (table(rows, roleNames)) + '\n\n'));
    return render(result, !!opt.json);
  } catch (e) {
    process.stderr.write(('role-matrix: ' + e.message + '\n'));
    return 1;
  }
}
