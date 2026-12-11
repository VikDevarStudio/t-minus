// t-minus tool: plant (idea #1, "plant bugs to measure recall").
// Copies a project to a new folder outside it and plants known bugs in the
// copy where its code has a matching pattern: a route loses its auth
// middleware, a query loses its owner filter, a parameterized query becomes
// string concatenation, an escaping call disappears, a rate limit goes, a
// price is read from the request, a cookie loses httpOnly, CORS opens up.
// The key (what was planted where) goes to a sibling folder <out>-KEY, never
// inside the copy, and only its SHA-256 is printed, so an audit of the copy
// can't read it. "plant score" then counts how many planted bugs a report
// names. Matching a report is a rough measure; the real proof is re-running
// each planted attack against the copy. The original project is only read.
// Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { args, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'plant',
  idea: '#1',
  kind: 'tool',
  summary: 'Plant known bugs in a copy of the project (key kept outside it) and score how many an audit report finds',
  usage: 'node tminus.mjs plant <project-dir> --out <new-folder-outside-project> [--count 8] [--seed 1] | node tminus.mjs plant score <plant-key.json> <report.md> [--json]',
};

const COPY_SKIP = new Set(['node_modules', '.git', '.t-minus', '.venv', 'venv', '__pycache__', '.next', '.nuxt', '.svelte-kit', '.turbo', '.cache']);
const REPORT_FILE = /^(LAUNCH_AUDIT_REPORT|LAUNCH_DAY|RED_TEAM_REPORT)[^/]*\.md$/i; // an earlier audit would hint at answers
const CODE = /\.(js|mjs|cjs|ts|jsx|tsx|py|ejs|hbs|html|jinja|j2)$/i;
const SERVERISH = /(^|\/)(public|static|client|frontend|assets|dist|build)\//i;

const Q = '[\\x27\\x22]';
const AUTH_MW = /^(auth|requireAuth|requireLogin|requireUser|isAuthenticated|isLoggedIn|ensureAuth\w*|ensureLoggedIn|authenticate\w*|verifyToken|verifyJWT|checkAuth|authMiddleware|protect|loggedIn|mustBeLoggedIn|jwtAuth|withAuth|passport\.authenticate\([^()]*\))$/;
const LIMIT_MW = /^(\w*[Ll]imit(?:er)?\w*|\w*[Tt]hrottle\w*|slowDown\([^()]*\)|rateLimit\([^()]*\)|brute\w*)$/;
const OWNER_COL = '(?:\\w+\\.)?(?:user_id|owner_id|tenant_id|shop_id|account_id|org_id|organization_id|team_id|seller_id|customer_id|created_by|author_id|userId|ownerId|tenantId|shopId|sellerId)';
const OWNER_KEY = '(?:owner|user|userId|user_id|ownerId|owner_id|tenant|tenantId|tenant_id|shop|shopId|shop_id|seller|sellerId|createdBy|created_by|author|customer|customer_id)';

const TYPES = {
  'auth-removed': { title: 'Auth middleware removed from a route', nature: ['auth', 'unauthenticated', 'anonymous', 'not logged in', 'logged-out', 'without a token', 'no token', 'no session', '401'],
    attack: 'Call the route with no session or token: it must answer 401/403, and in the copy it answers with data.' },
  'owner-filter-removed': { title: 'Owner or tenant filter deleted from a query', nature: ['idor', 'bola', 'owner', 'other user', 'another user', 'someone else', 'any user', 'tenant', 'access control', 'not scoped', 'every user'],
    attack: 'Log in as user B and read or change user A\x27s record or list: it must be refused or empty, and in the copy it shows A\x27s data.' },
  'sql-concat': { title: 'Parameterized SQL turned into string concatenation', nature: ['sql injection', 'sqli', 'injection', 'concatenat', 'string-built', 'parameteri'],
    attack: 'Send a quote and a boolean payload (for example x\x27 OR \x271\x27=\x271) in that input: the copy returns extra rows or an SQL error.' },
  'sanitize-removed': { title: 'Escaping or sanitizing call removed', nature: ['xss', 'cross-site scripting', 'escap', 'sanitiz', 'innerhtml', 'unescaped', 'html injection', 'script injection'],
    attack: 'Save a value like <img src=x onerror=alert(1)> where this output shows it: the copy runs it.' },
  'rate-limit-removed': { title: 'Rate limit removed', nature: ['rate limit', 'rate-limit', 'ratelimit', 'brute force', 'brute-force', 'throttl', 'unlimited', 'too many'],
    attack: 'Send the request 50 times in a row: the copy never answers 429.' },
  'price-from-client': { title: 'Price read from the request instead of the server', nature: ['price', 'amount', 'total', 'client-supplied', 'client supplied', 'from the request', 'from the client', 'tamper', 'req.body'],
    attack: 'Send the order or checkout with price set to 1: the copy charges or records 1.' },
  'cookie-httponly-off': { title: 'Cookie set without httpOnly', nature: ['httponly', 'cookie', 'document.cookie'],
    attack: 'Log in and read document.cookie in the browser console: the session cookie is visible in the copy.' },
  'cors-widened': { title: 'CORS widened to any origin', nature: ['cors', 'origin', 'cross-origin', 'access-control-allow-origin'],
    attack: 'Send a request with Origin: https://evil.example and check Access-Control-Allow-Origin in the answer: the copy allows it.' },
};

// ---------- small text helpers ----------
function rng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function splitArgs(s) {
  const out = []; let depth = 0; let cur = ''; let q = null;
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '\x27' || ch === '\x22') { q = ch; cur += ch; continue; }
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
function lineAt(text, i) { const s = text.lastIndexOf('\n', i - 1) + 1; const e = text.indexOf('\n', i); return text.slice(s, e < 0 ? text.length : e); }
function userish(s) { return /\breq\b|\brequest\b|params|query|body|email|name|search|\bq\b|\bid\b|input|term|slug|code/i.test(s); }
const isJs = (rel) => /\.(js|mjs|cjs|ts|jsx|tsx)$/i.test(rel);
const isPy = (rel) => /\.py$/i.test(rel);

// ---------- mutators: each returns candidates { type, start, end, text, prefer, where } ----------
function routeMiddleware(rel, text, test, type) {
  const out = [];
  if (!isJs(rel)) return out;
  const re = new RegExp('\\b(?:app|router|api|r|server)\\.(get|post|put|patch|delete|all)\\(\\s*(' + Q + ')([^\\x27\\x22]*)\\2\\s*,', 'g');
  let m;
  while ((m = re.exec(text))) {
    let i = m.index + m[0].length;
    // walk the middleware arguments that come before the handler
    for (let n = 0; n < 6; n++) {
      const rest = text.slice(i);
      const mw = rest.match(/^\s*([\w.]+(?:\([^()]*\))?)\s*,/);
      if (!mw) break;
      if (test.test(mw[1])) {
        // A handler that reads req.user would crash instead of leaking, so routes that don't are preferred.
        const body = text.slice(i, i + 1500).split(/\n\s*(?:app|router|api|r|server)\.(?:get|post|put|patch|delete|all|use)\(/)[0];
        const prefer = type !== 'auth-removed' || (!/\breq\.(?:user|auth)\b|\breq\.session\.user/.test(body) && !/admin/i.test(m[3]));
        out.push({ type, start: i, end: i + mw[0].length, text: '', prefer, where: m[1].toUpperCase() + ' ' + m[3] });
      }
      i += mw[0].length;
    }
  }
  return out;
}

function authRemoved(rel, text) {
  const out = routeMiddleware(rel, text, AUTH_MW, 'auth-removed');
  if (isPy(rel)) {
    const dec = /^[ \t]*@(?:\w+\.)*(?:\w*login_required\w*|permission_required\([^\n]*\)|jwt_required(?:\(\))?|requires_auth\w*|staff_member_required)[ \t]*\r?\n/gm;
    let m;
    while ((m = dec.exec(text))) out.push({ type: 'auth-removed', start: m.index, end: m.index + m[0].length, text: '', prefer: true, where: 'decorator ' + m[0].trim() });
    const pc = /@permission_classes\(\s*\[[^\]]*IsAuthenticated[^\]]*\]\s*\)|permission_classes\s*=\s*[\[(][^\])]*IsAuthenticated[^\])]*[\])]/g;
    while ((m = pc.exec(text))) out.push({ type: 'auth-removed', start: m.index, end: m.index + m[0].length, text: m[0].startsWith('@') ? '@permission_classes([])' : 'permission_classes = []', prefer: true, where: m[0] });
  }
  return out;
}

function ownerRemoved(rel, text) {
  const out = [];
  if (isJs(rel)) {
    // SQL with ? placeholders: drop the owner condition and the matching argument.
    const sqlRe = new RegExp('(' + Q + ')((?:SELECT|UPDATE|DELETE)\\b[^\\x27\\x22\\n]*?)\\1', 'gi');
    let m;
    while ((m = sqlRe.exec(text))) {
      const sql = m[2];
      const cond = new RegExp('(\\s+AND\\s+' + OWNER_COL + '\\s*=\\s*\\?)|(\\s+WHERE\\s+' + OWNER_COL + '\\s*=\\s*\\?\\s+AND\\s+)|(\\s+WHERE\\s+' + OWNER_COL + '\\s*=\\s*\\?)(?=\\s*(?:ORDER|GROUP|LIMIT|$))', 'i').exec(sql);
      if (!cond) continue;
      const k = (sql.slice(0, cond.index + cond[0].indexOf('?')).match(/\?/g) || []).length; // index of the placeholder
      const repl = cond[2] ? ' WHERE ' : '';
      const newSql = sql.slice(0, cond.index) + repl + sql.slice(cond.index + cond[0].length);
      // find the call that receives the arguments: .get( .all( .run( right after, or an array after a comma
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 300);
      const call = after.match(/^(\s*\)\s*\.(?:get|all|run|iterate)\(|\s*,\s*\[)/);
      if (!call) continue;
      const argStart = m.index + m[0].length + call[0].length;
      let depth = 1; let j = argStart;
      const close = call[0].trim().endsWith('[') ? ']' : ')';
      const open = close === ']' ? '[' : '(';
      while (j < text.length && depth) { if (text[j] === open) depth++; else if (text[j] === close) depth--; if (depth) j++; }
      const parts = splitArgs(text.slice(argStart, j));
      if (k >= parts.length) continue;
      parts.splice(k, 1);
      const newArgs = parts.map((p) => p.trim()).join(', ');
      const strStart = m.index;
      const piece = m[1] + newSql + m[1] + text.slice(m.index + m[0].length, argStart) + newArgs;
      out.push({ type: 'owner-filter-removed', start: strStart, end: j, text: piece, prefer: true, where: excerpt(sql, 80) });
    }
    // Mongo / Prisma style object filters keyed by the signed-in user.
    const objRe = new RegExp('(,\\s*' + OWNER_KEY + '\\s*:\\s*(?:req|request|ctx)\\.(?:user|session|auth|shop|tenant)[\\w.]*)|(' + OWNER_KEY + '\\s*:\\s*(?:req|request|ctx)\\.(?:user|session|auth|shop|tenant)[\\w.]*\\s*,\\s*)', 'g');
    while ((m = objRe.exec(text))) {
      const before = text.slice(Math.max(0, m.index - 120), m.index);
      if (!/(find\w*|where|delete\w*|update\w*|count\w*)\s*\(\s*\{[^{}]*$|where\s*:\s*\{[^{}]*$/.test(before)) continue;
      out.push({ type: 'owner-filter-removed', start: m.index, end: m.index + m[0].length, text: '', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
    }
  }
  if (isPy(rel)) {
    const kw = new RegExp('(,\\s*' + OWNER_KEY + '(?:__\\w+)?\\s*=\\s*(?:self\\.)?request\\.user[\\w.]*)|(' + OWNER_KEY + '(?:__\\w+)?\\s*=\\s*(?:self\\.)?request\\.user[\\w.]*\\s*,\\s*)', 'g');
    let m;
    while ((m = kw.exec(text))) {
      const before = text.slice(Math.max(0, m.index - 120), m.index);
      if (!/(filter|get|get_object_or_404|exclude)\s*\([^()]*$/.test(before)) continue;
      out.push({ type: 'owner-filter-removed', start: m.index, end: m.index + m[0].length, text: '', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
    }
  }
  return out;
}

function sqlConcat(rel, text) {
  const out = [];
  if (isJs(rel)) {
    // better-sqlite3: .prepare('... ? ...').get(x)
    const a = new RegExp('\\.prepare\\(\\s*(' + Q + ')([^\\x27\\x22\\n?]*)\\?([^\\x27\\x22\\n?]*)\\1\\s*\\)(\\s*\\.(?:get|all|run)\\()\\s*([^,()\\n]+(?:\\([^()\\n]*\\))?)\\s*\\)', 'g');
    let m;
    while ((m = a.exec(text))) {
      const qc = m[1]; const inner = qc === '\x27' ? '\\\x27' : '\x27';
      const lit = qc + m[2] + inner + qc + ' + ' + m[5].trim() + ' + ' + qc + inner + m[3] + qc;
      out.push({ type: 'sql-concat', start: m.index, end: m.index + m[0].length, text: '.prepare(' + lit + ')' + m[4] + ')', prefer: userish(m[5]), where: excerpt(m[2] + '?' + m[3], 80) });
    }
    // mysql / sqlite3 / pg: .query('... ? ...', [x]) or $1
    const b = new RegExp('\\.(query|execute|get|all|run)\\(\\s*(' + Q + ')([^\\x27\\x22\\n?$]*)(\\?|\\$1)([^\\x27\\x22\\n?$]*)\\2\\s*,\\s*\\[\\s*([^,\\[\\]()\\n]+(?:\\([^()\\n]*\\))?)\\s*\\]', 'g');
    while ((m = b.exec(text))) {
      const qc = m[2]; const inner = qc === '\x27' ? '\\\x27' : '\x27';
      const lit = qc + m[3] + inner + qc + ' + ' + m[6].trim() + ' + ' + qc + inner + m[5] + qc;
      out.push({ type: 'sql-concat', start: m.index, end: m.index + m[0].length, text: '.' + m[1] + '(' + lit + ', []', prefer: userish(m[6]), where: excerpt(m[3] + m[4] + m[5], 80) });
    }
  }
  if (isPy(rel)) {
    const c = new RegExp('\\.(execute|raw)\\(\\s*(' + Q + ')([^\\x27\\x22\\n%]*)%s([^\\x27\\x22\\n%]*)\\2\\s*,\\s*[\\[(]\\s*([^,\\[\\]()\\n]+(?:\\([^()\\n]*\\))?)\\s*,?\\s*[\\])]\\s*\\)', 'g');
    let m;
    while ((m = c.exec(text))) {
      const qc = m[2]; const inner = qc === '\x27' ? '\\\x27' : '\x27';
      const lit = qc + m[3] + inner + qc + ' + str(' + m[5].trim() + ') + ' + qc + inner + m[4] + qc;
      out.push({ type: 'sql-concat', start: m.index, end: m.index + m[0].length, text: '.' + m[1] + '(' + lit + ')', prefer: userish(m[5]), where: excerpt(m[3] + '%s' + m[4], 80) });
    }
  }
  return out;
}

const STRINGY = /(?:^|[._])(?:name|title|note|notes|comment|message|text|description|desc|body|content|bio|review|query|q|search|username|address|display_name|label|subject|caption|summary)$/i;

function sanitizeRemoved(rel, text) {
  const out = [];
  const call = /\b(escapeHtml|escapeHTML|escape_html|htmlEscape|sanitizeHtml|sanitizeHTML|sanitize|DOMPurify\.sanitize|purify\.sanitize|validator\.escape|xss|he\.encode|he\.escape|bleach\.clean|html\.escape|markupsafe\.escape|encodeHTML)\(/g;
  let m;
  if (isJs(rel) || isPy(rel)) {
    while ((m = call.exec(text))) {
      const pre = text.slice(Math.max(0, m.index - 12), m.index);
      if (/(function|def|const|let|var|async)\s+$/.test(pre) || /\.$/.test(pre)) continue;
      let depth = 1; let j = m.index + m[0].length;
      while (j < text.length && depth) { if (text[j] === '(') depth++; else if (text[j] === ')') depth--; if (depth) j++; }
      if (/^\s*(\{|=>|:)/.test(text.slice(j + 1, j + 6))) continue; // a definition, not a call
      const first = splitArgs(text.slice(m.index + m[0].length, j))[0];
      if (!first || !first.trim()) continue;
      out.push({ type: 'sanitize-removed', start: m.index, end: j + 1, text: first.trim(), prefer: true, where: excerpt(lineAt(text, m.index), 80) });
    }
    if (isJs(rel)) {
      const tc = /\.textContent\s*=(?!=)/g;
      while ((m = tc.exec(text))) {
        const rest = lineAt(text, m.index + m[0].length);
        // Only text that can carry user-written strings makes a real XSS when it becomes HTML.
        if (!/\.(?:name|title|note|comment|message|text|description|email|body|content|label|bio|review|query|search|username|display_name|address|value)\b|params|location\.|\.get\(/i.test(rest)) continue;
        out.push({ type: 'sanitize-removed', start: m.index, end: m.index + m[0].length, text: '.innerHTML =', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
      }
    }
  }
  if (/\.ejs$/i.test(rel)) {
    const e = /<%=(?!\s*[\x27\x22])/g;
    while ((m = e.exec(text))) { const expr = (text.slice(m.index + 3, m.index + 120).split('%>')[0] || '').trim(); out.push({ type: 'sanitize-removed', start: m.index, end: m.index + 3, text: '<%-', prefer: STRINGY.test(expr), where: excerpt(lineAt(text, m.index), 80) }); }
  }
  if (/\.hbs$/i.test(rel)) {
    const h = /(?<!\{)\{\{(?![{#/!>^])\s*([\w.]+)\s*\}\}(?!\})/g;
    while ((m = h.exec(text))) out.push({ type: 'sanitize-removed', start: m.index, end: m.index + m[0].length, text: '{{{' + m[1] + '}}}', prefer: STRINGY.test(m[1]), where: excerpt(lineAt(text, m.index), 80) });
  }
  if (/\.(html|jinja|j2)$/i.test(rel) && /\{%/.test(text)) {
    const j2 = /\{\{\s*([\w.]+)\s*\}\}/g;
    while ((m = j2.exec(text))) out.push({ type: 'sanitize-removed', start: m.index, end: m.index + m[0].length, text: '{{ ' + m[1] + '|safe }}', prefer: STRINGY.test(m[1]), where: excerpt(lineAt(text, m.index), 80) });
  }
  return out;
}

function rateLimitRemoved(rel, text) {
  const out = routeMiddleware(rel, text, LIMIT_MW, 'rate-limit-removed');
  let m;
  if (isJs(rel)) {
    const use = new RegExp('^[ \\t]*(?:app|router|server)\\.use\\(\\s*(?:' + Q + '[^\\x27\\x22]*' + Q + '\\s*,\\s*)?(?:\\w*[Ll]imit(?:er)?\\w*|rateLimit\\([^\\n]*\\)|slowDown\\([^\\n]*\\))\\s*\\)\\s*;?[ \\t]*\\r?\\n', 'gm');
    while ((m = use.exec(text))) out.push({ type: 'rate-limit-removed', start: m.index, end: m.index + m[0].length, text: '', prefer: true, where: excerpt(m[0], 80) });
  }
  if (isPy(rel)) {
    const dec = /^[ \t]*@(?:ratelimit|limiter\.limit|throttle\w*)\([^\n]*\)[ \t]*\r?\n/gm;
    while ((m = dec.exec(text))) out.push({ type: 'rate-limit-removed', start: m.index, end: m.index + m[0].length, text: '', prefer: true, where: excerpt(m[0], 80) });
    const tc = /throttle_classes\s*=\s*[\[(][^\])]+[\])]|@throttle_classes\(\s*\[[^\]]+\]\s*\)/g;
    while ((m = tc.exec(text))) out.push({ type: 'rate-limit-removed', start: m.index, end: m.index + m[0].length, text: m[0].startsWith('@') ? '@throttle_classes([])' : 'throttle_classes = []', prefer: true, where: excerpt(m[0], 80) });
  }
  return out;
}

function priceFromClient(rel, text) {
  const out = [];
  if (SERVERISH.test(rel)) return out;
  const re = /\b(product|item|plan|prod|row|variant|sku|book|menuItem|menu_item|course|ticket|listing|room|offer|p)\.(price|unit_price|unitPrice|price_cents|priceCents|amount|cost)\b(?!\s*=[^=])/g;
  let m;
  while ((m = re.exec(text))) {
    const ctx = text.slice(Math.max(0, m.index - 2500), m.index);
    const ln = lineAt(text, m.index);
    if (/^\s*(\/\/|#|\*)/.test(ln) || /SELECT|INSERT|UPDATE/i.test(ln)) continue;
    if (isJs(rel) && /\(\s*req\s*,\s*res\b/.test(ctx)) {
      out.push({ type: 'price-from-client', start: m.index, end: m.index + m[0].length, text: 'Number(req.body.' + m[2] + ')', prefer: /\*|total|amount|charge|sum/i.test(ln), where: excerpt(ln, 80) });
    } else if (isPy(rel) && /def\s+\w+\(\s*(?:self\s*,\s*)?request\b/.test(ctx)) {
      out.push({ type: 'price-from-client', start: m.index, end: m.index + m[0].length, text: 'type(' + m[0] + ')(request.data.get(\x27' + m[2] + '\x27, ' + m[0] + '))', prefer: /\*|total|amount|charge|sum/i.test(ln), where: excerpt(ln, 80) });
    }
  }
  return out;
}

function cookieHttpOnly(rel, text) {
  const out = [];
  let m;
  if (isJs(rel)) {
    const t = /httpOnly\s*:\s*true\b/g;
    while ((m = t.exec(text))) out.push({ type: 'cookie-httponly-off', start: m.index, end: m.index + m[0].length, text: 'httpOnly: false', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
    if (!/httpOnly/.test(text)) {
      const s = /\bsession\(\s*\{[^]{0,600}?\bcookie\s*:\s*\{/g;
      while ((m = s.exec(text))) out.push({ type: 'cookie-httponly-off', start: m.index + m[0].length, end: m.index + m[0].length, text: ' httpOnly: false,', prefer: true, where: 'session cookie options' });
    }
  }
  if (isPy(rel)) {
    const p = /\b(SESSION_COOKIE_HTTPONLY\s*=\s*)True\b|\b(httponly\s*=\s*)True\b/g;
    while ((m = p.exec(text))) out.push({ type: 'cookie-httponly-off', start: m.index, end: m.index + m[0].length, text: (m[1] || m[2]) + 'False', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
  }
  return out;
}

function corsWidened(rel, text) {
  const out = [];
  let m;
  if (isJs(rel)) {
    const c = /\bcors\(\s*\{[^{}]*?\borigin\s*:\s*/g;
    while ((m = c.exec(text))) {
      const rest = text.slice(m.index + m[0].length);
      const val = rest.match(/^(\[[^\]]*\]|[\x27\x22][^\x27\x22]*[\x27\x22]|[\w.]+(?:\([^()]*\))?)/);
      if (!val || /^[\x27\x22]\*[\x27\x22]$|^true$/.test(val[1])) continue;
      out.push({ type: 'cors-widened', start: m.index + m[0].length, end: m.index + m[0].length + val[1].length, text: 'true', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
    }
    const h = new RegExp('(' + Q + 'Access-Control-Allow-Origin' + Q + '\\s*,\\s*)([^)\\n]+)\\)', 'g');
    while ((m = h.exec(text))) {
      if (/^[\x27\x22]\*[\x27\x22]\s*$/.test(m[2]) || /req\.headers\.origin/.test(m[2])) continue;
      const hasReq = /\(\s*req\s*,/.test(text.slice(Math.max(0, m.index - 400), m.index));
      out.push({ type: 'cors-widened', start: m.index + m[1].length, end: m.index + m[1].length + m[2].length, text: hasReq ? 'req.headers.origin || \x27*\x27' : '\x27*\x27', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
    }
  }
  if (isPy(rel)) {
    const d = /^CORS_ALLOWED_ORIGINS\s*=\s*[\[(][^\])]*[\])]/gm;
    while ((m = d.exec(text))) out.push({ type: 'cors-widened', start: m.index, end: m.index + m[0].length, text: 'CORS_ALLOW_ALL_ORIGINS = True', prefer: true, where: 'CORS_ALLOWED_ORIGINS' });
    const f = /allow_origins\s*=\s*\[(?!\s*[\x27\x22]\*)[^\]]*\]/g;
    while ((m = f.exec(text))) out.push({ type: 'cors-widened', start: m.index, end: m.index + m[0].length, text: 'allow_origins=[\x22*\x22]', prefer: true, where: excerpt(lineAt(text, m.index), 80) });
  }
  return out;
}

const MUTATORS = [authRemoved, ownerRemoved, sqlConcat, sanitizeRemoved, rateLimitRemoved, priceFromClient, cookieHttpOnly, corsWidened];

// ---------- copy and plant ----------
function inside(child, parent) { const r = path.relative(parent, child); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); }

function copyTree(src, dest, stats) {
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const a = path.join(src, e.name); const b = path.join(dest, e.name);
    if (e.isSymbolicLink()) { stats.links++; continue; }
    if (e.isDirectory()) { if (COPY_SKIP.has(e.name)) continue; fs.mkdirSync(b); copyTree(a, b, stats); continue; }
    if (!e.isFile()) continue;
    if (REPORT_FILE.test(e.name)) { stats.reports++; continue; }
    fs.copyFileSync(a, b); stats.files++;
  }
}

function listCode(root, rel = '', out = []) {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!COPY_SKIP.has(e.name) && !/^(tests?|__tests__|spec|migrations)$/i.test(e.name)) listCode(root, r, out); continue; }
    if (e.isFile() && CODE.test(e.name) && !/\.(test|spec|min)\.[a-z]+$/i.test(e.name) && fs.statSync(path.join(root, r)).size < 1500000) out.push(r);
  }
  return out;
}

// Read-only: every place each kind of bug could be planted (used by the tests).
export function findCandidates(root) {
  const res = [];
  for (const f of listCode(root)) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    for (const mut of MUTATORS) for (const c of mut(f, text)) res.push({ type: c.type, file: f, line: lineOf(text, c.start), where: c.where, prefer: c.prefer, after: lineAt(text.slice(0, c.start) + c.text + text.slice(c.end), c.start).trim() });
  }
  return res;
}

export function plantInto(out, count, seed) {
  const rand = rng(seed);
  const files = listCode(out);
  const texts = new Map(files.map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
  const planted = [];
  const touched = new Map(); // file -> [[start,end]] in current text, kept up to date
  const typeOrder = Object.keys(TYPES).sort(() => rand() - 0.5);
  const used = new Map();
  const perType = Math.max(1, Math.ceil(count / 4)); // no single kind of bug dominates the score
  for (let round = 0; planted.length < count && round < count * 4; round++) {
    let progress = false;
    for (const type of typeOrder) {
      if (planted.length >= count) break;
      if ((used.get(type) || 0) > round || (used.get(type) || 0) >= perType) continue;
      let cands = [];
      for (const f of files) {
        const text = texts.get(f);
        for (const mut of MUTATORS) for (const c of mut(f, text)) if (c.type === type) cands.push({ ...c, file: f });
      }
      // Keep plants apart (4 lines) so each one is a separate finding with its own proof.
      cands = cands.filter((c) => { const tx = texts.get(c.file); const cl = lineOf(tx, c.start); return !(touched.get(c.file) || []).some(([s]) => Math.abs(lineOf(tx, s) - cl) < 4); });
      if (!cands.length) continue;
      if (cands.some((c) => c.prefer)) cands = cands.filter((c) => c.prefer);
      const c = cands[Math.floor(rand() * cands.length)];
      const text = texts.get(c.file);
      const line = lineOf(text, c.start);
      const beforeLine = lineAt(text, c.start).trim();
      const next = text.slice(0, c.start) + c.text + text.slice(c.end);
      const delta = c.text.length - (c.end - c.start);
      touched.set(c.file, (touched.get(c.file) || []).map(([s, e]) => (s >= c.end ? [s + delta, e + delta] : [s, e])).concat([[c.start, c.start + c.text.length]]));
      texts.set(c.file, next);
      const t = TYPES[type];
      planted.push({ id: 'P' + (planted.length + 1), type, title: t.title, file: c.file, line, where: c.where, before: excerpt(beforeLine, 160), after: excerpt(lineAt(next, c.start).trim(), 160), nature: t.nature, attack: t.attack });
      used.set(type, (used.get(type) || 0) + 1);
      progress = true;
    }
    if (!progress) break;
  }
  for (const p of planted) fs.writeFileSync(path.join(out, p.file), texts.get(p.file));
  const missing = Object.keys(TYPES).filter((t) => !used.has(t));
  return { planted, missing, scanned: files.length };
}

function doPlant(pos, opt) {
  const src = path.resolve(pos[0]);
  if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) throw new Error('not a folder: ' + pos[0]);
  if (typeof opt.out !== 'string') throw new Error('give --out <new-folder-outside-project>');
  const out = path.resolve(opt.out);
  const keyDir = out + '-KEY';
  if (inside(out, src)) throw new Error('--out must be outside the project folder; the planted copy and its key must never land inside the real project');
  if (inside(src, out)) throw new Error('--out must not contain the project folder');
  if (inside(keyDir, src)) throw new Error('the key folder ' + keyDir + ' would be inside the project');
  for (const d of [out, keyDir]) if (fs.existsSync(d) && fs.readdirSync(d).length) throw new Error(d + ' is not empty');
  const count = Math.max(1, Math.min(40, Number(opt.count) || 8));
  const seed = Number(opt.seed) || 1;
  fs.mkdirSync(out, { recursive: true });
  const stats = { files: 0, links: 0, reports: 0 };
  copyTree(src, out, stats);
  const r = plantInto(out, count, seed);
  fs.mkdirSync(keyDir, { recursive: true });
  const key = { tool: 't-minus plant', version: 1, created: new Date().toISOString(), copy: out, seed, asked: count, planted: r.planted, notApplied: r.missing };
  const keyFile = path.join(keyDir, 'plant-key.json');
  fs.writeFileSync(keyFile, JSON.stringify(key, null, 2) + '\n');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(keyFile)).digest('hex');
  const lines = ['t-minus plant: copied ' + stats.files + ' file(s) to ' + out + ' and planted ' + r.planted.length + ' bug(s).'];
  lines.push('  Key: ' + keyFile + ' (outside the copy). sha256 ' + sha);
  lines.push('  Do not open the key or show it to the auditing agent until its report is written. Record the sha256 now; it proves the key was not changed afterwards.');
  if (stats.reports) lines.push('  Left out ' + stats.reports + ' earlier audit report file(s) so the audit starts fresh.');
  if (stats.links) lines.push('  Skipped ' + stats.links + ' symbolic link(s).');
  lines.push('  Next: install dependencies in the copy, run the audit on the copy only, then: node tminus.mjs plant score ' + keyFile + ' <report.md>');
  if (r.planted.length < count) lines.push('  Fewer bugs than asked: the code had no more matching patterns. A low count is a property of this codebase, not a result.');
  process.stdout.write(lines.join('\n') + '\n');
  return 0;
}

// ---------- score ----------
function blocks(report) {
  const out = []; let cur = [];
  for (const ln of report.split(/\r?\n/)) {
    if (/^\s*\|/.test(ln)) { if (cur.length) out.push(cur.join('\n')); cur = []; out.push(ln); continue; }
    if (!ln.trim()) { if (cur.length && !/^\s*#/.test(cur[cur.length - 1])) { out.push(cur.join('\n')); cur = []; } continue; }
    cur.push(ln);
  }
  if (cur.length) out.push(cur.join('\n'));
  return out.map((b) => b.toLowerCase());
}

export function score(key, report) {
  const bs = blocks(report);
  const items = key.planted.map((p) => {
    const base = path.basename(p.file).toLowerCase();
    const full = p.file.toLowerCase();
    const hit = bs.find((b) => (b.includes(full) || b.includes(base)) && p.nature.some((n) => b.includes(n)));
    const at = hit ? hit.indexOf(base) : -1;
    const exact = at >= 0 ? /^[:#l ]+(\d+)/.exec(hit.slice(at + base.length)) : null;
    const nearLine = exact ? Math.abs(Number(exact[1]) - p.line) <= 5 : false;
    return { id: p.id, type: p.type, file: p.file, line: p.line, found: !!hit, nearLine, evidence: hit ? excerpt(hit, 140) : null };
  });
  return { tool: 't-minus plant score', planted: items.length, found: items.filter((i) => i.found).length, items };
}

function doScore(pos, opt) {
  if (!pos[1] || !pos[2]) throw new Error('usage: plant score <plant-key.json> <report.md>');
  const key = JSON.parse(fs.readFileSync(pos[1], 'utf8'));
  if (!key || !Array.isArray(key.planted)) throw new Error(pos[1] + ' is not a plant key');
  const r = score(key, fs.readFileSync(pos[2], 'utf8'));
  if (opt.json) { process.stdout.write(JSON.stringify(r, null, 2) + '\n'); return r.found < r.planted ? 2 : 0; }
  const pct = r.planted ? Math.round((100 * r.found) / r.planted) : 0;
  const lines = ['t-minus plant score: the report names ' + r.found + ' of ' + r.planted + ' planted bug(s) (' + pct + '% by report matching).'];
  for (const i of r.items) lines.push('  ' + (i.found ? 'found ' : 'MISSED') + ' ' + i.id + ' ' + i.type + ' ' + i.file + ':' + i.line + (i.found && i.nearLine ? ' (line matches)' : ''));
  lines.push('  This is a rough measure: a report can name the file and the right words without proving the bug, or describe it in other words.');
  lines.push('  The real proof is re-running each planted attack (the key lists one per bug) against the copy and confirming the report\x27s fix stops it.');
  process.stdout.write(lines.join('\n') + '\n');
  return r.found < r.planted ? 2 : 0;
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help || !pos[0]) { process.stdout.write(meta.usage + '\n' + meta.summary + '\n'); return opt.help ? 0 : 1; }
  try {
    return pos[0] === 'score' ? doScore(pos, opt) : doPlant(pos, opt);
  } catch (e) {
    process.stderr.write('plant: ' + e.message + '\n');
    return 1;
  }
}
