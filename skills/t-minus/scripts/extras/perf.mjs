// perf: performance and cost at scale. Static, read-only lead finder.
// Looks for N+1 queries, list endpoints with no LIMIT or pagination, filtered or
// sorted columns with no index, heavy sync work in request handlers, in-memory
// caches that only grow, outbound calls with no timeout, and oversized images.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, walk, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'perf',
  idea: '#46',
  kind: 'static',
  summary: 'Performance at scale: N+1 queries, unbounded lists, missing indexes, sync work in handlers, growing caches, big images',
  usage: 'node tminus.mjs perf <project-dir> [--json]',
};

const JS_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx']);
const CODE_EXT = new Set([...JS_EXT, '.py', '.sql']);
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tif', '.tiff']);
const IMG_DIR = /(^|\/)(public|static|media|assets|images?|img|uploads?|www|wwwroot)(\/|$)/i;
const SKIP_FILE = /(^|\/)(tests?|__tests__|spec|migrations|fixtures|e2e)\/|\.(test|spec)\.\w+$|\.min\.js$/;
const USERS_TABLE = /^(auth_)?(users?|accounts?|members?|customers?|profiles?)$/i;

const isHelper = (rel, text) => /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta');

// ---------- small parsers (strings and comments skipped) ----------
function matchEnd(text, open) {
  // open: index of ( { or [ ; returns index of its partner, or -1
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const stack = [pairs[text[open]]];
  for (let i = open + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '\x22' || c === "\x27" || c === '\x60') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? text.length : e + 1; continue; }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack[stack.length - 1]) { stack.pop(); if (!stack.length) return i; }
  }
  return -1;
}
function splitTop(s) {
  const out = []; let depth = 0; let cur = ''; let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') { cur += s[++i] || ''; } else if (c === q) q = null; continue; }
    if (c === '\x22' || c === "\x27" || c === '\x60') { q = c; cur += c; continue; }
    if ('({['.includes(c)) depth++;
    if (')}]'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function pyBody(ls, start) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length;
  const out = [ls[start]];
  for (let i = start + 1; i < ls.length; i++) {
    const ln = ls[i];
    if (ln.trim() && (ln.match(/^\s*/) || [''])[0].length <= indent && !/^\s*[)\]}]/.test(ln)) break;
    out.push(ln);
  }
  return out;
}

// Express-style routes: { rel, line, method, path, mids, body, bodyStart }
function jsRoutes(rel, text) {
  const out = [];
  const re = /\b(?:app|router|server|api|\w+Router|\w+App)\.(get|post|put|patch|delete|all)\(\s*([\x27\x22\x60])([^\x27\x22\x60]+)\2/g;
  let m;
  while ((m = re.exec(text))) {
    const open = text.indexOf('(', m.index + m[0].indexOf('('));
    const end = matchEnd(text, open);
    if (end < 0) continue;
    const parts = splitTop(text.slice(open + 1, end));
    const handler = parts[parts.length - 1] || '';
    let body = handler; let bodyStart = text.indexOf(handler, open);
    if (/^[\w.]+$/.test(handler)) {
      const name = handler.split('.').pop();
      const d = new RegExp(('(?:function\\s+' + name + '\\s*\\(|(?:const|let|var)\\s+' + name + '\\s*=)')).exec(text);
      if (d) { const b = text.indexOf('{', d.index); const e = matchEnd(text, b); if (e > 0) { body = text.slice(d.index, e + 1); bodyStart = d.index; } }
    }
    out.push({ rel, line: lineOf(text, m.index), method: m[1].toUpperCase(), path: m[3], mids: parts.slice(1, -1), body, bodyStart });
  }
  // Next.js app router and pages/api
  if (/(^|\/)app\/.*route\.(t|j)sx?$/.test(rel)) {
    const r2 = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/g;
    while ((m = r2.exec(text))) {
      const b = text.indexOf('{', m.index); const e = matchEnd(text, b);
      if (e > 0) out.push({ rel, line: lineOf(text, m.index), method: m[1], path: '/' + rel.replace(/^.*?app\//, '').replace(/\/route\.\w+$/, ''), mids: [], body: text.slice(m.index, e + 1), bodyStart: m.index });
    }
  }
  return out;
}

// Functions in a JS file that run a DB query: name -> true
const JS_DB = /\.prepare\([^)]*\)\s*\.(?:get|all|run|iterate)\(|\b(?:db|pool|client|conn|connection|knex|sql)\.(?:query|execute|run|get|all|any|one|many|oneOrNone|manyOrNone)\(|\bawait\s+sql\x60|\bprisma\.\w+\.(?:find\w*|count|aggregate|update\w*|create\w*|delete\w*|upsert)\(|\b[A-Z]\w*\.(?:find|findOne|findById|findAll|findByPk|findUnique|findFirst|countDocuments|aggregate|updateOne|exists)\(|\bsupabase\s*\.from\(|\.collection\([^)]*\)\s*\.(?:find|findOne|aggregate|countDocuments)\(|\bgetDocs?\(/;
function jsDbFunctions(text) {
  const names = new Set();
  const re = /(?:function\s+(\w+)\s*\(|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)/g;
  let m;
  while ((m = re.exec(text))) {
    const b = text.indexOf('{', m.index);
    if (b < 0 || b - m.index > 200) continue;
    const e = matchEnd(text, b);
    if (e > 0 && JS_DB.test(text.slice(b, e))) names.add(m[1] || m[2]);
  }
  return names;
}

// ---------- SQL schema and query parsing ----------
function parseSchema(files) {
  const tables = new Map(); // name -> { cols:Set, indexed:Set, bools:Set, rel, line }
  const idx = [];
  for (const { rel, text } of files) {
    const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[\x22\x60[]?(\w+)[\x22\x60\]]?\s*\(/gi;
    let m;
    while ((m = re.exec(text))) {
      const open = text.indexOf('(', m.index + m[0].length - 1);
      const end = matchEnd(text, open);
      if (end < 0) continue;
      const t = { name: m[1], cols: new Set(), indexed: new Set(), bools: new Set(), rel, line: lineOf(text, m.index) };
      for (const raw of splitTop(text.slice(open + 1, end))) {
        const def = raw.replace(/\s+/g, ' ').trim();
        const tc = def.match(/^(?:CONSTRAINT \w+ )?(PRIMARY KEY|UNIQUE)\s*\(([^)]+)\)/i);
        if (tc) { t.indexed.add(tc[2].split(',')[0].replace(/[\x22\x60\s]/g, '').toLowerCase()); continue; }
        if (/^(FOREIGN KEY|CHECK|CONSTRAINT|INDEX|KEY)\b/i.test(def)) {
          const k = def.match(/^(?:INDEX|KEY)\s+\w*\s*\(([^)]+)\)/i);
          if (k) t.indexed.add(k[1].split(',')[0].replace(/[\x22\x60\s]/g, '').toLowerCase());
          continue;
        }
        const c = def.match(/^[\x22\x60]?(\w+)[\x22\x60]?\s*(\w*)/);
        if (!c) continue;
        const col = c[1].toLowerCase();
        t.cols.add(col);
        if (/PRIMARY KEY|UNIQUE/i.test(def)) t.indexed.add(col);
        if (/^(BOOL|BOOLEAN|BIT|TINYINT\(1\))/i.test(c[2])) t.bools.add(col);
      }
      tables.set(t.name.toLowerCase(), t);
    }
    const ri = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?\S+\s+ON\s+[\x22\x60]?(\w+)[\x22\x60]?\s*(?:USING\s+\w+\s*)?\(\s*[\x22\x60]?(\w+)/gi;
    while ((m = ri.exec(text))) idx.push([m[1].toLowerCase(), m[2].toLowerCase()]);
  }
  for (const [t, c] of idx) tables.get(t)?.indexed.add(c);
  return tables;
}

function sqlStrings(text) {
  const out = [];
  const re = /([\x27\x22\x60])((?:SELECT|UPDATE|DELETE)\b(?:(?!\1)[\s\S]){0,1500}?)\1/gi;
  let m;
  while ((m = re.exec(text))) out.push({ sql: m[2], index: m.index });
  return out;
}

function usedColumns(sql, tables) {
  const s = sql.replace(/\$\{[^}]*\}/g, '?');
  const alias = new Map();
  const from = /\b(?:FROM|JOIN|UPDATE|INTO)\s+[\x22\x60]?(\w+)[\x22\x60]?(?:\s+(?:AS\s+)?(?!WHERE|JOIN|ON|LEFT|RIGHT|INNER|OUTER|ORDER|GROUP|LIMIT|SET|USING|CROSS|FULL)(\w+))?/gi;
  let m;
  const inQuery = [];
  while ((m = from.exec(s))) {
    const t = m[1].toLowerCase();
    if (!tables.has(t)) continue;
    inQuery.push(t); alias.set(t, t); if (m[2]) alias.set(m[2].toLowerCase(), t);
  }
  if (!inQuery.length) return [];
  const resolve = (ref) => {
    const [a, b] = ref.toLowerCase().split('.');
    let t; let col;
    if (b) { t = alias.get(a); col = b; } else { col = a; const owners = inQuery.filter((x) => tables.get(x).cols.has(col)); if (owners.length === 1) t = owners[0]; }
    return t && tables.get(t).cols.has(col) ? { table: t, col } : null;
  };
  const ok = (u) => u.col === 'id' || tables.get(u.table).indexed.has(u.col) || tables.get(u.table).bools.has(u.col);
  const res = [];
  // WHERE: per table, if any filtered column is already indexed the lookup is narrowed; else suggest the filtered columns
  const where = s.match(/\bWHERE\b([\s\S]*?)(?:\bGROUP BY\b|\bORDER BY\b|\bLIMIT\b|$)/i);
  if (where) {
    const byTable = new Map();
    const cmp = /([\w.]+)\s*(?:=|IN\s*\(|>=|<=|<|>|LIKE)\s*(?:\?|\$\d|:\w|@\w|\x27[^\x27]*\x27|\d|\(|[\w.]+)/gi;
    while ((m = cmp.exec(where[1]))) {
      if (/^\d/.test(m[1]) || /^(AND|OR|NOT)$/i.test(m[1]) || /LIKE\s*\x27%/i.test(m[0])) continue;
      const u = resolve(m[1]);
      if (!u) continue;
      if (!byTable.has(u.table)) byTable.set(u.table, []);
      if (!byTable.get(u.table).some((x) => x.col === u.col)) byTable.get(u.table).push(u);
    }
    for (const [t, us] of byTable) if (!us.some(ok)) res.push({ table: t, col: us[0].col, cols: us.map((x) => x.col), how: 'WHERE' });
  }
  const on = /\bON\s+([\w.]+)\s*=\s*([\w.]+)/gi;
  while ((m = on.exec(s))) {
    const a = resolve(m[1]); const b = resolve(m[2]);
    if (a && b && !ok(a) && !ok(b)) res.push({ ...a, cols: [a.col], how: 'JOIN' });
  }
  const ob = s.match(/\bORDER BY\s+([\w.]+)/i);
  if (ob && !where) { const u = resolve(ob[1]); if (u && !ok(u)) res.push({ ...u, cols: [u.col], how: 'ORDER BY' }); }
  return res;
}

// ---------- Django model parsing ----------
function parseModels(files) {
  const models = new Map(); // name -> { fields: Map(name -> {indexed, fk, bool}), metaIdx:Set, rel, line, base }
  for (const { rel, text } of files) {
    if (!/models/.test(rel) || !/models\.Model|\(\w*Model\)/.test(text)) continue;
    const ls = text.split('\n');
    for (let i = 0; i < ls.length; i++) {
      const c = ls[i].match(/^class\s+(\w+)\(([^)]*)\):/);
      if (!c) continue;
      const body = pyBody(ls, i).join('\n');
      const fields = new Map();
      const fre = /^\s{4}(\w+)\s*=\s*models\.(\w+)\(([^\n]*)/gm;
      let m;
      while ((m = fre.exec(body))) {
        const fk = /ForeignKey|OneToOne/.test(m[2]);
        fields.set(m[1], { fk, bool: /Boolean/.test(m[2]), indexed: fk || /db_index\s*=\s*True|unique\s*=\s*True|primary_key\s*=\s*True/.test(m[3]) || m[2] === 'SlugField' });
      }
      const metaIdx = new Set();
      for (const im of body.matchAll(/(?:fields\s*=\s*\[|Index\(\s*fields\s*=\s*\[|unique_together\s*=\s*[[(]+)\s*[\x27\x22]-?(\w+)/g)) metaIdx.add(im[1]);
      models.set(c[1], { fields, metaIdx, rel, line: i + 1, base: c[2].split(',')[0].trim() });
    }
  }
  // inherit fields from abstract bases defined in the project
  for (const mdl of models.values()) {
    let b = models.get(mdl.base); let guard = 0;
    while (b && guard++ < 5) { for (const [k, v] of b.fields) if (!mdl.fields.has(k)) mdl.fields.set(k, v); b = models.get(b.base); }
  }
  return models;
}

export async function scan(root) {
  const findings = [];
  const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root, (rel) => CODE_EXT.has(path.extname(rel).toLowerCase()) && !SKIP_FILE.test(rel))
    .filter((f) => !isHelper(f.rel, f.text));
  const jsFiles = files.filter((f) => JS_EXT.has(path.extname(f.rel)));
  const pyFiles = files.filter((f) => f.rel.endsWith('.py'));
  const routes = jsFiles.flatMap((f) => jsRoutes(f.rel, f.text));
  const hasServer = routes.length > 0 || pyFiles.some((f) => /urlpatterns|@\w+\.route\(|@\w+\.(get|post)\(|APIRouter|api_view/.test(f.text));

  // ---- 1. Missing indexes (SQL schema in .sql files or in code strings)
  const tables = parseSchema(files);
  if (tables.size) {
    const uses = new Map();
    for (const { rel, text } of files) {
      if (rel.endsWith('.sql') && !/\b(SELECT|UPDATE|DELETE)\b/i.test(text)) continue;
      for (const q of sqlStrings(text)) {
        if (/^\s*CREATE/i.test(q.sql)) continue;
        for (const u of usedColumns(q.sql, tables)) {
          const k = ('' + u.table + '.' + u.col);
          if (!uses.has(k)) uses.set(k, { ...u, hows: new Set(), n: 0, rel, line: lineOf(text, q.index), sql: q.sql });
          if (u.cols.length > uses.get(k).cols.length) uses.get(k).cols = u.cols;
          const e = uses.get(k); e.hows.add(u.how); e.n++;
        }
      }
    }
    for (const e of uses.values()) {
      const t = tables.get(e.table);
      const filt = e.hows.has('WHERE') || e.hows.has('JOIN');
      const rows = USERS_TABLE.test(e.table) && e.hows.has('WHERE')
        ? (' Each such lookup reads the whole ' + e.table + ' table: about 1,000 rows at 1k users and 100,000 at 100k users.') : '';
      add(filt ? 'MEDIUM' : 'LOW', e.rel, e.line,
        ('No index on ' + e.table + '.' + e.col + ', used in ' + ([...e.hows].join('/')) + ' by ' + e.n + ' quer' + (e.n === 1 ? 'y' : 'ies') + ' (table defined at ' + t.rel + ':' + t.line + '): \x22' + (excerpt(e.sql, 80)) + '\x22.' + rows),
        ('CREATE INDEX idx_' + e.table + '_' + (e.cols.join('_')) + ' ON ' + e.table + '(' + (e.cols.join(', ')) + ');'));
    }
  }

  // ---- 1b. Django: filtered / ordered fields with no db_index
  const models = parseModels(pyFiles);
  if (models.size) {
    const seen = new Set();
    for (const { rel, text } of pyFiles) {
      if (/(^|\/)models\.py$/.test(rel) && !/objects\.(filter|get)/.test(text)) continue;
      const re = /\b(\w+)\.(?:objects|all_objects)\.(?:select_related\([^)]*\)\.|prefetch_related\([^)]*\)\.)?(filter|get|exclude|get_or_create|update_or_create|order_by)\(([^)]*)\)/g;
      let m;
      while ((m = re.exec(text))) {
        const mdl = models.get(m[1]);
        if (!mdl) continue;
        const names = m[2] === 'order_by'
          ? [...m[3].matchAll(/[\x27\x22]-?(\w+)/g)].map((x) => x[1])
          : [...m[3].matchAll(/(?:^|[,(]\s*)(\w+?)(?:__\w+)?\s*=/g)].map((x) => x[1]).filter((x) => x !== 'defaults');
        const sorted = new Set(m[2] === 'order_by' ? names : []);
        // a filter on an already indexed field (FK, unique) narrows the rows; skip the rest of that filter
        const narrowed = m[2] !== 'order_by' && names.some((f) => mdl.fields.get(f)?.indexed || f === 'pk' || f === 'id');
        if (narrowed) names.length = 0;
        // chained .order_by on the same expression
        const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 120).match(/^[^\n]*?\.order_by\(([^)]*)\)/);
        if (tail && !narrowed) for (const x of tail[1].matchAll(/[\x27\x22]-?(\w+)/g)) { names.push(x[1]); sorted.add(x[1]); }
        for (const f of names) {
          const fd = mdl.fields.get(f);
          if (!fd || fd.indexed || fd.bool || mdl.metaIdx.has(f) || f === 'id' || f === 'pk') continue;
          const k = ('' + (m[1]) + '.' + f);
          if (seen.has(k)) continue;
          seen.add(k);
          const srt = sorted.has(f);
          add(srt ? 'LOW' : 'MEDIUM', rel, lineOf(text, m.index),
            ('' + (m[1]) + '.' + f + ' is ' + (srt ? 'sorted on' : 'filtered on') + ' (' + (excerpt(m[0], 70)) + ') but has no db_index, unique or Meta.indexes entry (model at ' + mdl.rel + ':' + mdl.line + ').'),
            ('Add db_index=True to ' + f + ' (or Meta.indexes = [models.Index(fields=[...])]) and run makemigrations.'));
        }
      }
    }
  }

  // ---- 2. N+1 queries (JS): DB call or DB-calling function inside a loop
  for (const { rel, text } of hasServer ? jsFiles : []) {
    const dbFns = jsDbFunctions(text);
    const re = /\bfor\s*(?:await\s*)?\(|\.(?:forEach|map|flatMap|filter|reduce)\(\s*(?:async\s*)?(?:\(?[\w{},\s]*\)?\s*=>|function)/g;
    let m;
    while ((m = re.exec(text))) {
      let bodyStart; let bodyEnd;
      if (m[0].startsWith('for')) {
        const pe = matchEnd(text, text.indexOf('(', m.index));
        if (pe < 0) continue;
        const after = text.slice(pe + 1).match(/^\s*\{/);
        bodyStart = after ? pe + 1 + after[0].length - 1 : pe + 1;
        bodyEnd = after ? matchEnd(text, bodyStart) : text.indexOf('\n', pe + 1);
      } else {
        const pe = matchEnd(text, text.indexOf('(', m.index + 1));
        if (pe < 0) continue;
        bodyStart = m.index; bodyEnd = pe;
      }
      if (bodyEnd < 0) continue;
      const body = text.slice(bodyStart, bodyEnd + 1);
      const direct = JS_DB.exec(body);
      const viaFn = [...dbFns].find((n) => new RegExp(('\\b' + n + '\\(')).test(body));
      if (!direct && !viaFn) continue;
      const head = text.slice(Math.max(0, m.index - 160), m.index + 120);
      // iterating over a small constant list (keys of the request body, a literal array) is bounded
      const bounded = /Object\.keys\(req\.(?:body|query)\)|\[\s*[\x27\x22\d][^\]]{0,80}\]\s*\.(?:forEach|map)|\.filter\(\(?\w+\)?\s*=>\s*\w+\.includes/.test(head);
      add(bounded ? 'LOW' : 'MEDIUM', rel, lineOf(text, m.index),
        ('Query inside a loop (' + (viaFn ? ('calls ' + viaFn + '(), which queries the database') : excerpt(direct[0], 50)) + '): one query per item' + (bounded ? ' (the list looks small and bounded)' : '') + '.'),
        'Load everything in one query (WHERE id IN (...), a JOIN, or the ORM include/populate), or batch the writes in one statement or transaction.');
    }
  }

  // ---- 2b. N+1 (Python): loop over a queryset touching related objects
  const fkNames = new Set();
  const relNames = new Set();
  for (const mdl of models.values()) for (const [k, v] of mdl.fields) if (v.fk) fkNames.add(k);
  for (const { text } of pyFiles) for (const r of text.matchAll(/related_name\s*=\s*[\x27\x22](\w+)[\x27\x22]/g)) relNames.add(r[1]);
  for (const { rel, text } of pyFiles) {
    const ls = text.split('\n');
    for (let i = 0; i < ls.length; i++) {
      const f = ls[i].match(/^\s*for\s+(\w+)\s+in\s+(.+):\s*$/);
      if (!f) continue;
      const iter = f[2];
      const body = pyBody(ls, i).slice(1).join('\n');
      const v = f[1];
      const touch = new RegExp(('\\b' + v + '\\.(\\w+)\\.(?:\\w+|all\\(|count\\(|filter\\()')).exec(body);
      const query = /\.objects\.(?:get|filter|create|exclude|count)\(/.test(body);
      const relTouch = touch && (fkNames.has(touch[1]) || relNames.has(touch[1]));
      if (!relTouch && !query) continue;
      // find where the iterable came from in the same function
      const assign = ls.slice(Math.max(0, i - 25), i).reverse().find((x) => new RegExp(('^\\s*' + (iter.trim().split(/[.(\[]/)[0]) + '\\s*=')).test(x)) || '';
      if (/select_related|prefetch_related/.test(iter + assign)) continue;
      if (!/objects|\.all\(\)|\.filter\(|_set\b/.test(iter + assign) && !query) continue;
      add('MEDIUM', rel, i + 1, ('Loop over ' + (excerpt(iter, 50)) + ' runs a query per item (' + (relTouch ? ('' + v + '.' + (touch[1])) : 'ORM call in the loop body') + ').'),
        'Use select_related() for foreign keys or prefetch_related() for reverse relations on the queryset, or move the query out of the loop.');
    }
  }
  // Django templates: {% for x in y %} ... {{ x.fk.field }} where the view passed y without select_related
  const tplFiles = textFiles(root, (rel) => /\.(html|jinja|j2)$/.test(rel) && /templates\//.test(rel));
  if (models.size && tplFiles.length) {
    for (const { rel, text } of tplFiles) {
      for (const fm of text.matchAll(/\{%\s*for\s+(\w+)\s+in\s+(\w+)\s*%\}([\s\S]*?)\{%\s*endfor\s*%\}/g)) {
        const [, v, ctx, inner] = fm;
        const t = new RegExp(('\\{\\{\\s*' + v + '\\.(\\w+)\\.(\\w+)|\\{%\\s*for\\s+\\w+\\s+in\\s+' + v + '\\.(\\w+)\\.all')).exec(inner);
        if (!t) continue;
        const relName = t[1] || t[3];
        if (!fkNames.has(relName) && !relNames.has(relName)) continue;
        const tplName = rel.replace(/^.*?templates\//, '');
        const view = pyFiles.find((p) => p.text.includes(('\x27' + tplName + '\x27')) || p.text.includes(('\x22' + tplName + '\x22')));
        if (!view) continue;
        const vi = view.text.indexOf(tplName);
        const fnStart = view.text.lastIndexOf('\ndef ', vi);
        const fnText = view.text.slice(fnStart, vi + 200);
        const src = fnText.match(new RegExp(('[\x27\x22]' + ctx + '[\x27\x22]\\s*:\\s*([^,}\\n]+)')));
        let expr = src ? src[1] : '';
        const varAssign = expr && /^\w+$/.test(expr.trim()) ? fnText.match(new RegExp(('\\b' + (expr.trim()) + '\\s*=\\s*([^\\n]+)'))) : null;
        if (varAssign) expr += ' ' + varAssign[1];
        if (!expr || /select_related|prefetch_related/.test(expr)) continue;
        if (!/objects|\.all\(|\.filter\(/.test(expr)) continue;
        add('MEDIUM', rel, lineOf(text, fm.index), ('Template loop over \x22' + ctx + '\x22 reads ' + v + '.' + relName + ' per row, and the view (' + view.rel + ') builds it without select_related/prefetch_related: one query per row.'),
          ('Add .select_related(\x27' + relName + '\x27) (foreign key) or .prefetch_related(\x27' + relName + '\x27) (reverse relation) where the view builds ' + ctx + '.'));
      }
    }
  }

  // ---- 3. List endpoints with no LIMIT or pagination (JS routes)
  for (const r of routes) {
    if (r.method !== 'GET' && r.method !== 'ALL') continue;
    if (/limit|offset|page|cursor|take:|skip:|\.range\(|paginat/i.test(r.body.replace(/[\x27\x22\x60]\s*SELECT[\s\S]*?[\x27\x22\x60]/gi, ''))) continue;
    for (const q of sqlStrings(r.body)) {
      if (!/^\s*SELECT/i.test(q.sql) || /\bLIMIT\b|\bCOUNT\(|\bFETCH FIRST\b|\bTOP\s+\d/i.test(q.sql)) continue;
      const after = r.body.slice(q.index, q.index + q.sql.length + 80);
      if (!/\.all\(|\.query\(|\.iterate\(|\bawait\s+sql/.test(after) && !/\.all\(/.test(r.body)) continue;
      if (/\.get\(/.test(r.body.slice(q.index + q.sql.length, q.index + q.sql.length + 30))) continue;
      const tm = q.sql.match(/\bFROM\s+[\x22\x60]?(\w+)/i);
      const scoped = /\bWHERE\b/i.test(q.sql);
      const t = tm ? tm[1] : '?';
      const reference = /^(categor\w*|tags?|settings?|config\w*|countr\w*|cit(y|ies)|products?|menus?|menu_items?|plans?|shops?|stores?|regions?|languages?)$/i.test(t);
      const rows = !scoped && USERS_TABLE.test(t) ? ' About 1,000 rows per request at 1k users and 100,000 at 100k users.' : '';
      add(scoped || reference ? 'LOW' : 'MEDIUM', r.rel, r.line + lineOf(r.body, q.index) - 1,
        ('GET ' + r.path + ' returns ' + (scoped ? ('every matching row of ' + t + ' (filtered, but no LIMIT)') : ('the whole ' + t + ' table' + (reference ? ' (looks like a catalog or reference list: fine while small)' : ''))) + ' with no LIMIT or pagination: response size and query time grow with the data.' + rows),
        'Add LIMIT/OFFSET or cursor pagination (e.g. ?limit=50&cursor=...), with a server-side maximum.');
    }
    const orm = /\b(?:[A-Z]\w*\.find\(\s*(?:\{\s*\})?\s*\)|prisma\.\w+\.findMany\(\s*(?:\{(?![^}]*\btake\b)[^}]*\})?\s*\)|[A-Z]\w*\.findAll\(\s*(?:\{(?![^}]*\blimit\b)[^}]*\})?\s*\))/.exec(r.body);
    if (orm && !/\.limit\(/.test(r.body.slice(orm.index, orm.index + orm[0].length + 60))) {
      add('MEDIUM', r.rel, r.line + lineOf(r.body, orm.index) - 1, ('GET ' + r.path + ' returns ' + (excerpt(orm[0], 50)) + ' with no limit or pagination.'), 'Add .limit()/take/limit with a maximum, and a cursor or page parameter.');
    }
  }
  // Django / DRF lists
  if (pyFiles.length) {
    const settingsText = pyFiles.filter((f) => /settings/.test(f.rel)).map((f) => f.text).join('\n');
    const globalPag = /DEFAULT_PAGINATION_CLASS|PAGE_SIZE/.test(settingsText);
    for (const { rel, text } of pyFiles) {
      const ls = text.split('\n');
      for (let i = 0; i < ls.length; i++) {
        const c = ls[i].match(/^class\s+(\w+)\(([^)]*(?:ModelViewSet|ReadOnlyModelViewSet|ListAPIView|ListCreateAPIView|ListView|GenericViewSet)[^)]*)\):/);
        if (c) {
          const body = pyBody(ls, i).join('\n');
          if (!globalPag && !/pagination_class|paginate_by/.test(body)) {
            add('LOW', rel, i + 1, ('' + (c[1]) + ' lists rows with no pagination (no pagination_class here and no DEFAULT_PAGINATION_CLASS in settings): the list endpoint returns every row.'),
              "Set REST_FRAMEWORK[\x27DEFAULT_PAGINATION_CLASS\x27] and PAGE_SIZE (or pagination_class / paginate_by on the view).");
          }
          continue;
        }
        // raw SQL list in a view with no LIMIT
        const raw = ls[i].match(/\.raw\(|cursor\.execute\(/);
        if (raw) {
          const fnStart = (() => { for (let j = i; j >= 0; j--) if (/^\s*def\s/.test(ls[j])) return j; return -1; })();
          if (fnStart < 0) continue;
          const fn = pyBody(ls, fnStart).join('\n');
          if (/SELECT/i.test(fn) && !/\bLIMIT\b/i.test(fn) && !/\[\s*:\s*\d+\s*\]|Paginator|paginate/.test(fn) && /render\(|Response\(|JsonResponse\(/.test(fn)) {
            const like = /LIKE\s*\x27%/.test(fn) ? " Its LIKE \x27%...%\x27 pattern can\x27t use an index, so every request scans the table." : '';
            add('MEDIUM', rel, i + 1, ('View ' + (ls[fnStart].trim().replace(/\(.*$/, '').replace('def ', '')) + '() runs raw SQL with no LIMIT and returns all rows.' + like), 'Add LIMIT (and pagination), or use the ORM with a slice [:50] and a Paginator.');
          }
        }
      }
    }
  }

  // ---- 4. Heavy sync work inside request handlers (JS)
  const SYNC = /\b(readFileSync|writeFileSync|appendFileSync|readdirSync|execSync|spawnSync|execFileSync|pbkdf2Sync|scryptSync|hashSync|compareSync|genSaltSync|gzipSync|gunzipSync|deflateSync|brotliCompressSync|randomFillSync)\s*\(/;
  for (const r of routes) {
    const m = SYNC.exec(r.body);
    if (!m) continue;
    const heavyCrypto = /pbkdf2Sync|scryptSync|hashSync|compareSync|genSaltSync/.test(m[1]);
    add(heavyCrypto ? 'MEDIUM' : 'LOW', r.rel, r.line + lineOf(r.body, m.index) - 1,
      ('' + r.method + ' ' + r.path + ' calls ' + (m[1]) + '() while handling the request: it blocks every other request on this server until it finishes' + (heavyCrypto ? ' (password hashing takes tens to hundreds of ms each)' : '') + '.'),
      heavyCrypto ? 'Use the async version (bcrypt.hash / crypto.pbkdf2 / crypto.scrypt with a callback or promisify).' : 'Use fs.promises / the async version, or move the work to a background job.');
  }
  for (const { rel, text } of jsFiles) {
    const pb = /pbkdf2Sync\([^)]*?,\s*[^,]+,\s*(\d{6,})/.exec(text);
    if (pb && !routes.some((r) => r.rel === rel && r.body.includes(pb[0]))) add('LOW', rel, lineOf(text, pb.index), ('pbkdf2Sync with ' + (pb[1]) + ' iterations blocks the event loop on every call.'), 'Use crypto.pbkdf2 (async) or a worker.');
  }

  // ---- 5. In-memory caches that only grow
  for (const { rel, text } of jsFiles) {
    if (!hasServer) break;
    const re = /^(?:const|let|var)\s+(\w+)\s*=\s*(new Map\(\)|new Set\(\)|\{\}|\[\])\s*;?\s*$/gm;
    let m;
    while ((m = re.exec(text))) {
      const n = m[1];
      const grow = new RegExp(('^[ \\t]+[^\\n]*\\b' + n + '(?:\\.(?:set|add|push|unshift)\\(|\\[[^\\]]+\\]\\s*=(?!=))'), 'm').exec(text);
      if (!grow) continue;
      const shrink = new RegExp(('\\b' + n + '(?:\\.(?:delete|clear|shift|splice|pop)\\(|\\.length\\s*=|\\.size\\s*[><=]|\\.length\\s*[><=]|\\s*=\\s*(?:new|\\{|\\[))|delete\\s+' + n + '\\[')).test(text.slice(m.index + m[0].length));
      if (shrink || /lru|maxSize|max_size|ttl/i.test(text)) continue;
      add('MEDIUM', rel, lineOf(text, m.index),
        ('Module-level ' + (m[2].startsWith('new Map') ? 'Map' : m[2].startsWith('new Set') ? 'Set' : m[2] === '[]' ? 'array' : 'object') + ' \x22' + n + '\x22 gets entries added (line ' + (lineOf(text, grow.index)) + ') but nothing ever removes them: memory grows with every user/request until the process restarts, and the data is lost on restart or with two instances.'),
        'Cap it (an LRU with a max size and a TTL), delete entries on logout/expiry, or move it to Redis/the database.');
    }
  }
  for (const { rel, text } of pyFiles) {
    if (!hasServer) break;
    const re = /^(\w+)\s*(?::\s*\w+[^=]*)?=\s*(\{\}|\[\]|dict\(\)|list\(\)|set\(\))\s*$/gm;
    let m;
    while ((m = re.exec(text))) {
      const n = m[1];
      if (/^[A-Z_]+$/.test(n) && n.length > 1 && !/CACHE|STORE|SEEN|SESSIONS/.test(n)) continue;
      const grow = new RegExp(('^[ \\t]+[^\\n]*\\b' + n + '(?:\\.(?:append|add|setdefault|update)\\(|\\[[^\\]]+\\]\\s*=(?!=))'), 'm').exec(text);
      if (!grow) continue;
      if (new RegExp(('\\b' + n + '\\.(?:pop|clear|popitem|remove)\\(|del\\s+' + n + '\\[')).test(text) || /lru_cache|maxsize|TTLCache/.test(text)) continue;
      add('MEDIUM', rel, lineOf(text, m.index), ('Module-level ' + (m[2]) + ' \x22' + n + '\x22 gets entries added (line ' + (lineOf(text, grow.index)) + ') and never shrinks: it grows per request until restart, and each worker process has its own copy.'),
        'Use the cache framework with a timeout (Django cache / Redis), or cap it with an LRU.');
    }
  }

  // ---- 6. Outbound HTTP with no timeout on the request path (Python requests)
  for (const { rel, text } of pyFiles) {
    const re = /\brequests\.(get|post|put|patch|delete|request)\(/g;
    let m;
    while ((m = re.exec(text))) {
      const open = text.indexOf('(', m.index);
      const end = matchEnd(text, open);
      if (end < 0 || /timeout\s*=/.test(text.slice(open, end))) continue;
      if (/requests\.Session\(\)[\s\S]*timeout/.test(text)) continue;
      add('LOW', rel, lineOf(text, m.index), ('requests.' + (m[1]) + '() with no timeout: if the provider hangs, this worker waits forever; a few slow calls tie up every worker and the whole site stops answering.'),
        'Pass timeout=(3, 10) (connect, read) and handle requests.Timeout.');
    }
  }

  // ---- 7. Oversized images in served folders
  for (const rel of walk(root)) {
    if (!IMG_EXT.has(path.extname(rel).toLowerCase()) || !IMG_DIR.test(rel)) continue;
    let size = 0;
    try { size = fs.statSync(path.join(root, rel)).size; } catch { continue; }
    if (size <= 500 * 1024) continue;
    add(size > 2 * 1024 * 1024 ? 'MEDIUM' : 'LOW', rel, 0, ('Image is ' + ((size / 1024).toFixed(0)) + ' KB and sits in a served folder: every visitor downloads it in full (slow on phones, bandwidth billed per GB).'),
      'Resize to the largest size shown (often under 1600 px wide), export as WebP/AVIF, and serve srcset sizes; resize user uploads on upload.');
  }

  if (!findings.length) notes.push('No leads found. Static rules cover SQL strings, Django ORM, Express/Next routes; other stacks need the manual steps.');
  notes.push('Row counts at scale are only given where the code makes them obvious; estimate the rest with the checklist (seed 10k-100k rows locally and time the slow pages).');
  return { title: 'perf (performance and cost at scale)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write(('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
