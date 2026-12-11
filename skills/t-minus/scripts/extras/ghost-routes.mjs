// ghost-routes: lists the server routes, the routes the shipped client calls, and the gaps between them.
// Leftover routes (no client code calls them) are often old debug, seed or admin endpoints that still work.
// Client calls to routes that don't exist are 404s waiting to happen. Static and read-only.

import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'ghost-routes',
  idea: '#129',
  kind: 'static',
  summary: 'server routes no client calls (leftovers) and client calls to routes that do not exist',
  usage: 'node tminus.mjs ghost-routes <project-dir> [--all] [--json]',
};

const CODE_EXT = /\.(m?js|cjs|jsx|tsx?|vue|svelte|astro|html?|ejs|hbs|njk|liquid|jinja|j2|py|php|rb)$/i;
const TEST_PATH = /(^|\/)(tests?|__tests__|spec|e2e|cypress|playwright|__mocks__|fixtures?)\//i;
const TEST_FILE = /\.(test|spec)\.[a-z]+$/i;
const VERBS = ['get', 'post', 'put', 'patch', 'delete', 'all', 'head', 'options'];
const RISKY = /(^|[\/_.-])(debug|test|tests|testing|seed|seeds|dev|internal|old|legacy|tmp|temp|backup|dump|export|admin|impersonate|elevate|reset-?db|fixtures?|mock|sandbox|playground|staging|graphiql|swagger)([\/_.-]|$)/i;
const EXTERNAL = /(webhook|callback|notification|notify|ipn|hook|oauth|\.well-known|health|healthz|ready|status|metrics|robots\.txt|sitemap|favicon)/i;

// ---------- path helpers ----------
export function normPath(p) {
  let s = String(p).trim();
  s = s.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, '');
  s = s.replace(/[?#].*$/, '');
  s = s.replace(/\$\{[^}]*\}/g, ':p').replace(/\{\{[^}]*\}\}/g, ':p').replace(/\{%[^%]*%\}/g, ':p').replace(/\{[^}]*\}/g, ':p');
  if (!s.startsWith('/')) s = ('/' + s);
  const segs = s.split('/').filter(Boolean).map((g) => {
    if (/^:[\w-]+\??$/.test(g) || /^<[^>]+>$/.test(g) || /^\[[^\]]+\]$/.test(g) || g === ':p') return ':p';
    if (/^\[\.\.\.[^\]]+\]$/.test(g) || /^\[\[\.\.\.[^\]]+\]\]$/.test(g) || g === '*' || g === '(.*)' || g === ':rest') return ':rest';
    if (/^\(.*\)$/.test(g)) return null; // Next.js route group
    return g.replace(/:p/g, ':p');
  }).filter((g) => g !== null);
  return ('/' + (segs.join('/')));
}

function segs(p) { return p.split('/').filter(Boolean); }

function matchScore(ref, route) {
  const a = segs(ref); const b = segs(route);
  let score = 0;
  for (let i = 0; i < b.length; i++) {
    if (b[i] === ':rest') return score; // catch-all
    if (i >= a.length) return -1;
    if (a[i] === b[i]) { score += 2; continue; }
    if (b[i] === ':p') { score += a[i] === ':p' ? 1 : 0.5; continue; }
    if (b[i].includes(':p')) { // e.g. ":p.json"
      const re = new RegExp(('^' + (b[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:p/g, '[^/]+')) + '$'));
      if (re.test(a[i]) || a[i] === ':p') { score += 1; continue; }
      return -1;
    }
    if (a[i] === ':p' || a[i].includes(':p')) { score += 0.25; continue; }
    return -1;
  }
  return a.length === b.length ? score : -1;
}

function methodsOverlap(a, b) {
  if (a.includes('ANY') || b.includes('ANY')) return true;
  return a.some((m) => b.includes(m));
}

// ---------- file helpers ----------
function stripJsComments(text) {
  // blank out // and /* */ comments but keep offsets (crude: skips strings containing //)
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\x27\x22\x60\\])\/\/[^\n]*/g, (m, pre) => pre + ' '.repeat(m.length - pre.length));
}
function stripPyComments(text) { return text.replace(/(^|\n)([ \t]*)#[^\n]*/g, (m) => m.replace(/[^\n]/g, ' ')); }
function stripHtmlComments(text) { return text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' ')); }

function balancedArgs(text, openIdx) { // text[openIdx] === '('
  let depth = 0;
  for (let i = openIdx; i < text.length && i < openIdx + 4000; i++) {
    const c = text[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return text.slice(openIdx + 1, i); }
  }
  return text.slice(openIdx + 1, openIdx + 400);
}

// ---------- server route extraction ----------
const isServerJs = (t) => /require\(\s*[\x27\x22](express|koa-router|@koa\/router|fastify|hono|restify|polka)[\x27\x22]\s*\)|from\s+[\x27\x22](express|koa-router|@koa\/router|fastify|hono|restify|polka)[\x27\x22]|express\.Router\(|Router\(\)/.test(t);

function resolveJsImport(fromRel, spec, fileSet) {
  if (!spec.startsWith('.')) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
  for (const c of [base, ('' + base + '.js'), ('' + base + '.ts'), ('' + base + '.mjs'), ('' + base + '.cjs'), ('' + base + '/index.js'), ('' + base + '/index.ts')]) if (fileSet.has(c)) return c;
  return null;
}

function expressRoutes(files, fileSet) {
  const routes = []; const defs = new Map(); // rel -> Set of literal offsets that are route definitions
  const prefixFor = new Map(); // rel -> prefix
  for (const { rel, text } of files) {
    if (!/\.(m?js|cjs|ts)$/.test(rel) || !isServerJs(text)) continue;
    const t = stripJsComments(text);
    const vars = new Map();
    for (const m of t.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*\)/g)) vars.set(m[1], m[2]);
    for (const m of t.matchAll(/import\s+(\w+)\s+from\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]/g)) vars.set(m[1], m[2]);
    for (const m of t.matchAll(/\b\w+\.use\(\s*([\x27\x22\x60])(\/[^\x27\x22\x60]*)\1\s*,([^;]*?)\)\s*;?/g)) {
      const prefix = m[2];
      const rest = m[3];
      const req = rest.match(/require\(\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*\)/);
      const spec = req ? req[1] : vars.get((rest.match(/(\w+)\s*\)?\s*$/) || [])[1]);
      const target = spec && resolveJsImport(rel, spec, fileSet);
      if (target) prefixFor.set(target, (prefixFor.get(target) || '') + prefix);
    }
  }
  for (const { rel, text } of files) {
    if (!/\.(m?js|cjs|ts)$/.test(rel) || !isServerJs(text)) continue;
    const t = stripJsComments(text);
    const prefix = prefixFor.get(rel) || '';
    const set = new Set();
    for (const m of t.matchAll(/\.use\(\s*([\x27\x22\x60])\//g)) set.add(m.index + m[0].indexOf(m[1]));
    const re = new RegExp(('\\b(\\w+)\\.(' + (VERBS.join('|')) + ')\\(\\s*([\x27\x22\x60])(\\/[^\x27\x22\x60]*)\\3'), 'g');
    for (const m of t.matchAll(re)) {
      const verb = m[2].toUpperCase();
      set.add(m.index + m[0].indexOf(m[3]));
      routes.push({ method: verb === 'ALL' ? 'ANY' : verb, raw: prefix + m[4], path: normPath(prefix + m[4]), file: rel, line: lineOf(text, m.index), fw: 'express' });
    }
    for (const m of t.matchAll(/\.route\(\s*([\x27\x22\x60])(\/[^\x27\x22\x60]*)\1\s*\)/g)) {
      set.add(m.index + m[0].indexOf(m[1]));
      const tail = t.slice(m.index + m[0].length, m.index + m[0].length + 1500).split(/\.route\(|\n\s*\n/)[0];
      const verbs = [...tail.matchAll(new RegExp(('^\\s*\\.(' + (VERBS.join('|')) + ')\\s*\\(|\\)\\s*\\.(' + (VERBS.join('|')) + ')\\s*\\('), 'gm'))].map((x) => (x[1] || x[2]).toUpperCase());
      for (const v of new Set(verbs.length ? verbs : ['ANY'])) routes.push({ method: v === 'ALL' ? 'ANY' : v, raw: prefix + m[2], path: normPath(prefix + m[2]), file: rel, line: lineOf(text, m.index), fw: 'express' });
    }
    defs.set(rel, set);
  }
  return { routes, defs };
}

function pyRoutes(files, fileSet) {
  const routes = []; const defs = new Map(); const names = new Map();
  const py = files.filter((f) => f.rel.endsWith('.py'));
  const byRel = new Map(py.map((f) => [f.rel, f]));
  // class map for DRF viewsets
  const classes = new Map();
  for (const { rel, text } of py) {
    const t = stripPyComments(text);
    const re = /^class\s+(\w+)\s*\(([^)]*)\)\s*:/gm;
    const hits = [...t.matchAll(re)];
    hits.forEach((m, i) => {
      const end = i + 1 < hits.length ? hits[i + 1].index : t.length;
      let body = t.slice(m.index, end);
      const stop = body.slice(1).search(/\n(?:def|class|@)\s*\w/);
      if (stop > 0) body = body.slice(0, stop + 1);
      classes.set(m[1], { rel, bases: m[2], body });
    });
  }
  function viewsetMethods(cls, depth = 0) {
    const c = classes.get(cls);
    const out = { list: new Set(), detail: new Set(), actions: [] };
    if (!c || depth > 4) return { list: new Set(['ANY']), detail: new Set(['ANY']), actions: [], unknown: !c };
    const b = c.bases;
    if (/\bModelViewSet\b/.test(b) && !/ReadOnly/.test(b)) { ['GET', 'POST'].forEach((x) => out.list.add(x)); ['GET', 'PUT', 'PATCH', 'DELETE'].forEach((x) => out.detail.add(x)); }
    if (/ReadOnlyModelViewSet/.test(b)) { out.list.add('GET'); out.detail.add('GET'); }
    if (/ListModelMixin/.test(b)) out.list.add('GET');
    if (/CreateModelMixin/.test(b)) out.list.add('POST');
    if (/RetrieveModelMixin/.test(b)) out.detail.add('GET');
    if (/UpdateModelMixin/.test(b)) { out.detail.add('PUT'); out.detail.add('PATCH'); }
    if (/DestroyModelMixin/.test(b)) out.detail.add('DELETE');
    for (const base of b.split(',').map((x) => x.trim().split('.').pop())) {
      if (classes.has(base) && base !== cls) {
        const inh = viewsetMethods(base, depth + 1);
        inh.list.forEach((x) => out.list.add(x)); inh.detail.forEach((x) => out.detail.add(x)); out.actions.push(...inh.actions);
      }
    }
    for (const m of c.body.matchAll(/@action\(([^)]*)\)\s*\n\s*def\s+(\w+)/g)) {
      const a = m[1];
      const detail = /detail\s*=\s*True/.test(a);
      const urlPath = (a.match(/url_path\s*=\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]/) || [])[1] || m[2];
      const meths = (a.match(/methods\s*=\s*\[([^\]]*)\]/) || [])[1];
      const ms = meths ? [...meths.matchAll(/[\x27\x22](\w+)[\x27\x22]/g)].map((x) => x[1].toUpperCase()) : ['GET'];
      out.actions.push({ detail, urlPath, methods: ms });
    }
    const hm = c.body.match(/http_method_names\s*=\s*\[([^\]]*)\]/);
    if (hm) {
      const allowed = new Set([...hm[1].matchAll(/[\x27\x22](\w+)[\x27\x22]/g)].map((x) => x[1].toUpperCase()));
      for (const s of [out.list, out.detail]) for (const x of [...s]) if (!allowed.has(x)) s.delete(x);
      out.actions = out.actions.map((a) => ({ ...a, methods: a.methods.filter((x) => allowed.has(x)) })).filter((a) => a.methods.length);
    }
    return out;
  }
  function viewMethods(viewExpr, modRel) {
    // find "def fn(" in the module (or sibling files) and read its decorators
    const fn = viewExpr.split('.').pop();
    if (/as_view/.test(viewExpr)) return ['ANY'];
    const dir = path.posix.dirname(modRel);
    const cands = py.filter((f) => path.posix.dirname(f.rel) === dir || f.rel.startsWith(('' + dir + '/')));
    for (const { text } of cands) {
      const m = text.match(new RegExp(('((?:^@[^\\n]*\\n)+)def\\s+' + fn + '\\s*\\('), 'm'));
      if (!m) continue;
      const deco = m[1];
      const ms = new Set();
      if (/@require_POST/.test(deco)) ms.add('POST');
      if (/@require_GET|@require_safe/.test(deco)) ms.add('GET');
      for (const d of deco.matchAll(/@(?:require_http_methods|api_view)\(\s*\[([^\]]*)\]/g)) for (const x of d[1].matchAll(/[\x27\x22](\w+)[\x27\x22]/g)) ms.add(x[1].toUpperCase());
      return ms.size ? [...ms] : ['ANY'];
    }
    return ['ANY'];
  }
  function modToRel(mod) {
    const p = mod.replace(/\./g, '/');
    for (const c of [('' + p + '.py'), ('' + p + '/__init__.py')]) for (const r of fileSet) if (r === c || r.endsWith(('/' + c))) return r;
    return null;
  }
  // Django
  const urlFiles = py.filter((f) => /\burlpatterns\b/.test(f.text));
  const included = new Set();
  for (const { text } of urlFiles) for (const m of text.matchAll(/include\(\s*[\x27\x22]([\w.]+)[\x27\x22]/g)) { const r = modToRel(m[1]); if (r) included.add(r); }
  const djangoRoutes = [];
  function walkUrls(rel, prefix, seen) {
    if (seen.has(rel)) return; seen.add(rel);
    const f = byRel.get(rel); if (!f) return;
    const t = stripPyComments(f.text);
    const set = defs.get(rel) || new Set();
    for (const m of t.matchAll(/\b(re_path|path|url)\(\s*r?([\x27\x22])([^\x27\x22]*)\2\s*,\s*([^\n]*)/g)) {
      set.add(m.index + m[0].indexOf(m[2]));
      let route = m[3];
      if (m[1] !== 'path') route = route.replace(/^\^/, '').replace(/\$$/, '').replace(/\(\?P<\w+>\.\*\)/g, ':rest').replace(/\(\?P<\w+>[^)]*\)/g, ':p').replace(/\\/g, '');
      const rest = m[4];
      const inc = rest.match(/include\(\s*[\x27\x22]([\w.]+)[\x27\x22]/);
      if (inc) { const r = modToRel(inc[1]); if (r) walkUrls(r, prefix + route, seen); continue; }
      if (/admin\.site\.urls/.test(rest)) { djangoRoutes.push({ method: 'ANY', raw: ('/' + prefix + route), path: normPath(('/' + prefix + route + ':rest')), file: rel, line: lineOf(f.text, m.index), fw: 'django', note: 'Django admin' }); continue; }
      const view = (rest.match(/^([\w.]+(?:\.as_view\([^)]*\))?)/) || [])[1] || '';
      const name = (rest.match(/name\s*=\s*[\x27\x22]([\w:-]+)[\x27\x22]/) || [])[1];
      const r = { method: view ? viewMethods(view, rel).join(',') : 'ANY', raw: ('/' + prefix + route), path: normPath(('/' + prefix + route)), file: rel, line: lineOf(f.text, m.index), fw: 'django', name };
      djangoRoutes.push(r);
      if (name) names.set(name, r.path);
    }
    // DRF routers
    for (const m of t.matchAll(/(\w+)\.register\(\s*r?([\x27\x22])([^\x27\x22]*)\2\s*,\s*([\w.]+)/g)) {
      set.add(m.index + m[0].indexOf(m[2]));
      const base = ('/' + prefix + (m[3]));
      const vm = viewsetMethods(m[4].split('.').pop());
      const line = lineOf(f.text, m.index);
      if (vm.list.size) djangoRoutes.push({ method: [...vm.list].join(','), raw: base, path: normPath(base), file: rel, line, fw: 'drf' });
      if (vm.detail.size) djangoRoutes.push({ method: [...vm.detail].join(','), raw: ('' + base + '/<pk>'), path: normPath(('' + base + '/:p')), file: rel, line, fw: 'drf' });
      for (const a of vm.actions) djangoRoutes.push({ method: a.methods.join(','), raw: ('' + base + (a.detail ? '/<pk>' : '') + '/' + a.urlPath), path: normPath(('' + base + (a.detail ? '/:p' : '') + '/' + a.urlPath)), file: rel, line, fw: 'drf' });
    }
    defs.set(rel, set);
  }
  for (const f of urlFiles) if (!included.has(f.rel)) walkUrls(f.rel, '', new Set());
  routes.push(...djangoRoutes.map((r) => ({ ...r, method: r.method || 'ANY' })));
  // Flask / FastAPI
  for (const { rel, text } of py) {
    if (!/\b(flask|fastapi|Blueprint|APIRouter)\b/i.test(text)) continue;
    const t = stripPyComments(text);
    const prefixes = new Map();
    for (const m of t.matchAll(/(\w+)\s*=\s*(?:Blueprint|APIRouter)\(([^)]*)\)/g)) {
      const p = (m[2].match(/(?:url_)?prefix\s*=\s*[\x27\x22]([^\x27\x22]*)[\x27\x22]/) || [])[1];
      if (p) prefixes.set(m[1], p);
    }
    const set = defs.get(rel) || new Set();
    for (const m of t.matchAll(/@(\w+)\.(route|get|post|put|patch|delete|api_route)\(\s*[\x27\x22]([^\x27\x22]*)[\x27\x22]([^)]*)\)/g)) {
      set.add(m.index + m[0].indexOf(m[3]) - 1);
      let ms = [];
      if (m[2] === 'route' || m[2] === 'api_route') {
        const mm = m[4].match(/methods\s*=\s*\[([^\]]*)\]/);
        ms = mm ? [...mm[1].matchAll(/[\x27\x22](\w+)[\x27\x22]/g)].map((x) => x[1].toUpperCase()) : ['GET'];
      } else ms = [m[2].toUpperCase()];
      const raw = (prefixes.get(m[1]) || '') + m[3];
      routes.push({ method: ms.join(','), raw, path: normPath(raw.replace(/<(?:\w+:)?(\w+)>/g, ':$1')), file: rel, line: lineOf(text, m.index), fw: 'flask/fastapi' });
    }
    defs.set(rel, set);
  }
  return { routes, defs, names };
}

function nextRoutes(files) {
  const routes = [];
  for (const { rel, text } of files) {
    let m = rel.match(/(?:^|\/)(?:src\/)?app\/(api\/.*?)\/?route\.(m?[jt]sx?)$/);
    if (m) {
      const ms = [...text.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((x) => x[1]);
      const p = normPath(('/' + (m[1])));
      for (const verb of new Set(ms.length ? ms : ['ANY'])) routes.push({ method: verb, raw: ('/' + (m[1])), path: p, file: rel, line: 1, fw: 'next' });
      continue;
    }
    m = rel.match(/(?:^|\/)(?:src\/)?pages\/(api\/.*)\.(m?[jt]sx?)$/);
    if (m) routes.push({ method: 'ANY', raw: ('/' + (m[1])), path: normPath(('/' + (m[1].replace(/\/index$/, '')))), file: rel, line: 1, fw: 'next' });
  }
  return routes;
}

// ---------- client reference extraction ----------
function clientRefs(files, defs, names) {
  const refs = [];
  const LIT = /(\bf)?([\x27\x22\x60])((?:\/|\$\{[^}]*\}\/)(?:[^\x27\x22\x60\\\n]|\\.)*)\2/g;
  for (const { rel, text } of files) {
    if (!CODE_EXT.test(rel) || TEST_PATH.test(rel) || TEST_FILE.test(rel)) continue;
    if (/(^|\/)(migrations|alembic)\//.test(rel)) continue;
    const isPy = rel.endsWith('.py');
    const isHtml = /\.(html?|ejs|hbs|njk|liquid|jinja|j2|vue|svelte|astro)$/i.test(rel);
    let t = isPy ? stripPyComments(text) : stripJsComments(text);
    if (isHtml) t = stripHtmlComments(t);
    const defSet = defs.get(rel) || new Set();
    if (isPy && /\burlpatterns\b/.test(text)) continue;
    const consumed = new Set();
    for (const m of t.matchAll(LIT)) {
      const qIdx = m.index + (m[1] ? 1 : 0);
      if (defSet.has(qIdx) || consumed.has(qIdx)) continue;
      let val = m[3].replace(/^\$\{[^}]*\}(?=\/)/, '');
      if (!/^\/([\w$:{<\[.-]|$)/.test(val)) continue;
      if (/^\/\//.test(val)) continue;
      if (/\b(url_)?prefix\s*=\s*$|\bprefix\s*:\s*$|\.use\(\s*$|\bbase(Url|URL|Path)?\s*[:=]\s*$/.test(t.slice(Math.max(0, m.index - 30), m.index))) continue;
      // joins: '/a/' + id + '/b'
      let end = m.index + m[0].length;
      for (;;) {
        const tail = t.slice(end, end + 200);
        const j = tail.match(/^\s*\+\s*[\w$.()[\]\x27\x22]+?\s*\+\s*([\x27\x22\x60])(\/(?:[^\x27\x22\x60\\\n]|\\.)*)\1/);
        if (j && !/[\x27\x22\x60]/.test(j[0].slice(0, j[0].indexOf(j[1])).replace(/\[[\x27\x22][^\x27\x22]*[\x27\x22]\]/g, ''))) {
          consumed.add(end + j[0].indexOf(j[1], j[0].indexOf('+', 1)));
          val = ('' + (val.replace(/\/$/, '')) + '/:p' + (j[2])); end += j[0].length; continue;
        }
        if (/\/$/.test(val) && /^\s*\+\s*[\w$]/.test(tail)) val += ':p';
        break;
      }
      // method
      const before = t.slice(Math.max(0, m.index - 80), m.index);
      let method = 'ANY'; let how = 'string';
      const verbCall = before.match(/\b(?:axios|\$|http|this\.http|api|client|request|ky|superagent|\w+)\.(get|post|put|patch|delete)\s*\(\s*$/i);
      const xhr = before.match(/\.open\(\s*[\x27\x22](\w+)[\x27\x22]\s*,\s*$/);
      const attr = before.match(/\b(href|action|src|hx-(get|post|put|patch|delete)|formaction|data-url|to)\s*=\s*$/i);
      if (verbCall) { method = verbCall[1].toUpperCase(); how = 'call'; } else if (xhr) { method = xhr[1].toUpperCase(); how = 'xhr'; } else if (attr) {
        how = attr[1].toLowerCase();
        if (attr[2]) method = attr[2].toUpperCase();
        else if (how === 'href' || how === 'src' || how === 'to') method = 'GET';
        else if (how === 'action') {
          const tag = t.slice(t.lastIndexOf('<', m.index), t.indexOf('>', m.index) + 1);
          method = (tag.match(/method\s*=\s*[\x27\x22]?(\w+)/i) || [, 'GET'])[1].toUpperCase();
        }
      } else {
        // look inside the enclosing call for method: 'X' (fetch options or a wrapper's 2nd arg)
        const open = t.lastIndexOf('(', m.index);
        if (open >= 0 && m.index - open < 40) {
          const inner = balancedArgs(t, open);
          const mm = inner.match(/method\s*:\s*[\x27\x22\x60](\w+)[\x27\x22\x60]/i) || inner.match(/^\s*(?:[\x27\x22\x60][^\x27\x22\x60]*[\x27\x22\x60]|[^,]+)\s*,\s*[\x27\x22\x60](GET|POST|PUT|PATCH|DELETE)[\x27\x22\x60]/i);
          const fnName = t.slice(Math.max(0, open - 30), open).match(/(\w+)\s*$/);
          if (mm) { method = mm[1].toUpperCase(); how = 'call'; } else if (fnName && /^(fetch|api|request|apiFetch|http|get|ajax|load|call|send)$/i.test(fnName[1])) { method = 'GET'; how = 'call'; }
        }
        if (isPy && /redirect\s*\(\s*f?$|HttpResponseRedirect\s*\(\s*f?$/.test(before.trim() + (m[1] || ''))) { method = 'GET'; how = 'redirect'; }
      }
      refs.push({ method, raw: val, path: normPath(val), file: rel, line: lineOf(text, m.index), how });
    }
    // links built inside longer strings: http://localhost:3000/x or ${host}/x (emails, redirects)
    for (const m of t.matchAll(/(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?|\$\{[^}]*(?:host|origin|url|base|domain)[^}]*\}|\{\{\s*\w*(?:host|origin|url|base|domain)\w*\s*\}\})(\/[\w./:{}$-]*)/gi)) {
      if (/^\/\//.test(m[1])) continue;
      refs.push({ method: 'GET', raw: m[1], path: normPath(m[1]), file: rel, line: lineOf(text, m.index), how: 'link' });
    }
    // Django {% url 'name' %} and reverse('name') / redirect('name')
    for (const m of t.matchAll(/\{%\s*url\s+[\x27\x22]([\w:-]+)[\x27\x22]|\b(?:reverse|reverse_lazy|redirect|resolve_url)\(\s*[\x27\x22]([\w:-]+)[\x27\x22]/g)) {
      const nm = (m[1] || m[2]).split(':').pop();
      if (names.has(nm)) refs.push({ method: 'ANY', raw: ('{% url ' + nm + ' %}'), path: names.get(nm), file: rel, line: lineOf(text, m.index), how: 'url-name' });
    }
  }
  return refs;
}

// ---------- main scan ----------
export async function scan(root, opt = {}) {
  const files = textFiles(root, (rel) => CODE_EXT.test(rel) || /urls\.py$/.test(rel));
  const fileSet = new Set(files.map((f) => f.rel));
  const ex = expressRoutes(files, fileSet);
  const pyr = pyRoutes(files, fileSet);
  const routes = [...ex.routes, ...pyr.routes, ...nextRoutes(files)];
  const defs = new Map([...ex.defs, ...pyr.defs]);
  const notes = [];
  const findings = [];
  const title = 'ghost-routes (leftover endpoints and calls to missing routes)';
  if (!routes.length) {
    notes.push('No server routes found (Express, Django, DRF routers, Flask, FastAPI, Next.js api). Other frameworks need a manual route list.');
    return { title, findings, notes };
  }
  const refs = clientRefs(files, defs, pyr.names);
  // match
  const called = new Map(routes.map((r, i) => [i, []]));
  const missing = [];
  for (const ref of refs) {
    let best = -1; let hits = [];
    routes.forEach((r, i) => {
      if (!methodsOverlap(ref.method.split(','), r.method.split(','))) return;
      const s = matchScore(ref.path, r.path);
      if (s < 0) return;
      if (s > best) { best = s; hits = [i]; } else if (s === best) hits.push(i);
    });
    if (hits.length) hits.forEach((i) => called.get(i).push(ref));
    else missing.push(ref);
  }
  const allPaths = routes.map((r) => r.path);
  const versions = new Set(allPaths.map((p) => (p.match(/\/v(\d+)\//) || [])[1]).filter(Boolean).map(Number));
  const maxV = versions.size ? Math.max(...versions) : 0;
  for (const [i, r] of routes.entries()) {
    if (called.get(i).length) continue;
    const ms = r.method.split(',');
    const writes = ms.some((m) => ['POST', 'PUT', 'PATCH', 'DELETE', 'ANY'].includes(m));
    const v = Number((r.path.match(/\/v(\d+)\//) || [])[1] || 0);
    const oldVersion = v && v < maxV;
    const risky = RISKY.test(r.path) || oldVersion;
    const where = ('' + r.method + ' ' + r.raw);
    if (r.note === 'Django admin') {
      findings.push({ sev: 'INFO', file: r.file, line: r.line, what: ('' + where + ' is the Django admin; no app page links to it (expected). Confirm it needs a staff login and is not at a guessable path on a public site.'), fix: 'Keep it behind staff accounts; consider a non-default path or IP limits.' });
      continue;
    }
    if (/^\/(media|static|uploads?|files|storage|assets)\//.test(r.path)) {
      findings.push({ sev: 'INFO', file: r.file, line: r.line, what: ('' + where + ' serves stored files straight from disk. Check that private uploads (ID photos, invoices) are not reachable by URL without a login.'), fix: 'Serve private files through a view that checks the owner, or from private storage with signed links.' });
      continue;
    }
    if (EXTERNAL.test(r.path)) {
      findings.push({ sev: 'INFO', file: r.file, line: r.line, what: ('' + where + ' has no caller in the client, which is normal for a webhook, callback or probe. Confirm it checks a signature or secret.'), fix: 'Verify the provider signature before acting on the body.' });
      continue;
    }
    let sev = 'LOW';
    if (risky && writes) sev = 'HIGH';
    else if (risky || (writes && !ms.includes('ANY'))) sev = 'MEDIUM';
    const why = [];
    if (RISKY.test(r.path)) why.push(('name looks like ' + ((r.path.match(RISKY) || [])[2])));
    if (oldVersion) why.push(('old API version (v' + v + ', v' + maxV + ' exists)'));
    if (writes && !ms.includes('ANY')) why.push('changes data');
    findings.push({ sev, file: r.file, line: r.line, what: ('Leftover route: ' + where + ' - no client code calls it' + (why.length ? (' (' + (why.join('; ')) + ')') : '') + '.'), fix: 'Call it anonymously and as another user; if nothing needs it, remove it, otherwise protect it and note who calls it.' });
  }
  for (const [i, r] of routes.entries()) {
    const c = called.get(i);
    if (!c.length || !RISKY.test(r.path) || r.note) continue;
    findings.push({ sev: 'LOW', file: r.file, line: r.line, what: ('' + r.method + ' ' + r.raw + ' has a test/dev/admin-style name (' + ((r.path.match(RISKY) || [])[2]) + ') and is linked from ' + (c[0].file) + ':' + (c[0].line) + '. Make sure it is off or locked in production.'), fix: 'Gate it behind a setting that is false in production, or behind an admin check.' });
  }
  const seenMissing = new Set();
  for (const ref of missing) {
    const apiLike = /^\/(api|graphql|rest|v\d+)(\/|$)/.test(ref.path) || routes.some((r) => segs(r.path)[0] && segs(r.path)[0] === segs(ref.path)[0] && !/^(static|media|assets|public|uploads|images?|img|css|js|fonts?)$/.test(segs(ref.path)[0]));
    if (!apiLike || ref.how === 'src') continue;
    if (/\.(css|js|png|jpe?g|gif|svg|ico|webp|woff2?|pdf|txt|xml|json|map)$/i.test(ref.path)) continue;
    const key = ('' + ref.method + ' ' + ref.path);
    if (seenMissing.has(key)) continue; seenMissing.add(key);
    findings.push({ sev: 'MEDIUM', file: ref.file, line: ref.line, what: ('Client calls ' + (ref.method === 'ANY' ? '' : ('' + ref.method + ' ')) + (excerpt(ref.raw, 70)) + ' but no server route matches' + (ref.method !== 'ANY' ? ' that method and path' : '') + ' (likely 404 or 405).'), fix: 'Fix the path or method, or add the route; then click the feature and watch the network tab.' });
  }
  // .html pages linked from code that do not exist as files
  const htmlFiles = new Set([...fileSet].filter((r) => /\.html?$/.test(r)).map((r) => r.split('/').pop()));
  const seenHtml = new Set();
  for (const ref of refs) {
    const base = ref.path.split('/').pop();
    if (!/\.html?$/.test(base) || htmlFiles.has(base) || seenHtml.has(base)) continue;
    seenHtml.add(base);
    findings.push({ sev: 'MEDIUM', file: ref.file, line: ref.line, what: ('Links to ' + ref.path + ' but no ' + base + ' file exists in the project (the link opens a 404).'), fix: 'Add the page or point the link at a page that exists.' });
  }
  notes.push(('' + routes.length + ' server routes, ' + refs.length + ' client references (fetch/axios/XHR/forms/links/redirects/{% url %}).'));
  notes.push('Matching is by path shape and method; a route reached only by a native app, a cron job or another service shows as leftover. Confirm each one.');
  if (opt.all) {
    for (const [i, r] of routes.entries()) {
      const c = called.get(i);
      findings.push({ sev: 'INFO', file: r.file, line: r.line, what: ('route ' + r.method + ' ' + r.raw + ' [' + r.fw + '] - ' + (c.length ? ('called from ' + ([...new Set(c.map((x) => ('' + x.file + ':' + x.line)))].slice(0, 3).join(', '))) : 'no caller found')) });
    }
  }
  return { title, findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.usage + '\n' + meta.summary + '\n  --all   also list every route and where it is called from\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  const r = await scan(root, opt);
  return render(r, opt.json);
}
