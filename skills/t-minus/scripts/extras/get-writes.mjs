// get-writes: GET and HEAD routes that change something (database writes, deletes,
// sending mail, marking verified / unsubscribed / accepted / paid, signing someone in).
// Mail scanners, link previews and prefetchers open every link in an email, so a GET
// that acts is triggered without the person ever clicking. Static and read-only.
// Also exports handlers(files): the route handler list that spam-relay and
// logout-leftovers reuse.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'get-writes',
  idea: '#260',
  kind: 'static',
  summary: 'GET/HEAD routes that write, delete, send mail or sign in (email link scanners trigger them); emailed-link routes marked high',
  usage: 'node tminus.mjs get-writes <project-dir> [--json]',
};

const CODE = /\.(m?js|cjs|jsx|tsx?|py)$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|migrations|fixtures?|scripts\/extras)\//i;
const RECV = /^(app|server|api|fastify|r|route|routes|router|\w+Router|\w+_router|\w+Routes)$/;

// ---------- JS helpers
function skipStr(t, i) {
  const q = t[i];
  for (let j = i + 1; j < t.length; j++) {
    if (t[j] === '\\') { j++; continue; }
    if (q === '\x60' && t[j] === '$' && t[j + 1] === '{') { j = matchClose(t, j + 1); continue; }
    if (t[j] === q) return j;
    if (q !== '\x60' && t[j] === '\n') return j;
  }
  return t.length;
}
export function matchClose(t, open) {
  let depth = 0;
  for (let i = open; i < t.length; i++) {
    const c = t[i];
    if (c === '/' && t[i + 1] === '/') { const e = t.indexOf('\n', i); if (e < 0) return t.length; i = e; continue; }
    if (c === '/' && t[i + 1] === '*') { const e = t.indexOf('*/', i + 2); if (e < 0) return t.length; i = e + 1; continue; }
    if (c === '\x27' || c === '\x22' || c === '\x60') { i = skipStr(t, i); continue; }
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return i; }
  }
  return t.length;
}
function splitTop(s) {
  const out = []; let depth = 0; let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\x27' || c === '\x22' || c === '\x60') { const e = skipStr(s, i); cur += s.slice(i, e + 1); i = e; continue; }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
export function jsFunction(text, name) {
  const re = new RegExp('(?:function\\s+' + name + '\\s*\\(|\\b' + name + '\\s*[:=]\\s*(?:async\\s*)?(?:function\\b[^(]*\\(|\\([^)]*\\)\\s*=>|\\w+\\s*=>)|^\\s*(?:async\\s+)?' + name + '\\s*\\([^)]*\\)\\s*\\{)', 'm');
  const m = re.exec(text);
  if (!m) return null;
  const brace = text.indexOf('{', m.index + m[0].length - 1);
  if (brace < 0 || brace - (m.index + m[0].length) > 200) return null;
  return { body: text.slice(m.index, matchClose(text, brace) + 1), index: m.index };
}

// ---------- Python helpers
export function pyBlock(ls, start) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length;
  const out = [ls[start]];
  for (let i = start + 1; i < Math.min(ls.length, start + 150); i++) {
    const ln = ls[i];
    if (ln.trim() && (ln.match(/^\s*/) || [''])[0].length <= indent && !/^\s*[)\]}]/.test(ln)) break;
    out.push(ln);
  }
  return out.join('\n');
}
export function pyDef(text, name) {
  const ls = text.split('\n');
  const i = ls.findIndex((ln) => new RegExp('^\\s*(?:async\\s+)?def\\s+' + name + '\\s*\\(').test(ln));
  if (i < 0) return null;
  let d = i; while (d > 0 && /^\s*@/.test(ls[d - 1])) d--;
  return { body: pyBlock(ls, i), deco: ls.slice(d, i).join('\n'), line: i + 1 };
}
function pyClass(text, name) {
  const ls = text.split('\n');
  const i = ls.findIndex((ln) => new RegExp('^class\\s+' + name + '\\b').test(ln));
  return i < 0 ? null : { body: pyBlock(ls, i), line: i + 1 };
}
function pyMethods(deco) {
  const ms = new Set();
  if (/@require_POST/.test(deco)) ms.add('POST');
  if (/@require_GET|@require_safe/.test(deco)) ms.add('GET');
  for (const d of deco.matchAll(/@(?:require_http_methods|api_view)\(\s*\[([^\]]*)\]/g)) for (const x of d[1].matchAll(/[\x27\x22](\w+)[\x27\x22]/g)) ms.add(x[1].toUpperCase());
  if (/@api_view\(\s*\)/.test(deco)) ms.add('GET');
  return ms.size ? [...ms] : ['ANY'];
}

// Part of a handler that a GET request runs: drop blocks guarded by a non-GET method check.
export function getPart(body, py) {
  if (py) {
    if (/if\s+request\.method\s*!=\s*[\x27\x22](POST|PUT|PATCH|DELETE)[\x27\x22]\s*:\s*\n\s*(return|raise)/.test(body)) return '';
    const ls = body.split('\n'); const keep = [];
    for (let i = 0; i < ls.length; i++) {
      if (/^\s*(el)?if\s+request\.method\s*(==\s*[\x27\x22](POST|PUT|PATCH|DELETE)|in\s*\(\s*[\x27\x22](POST|PUT|PATCH|DELETE))/.test(ls[i])) {
        const blk = pyBlock(ls, i).split('\n').length; i += blk - 1; continue;
      }
      keep.push(ls[i]);
    }
    return keep.join('\n');
  }
  if (/if\s*\(\s*req\.method\s*!==?\s*[\x27\x22](POST|PUT|PATCH|DELETE)[\x27\x22]\s*\)\s*(\{\s*)?return/.test(body)) return '';
  let out = body; let m;
  const re = /if\s*\(\s*req\.method\s*===?\s*[\x27\x22](POST|PUT|PATCH|DELETE)[\x27\x22][^)]*\)\s*\{/g;
  while ((m = re.exec(out))) { const end = matchClose(out, m.index + m[0].length - 1); out = out.slice(0, m.index) + out.slice(end + 1); re.lastIndex = m.index; }
  return out;
}

// One level of local helper calls (markPaid(orderId) -> its body), so writes in helpers count.
function withHelpers(text, body, py) {
  const extra = [];
  const seen = new Set();
  for (const m of body.matchAll(/(?<![.\w])([A-Za-z_]\w{2,})\s*\(/g)) {
    const n = m[1];
    if (seen.has(n) || /^(if|for|while|return|function|async|await|require|switch|catch|print|len|str|int|float|dict|list|set|super|isinstance|getattr|setattr|range|render|redirect|get_object_or_404)$/.test(n)) continue;
    seen.add(n);
    const f = py ? pyDef(text, n) : jsFunction(text, n);
    if (f && !body.includes(f.body)) extra.push(f.body);
    if (extra.length >= 6) break;
  }
  return body + '\n' + extra.join('\n');
}

export function handlers(files) {
  const out = [];
  const js = files.filter((f) => /\.(m?js|cjs|jsx|tsx?)$/i.test(f.rel));
  for (const f of js) {
    const t = f.text;
    for (const m of t.matchAll(/\b([A-Za-z_$][\w$]*)\.(get|head|post|put|patch|delete|del|all)\(\s*([\x27\x22\x60])(\/[^\x27\x22\x60]*)\3/g)) {
      if (!RECV.test(m[1])) continue;
      const open = m.index + m[0].indexOf('(');
      const close = matchClose(t, open);
      const argsText = t.slice(open + 1, close);
      const parts = splitTop(argsText).slice(1);
      let body = argsText;
      const last = parts[parts.length - 1] || '';
      if (/^[\w$.]+$/.test(last)) {
        const nm = last.split('.').pop();
        let def = jsFunction(t, nm);
        if (!def) for (const g of js) { def = jsFunction(g.text, nm); if (def) break; }
        if (def) body += '\n' + def.body;
      }
      const method = m[2] === 'del' ? 'DELETE' : m[2] === 'all' ? 'ANY' : m[2].toUpperCase();
      out.push({ method, path: m[4], file: f.rel, line: lineOf(t, m.index), body: withHelpers(t, body, false), middleware: parts.slice(0, -1).join(', '), name: /^[\w$.]+$/.test(last) ? last : '', fw: 'express' });
    }
    for (const m of t.matchAll(/\.route\(\s*\{/g)) {
      const close = matchClose(t, m.index + m[0].length - 1);
      const obj = t.slice(m.index, close + 1);
      const url = /\burl\s*:\s*[\x27\x22\x60](\/[^\x27\x22\x60]*)/.exec(obj);
      const meth = /\bmethod\s*:\s*\[?\s*[\x27\x22](\w+)/.exec(obj);
      if (url) out.push({ method: meth ? meth[1].toUpperCase() : 'GET', path: url[1], file: f.rel, line: lineOf(t, m.index), body: withHelpers(t, obj, false), middleware: '', name: '', fw: 'fastify' });
    }
    const app = /(?:^|\/)(?:src\/)?app\/(.*)\/route\.(?:m?js|tsx?)$/.exec(f.rel);
    if (app) {
      for (const m of t.matchAll(/export\s+(?:async\s+)?function\s+(GET|HEAD|POST|PUT|PATCH|DELETE)\s*\(/g)) {
        const brace = t.indexOf('{', m.index + m[0].length);
        out.push({ method: m[1], path: '/' + app[1].replace(/\([^)]*\)\//g, ''), file: f.rel, line: lineOf(t, m.index), body: withHelpers(t, t.slice(m.index, matchClose(t, brace) + 1), false), middleware: '', name: m[1], fw: 'next' });
      }
    }
    const pages = /(?:^|\/)(?:src\/)?pages\/(api\/.*)\.(?:m?js|tsx?)$/.exec(f.rel);
    if (pages && /export\s+default/.test(t)) out.push({ method: 'ANY', path: '/' + pages[1].replace(/\/index$/, ''), file: f.rel, line: 1, body: withHelpers(t, t, false), middleware: '', name: 'handler', fw: 'next' });
  }
  const py = files.filter((f) => f.rel.endsWith('.py'));
  for (const f of py) {
    const ls = f.text.split('\n');
    ls.forEach((ln, i) => {
      const m = /^\s*@(\w+)\.(route|get|post|put|patch|delete|api_route)\(\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]([^\n]*)/.exec(ln);
      if (!m) return;
      const d = ls.findIndex((x, j) => j > i && /^\s*(?:async\s+)?def\s/.test(x));
      if (d < 0) return;
      let ms = m[2] === 'route' || m[2] === 'api_route' ? ((/methods\s*=\s*\[([^\]]*)\]/.exec(m[4]) || [])[1] || '\x27GET\x27').match(/\w+/g).map((x) => x.toUpperCase()) : [m[2].toUpperCase()];
      out.push({ method: ms.join(','), path: m[3], file: f.rel, line: i + 1, body: withHelpers(f.text, pyBlock(ls, d), true), middleware: ls.slice(i, d).join(' '), name: (/def\s+(\w+)/.exec(ls[d]) || [])[1] || '', fw: 'flask', py: true });
    });
  }
  // Django urls.py
  const prefix = new Map();
  for (const f of py.filter((x) => /urls\.py$/.test(x.rel))) for (const m of f.text.matchAll(/path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*include\(\s*[\x27\x22]([\w.]+)[\x27\x22]/g)) prefix.set(m[2].replace(/\./g, '/') + '.py', m[1]);
  for (const f of py.filter((x) => /urls\.py$/.test(x.rel))) {
    const pre = prefix.get(f.rel) || prefix.get(f.rel.split('/').slice(-2).join('/')) || '';
    const dir = path.dirname(f.rel);
    for (const m of f.text.matchAll(/\b(?:re_)?path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*([\w.]+)(\.as_view\(\))?/g)) {
      if (/^include$|^admin$/.test(m[2])) continue;
      const parts = m[2].split('.'); const nm = parts.pop(); const mod = parts.pop() || 'views';
      const target = py.find((x) => x.rel === (dir === '.' ? '' : dir + '/') + mod + '.py') || py.find((x) => x.rel.endsWith('/' + mod + '.py') && (m[3] ? pyClass(x.text, nm) : pyDef(x.text, nm)));
      if (!target) continue;
      const route = ('/' + pre + m[1]).replace(/\/+/g, '/');
      if (m[3]) {
        const c = pyClass(target.text, nm);
        if (!c) continue;
        const cls = c.body.split('\n');
        cls.forEach((ln, j) => { const mm = /^\s+def\s+(get|post|put|patch|delete|head)\s*\(/.exec(ln); if (mm) out.push({ method: mm[1].toUpperCase(), path: route, file: target.rel, line: c.line + j, body: withHelpers(target.text, pyBlock(cls, j), true), middleware: '', name: nm + '.' + mm[1], fw: 'django', py: true }); });
        continue;
      }
      const def = pyDef(target.text, nm);
      if (def) out.push({ method: pyMethods(def.deco).join(','), path: route, file: target.rel, line: def.line, body: withHelpers(target.text, def.body, true), middleware: def.deco, name: nm, fw: 'django', py: true });
    }
  }
  // DRF @action(methods=['get']) on viewsets
  for (const f of py) for (const m of f.text.matchAll(/@action\(([^)]*)\)\s*\n\s*def\s+(\w+)/g)) {
    const ms = ((/methods\s*=\s*\[([^\]]*)\]/.exec(m[1]) || [])[1] || '\x27get\x27').match(/\w+/g).map((x) => x.toUpperCase());
    const d = pyDef(f.text, m[2]);
    if (d) out.push({ method: ms.join(','), path: '(action ' + ((/url_path\s*=\s*[\x27\x22]([^\x27\x22]+)/.exec(m[1]) || [])[1] || m[2]) + ')', file: f.rel, line: d.line, body: withHelpers(f.text, d.body, true), middleware: '', name: m[2], fw: 'drf', py: true });
  }
  return out;
}

// ---------- what a body does
const SQLW = /\b(INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE\s+[\w.\x22\x60]+\s+SET|DELETE\s+FROM|REPLACE\s+INTO|TRUNCATE)\b/i;
const ORMW = /\.(create|insert|insertOne|insertMany|updateOne|updateMany|upsert|deleteOne|deleteMany|destroy|save|increment|decrement|findByIdAndUpdate|findOneAndUpdate|findByIdAndDelete|findOneAndDelete|bulkCreate|bulkWrite|get_or_create|update_or_create|bulk_create|bulk_update)\(|\.(update|delete|remove)\(\s*[{\w)]|db\.session\.(add|delete|commit)\(|\.set_password\(|fs\.(writeFile|unlink|rm)\w*\(|os\.remove\(/;
const NOT_DB = /createHash|createHmac|createElement|Object\.create|createServer|createReadStream|\.digest\(|sessionCache|cache\.(delete|set)|Map\(|searchParams|headers\.(delete|set)|classList|URLSearchParams/;
export const MAIL = /\b(sendMail|send_mail|send_mass_mail|EmailMessage|EmailMultiAlternatives|mail(?:er)?\.send\w*|transporter\.\w+|resend\.emails\.send|sgMail\.send|postmark\w*\.send\w*|mailgun\w*\.\w+|send_whatsapp|sendWhatsApp|sendWhatsapp|send_sms|sendSms|sendSMS|twilio\w*\.messages\.create|client\.messages\.create|send_email|sendEmail|send_otp|sendOtp)\b/;
const SIGNIN = /\blogin\(\s*request|\breq\.login\(|req\.session\.\w+\s*=|request\.session\[[^\]]+\]\s*=|\bstartSession\(|\bcreateSession\(|\bsignIn\(|res\.cookie\(\s*[\x27\x22](?:sid|session|token|auth)|Set-Cookie[\x27\x22]\s*,\s*[\x60\x27\x22](?:sid|session|token)=\$|jwt\.sign\(/;
const SIGNOUT = /\blogout\(\s*request|\breq\.logout\(|req\.session\.destroy|Max-Age=0|clearCookie\(/;
const EMAIL_LINK = /verif|confirm|unsub|opt-?out|magic|token|accept|invite|cancel|reset|activat|approve|decline|login-?link|sign-?in-?link|subscribe/i;
const MONEY = /\bpaid\b|payout|refund|points|balance|credit|wallet|status\s*=\s*[\x27\x22]paid|charge|\bpay(?:ment)?_?(?:status)?\b/i;
const COUNTER = /views?\s*\+\s*1|view_count|views_count|last_seen|last_login|visit/i;

export function effects(body) {
  const lines = body.split('\n').filter((ln) => !/^\s*(\/\/|#|\*)/.test(ln));
  const out = { write: [], mail: [], signin: false, signout: false, money: false, counter: false };
  for (const ln of lines) {
    if (SQLW.test(ln) || (ORMW.test(ln) && !NOT_DB.test(ln))) { out.write.push(ln.trim()); if (MONEY.test(ln)) out.money = true; if (COUNTER.test(ln)) out.counter = true; }
    if (MAIL.test(ln)) out.mail.push(ln.trim());
    if (SIGNIN.test(ln)) out.signin = true;
    if (SIGNOUT.test(ln)) out.signout = true;
  }
  return out;
}

export async function scan(root) {
  const findings = []; const notes = [];
  const files = textFiles(root, (rel) => CODE.test(rel) && !SKIP.test(rel) && !/\.(test|spec)\.\w+$/.test(rel));
  const hs = handlers(files);
  const seen = new Set();
  let gets = 0;
  for (const h of hs) {
    const ms = h.method.split(',');
    if (!ms.some((m) => ['GET', 'HEAD', 'ANY'].includes(m))) continue;
    gets++;
    const part = ms.length > 1 || ms.includes('ANY') ? getPart(h.body, !!h.py) : h.body;
    const e = effects(part);
    if (!e.write.length && !e.mail.length && !e.signin && !e.signout) continue;
    const key = h.file + ':' + h.line;
    if (seen.has(key)) continue; seen.add(key);
    const label = h.method + ' ' + h.path + (h.name && !h.name.includes('(') ? ' (' + h.name + ')' : '');
    const did = [];
    if (e.write.length) did.push('writes: ' + excerpt(e.write[0], 70));
    if (e.mail.length) did.push('sends a message: ' + excerpt(e.mail[0], 60));
    if (e.signin) did.push('signs someone in');
    if (e.signout && !e.write.length && !e.signin) did.push('signs the visitor out');
    const anyMethod = ms.includes('ANY') ? ' (the view answers any method, so a GET runs this too)' : '';
    const linkish = EMAIL_LINK.test(h.path + ' ' + h.name);
    const oauth = /callback|oauth|sso/i.test(h.path) && e.signin && !e.write.length;
    let sev = 'MEDIUM'; let tag = '';
    if (oauth) { sev = 'INFO'; tag = '[oauth callback] '; }
    else if (linkish && (e.write.length || e.signin || e.mail.length)) { sev = 'HIGH'; tag = '[email link] '; }
    else if (e.money) { sev = 'HIGH'; tag = '[money] '; }
    else if (e.signin) { sev = 'HIGH'; tag = '[sign-in] '; }
    else if (!e.write.length && !e.mail.length && e.signout) { sev = 'LOW'; tag = '[sign-out] '; }
    else if (e.counter && e.write.every((w) => COUNTER.test(w))) { sev = 'LOW'; tag = '[counter] '; }
    const fix = sev === 'LOW' && tag === '[sign-out] '
      ? 'Sign out on POST (a form button with the CSRF token); a GET link can be fired by any page or prefetcher and logs people out.'
      : sev === 'INFO' ? 'Normal for OAuth: check the state parameter is checked and single-use.'
        : 'Make the GET show a confirm page with a button that POSTs (carry the token in a hidden field) and do the change only on POST. Email scanners, link previews and browser prefetch open every GET link.' + (e.money ? ' For payments, mark paid only from the provider webhook or a server-side status check, never from a return URL.' : '');
    findings.push({ sev, file: h.file, line: h.line, what: tag + label + ' ' + did.join('; ') + anyMethod, fix });
  }
  if (!hs.length) notes.push('No route handlers found (Express, Koa, Fastify, Next.js, Flask, FastAPI, Django). Other frameworks: list GET handlers by hand.');
  else notes.push('Read ' + hs.length + ' handlers, ' + gets + ' answer GET/HEAD. Middleware that writes on every GET (sessions, referral cookies, visit logs) is not counted: check it by hand.');
  return { title: 'get-writes (GET routes that change state)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
