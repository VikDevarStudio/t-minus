// t-minus extra check: auth-chain (idea #105, "auth chain map").
// For every route, lists the protections in the order a request meets them:
// app-level middleware (Express app.use order, router.use, mount prefixes) or
// Django MIDDLEWARE and DRF defaults, then route middleware / decorators /
// permission_classes, then whether the handler reads the user, then whether the
// data query is filtered by that user. Names the weakest link per route.
// Read-only, zero dependencies. A lead list: every link must be proven with requests.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'auth-chain',
  idea: '#105',
  kind: 'static',
  summary: 'Per-route protection chain (middleware order, route guards, user read, owner filter) and its weakest link',
  usage: 'node tminus.mjs auth-chain <project-dir> [--all] [--json]',
};

const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|migrations|fixtures?|mocks?)\/|\.(test|spec)\.\w+$|\.min\.js$/;
const AUTH_NAME = /auth|login|logged|session|jwt|token|protect|passport|clerk|requireUser|currentUser|verify|signedIn/i;
const ROLE_NAME = /admin|role|staff|owner|permission|perm\b|can[A-Z]|authori[sz]e|acl|policy|superuser|manager/i;
const NOT_MW = /^(express\.(json|static|urlencoded|raw|text)|cors|helmet|morgan|compression|cookieParser|bodyParser\.\w+|rateLimit|limiter)\b/i;
const PUBLIC = /login|signin|sign-in|signup|sign-up|register|logout|otp|verify|forgot|reset|webhook|callback|notification|health|status|config|csrf|masuk|keluar|daftar|privacy|terms|kebijakan|syarat|^\/?$/i;
const PERSONAL = /\b(users?|accounts?|profiles?|me|orders?|bookings?|invoices?|payments?|payouts?|address|email|phone|ktp|documents?|dokumen|chats?|messages?|bank\w*|tenant|customers?|staff|export|csv|history|home_address|impersonate)\b/i;
const WRITE_CODE = /\b(INSERT|UPDATE|DELETE)\b|\.(create|update|updateOne|delete|deleteOne|destroy|save|remove|insert|upsert)\s*\(/;
const OWNER_JS = /req\.(user|auth|session)\.(id|_id|sub|userId|user_id)|req\.user\b[^\n;]*\)|session\.userId|userId\s*:\s*req\.user/;
const ID_FROM_INPUT_JS = /req\.(query|body)\.(user_?id|userId|owner_?id|ownerId|tenant_?id|customer_?id)\b/;
const ROLE_FROM_INPUT_JS = /req\.(query|body|headers)\.(role|isAdmin|is_admin|admin)\b/;
const ROLE_CHECK_JS = /req\.user\.(role|roles|isAdmin|is_admin|staff\w*|permissions)|\.role\s*[!=]==|hasRole|can\(/;

// ---------- small parsers ----------
function balanced(text, open) { // text[open] is ( or {
  const o = text[open]; const c = o === '(' ? ')' : '}';
  let d = 0; let q = null;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '\\') i++; else if (ch === q) q = null; continue; }
    if (ch === '\x27' || ch === '\x22' || ch === '\x60') { q = ch; continue; }
    if (ch === o) d++; else if (ch === c && --d === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}
function splitTop(s) {
  const out = []; let d = 0; let q = null; let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === '\\') { cur += s[++i] || ''; } else if (ch === q) q = null; continue; }
    if (ch === '\x27' || ch === '\x22' || ch === '\x60') { q = ch; cur += ch; continue; }
    if ('([{'.includes(ch)) d++; else if (')]}'.includes(ch)) d--;
    if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const strLit = (s) => { const m = /^[\x27\x22\x60]([^\x27\x22\x60]*)[\x27\x22\x60]$/.exec(s || ''); return m ? m[1] : null; };
function pyBody(lines, i) { // lines after a def at index i, by indentation
  const ind = /^\s*/.exec(lines[i])[0].length; const out = [];
  for (let j = i + 1; j < lines.length; j++) { const l = lines[j]; if (l.trim() && /^\s*/.exec(l)[0].length <= ind) break; out.push(l); }
  return out.join('\n');
}

// ---------- Express ----------
function expressRoutes(root, files) {
  const defs = new Map(); // function name -> body
  for (const { text } of files) {
    for (const m of text.matchAll(/(?:function\s+(\w+)\s*\(|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:function\s*)?\([^)]*\)\s*(?:=>)?\s*)/g)) {
      const name = m[1] || m[2]; const b = text.indexOf('{', m.index + m[0].length - 1);
      if (b >= 0 && b - (m.index + m[0].length) < 40) defs.set(name, balanced(text, b));
    }
  }
  const kindOf = (expr) => {
    const e = expr.trim(); if (NOT_MW.test(e)) return null;
    const name = (/^([\w$.]+)/.exec(e) || [])[1] || 'inline';
    const body = /=>|function/.test(e) ? e : (defs.get(name.split('.').pop()) || '');
    const denies401 = /status\(\s*401|sendStatus\(\s*401|Unauthorized|redirect\([^)]*login/i.test(body);
    const denies403 = /status\(\s*403|sendStatus\(\s*403|Forbidden/i.test(body);
    const sets = /req\.(user|auth|session)\s*=|res\.locals\.user\s*=/.test(body);
    if (denies403 || (ROLE_NAME.test(name) && !/inline/.test(name))) return { name, k: 'role' };
    if (denies401 || (AUTH_NAME.test(name) && !sets)) return { name, k: 'auth' };
    if (sets) return { name, k: 'attach' };
    return name === 'inline' ? null : { name, k: 'other' };
  };
  const ctxs = new Map(); // key file#obj -> { events: [], mounts: [] }
  const ctx = (k) => { if (!ctxs.has(k)) ctxs.set(k, { events: [], parents: [] }); return ctxs.get(k); };
  const exportsRouter = new Map(); const imports = new Map();
  const relSet = new Set(files.map((f) => f.rel));
  const resolve = (from, spec) => {
    if (!spec.startsWith('.')) return null;
    const b = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    return [b, b + '.js', b + '.ts', b + '.mjs', b + '.cjs', b + '/index.js', b + '/index.ts'].find((x) => relSet.has(x)) || null;
  };
  for (const { rel, text } of files) {
    for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*\)|import\s+(\w+)\s+from\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]/g)) {
      const t = resolve(rel, m[2] || m[4]); if (t) imports.set(rel + '#' + (m[1] || m[3]), t);
    }
    const ex = /module\.exports\s*=\s*(\w+)|export\s+default\s+(\w+)/.exec(text);
    if (ex) exportsRouter.set(rel, ex[1] || ex[2]);
  }
  const routes = [];
  for (const { rel, text } of files) {
    const objs = new Set(['app', 'router', 'api']);
    for (const m of text.matchAll(/(\w+)\s*=\s*(?:express\s*\(|(?:express\.)?Router\s*\()/g)) objs.add(m[1]);
    const re = /\b(\w+)\.(use|get|post|put|patch|delete|all)\s*\(/g; let m;
    while ((m = re.exec(text))) {
      if (!objs.has(m[1])) continue;
      const a = splitTop(balanced(text, m.index + m[0].length - 1));
      const line = lineOf(text, m.index); const key = rel + '#' + m[1];
      if (m[2] === 'use') {
        let prefix = strLit(a[0]); const rest = prefix == null ? a : a.slice(1); prefix = prefix || '';
        const last = rest[rest.length - 1] || '';
        const reqm = /^require\(\s*[\x27\x22]([^\x27\x22]+)/.exec(last);
        let target = null;
        if (/^\w+$/.test(last) && objs.has(last) && last !== m[1]) target = rel + '#' + last;
        else if (/^\w+$/.test(last) && imports.has(rel + '#' + last)) { const f = imports.get(rel + '#' + last); target = f + '#' + (exportsRouter.get(f) || 'router'); }
        else if (reqm) { const f = resolve(rel, reqm[1]); if (f) target = f + '#' + (exportsRouter.get(f) || 'router'); }
        const mws = (target ? rest.slice(0, -1) : rest).map(kindOf).filter(Boolean);
        if (target) ctx(target).parents.push({ key, idx: ctx(key).events.length, prefix, mws });
        else ctx(key).events.push({ use: true, prefix, mws });
      } else {
        const p = strLit(a[0]); if (p == null) continue;
        const handler = a[a.length - 1] || '';
        const hb = /=>|function/.test(handler) ? handler : (defs.get(handler.split('.').pop()) || '');
        ctx(key).events.push({ use: false, method: m[2].toUpperCase(), path: p, mws: a.slice(1, -1).map(kindOf).filter(Boolean), body: hb, file: rel, line });
      }
    }
  }
  const reach = (key, idx, depth) => {
    const c = ctx(key);
    const own = c.events.slice(0, idx).filter((e) => e.use);
    if (!c.parents.length || depth > 4) return [{ base: '', mws: own.flatMap((e) => e.mws.map((x) => ({ ...x, prefix: e.prefix, lvl: 'app' }))) }];
    const out = [];
    for (const p of c.parents) for (const r of reach(p.key, p.idx, depth + 1)) {
      const base = (r.base + p.prefix).replace(/\/$/, '');
      out.push({ base, mws: [...r.mws, ...p.mws.map((x) => ({ ...x, prefix: base, lvl: 'mount' })), ...own.flatMap((e) => e.mws.map((x) => ({ ...x, prefix: base + e.prefix, lvl: 'router' })))] });
    }
    return out;
  };
  for (const [key, c] of ctxs) {
    c.events.forEach((e, i) => {
      if (e.use) return;
      for (const r of reach(key, i, 0)) {
        const full = ((r.base + e.path).replace(/\/+/g, '/') || '/');
        const before = r.mws.filter((x) => full.startsWith(x.prefix.replace(/\/$/, '')));
        routes.push(judgeJs({ ...e, path: full, chain: [...before, ...e.mws.map((x) => ({ ...x, lvl: 'route' }))] }));
      }
    });
  }
  return routes;
}

function judgeJs(r) {
  const b = r.body; const kinds = new Set(r.chain.map((x) => x.k));
  const inlineAuth = /status\(\s*401/.test(b); const inlineRole = ROLE_CHECK_JS.test(b) || /status\(\s*403/.test(b);
  const user = /req\.(user|auth|session)\b|res\.locals\.user|getServerSession|currentUser/.test(b);
  const write = !['GET', 'HEAD'].includes(r.method) || WRITE_CODE.test(b);
  const personal = PERSONAL.test(r.path);
  const personalBody = /\busers\b|email|address|phone/.test(b);
  const idParam = /:\w+/.test(r.path) && /req\.params\./.test(b);
  const owner = OWNER_JS.test(b);
  const links = r.chain.map((x) => x.name + (x.k === 'auth' ? '[auth]' : x.k === 'role' ? '[role]' : x.k === 'attach' ? '[sets user]' : '')).join(' > ');
  const hasAuth = kinds.has('auth') || kinds.has('role') || inlineAuth;
  const chain = (links || 'no middleware') + ' | handler ' + (user ? 'reads user' : 'no user read') + ' | query ' + (owner ? 'uses user id' : idParam ? 'by request id only' : '-');
  return { ...r, chain, ...weakest({ path: r.path, hasAuth, role: kinds.has('role') || inlineRole, roleFromInput: ROLE_FROM_INPUT_JS.test(b), idFromInput: ID_FROM_INPUT_JS.test(b), user, write, personal, personalBody, idParam, owner, csrfExempt: false, attachOnly: kinds.has('attach') && !hasAuth }) };
}

function weakest(s) {
  const pub = PUBLIC.test(s.path);
  const admin = /(^|\/)(admin|internal|manage|impersonate|superuser)/i.test(s.path);
  if (s.roleFromInput) return { weak: 'role read from request input', sev: 'HIGH' };
  if (!s.hasAuth && !pub && !s.write && !s.personal && s.personalBody) return { weak: 'public route reads user data', sev: 'MEDIUM' };
  if (!s.hasAuth && !pub && (s.write || s.personal)) return { weak: s.attachOnly ? 'sets user but never denies anonymous' : s.user ? 'reads user but nothing in the chain denies anonymous' : 'no auth middleware', sev: 'HIGH' };
  if (admin && s.hasAuth && !s.role) return { weak: 'auth but no role check on an admin route', sev: 'HIGH' };
  if (s.idFromInput && !(admin && s.role)) return { weak: 'user id taken from request input', sev: 'HIGH' };
  if (s.hasAuth && s.idParam && !s.owner && !admin && (s.write || s.personal)) return { weak: 'auth but no owner filter', sev: 'HIGH' };
  if (s.ownerSkip) return { weak: s.ownerSkip, sev: 'HIGH' };
  if (s.csrfExempt && s.write && !pub) return { weak: 'csrf_exempt on a session-auth write', sev: 'MEDIUM' };
  if (!s.hasAuth && (s.write || s.personal)) return { weak: 'public by design? (no auth)', sev: null };
  return { weak: s.hasAuth ? 'none seen' : 'public', sev: null };
}

// ---------- Django ----------
function djangoRoutes(root, files) {
  const byRel = new Map(files.map((f) => [f.rel, f.text]));
  const settings = files.find((f) => /(^|\/)settings(\/[\w]+)?\.py$/.test(f.rel) && /INSTALLED_APPS|ROOT_URLCONF/.test(f.text));
  if (!settings) return { routes: [], global: [] };
  const st = settings.text; const base = settings.rel.split('/').slice(0, -2).join('/');
  const modRel = (mod) => (base ? base + '/' : '') + mod.replace(/\./g, '/') + '.py';
  const list = (key) => { const m = new RegExp(key + '\\x27?\\s*[:=]\\s*[\\[(]([^\\])]*)').exec(st.replace(/\x22/g, '\x27')); return m ? [...m[1].matchAll(/\x27([\w.]+)\x27/g)].map((x) => x[1]) : null; };
  const mw = list('MIDDLEWARE') || [];
  const defPerm = (list('DEFAULT_PERMISSION_CLASSES') || ['AllowAny (DRF default)']).map((x) => x.split('.').pop());
  const global = []; const chainHead = [];
  if (mw.some((x) => /AuthenticationMiddleware$/.test(x))) chainHead.push('AuthenticationMiddleware[sets user]');
  const loginMw = mw.some((x) => /LoginRequiredMiddleware$/.test(x));
  if (loginMw) chainHead.push('LoginRequiredMiddleware[auth]');
  for (const x of mw.filter((y) => !/^(django|corsheaders|whitenoise)\./.test(y))) {
    const cls = x.split('.').pop(); const t = byRel.get(modRel(x.split('.').slice(0, -1).join('.'))) || '';
    if (/request\.user\s*=/.test(t)) {
      const hdrs = [...t.matchAll(/META\.get\(\s*\x27(HTTP_X_[\w]+)/g)].map((x) => x[1]);
      const hdr = hdrs.length ? (hdrs.find((h) => !/FORWARDED|REAL_IP/.test(h)) || hdrs[0]) : null;
      chainHead.push(cls + '[sets user' + (hdr ? ' from ' + hdr : '') + ']');
      global.push({ sev: hdr ? 'HIGH' : 'MEDIUM', file: modRel(x.split('.').slice(0, -1).join('.')), line: 1, what: 'Middleware ' + cls + ' sets request.user' + (hdr ? ' from the request header ' + hdr.replace(/^HTTP_/, '').replace(/_/g, '-') + ', so every route below trusts a header anyone can send unless the network check is airtight' : '') + '.', fix: 'Verify a signed service token (HMAC or mTLS) instead of a header plus IP list, never read the client IP from X-Forwarded-For, and prove an outside request with the header is refused.' });
    }
  }
  const drfDefault = 'DRF default ' + defPerm.join('+');
  const permKind = (names) => {
    const n = names.join(' ');
    if (!n || /^AllowAny/.test(n)) return { auth: false, role: false };
    return { auth: true, role: /Admin|Owner|Staff|Role|Model|Tenant|Is(?!Authenticated)\w+/.test(n) };
  };
  const findClass = (name, prefer) => {
    for (const rel of [prefer, ...byRel.keys()]) { const t = rel && byRel.get(rel); if (!t) continue; const m = new RegExp('^class\\s+' + name + '\\s*\\(([^)]*)\\)\\s*:', 'm').exec(t); if (m) return { rel, text: t, bases: m[1].split(',').map((x) => x.trim().split('.').pop()), body: pyBody(t.split('\n'), lineOf(t, m.index) - 1) }; }
    return null;
  };
  const classInfo = (name, prefer, depth = 0) => {
    const c = findClass(name, prefer); if (!c || depth > 4) return { perms: null, mixins: [], qs: '', getObj: '', writes: !/ReadOnly/.test(name), file: prefer };
    const own = /permission_classes\s*=\s*[\[(]([^\])]*)/.exec(c.body);
    const up = c.bases.map((b) => classInfo(b, c.rel, depth + 1));
    const defBody = (k) => { const ls = c.body.split('\n'); const i = ls.findIndex((l) => new RegExp('def ' + k + '\\(').test(l)); return i < 0 ? null : (pyBody(ls, i) || ' '); };
    const pick = (k, prop) => defBody(k) || (up.find((u) => u[prop]) || {})[prop] || '';
    const hm = /http_method_names\s*=\s*\[([^\]]*)\]/.exec(c.body);
    return { perms: own ? own[1].split(',').map((x) => x.trim().split('.').pop()).filter(Boolean) : (up.find((u) => u.perms) || {}).perms || null, mixins: [...c.bases.filter((b) => /Mixin$/.test(b)), ...up.flatMap((u) => u.mixins)], qs: pick('get_queryset', 'qs'), getObj: pick('get_object', 'getObj'), writes: !c.bases.some((b) => /ReadOnly|ListAPIView|RetrieveAPIView/.test(b)) && !(hm && !/post|put|patch|delete/.test(hm[1])), file: c.rel, line: lineOf(c.text, c.text.indexOf('class ' + name)), csrf: /csrf_exempt/.test(c.body) };
  };
  const routes = []; const seen = new Set();
  const viewOf = (dir, target, rel, text) => {
    const t = target.split(/,\s*name\s*=/)[0].replace(/[),\s]+$/, '');
    let m = /^(\w+)\.(\w+)\.as_view/.exec(t) || /^(\w+)\.as_view/.exec(t);
    if (m) return { cls: m[2] || m[1], file: m[2] ? dir + '/' + m[1] + '.py' : null };
    m = /^(\w+)\.(\w+)$/.exec(t); if (m) return { fn: m[2], file: dir + '/' + m[1] + '.py' };
    m = /^(\w+)$/.exec(t); if (m) { const imp = new RegExp('from\\s+\\.?(\\w*)\\s+import[^\\n]*\\b' + m[1] + '\\b').exec(text); return { fn: m[1], file: imp && imp[1] ? dir + '/' + imp[1] + '.py' : rel }; }
    return null;
  };
  const add = (method, p, v, rel, line) => {
    const full = ('/' + p).replace(/\/+/g, '/'); const k = method + ' ' + full; if (seen.has(k)) return; seen.add(k);
    let chain = [...chainHead]; let s;
    if (v.cls) {
      const ci = classInfo(v.cls, v.file);
      const perms = ci.perms || (/APIView|ViewSet/.test(JSON.stringify(ci)) || ci.perms === null ? defPerm : []);
      const pk = permKind(ci.perms || defPerm);
      const mix = ci.mixins.filter((x) => /Login|Permission|UserPasses/.test(x));
      chain.push(ci.perms ? 'permission_classes ' + perms.join('+') : drfDefault, ...mix);
      const ownerQs = /request\.user/.test(ci.qs) || /self\.request\.user|owner_field/.test(ci.qs);
      const go = ci.getObj.replace(/#[^\n]*/g, '');
      const skipOwner = go && /objects\.get\(|objects\.filter\(/.test(go) && !/self\.(get_queryset|filter_queryset)\(/.test(go) ? 'get_object skips the get_queryset owner filter' : '';
      chain.push('get_queryset ' + (ownerQs ? 'filters by user' : ci.qs ? 'no user filter' : 'not overridden'));
      if (skipOwner) chain.push('get_object direct lookup');
      s = weakest({ path: full, hasAuth: pk.auth || mix.length > 0 || loginMw, role: pk.role, user: ownerQs, write: ci.writes, personal: PERSONAL.test(full + ' ' + v.cls), idParam: /<|\{|:pk/.test(full) || ci.writes, owner: ownerQs, ownerSkip: skipOwner, csrfExempt: !!ci.csrf });
      return routes.push({ method, path: full, file: ci.file || rel, line: ci.line || line, chain: chain.join(' > '), ...s });
    }
    const t = byRel.get(v.file) || ''; const ls = t.split('\n');
    const di = ls.findIndex((l) => new RegExp('^\\s*(async\\s+)?def\\s+' + v.fn + '\\s*\\(').test(l));
    if (di < 0) return routes.push({ method, path: full, file: rel, line, chain: chain.concat('view not found').join(' > '), weak: 'unknown (view not found)', sev: null });
    let j = di - 1; const decos = []; while (j >= 0 && /^\s*@/.test(ls[j])) decos.unshift(ls[j--].trim());
    const body = pyBody(ls, di); const d = decos.join(' ');
    const drf = /@api_view/.test(d); const pc = /@permission_classes\(\s*[\[(]([^\])]*)/.exec(d);
    const perms = drf ? (pc ? pc[1].split(',').map((x) => x.trim().split('.').pop()) : defPerm) : [];
    const authDeco = decos.filter((x) => /login_required|permission_required|user_passes_test|staff_member_required|superuser|@\w*(login|auth)\w*/i.test(x) && !/csrf/.test(x));
    chain.push(...decos.map((x) => x.replace(/\(\s*[\[(]([^\])]*)[\])]\s*\)/, '($1)').replace(/\(\s*[\x27\x22].*$/, '')).filter((x) => !/@(require_\w+|api_view|parser_classes)/.test(x)));
    if (drf && !pc) chain.push(drfDefault);
    const pk = permKind(perms);
    const inlineAuth = /request\.user\.is_authenticated/.test(body) && /status=40[13]|PermissionDenied|redirect|raise Http404/.test(body);
    const roleIn = /request\.user\.(role|is_staff|is_superuser)|has_perm/.test(body);
    const owner = /(\w+(__\w+)*|user|owner|tenant|author)\s*=\s*request\.user|request\.user\.\w+\.(all|filter)|request\.user\b(?!\.(is_authenticated|phone|email|role))/.test(body) && /filter|get_object_or_404|\.get\(|objects/.test(body) && /=\s*request\.user/.test(body);
    const user = /request\.user/.test(body);
    const params = [...full.matchAll(/<(?:\w+:)?(\w+)>/g)].map((x) => x[1]);
    const idParam = params.some((pn) => new RegExp('\\b' + pn + '\\b').test(body));
    chain.push('handler ' + (user ? 'reads user' : 'no user read'), 'query ' + (owner ? 'filters by user' : idParam ? 'by url id only' : '-'));
    s = weakest({ path: full, hasAuth: pk.auth || authDeco.length > 0 || inlineAuth || loginMw, role: pk.role || roleIn || /permission_required|staff_member|superuser/.test(d), user, write: WRITE_CODE.test(body) || /require_POST|PATCH|PUT|DELETE|POST/.test(d), personal: PERSONAL.test(full + ' ' + v.fn) || /tenant|phone|email|ktp|bank|\b(Booking|Order|Invoice|Payment|Profile|User)\b/.test(body), idParam, owner, csrfExempt: /csrf_exempt/.test(d) && !/Token|JWT/.test(defPerm.join()) });
    routes.push({ method: (/@api_view\(\s*\[\s*\x27(\w+)/.exec(d) || [])[1] || (/require_POST/.test(d) ? 'POST' : 'GET'), path: full, file: v.file, line: di + 1, chain: chain.join(' > '), ...s });
  };
  const expand = (mod, prefix, depth) => {
    const rel = modRel(mod); const text = byRel.get(rel); if (text == null || depth > 6) return;
    const dir = path.posix.dirname(rel); const lines = text.split('\n');
    const trailing = /trailing_slash\s*=\s*False/.test(text) ? '' : '/';
    for (const m of text.matchAll(/\.register\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*(?:(\w+)\.)?(\w+)/g)) {
      add('ANY', prefix + m[1] + trailing, { cls: m[3], file: m[2] ? dir + '/' + m[2] + '.py' : rel }, rel, lineOf(text, m.index));
    }
    for (const m of text.matchAll(/\b(re_)?path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*((?:[^()\n]|\([^()\n]*\))*)/g)) {
      let p = m[2]; if (m[1]) p = p.replace(/^\^/, '').replace(/\$$/, '').replace(/\(\?P<(\w+)>[^)]*\)/g, '<$1>');
      const inc = /include\(\s*[\x27\x22]([\w.]+)[\x27\x22]/.exec(m[3]);
      if (inc) { expand(inc[1], prefix + p, depth + 1); continue; }
      if (/admin\.site\.urls/.test(m[3])) continue;
      const v = viewOf(dir, m[3], rel, text); if (v) add('GET', prefix + p, v, rel, lineOf(text, m.index));
    }
    void lines;
  };
  const rc = /ROOT_URLCONF\s*=\s*[\x27\x22]([\w.]+)/.exec(st);
  if (rc) expand(rc[1], '', 0);
  // substring role test: role in ('owner') is a string, not a tuple
  for (const f of files) for (const m of f.text.matchAll(/\.role\s+in\s+\(\s*[\x27\x22][^\x27\x22,]+[\x27\x22]\s*\)/g)) {
    global.push({ sev: 'MEDIUM', file: f.rel, line: lineOf(f.text, m.index), what: 'Role check uses "in (\x27x\x27)", which is a substring test on a string, not a tuple: a role like "o" or "own" passes.', fix: 'Use a tuple with a trailing comma (\x27owner\x27,) or ==, and prove a user with a look-alike role is refused.' });
  }
  return { routes, global };
}

export async function scan(root, opt = {}) {
  const files = textFiles(root, (r) => /\.(m?js|cjs|ts|py)$/.test(r) && !SKIP.test(r));
  const js = files.filter((f) => /\.(m?js|cjs|ts)$/.test(f.rel) && /express|Router\(/.test(f.text) && !/(^|\/)(public|static|dist)\//.test(f.rel));
  const routes = expressRoutes(root, js);
  const dj = djangoRoutes(root, files.filter((f) => f.rel.endsWith('.py')));
  routes.push(...dj.routes);
  const findings = [...dj.global];
  for (const r of routes) if (r.sev) findings.push({ sev: r.sev, file: r.file, line: r.line, what: r.method + ' ' + r.path + ': ' + r.weak + '. Chain: ' + r.chain, fix: fixFor(r.weak) });
  const notes = ['Routes mapped: ' + routes.length + ' (Express ' + (routes.length - dj.routes.length) + ', Django ' + dj.routes.length + '). Table: route -> chain -> weakest link.'];
  const shown = opt.all ? routes : routes.slice(0, 40);
  for (const r of shown) notes.push(r.method + ' ' + r.path + ' -> ' + r.chain + ' -> ' + r.weak);
  if (routes.length > shown.length) notes.push((routes.length - shown.length) + ' more routes (use --all).');
  if (!routes.length) notes.push('No Express or Django routes found. Next.js, Fastify, Flask and others: map the chain by hand.');
  notes.push('Lead list. Prove each link with three requests per route on a local copy: anonymous, a second ordinary user, and a user with the wrong role.');
  return { title: 'auth-chain', findings, notes, routes: routes.map(({ body, ...r }) => r) };
}

function fixFor(w) {
  if (/owner filter|get_object/.test(w)) return 'Filter the lookup by the signed-in user or tenant (WHERE id = ? AND user_id = ?, or get_object via get_queryset), return 404 for other people\x27s ids, and prove it with a second account.';
  if (/role/.test(w)) return 'Check the role on the server from the signed-in user record, never from query, body or headers; add a role middleware or permission class and prove a normal user gets 403.';
  if (/user id taken/.test(w)) return 'Use the signed-in user\x27s id only; ignore user ids sent by the client unless an admin role is checked first.';
  if (/csrf/.test(w)) return 'Remove csrf_exempt from session-auth writes (or switch that endpoint to token auth) and prove a cross-site form post is refused.';
  return 'Add the auth middleware or decorator before this handler (or deny anonymous inside it) and prove an anonymous request gets 401/403.';
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n  --all  print every route in the table (default 40)\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
