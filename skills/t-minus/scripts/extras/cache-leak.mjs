// cache-leak: one user's personal pages must never be served to someone else
// from a cache. Live mode fetches each personal URL as user A, then as an
// anonymous visitor and as user B, looks for A's details in the other answers,
// and reads the caching headers on A's answers. GET only, loopback only.
// --static <dir> lists code leads: caches keyed without the user, static or
// revalidated pages that read the session, service workers caching /api/.

import fs from 'node:fs';
import path from 'node:path';
import { args, assertLoopback, sameOrigin, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'cache-leak',
  idea: '#133',
  kind: 'live',
  summary: 'Fetch personal pages as user A, anonymous and user B (local app) and flag A data served to others or cacheable headers; --static lists cache code leads',
  usage: 'cache-leak --base http://127.0.0.1:PORT --paths /api/me,/account --as-a \x27{\x22cookie\x22:\x22sid=...\x22}\x27 [--as-b \x27{...}\x27] [--marker text] [--json]  |  cache-leak --static <project-dir> [--json]',
};

const HELP = 'cache-leak (live, loopback only, GET only)\n\n  node tminus.mjs cache-leak --base http://127.0.0.1:3000 --paths /api/me,/account,/orders \\\n    --as-a \x27{\x22cookie\x22:\x22sid=...\x22}\x27 --as-b \x27{\x22headers\x22:{\x22Authorization\x22:\x22Bearer ...\x22}}\x27 [--marker a@example.com]\n  node tminus.mjs cache-leak --static <project-dir>\n\n--paths    comma list, or a file with one path per line (personal pages: account, orders, /api/me, invoices)\n--as-a     user A credentials: JSON text or a JSON file. { \x22cookie\x22: \x22...\x22 } or { \x22headers\x22: {...} }\n           or a login block { \x22login\x22: { \x22path\x22: \x22/api/login\x22, \x22body\x22: {...}, \x22form\x22: false,\n           \x22tokenField\x22: \x22token\x22, \x22tokenHeader\x22: \x22Authorization\x22, \x22tokenPrefix\x22: \x22Bearer \x22 } }\n--as-b     user B credentials, same format (optional, recommended)\n--marker   text that only A\x27s pages hold (comma list). Also used automatically: email, username,\n           name and phone values found in A\x27s JSON answers and in A\x27s login body.\nOrder per path: A, anonymous, B, A again. Each answer from anonymous or B that holds an A marker\nis CRITICAL. A\x27s 2xx answers are checked for Cache-Control private/no-store, public, s-maxage,\nlong max-age and Vary (MEDIUM), and A\x27s ETag / Last-Modified are replayed as anonymous and as B\n(a 304 means a shared cache could hand A\x27s copy to them).\nSends GET only; nothing is changed. Logging in sends the one login request you describe.';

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

function readSpec(v, what) {
  if (!v || v === true) return null;
  const s = String(v).trim();
  try { return JSON.parse(s.startsWith('{') ? s : fs.readFileSync(s, 'utf8')); } catch (e) { throw new Error(('could not read ' + what + ': ' + e.message)); }
}

async function prepare(base, name, spec) {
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
    if (res.status >= 400) throw new Error(('login for ' + name + ' failed with ' + res.status + ': ' + (text.slice(0, 120))));
    cookie = cookieJoin(cookie, setCookies(res));
    if (l.tokenField) {
      let tok;
      try { tok = pick(JSON.parse(text), l.tokenField); } catch { /* not json */ }
      if (!tok) throw new Error(('login for ' + name + ' returned no ' + l.tokenField));
      headers[l.tokenHeader || 'Authorization'] = ('' + (l.tokenPrefix ?? 'Bearer ') + tok);
    }
  }
  if (cookie) headers.cookie = cookie;
  return headers;
}

const ID_KEYS = /^(e-?mail|username|user_?name|login|name|full_?name|display_?name|first_?name|last_?name|phone|phone_?number|mobile)$/i;

function collectIds(v, out, depth = 0) {
  if (depth > 6 || v == null) return;
  if (Array.isArray(v)) { for (const x of v.slice(0, 50)) collectIds(x, out, depth + 1); return; }
  if (typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if ((typeof x === 'string' || typeof x === 'number') && ID_KEYS.test(k)) {
        const s = String(x).trim();
        if (s.length >= 4 && !/^(true|false|null|none|admin|user|customer|owner|staff|tenant)$/i.test(s)) out.add(s);
      } else collectIds(x, out, depth + 1);
    }
  }
}

function jsonOf(text) { try { return JSON.parse(text); } catch { return null; } }

async function get(base, p, headers, extra = {}) {
  const res = await fetch(sameOrigin(p, base), { headers: { ...headers, ...extra }, redirect: 'manual' });
  const text = (await res.text()).slice(0, 400000);
  const h = Object.fromEntries([...res.headers].map(([k, v]) => [k.toLowerCase(), v]));
  return { status: res.status, headers: h, text };
}

function cacheProblems(h, credKind) {
  const cc = (h['cache-control'] || '').toLowerCase();
  const vary = (h.vary || '').toLowerCase();
  const out = [];
  if (/no-store/.test(cc)) return out;
  const isPrivate = /\bprivate\b/.test(cc);
  const maxAge = /max-age=(\d+)/.exec(cc);
  if (!cc) out.push('no Cache-Control header (a CDN or proxy set to cache by default, or heuristic caching with Last-Modified, may store it)');
  else if (!isPrivate) out.push(('Cache-Control \x22' + (h['cache-control']) + '\x22 has neither private nor no-store'));
  if (/\bpublic\b/.test(cc)) out.push('Cache-Control says public on a personal answer');
  if (/s-maxage=\d+/.test(cc)) out.push('s-maxage lets shared caches keep it');
  if (maxAge && Number(maxAge[1]) > 0 && !isPrivate) out.push(('max-age=' + (maxAge[1]) + ' without private'));
  if (!isPrivate) {
    const need = credKind === 'cookie' ? 'cookie' : 'authorization';
    if (!vary.includes(need) && vary !== '*') out.push(('no Vary: ' + (need === 'cookie' ? 'Cookie' : 'Authorization') + ' while caching is not ruled out'));
  }
  return out;
}

function hasMarker(text, markers) {
  const low = text.toLowerCase();
  return markers.filter((m) => low.includes(m.toLowerCase()));
}

// A marker in someone else's answer is either a cache serving A's copy, or the
// route simply lets them read A's data. A cache-busting query tells them apart.
async function leakOrAccess(base, p, headers, who, status, n, markers) {
  const u = sameOrigin(p, base);
  u.searchParams.set('_cl', String(Date.now()));
  let again = null;
  try { again = await get(base, u.pathname + u.search, headers); } catch { /* ignore */ }
  if (again && hasMarker(again.text, markers).length) {
    return { sev: 'HIGH', file: ('GET ' + p), what: ('' + who + ' gets user A\x27s data (status ' + status + ') even with a cache-busting query: this is a missing access check, not a cache'), fix: 'Check ownership on the server for this route (see the access control checks); confirm by hand with curl.' };
  }
  return { sev: 'CRITICAL', file: ('GET ' + p), what: ('' + who + '\x27s answer (status ' + status + ') holds ' + n + ' of user A\x27s markers right after A loaded it, and not with a cache-busting query: a cache is serving A\x27s copy'), fix: 'Find which cache served it (app memory, framework page cache, CDN) and key it by user, or stop caching personal answers. Re-run to confirm.' };
}

async function live(opt) {
  const base = assertLoopback(String(opt.base));
  const rawPaths = String(opt.paths);
  const paths = (fs.existsSync(rawPaths) ? fs.readFileSync(rawPaths, 'utf8').split(/\r?\n/) : rawPaths.split(','))
    .map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  const specA = readSpec(opt['as-a'], '--as-a');
  const specB = readSpec(opt['as-b'], '--as-b');
  if (!specA) throw new Error('--as-a is required');
  const hA = await prepare(base, 'A', specA);
  const hB = specB ? await prepare(base, 'B', specB) : null;
  const credKindA = hA.cookie && !Object.keys(hA).some((k) => k.toLowerCase() === 'authorization') ? 'cookie' : 'authorization';

  const markersA = new Set(typeof opt.marker === 'string' ? opt.marker.split(',').map((s) => s.trim()).filter(Boolean) : []);
  const markersB = new Set();
  if (specA.login && specA.login.body) collectIds(specA.login.body, markersA);
  if (specA.login && specA.login.body) for (const [k, v] of Object.entries(specA.login.body)) if (/mail|user|phone|login/i.test(k) && String(v).length >= 4) markersA.add(String(v));
  if (specB && specB.login && specB.login.body) for (const [k, v] of Object.entries(specB.login.body)) if (/mail|user|phone|login/i.test(k)) markersB.add(String(v));

  const findings = []; const notes = []; const rows = [];
  const firstA = {};
  for (const p of paths) {
    if (/:[A-Za-z_]\w*|<[^>]+>|\{[^}]+\}/.test(p)) { notes.push(('skipped ' + p + ': fill in path parameters')); continue; }
    // learn markers on cache-busted URLs, so a URL-keyed cache cannot mix them up
    const bust = (who) => { const u = sameOrigin(p, base); u.searchParams.set('_cl', ('learn-' + who + '-' + (Date.now()))); return u.pathname + u.search; };
    const la = await get(base, bust('a'), hA);
    const ja = jsonOf(la.text);
    if (ja && la.status < 300) collectIds(ja, markersA);
    if (hB) { const lb = await get(base, bust('b'), hB); const jb = jsonOf(lb.text); if (jb && lb.status < 300) collectIds(jb, markersB); }
    firstA[p] = null;
  }
  // a marker B's own answers also hold is not A-only
  const onlyA = [...markersA].filter((m) => ![...markersB].some((b) => b.toLowerCase() === m.toLowerCase()));
  if (!onlyA.length) notes.push('no A-only markers found: pass --marker with text only A\x27s pages show (email, name, order number), or the leak test cannot see anything');
  else notes.push(('A markers used: ' + (onlyA.map((m) => (m.length > 3 ? ('' + (m.slice(0, 3)) + '***') : '***')).join(', '))));

  for (const p of Object.keys(firstA)) {
    const a = await get(base, p, hA);
    const row = { path: p, a: a.status, anonymous: null, b: null, aAgain: null, cacheControl: a.headers['cache-control'] || null, vary: a.headers.vary || null, etag: a.headers.etag || null };
    const anon = await get(base, p, {});
    row.anonymous = anon.status;
    const hitAnon = hasMarker(anon.text, onlyA);
    if (hitAnon.length) findings.push(await leakOrAccess(base, p, {}, 'anonymous', anon.status, hitAnon.length, onlyA));
    let b = null;
    if (hB) {
      b = await get(base, p, hB);
      row.b = b.status;
      const hitB = hasMarker(b.text, onlyA);
      if (hitB.length) findings.push(await leakOrAccess(base, p, hB, 'user B', b.status, hitB.length, onlyA));
      const a2 = await get(base, p, hA);
      row.aAgain = a2.status;
      const onlyB = [...markersB].filter((m) => ![...markersA].some((x) => x.toLowerCase() === m.toLowerCase()) && m.length >= 4);
      const hitBA = hasMarker(a2.text, onlyB);
      if (hitBA.length) findings.push({ sev: 'CRITICAL', file: ('GET ' + p), what: ('user A\x27s second answer holds ' + hitBA.length + ' of user B\x27s markers (B\x27s page served to A)'), fix: 'Key every cache by user (or session). Re-run to confirm.' });
    }
    if (a.status >= 200 && a.status < 300) {
      const probs = cacheProblems(a.headers, credKindA);
      if (probs.length) findings.push({ sev: 'MEDIUM', file: ('GET ' + p), what: ('personal answer may be stored by shared caches: ' + (probs.join('; '))), fix: 'Send Cache-Control: private, no-store (or private, no-cache) on every signed-in answer; add Vary: Cookie / Authorization if any caching stays.' });
      const cond = {};
      if (a.headers.etag) cond['if-none-match'] = a.headers.etag;
      if (a.headers['last-modified']) cond['if-modified-since'] = a.headers['last-modified'];
      if (Object.keys(cond).length) {
        for (const [who, h] of [['anonymous', {}], ...(hB ? [['B', hB]] : [])]) {
          const r = await get(base, p, h, cond);
          if (r.status === 304) findings.push({ sev: 'MEDIUM', file: ('GET ' + p), what: ('' + who + ' sent A\x27s ' + (Object.keys(cond).join(' / ')) + ' and got 304 Not Modified: a cache holding A\x27s copy would hand it to ' + who), fix: 'Check the user before answering 304, or make validators per user; keep personal answers out of shared caches.' });
        }
      }
    } else notes.push(('' + p + ': user A got ' + a.status + ', headers not judged (check the credentials and the path)'));
    rows.push(row);
    await new Promise((ok) => setTimeout(ok, 15));
  }
  notes.push('No marker found is not proof: a shared CDN or proxy in front of the real site is not running here. The header findings are what such a cache would act on.');
  return { title: ('cache-leak (' + rows.length + ' personal paths)'), findings, notes, table: rows };
}

// ------------------------------------------------------------- static leads

const USES_USER_JS = /\breq\.(user|session|cookies|auth)\b|\bgetServerSession\(|\bcookies\(\)|\bheaders\(\)|\bauth\(\)|\bcurrentUser\(|\bgetSession\(|\bsession\.user\b|\buseSession\(/;
const USES_USER_PY = /\brequest\.(user|session|COOKIES)\b|@login_required|LoginRequiredMixin|IsAuthenticated/;

function fnBlocks(text) {
  // rough split into top-level route handlers / functions: start index of each "app.get(" or "def " or "function"
  const out = [];
  const re = /^(?:[ \t]*@[^\n]*\n)*(?:async\s+)?def\s+\w+\s*\([^)]*\)[^\n]*:|^\s*(?:app|router|api|server)\.(?:get|post|put|patch|delete|all|use)\(|^(?:export\s+)?(?:async\s+)?function\s+\w+/gm;
  let m; const starts = [];
  while ((m = re.exec(text))) starts.push(m.index);
  starts.push(text.length);
  for (let i = 0; i < starts.length - 1; i++) out.push({ start: starts[i], body: text.slice(starts[i], starts[i + 1]) });
  return out;
}

export async function scan(root) {
  const findings = []; const notes = [];
  const seen = new Set();
  const add = (sev, rel, text, idx, what, fix) => {
    if (seen.has(('' + rel + '|' + what))) return;
    seen.add(('' + rel + '|' + what));
    findings.push({ sev, file: rel, line: lineOf(text, idx), what, fix });
  };
  const files = textFiles(root, (r) => /\.(m?[jt]sx?|cjs|py|json|conf)$/.test(r) && !/(^|\/)(test|tests|__tests__|spec|e2e|fixtures?)\//.test(r) && !/\.(test|spec)\.[jt]sx?$/.test(r) && !/(^|\/)(package|tsconfig|jsconfig)\.json$/.test(r));
  for (const { rel, text } of files) {
    const isPy = rel.endsWith('.py');
    const isJs = /\.(m?[jt]sx?|cjs)$/.test(rel);

    if (isJs) {
      // 1. module-level variable holding the current user, assigned from a request
      const mod = /^(?:let|var)\s+(current_?user|currentUser|loggedInUser|logged_?in_?user|activeUser|authUser|currentSession|me)\b/gim;
      let m;
      while ((m = mod.exec(text))) {
        const name = m[1];
        const assign = new RegExp(('(^|[^.\\w])' + name + '\\s*=\\s*[^=;\\n]*\\b(req|request|session|ctx)\\b'), 'm').exec(text.slice(m.index + m[0].length));
        if (assign) add('HIGH', rel, text, m.index, ('module-level \x22' + name + '\x22 is set from a request: one shared variable for every visitor, so user B can see user A'), 'Keep the user on the request (req.user, context) and never in a module variable.');
      }
      // 1b. the signed-in user kept in an app memory cache: stale after logout or role change
      const uc = /\b(\w*[cC]ache\w*)\.set\(\s*([^,]+),\s*(?:await\s+)?(\w*(?:load|get|find|fetch)\w*User\w*\(|user\b)/g;
      let k;
      while ((k = uc.exec(text))) add('LOW', rel, text, k.index, ('signed-in user kept in memory cache \x22' + (k[1]) + '\x22 (first at this line): check it is cleared on sign-out, password change and role change, and that the key is per session'), 'Delete the entry on sign-out and whenever the user record changes, or re-read the user per request.');
      // 2. app caches keyed by the URL or a fixed string inside handlers that read the user
      for (const blk of fnBlocks(text)) {
        if (!USES_USER_JS.test(blk.body)) continue;
        const re = /\b(\w*[cC]ache\w*|memo\w*)\.(get|set|has)\(\s*([^,)]+)/g;
        let c;
        while ((c = re.exec(blk.body))) {
          const key = c[3];
          if (/user|uid|session|sid|token|account|owner|tenant|org|me\b/i.test(key)) continue;
          if (/req\.(path|url|originalUrl|baseUrl)|^[\x27\x22\x60]|request\.(url|nextUrl)|pathname/.test(key.trim())) {
            add('MEDIUM', rel, text, blk.start + c.index, ('cache key ' + (excerpt(key, 50)) + ' has no user in it, inside a handler that reads the signed-in user'), 'Put the user id in the cache key, or do not cache this answer.');
          }
        }
        const pub = /(Cache-Control[\x27\x22]?\s*[,:]\s*[\x27\x22\x60][^\x27\x22\x60]*\b(public|s-maxage)\b)/i.exec(blk.body);
        if (pub) add('MEDIUM', rel, text, blk.start + pub.index, 'handler that reads the signed-in user sends Cache-Control public / s-maxage', 'Use Cache-Control: private, no-store on personal answers.');
      }
      // 3. Next.js: static or revalidated page that reads cookies / session
      if (/(^|\/)(app|pages|src\/app|src\/pages)\//.test(rel) && USES_USER_JS.test(text)) {
        const rv = /export\s+const\s+(revalidate\s*=\s*([1-9]\d*)|dynamic\s*=\s*[\x27\x22]force-static[\x27\x22])/.exec(text);
        if (rv) add('HIGH', rel, text, rv.index, ('page or route reads cookies / session but sets ' + (excerpt(rv[1], 40)) + ': the first visitor\x27s page can be cached and shown to others'), 'Remove revalidate / force-static on personal pages (use dynamic = \x22force-dynamic\x22 or no-store fetches).');
        const uc = /unstable_cache\(\s*[\s\S]{0,400}?\[\s*([^\]]*)\]/.exec(text);
        if (uc && !/user|session|id/i.test(uc[1])) add('MEDIUM', rel, text, uc.index, 'unstable_cache key parts have no user id, in a file that reads the session', 'Add the user id to the key parts.');
      }
      // 4. service worker caching API answers
      if (/addEventListener\(\s*[\x27\x22]fetch[\x27\x22]|workbox|registerRoute\(/.test(text) && /caches\.open|cache\.put|CacheFirst|StaleWhileRevalidate|NetworkFirst/.test(text)) {
        const api = /(\/api\/|\bapi\b[^\n]{0,40}(CacheFirst|StaleWhileRevalidate|NetworkFirst))/.exec(text);
        const all = /addEventListener\(\s*[\x27\x22]fetch[\x27\x22][\s\S]{0,600}?cache\.put\(/.exec(text);
        if (api || all) add('MEDIUM', rel, text, (api || all).index, ('service worker stores ' + (api ? '/api/ answers' : 'fetched answers without a URL filter') + ' in the browser cache: personal data can outlive sign-out on a shared device'), 'Skip /api/ and signed-in pages in the service worker cache, and clear caches on sign-out.');
      }
    }

    if (isPy) {
      for (const blk of fnBlocks(text)) {
        const cp = /@cache_page\(|@(functools\.)?(lru_cache|cache)\b/.exec(blk.body);
        if (cp && USES_USER_PY.test(blk.body)) {
          const lru = !/cache_page/.test(cp[0]);
          add(lru ? 'MEDIUM' : 'HIGH', rel, text, blk.start + cp.index, ('' + (lru ? 'memoized function' : 'cache_page view') + ' also reads the signed-in user: ' + (lru ? 'results are shared across users' : 'the first visitor\x27s page is cached for everyone')), lru ? 'Do not memoize per-user data; pass the user id as an argument at least.' : 'Remove cache_page here, or add vary_on_cookie and cache_control(private=True).');
        }
        if (USES_USER_PY.test(blk.body)) {
          const re = /\bcache\.(get|set|get_or_set)\(\s*([^,)]+)/g;
          let c;
          while ((c = re.exec(blk.body))) {
            const key = c[2];
            if (/user|uid|session|account|owner|tenant|org|ip|addr/i.test(key)) continue;
            add('MEDIUM', rel, text, blk.start + c.index, ('cache key ' + (excerpt(key, 50)) + ' has no user in it, in a view that reads request.user'), 'Put the user id in the cache key, or do not cache this.');
          }
          const cc = /cache_control\([^)]*public\s*=\s*True/.exec(blk.body);
          if (cc) add('MEDIUM', rel, text, blk.start + cc.index, 'view reads request.user but is marked cache_control(public=True)', 'Use cache_control(private=True, no_store=True) or never_cache.');
        }
      }
      const urls = /cache_page\([^)]*\)\(\s*([\w.]+)/g;
      let u;
      while ((u = urls.exec(text))) add('LOW', rel, text, u.index, ('cache_page wraps ' + (u[1]) + ' in the URL list: check the view never shows per-user data'), 'Open the view; if it reads request.user, remove cache_page.');
      const glob = /^(current_user|_current_user|CURRENT_USER)\s*=/m.exec(text);
      if (glob && /\b(global\s+(current_user|_current_user|CURRENT_USER))\b/.test(text)) add('HIGH', rel, text, glob.index, 'module-level current user assigned with global: shared by every request in the process', 'Use request.user (or a contextvar) instead.');
    }

    if (/(^|\/)vercel\.json$|(^|\/)netlify\.toml$|_headers$/.test(rel)) {
      const m = /(\/api[^\x22\x27\n]*)[\x22\x27\s\S]{0,200}?Cache-Control[\x22\x27\s:=]+[^\n]*\b(public|s-maxage)/i.exec(text);
      if (m) add('MEDIUM', rel, text, m.index, ('hosting config sets a public / s-maxage Cache-Control on ' + (m[1])), 'Limit shared caching to public, non-personal paths.');
    }
  }
  notes.push('Leads only: open each one and confirm. Then run the live mode with two real accounts.');
  return { title: 'cache-leak --static (code leads)', findings, notes };
}

export async function run(argv) {
  const { opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + HELP + '\n')); return 0; }
  try {
    if (opt.static) {
      const root = path.resolve(String(opt.static === true ? '.' : opt.static));
      return render(await scan(root, opt), !!opt.json);
    }
    if (!opt.base || !opt.paths || !opt['as-a']) { process.stderr.write(('' + HELP + '\n')); return 1; }
    const result = await live(opt);
    if (!opt.json) {
      const t = result.table.map((r) => ('  ' + r.path + '  A:' + r.a + ' anon:' + r.anonymous + ' B:' + (r.b ?? '-') + ' A2:' + (r.aAgain ?? '-') + '  cache-control:' + (r.cacheControl ?? '(none)') + '  vary:' + (r.vary ?? '(none)') + (r.etag ? '  etag' : '')));
      process.stdout.write(('' + (t.join('\n')) + '\n\n'));
    }
    return render(result, !!opt.json);
  } catch (e) {
    process.stderr.write(('cache-leak: ' + e.message + '\n'));
    return 1;
  }
}
