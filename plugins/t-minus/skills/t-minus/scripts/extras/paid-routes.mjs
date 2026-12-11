// paid-routes: cost-explosion checks. Static, read-only lead finder.
// Finds routes and handlers that trigger paid third-party calls (AI models, SMS and
// WhatsApp, email, maps and images) and reports, for each: who can call it, rate
// limit, per-user cap, input size limit and whether the paid call runs in a loop.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'paid-routes',
  idea: '#31',
  kind: 'static',
  summary: 'Routes that trigger paid calls (AI, SMS/WhatsApp, email, maps/images): caller, rate limit, caps, input limits, loops',
  usage: 'node tminus.mjs paid-routes <project-dir> [--json]',
};

const JS_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx']);
const SKIP_FILE = /(^|\/)(tests?|__tests__|spec|migrations|fixtures|e2e|mocks?|__mocks__)\/|\.(test|spec)\.\w+$|\.min\.js$/;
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


// ---------- provider detection ----------
const SDKS = [
  ['ai', /^(openai|@anthropic-ai\/sdk|@google\/generative-ai|@google\/genai|replicate|groq-sdk|cohere-ai|@mistralai\/mistralai|together-ai|@ai-sdk\/\w+|ai|@fal-ai\/\w+|@huggingface\/inference|elevenlabs|stability-ai)$/,
    /^(openai|anthropic|google\.generativeai|google\.genai|vertexai|replicate|groq|cohere|mistralai|together|litellm|langchain_openai|langchain_anthropic|elevenlabs|huggingface_hub)\b/],
  ['sms/whatsapp', /^(twilio|@vonage\/server-sdk|vonage|nexmo|messagebird|@messagebird\/\w+|africastalking|plivo|telnyx)$/, /^(twilio|vonage|nexmo|messagebird|africastalking|plivo|telnyx)\b/],
  ['email', /^(nodemailer|@sendgrid\/mail|resend|mailgun\.js|mailgun-js|@aws-sdk\/client-sesv?2?|postmark|@mailchimp\/mailchimp_transactional|mailersend|brevo|@getbrevo\/brevo|sib-api-v3-sdk)$/, /^(sendgrid|resend|mailgun|postmarker|smtplib|mailersend|brevo|sib_api_v3_sdk)\b/],
  ['maps/images', /^(cloudinary|@googlemaps\/[\w-]+|@mapbox\/[\w-]+|imgix-core-js|@imgix\/[\w-]+|@google-cloud\/vision|@aws-sdk\/client-rekognition)$/, /^(cloudinary|googlemaps|imgix|google\.cloud\.vision)\b/],
];
const HOSTS = [
  ['ai', /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|api\.replicate\.com|openrouter\.ai|api\.groq\.com|api\.mistral\.ai|api\.cohere\.(?:ai|com)|api\.together\.xyz|api\.stability\.ai|api\.elevenlabs\.io|api-inference\.huggingface\.co|fal\.run/],
  ['sms/whatsapp', /api\.twilio\.com|graph\.facebook\.com\/[^\x27\x22\x60\s]*messages|rest\.nexmo\.com|api\.nexmo\.com|api\.vonage\.com|api\.fonnte\.com|wablas\.com|zenziva|api\.messagebird\.com|textbelt|wa\.me\/api|whatsapp/i],
  ['email', /api\.sendgrid\.com|api\.resend\.com|api\.mailgun\.net|api\.postmarkapp\.com|api\.brevo\.com|api\.sendinblue\.com|mandrillapp\.com|api\.mailersend\.com/],
  ['maps/images', /maps\.googleapis\.com|api\.mapbox\.com|api\.cloudinary\.com|\.imgix\.net|vision\.googleapis\.com|api\.remove\.bg|places\.googleapis\.com/],
];
// an HTTP call whose target mentions a provider kind (e.g. settings.WHATSAPP_API_URL)
const HTTP_CALL = /\b(?:fetch|axios(?:\.\w+)?|got(?:\.\w+)?|ky(?:\.\w+)?|requests\.(?:get|post|put|patch|request)|httpx\.\w+|session\.(?:post|get)|urllib\.request\.urlopen|urlopen|\$http\.\w+)\s*\(([^)]{0,200})/g;
const KIND_WORDS = [
  ['ai', /\b(OPENAI|ANTHROPIC|GEMINI|CLAUDE|GPT|LLM|COMPLETION|REPLICATE|OPENROUTER|GROQ)\w*/i],
  ['sms/whatsapp', /\w*(WHATSAPP|WA_API|WA_GATEWAY|SMS|FONNTE|WABLAS|TWILIO|OTP_API|ZENZIVA)\w*/i],
  ['email', /\w*(SENDGRID|MAILGUN|RESEND|POSTMARK|BREVO|MAIL_API)\w*/i],
  ['maps/images', /\w*(GOOGLE_MAPS|MAPS_API|MAPBOX|CLOUDINARY|GEOCOD)\w*/i],
];
// lines that spend money once a client exists
const SDK_CALL = /\.(?:chat\.completions|completions|responses|messages|images|embeddings|audio\.\w+|moderations)\.(?:create|generate|stream)\(|\.generateContent(?:Stream)?\(|\bgenerate(?:Text|Object)\(|\bstream(?:Text|Object)\(|\bembed(?:Many)?\(|replicate\.run\(|\.predictions\.create\(|\.sendMail\(|\bsend_mail\(|\bsend_mass_mail\(|EmailMessage\(|EmailMultiAlternatives\(|\.send_message\(|\.sendmail\(|\bsgMail\.send\(|\.emails\.send\(|\.messages\.create\(|\.sms\.send\(|\.send(?:Email|Sms|Template)\(|new\s+Send(?:Raw)?EmailCommand\(|send_email\(|\.uploader\.upload\(|\.geocode\(|\.directions\(|\.placesNearby\(|ChatCompletion\.create\(|\.invoke\(/;

function importsOf(rel, text) {
  // returns [{ spec, kind:'default'|'named', names:[...] , alias }]
  const out = [];
  const js = JS_EXT.has(path.extname(rel));
  if (js) {
    for (const m of text.matchAll(/(?:import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+(\w+))?\s*from\s*|(?:const|let|var)\s+(?:(\w+)|\{([^}]*)\})\s*=\s*(?:await\s+)?(?:require|import)\s*\(\s*)[\x27\x22]([^\x27\x22]+)[\x27\x22]/g)) {
      const alias = m[1] || m[3] || m[4];
      const named = (m[2] || m[5] || '').split(',').map((x) => x.trim().split(/\s+as\s+|\s*:\s*/).pop()).filter(Boolean);
      out.push({ spec: m[6], alias, names: named });
    }
  } else {
    for (const m of text.matchAll(/^\s*from\s+([\w.]+)\s+import\s+\(?([^\n)]+)/gm)) out.push({ spec: m[1], names: m[2].split(',').map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean) });
    for (const m of text.matchAll(/^\s*import\s+([\w.]+)(?:\s+as\s+(\w+))?/gm)) out.push({ spec: m[1], alias: m[2] || m[1] });
  }
  return out;
}

function resolveSpec(fromRel, spec, relSet) {
  if (spec.startsWith('.') && !/^\.+$/.test(spec) && spec.includes('/')) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    for (const c of [base, ...['.js', '.ts', '.mjs', '.cjs', '.tsx', '.jsx'].map((e) => base + e), ...['/index.js', '/index.ts'].map((e) => base + e)]) if (relSet.has(c)) return c;
    return null;
  }
  if (/^[\w.]+$/.test(spec) && !spec.includes('/')) {
    // python dotted module, relative (".x") or absolute ("pkg.mod")
    const dotted = spec.replace(/^\.+/, '');
    if (!dotted) return null;
    const tail = dotted.replace(/\./g, '/');
    const local = spec.startsWith('.') ? path.posix.join(path.posix.dirname(fromRel), tail) : null;
    for (const r of relSet) if (r.endsWith('.py') && (r === ('' + local + '.py') || r === ('' + tail + '.py') || r.endsWith(('/' + tail + '.py')))) return r;
  }
  return null;
}

// top-level and nested function definitions with their bodies
function functionsOf(rel, text) {
  const out = [];
  if (rel.endsWith('.py')) {
    const ls = text.split('\n');
    for (let i = 0; i < ls.length; i++) {
      const m = ls[i].match(/^(\s*)(?:async\s+)?def\s+(\w+)\s*\(/);
      if (m) out.push({ name: m[2], start: i, body: pyBody(ls, i).join('\n'), indent: m[1].length });
    }
  } else {
    const re = /(?:(?:export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)\s*\(|(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:function\b[^(]*\([^)]*\)|\([^)]*\)|\w+)\s*=?>?|^\s*(?:async\s+)?(\w+)\s*\([^)]*\)\s*\{)/gm;
    let m;
    while ((m = re.exec(text))) {
      const name = m[1] || m[2] || m[3];
      if (!name || /^(if|for|while|switch|catch|return|function)$/.test(name)) continue;
      const b = text.indexOf('{', m.index + m[0].length - 1);
      if (b < 0 || b - (m.index + m[0].length) > 80) continue;
      const e = matchEnd(text, b);
      if (e > 0) out.push({ name, start: m.index, body: text.slice(m.index, e + 1) });
    }
  }
  return out;
}

function providersOf(rel, text) {
  // every paid provider the file talks to: [{ kind, how, aliases:Set }]
  const js = JS_EXT.has(path.extname(rel));
  const out = [];
  for (const imp of importsOf(rel, text)) {
    for (const [kind, jsRe, pyRe] of SDKS) {
      if (!(js ? jsRe : pyRe).test(imp.spec)) continue;
      const aliases = new Set([imp.alias, ...(imp.names || [])].filter(Boolean).map((a) => a.split('.').pop()));
      const esc = imp.spec.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
      for (const m of text.matchAll(new RegExp(('(?:const|let|var)?\\s*(\\w+)\\s*=\\s*(?:await\\s+)?(?:new\\s+)?(?:require\\(\\s*[\x27\x22]' + esc + '[\x27\x22]\\s*\\)|[\\w.]*\\b(?:' + ([...aliases].join('|') || '$^') + ')\\b)'), 'g'))) aliases.add(m[1]);
      out.push({ kind, how: imp.spec, aliases });
    }
  }
  if (!js && /from\s+django\.core\.mail\s+import|django\.core\.mail\./.test(text)) out.push({ kind: 'email', how: 'django.core.mail', aliases: new Set() });
  const b3 = !js && text.match(/boto3\.client\(\s*[\x27\x22](ses|sesv2|sns|rekognition)[\x27\x22]/);
  if (b3) out.push({ kind: /ses/.test(b3[1]) ? 'email' : b3[1] === 'sns' ? 'sms/whatsapp' : 'maps/images', how: ('boto3 ' + (b3[1])), aliases: new Set() });
  for (const m of text.matchAll(HTTP_CALL)) {
    let hit = null;
    for (const [kind, re] of HOSTS) if (re.test(m[1])) { hit = { kind, how: ('HTTP ' + (excerpt(m[1], 50))) }; break; }
    if (!hit) for (const [kind, re] of KIND_WORDS) { const w = m[1].match(re); if (w) { hit = { kind, how: ('HTTP to ' + (w[0])) }; break; } }
    if (hit && !out.some((o) => o.how === hit.how)) out.push({ ...hit, aliases: new Set(), http: true });
  }
  if (!out.length) for (const [kind, re] of HOSTS) { const h = text.match(re); if (h && /https?:\/\//.test(text.slice(Math.max(0, h.index - 40), h.index))) { out.push({ kind, how: h[0], aliases: new Set(), http: true }); break; } }
  return out;
}
function providerOf(rel, text) {
  const all = providersOf(rel, text);
  return all.length ? { ...all[0], all } : null;
}
// which provider a matched call belongs to (by the receiver variable), else the first one
function kindOfCall(prov, body, idx, matchText) {
  if (!prov.all || prov.all.length < 2) return prov;
  const root = (body.slice(Math.max(0, idx - 60), idx) + matchText).match(/(\w+)(?:\.\w+)*\.?\w*\($/);
  const recv = (body.slice(Math.max(0, idx - 60), idx + matchText.length).match(/(\w+)\s*(?:\.\s*\w+)*\s*\.?\s*[\w]*\($/) || [])[1];
  for (const p of prov.all) if (recv && p.aliases.has(recv)) return p;
  if (root) for (const p of prov.all) if (p.aliases.has(root[1])) return p;
  if (/^\s*(?:fetch|axios|requests|httpx|got|urlopen)/.test(matchText)) return prov.all.find((p) => p.http) || prov;
  return prov;
}

function paidLineIn(body, prov) {
  if (!prov) return null;
  const m = SDK_CALL.exec(body);
  if (m) return m;
  const h = new RegExp(HTTP_CALL.source).exec(body);
  if (h && (HOSTS.some(([, re]) => re.test(h[1])) || KIND_WORDS.some(([, re]) => re.test(h[1])))) return h;
  return null;
}

const LOOP_JS = /\bfor\s*\(|\.(?:forEach|map|flatMap)\(|while\s*\(/;
function inLoop(body, idx, py) {
  const before = body.slice(0, idx);
  if (py) {
    const ls = before.split('\n'); const cur = body.slice(idx).split('\n')[0];
    const lineIndent = (ls[ls.length - 1].match(/^\s*/) || [''])[0].length;
    for (let i = ls.length - 2; i >= 0; i--) {
      const ind = (ls[i].match(/^\s*/) || [''])[0].length;
      if (ls[i].trim() && ind < lineIndent) { if (/^\s*(for|while)\b/.test(ls[i])) return true; if (/^\s*def\b/.test(ls[i])) return false; }
    }
    return /\bfor\b.+\bin\b/.test(cur);
  }
  // JS: the closest enclosing loop whose block still contains idx
  const re = /\bfor\s*(?:await\s*)?\(|\.(?:forEach|map|flatMap)\(|\bwhile\s*\(/g;
  let m;
  while ((m = re.exec(before))) {
    const open = body.indexOf(m[0].startsWith('.') ? '(' : '(', m.index + (m[0].startsWith('.') ? 1 : 0));
    let end;
    if (m[0].startsWith('.')) end = matchEnd(body, open);
    else { const pe = matchEnd(body, open); const br = body.slice(pe + 1).match(/^\s*\{/); end = br ? matchEnd(body, pe + br[0].length) : body.indexOf('\n', pe); }
    if (end > idx) return true;
  }
  return false;
}

// ---------- routes ----------
function pyViews(files) {
  const urlText = files.filter((f) => /urls\.py$|routes?\.py$/.test(f.rel)).map((f) => f.text).join('\n');
  const pathOf = new Map();
  for (const m of urlText.matchAll(/(?:re_)?path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*(?:[\w]+\.)*(\w+)(?:\.as_view\(\))?/g)) pathOf.set(m[2], m[1]);
  for (const m of urlText.matchAll(/register\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*(?:[\w]+\.)*(\w+)/g)) pathOf.set(m[2], m[1]);
  const out = [];
  for (const { rel, text } of files) {
    const ls = text.split('\n');
    let cls = null;
    for (let i = 0; i < ls.length; i++) {
      const c = ls[i].match(/^class\s+(\w+)\(([^)]*)\):/);
      if (c) { cls = { name: c[1], bases: c[2], line: i, body: pyBody(ls, i).join('\n') }; continue; }
      if (/^\S/.test(ls[i]) && !/^(class|@|#)/.test(ls[i]) && ls[i].trim()) cls = /^def\s/.test(ls[i]) ? null : cls;
      const d = ls[i].match(/^(\s*)(?:async\s+)?def\s+(\w+)\s*\(\s*(self|request|req)?/);
      if (!d) continue;
      const indent = d[1].length;
      if (indent === 0) cls = null;
      const decos = [];
      for (let j = i - 1; j >= 0 && /^\s*@/.test(ls[j]); j--) decos.unshift(ls[j].trim());
      const deco = decos.join('\n');
      const routeDeco = deco.match(/@\w+\.(?:route|get|post|put|patch|delete|api_route)\(\s*[\x27\x22]([^\x27\x22]*)[\x27\x22]/);
      const inViewClass = cls && indent > 0 && /View|ViewSet|APIView|Resource|Handler/.test(cls.bases);
      const isMethodView = inViewClass && (/^(get|post|put|patch|delete|list|create|retrieve|update|partial_update|destroy|perform_create|perform_update)$/.test(d[2]) || /@action/.test(deco));
      const referenced = indent === 0 && pathOf.has(d[2]);
      const decoView = indent === 0 && /@(?:api_view|require_(?:POST|GET|http_methods|safe)|csrf_exempt|login_required)/.test(deco);
      if (!routeDeco && !isMethodView && !referenced && !decoView) continue;
      const p = routeDeco ? routeDeco[1] : referenced ? pathOf.get(d[2]) : inViewClass ? ('' + (pathOf.get(cls.name) ?? cls.name) + (/@action/.test(deco) ? ('/<pk>/' + ((deco.match(/url_path\s*=\s*[\x27\x22]([^\x27\x22]+)/) || [, d[2]])[1])) : '') + ' (' + (d[2]) + ')') : d[2];
      out.push({ rel, line: i + 1, method: (deco.match(/methods\s*=\s*\[\s*[\x27\x22](\w+)/i) || deco.match(/require_(POST|GET)/) || deco.match(/\.(get|post|put|patch|delete)\(/) || [, ''])[1].toUpperCase() || (d[2].match(/^(get|post|put|patch|delete)$/) ? d[2].toUpperCase() : ''), path: p, deco, cls: inViewClass ? cls : null, body: pyBody(ls, i).join('\n'), py: true, fname: d[2] });
    }
  }
  return out;
}

function callerJs(r, text, files) {
  const mids = r.mids.join(' ');
  const before = text.slice(0, text.indexOf(r.body) > 0 ? text.indexOf(r.body) : 0);
  const globalAuth = [...before.matchAll(/\b(?:app|router)\.use\(\s*(?:[\x27\x22\x60]([^\x27\x22\x60]+)[\x27\x22\x60]\s*,\s*)?([^)]*)\)/g)]
    .filter((m) => (!m[1] || r.path.startsWith(m[1])) && /auth|login|session|requireUser|protect|jwt|passport\.authenticate|clerk|verifyToken/i.test(m[2]) && !/session\(\s*\{|cookieSession|express-session/i.test(m[2]))
    .map((m) => m[2]).join(' ');
  const all = ('' + mids + ' ' + globalAuth);
  if (/webhook|callback|notification|\/hooks?\//i.test(r.path)) return { who: 'anonymous', why: 'webhook endpoint (anyone can post to it unless the signature is checked)', webhook: true };
  if (/admin|requireRole\(\s*[\x27\x22](?:admin|superuser)|isAdmin|superuser/i.test(all) || /role\s*!==?\s*[\x27\x22]admin[\x27\x22]\)\s*return/.test(r.body)) return { who: 'admin', why: excerpt(all || 'role check in handler', 40) };
  if (/auth|login|requireUser|protect|jwt|passport|clerk|verifyToken|ensureLoggedIn|isAuthenticated|session|requireStaff|requireOwner|requireMember|withAuth|currentUser/i.test(all)) {
    const role = /staff|owner|member|seller|vendor/i.exec(all);
    return { who: role ? ('signed-in (' + (role[0].toLowerCase()) + ' only)') : 'any signed-in user', why: excerpt(all, 40) };
  }
  if (/if\s*\(\s*!\s*(?:req\.user|req\.session\.\w+|session|user)\b|getServerSession\(|await\s+auth\(\)|currentUser\(\)|auth\.getUser\(|getAuth\(|requireAuth\(/.test(r.body)) return { who: 'any signed-in user', why: 'check inside handler' };
  return { who: 'anonymous', why: 'no auth middleware or check found' };
}

function callerPy(v, settingsText) {
  const deco = v.deco; const cbody = v.cls ? v.cls.body.split(/\n\s+def\s/)[0] : '';
  if (/webhook|notification|callback|hook/i.test(('' + v.path + ' ' + v.fname))) return { who: 'anonymous', why: 'webhook endpoint (anyone can post to it unless the signature is checked)', webhook: true };
  const perms = (deco.match(/permission_classes\(\s*\[([^\]]*)\]/) || cbody.match(/permission_classes\s*=\s*[[(]([^\])]*)/) || [, ''])[1];
  const authDeco = /@(?:login_required|\w*login_required\w*|\w*auth\w*required|staff_member_required|user_passes_test|permission_required|jwt_required|\w*require_auth\w*)/i.test(deco);
  if (/IsAdminUser|staff_member_required|is_superuser|is_staff|superuser/i.test(perms + deco + v.body.slice(0, 400))) return { who: 'admin', why: excerpt(perms || deco, 40) };
  if (perms && !/AllowAny/.test(perms)) {
    const custom = perms.split(',').map((x) => x.trim()).filter((x) => x && !/IsAuthenticated$/.test(x));
    return { who: custom.length ? ('signed-in (' + (custom.join(', ')) + ')') : 'any signed-in user', why: perms };
  }
  if (authDeco || /Depends\(\s*(?:get_current_user|current_user|require_user|auth)/.test(v.body.split('\n')[0] + deco) || /request\.user\.is_authenticated|request\.user\.is_anonymous/.test(v.body.slice(0, 600))) return { who: 'any signed-in user', why: authDeco ? (deco.match(/@\w+/g) || []).join(' ') : 'check inside handler' };
  if (v.cls && /LoginRequiredMixin/.test(v.cls.bases)) return { who: 'any signed-in user', why: 'LoginRequiredMixin' };
  const def = (settingsText.match(/DEFAULT_PERMISSION_CLASSES[\x27\x22]?\s*:\s*[[(]([^\])]*)/) || [, ''])[1];
  if (/api_view|ViewSet|APIView/.test(deco + (v.cls?.bases || '')) && def && !/AllowAny/.test(def)) return { who: 'any signed-in user', why: ('settings default ' + (excerpt(def, 30))) };
  return { who: 'anonymous', why: 'no login decorator, permission class or check found' };
}

function rateLimit(r, text, fnBodies, settingsText) {
  const near = ('' + r.body + '\n' + ((fnBodies || []).join('\n')));
  const spoof = (s) => /x[-_]forwarded[-_]for/i.test(s) && !/trust\s*proxy|ProxyFix|TRUSTED_PROXIES|NUM_PROXIES/i.test(text);
  if (r.py) {
    const cbody = r.cls ? r.cls.body : '';
    if (/@ratelimit|@throttle_classes|@limiter\.limit|@limits\(|throttle_classes\s*=/.test(r.deco + cbody)) return { has: true, how: 'decorator or throttle class' };
    if (/DEFAULT_THROTTLE_CLASSES/.test(settingsText) && /api_view|ViewSet|APIView/.test(r.deco + (r.cls?.bases || ''))) return { has: true, how: 'DRF default throttle' };
  } else {
    const mids = r.mids.join(' ');
    const LIM = /limiter|rateLimit|throttl|slowDown|brute|\w+Limit(?:er)?\b/i;
    if (LIM.test(mids)) return { has: true, how: excerpt(mids, 40) };
    const before = text.slice(0, Math.max(0, text.indexOf(r.body)));
    const g = [...before.matchAll(/\b(?:app|router)\.use\(\s*(?:[\x27\x22\x60]([^\x27\x22\x60]+)[\x27\x22\x60]\s*,\s*)?([^)]*)\)/g)].find((m) => (!m[1] || r.path.startsWith(m[1])) && LIM.test(m[2]) && !/^\s*(?:express|bodyParser)\.\w+\(/.test(m[2]));
    if (g) return { has: true, how: ('app.use(' + (excerpt(g[2], 30)) + ')') };
    if (/\bratelimit\.limit\(|Ratelimit\(|rateLimiter\.consume\(|limiter\.(?:check|consume|limit)\(/i.test(near)) return { has: true, how: 'limiter call in handler' };
  }
  // custom counter: read + write of a counter and a 429 (or "too many")
  if (/429|too many|terlalu banyak/i.test(near) && /(?:cache|redis|store|counter|attempts|hits|count)\w*\.(?:get|incr|set|increment)\(|\bincr\(|count\s*>=?|\+=\s*1|sent\s*>=?/i.test(near)) {
    return { has: true, how: 'custom counter in handler', spoofable: spoof(near) };
  }
  return { has: false };
}

const PLACEHOLDER_FILE = /(^|\/)[\w-]*(mail|sms|whatsapp|wa|notif\w*|otp|messag\w*)[\w-]*\.(js|ts|mjs|cjs|py)$/i;

export async function scan(root) {
  const findings = [];
  const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root, (rel) => (JS_EXT.has(path.extname(rel).toLowerCase()) || rel.endsWith('.py')) && !SKIP_FILE.test(rel))
    .filter((f) => !isHelper(f.rel, f.text) && !/(^|\/)public\/|(^|\/)static\//.test(f.rel));
  const byRel = new Map(files.map((f) => [f.rel, f]));
  const relSet = new Set(byRel.keys());
  const settingsText = files.filter((f) => /settings/.test(f.rel)).map((f) => f.text).join('\n');

  // 1. files that talk to a provider, and their paying functions
  const paid = new Map(); // rel -> { kind, how, fns: Map(name -> origin), placeholder, mock }
  for (const { rel, text } of files) {
    const prov = providerOf(rel, text);
    const fns = functionsOf(rel, text);
    if (prov) {
      const set = new Map();
      for (const f of fns) { const m = paidLineIn(f.body, prov); if (m) set.set(f.name, { loop: inLoop(f.body, m.index, rel.endsWith('.py')) }); }
      paid.set(rel, { ...prov, fns: set, mock: /\bmock|stub|fake|sandbox|_LIVE\b|LIVE_|_MODE\b|DRY_RUN|if\s*\(\s*!?client\s*\)|if\s+not\s+settings\.\w+/i.test(text), text });
    } else if (PLACEHOLDER_FILE.test(rel)) {
      const set = new Map();
      for (const f of fns) if (/send|notify|deliver|dispatch/i.test(f.name) && (f.indent === undefined || f.indent === 0)) set.set(f.name, { loop: false });
      if (set.size) paid.set(rel, { kind: /mail/i.test(rel) ? 'email' : /sms|whatsapp|wa|otp/i.test(rel) ? 'sms/whatsapp' : 'messages', how: 'no provider wired yet', fns: set, placeholder: true, mock: true, text });
    }
  }
  // same-file closure, then cross-file closure through imports
  const exprFor = (rel, text) => {
    const out = []; // [{ re, kind, label, origin }]
    const own = paid.get(rel);
    if (own) for (const n of own.fns.keys()) out.push({ re: new RegExp(('(?<![.\\w])' + n + '\\s*\\(')), kind: own.kind, label: ('' + n + '() (' + rel + ')'), origin: rel, fn: n, placeholder: own.placeholder });
    for (const imp of importsOf(rel, text)) {
      const target = resolveSpec(rel, imp.spec, relSet);
      const p = target && paid.get(target);
      if (!p || !p.fns.size) continue;
      const fnAlt = [...p.fns.keys()].join('|');
      if (imp.alias) out.push({ re: new RegExp(('\\b' + (imp.alias.split('.').pop()) + '\\.(' + fnAlt + ')\\s*\\(')), kind: p.kind, label: ('' + imp.alias + '.<fn>() (' + target + ')'), origin: target, placeholder: p.placeholder });
      for (const n of imp.names || []) if (p.fns.has(n)) out.push({ re: new RegExp(('(?<![.\\w])' + n + '\\s*\\(')), kind: p.kind, label: ('' + n + '() (' + target + ')'), origin: target, fn: n, placeholder: p.placeholder });
    }
    return out;
  };
  for (let round = 0; round < 4; round++) {
    let changed = false;
    for (const { rel, text } of files) {
      const ex = exprFor(rel, text);
      if (!ex.length) continue;
      for (const f of functionsOf(rel, text)) {
        const p = paid.get(rel);
        if (p && p.fns.has(f.name)) continue;
        const hit = ex.find((e) => e.fn !== f.name && e.re.test(f.body.slice(f.body.indexOf('(') + 1)));
        if (!hit) continue;
        if (!paid.has(rel)) paid.set(rel, { kind: hit.kind, how: ('via ' + hit.origin), fns: new Map(), placeholder: hit.placeholder, mock: paid.get(hit.origin)?.mock, text, via: true });
        paid.get(rel).fns.set(f.name, { loop: false });
        changed = true;
      }
    }
    if (!changed) break;
  }

  // 2. routes that reach a paid call
  const routes = [];
  for (const { rel, text } of files) if (JS_EXT.has(path.extname(rel))) for (const r of jsRoutes(rel, text)) routes.push(r);
  routes.push(...pyViews(files.filter((f) => f.rel.endsWith('.py'))));
  let reported = 0;
  for (const r of routes) {
    const f = byRel.get(r.rel);
    const own = paid.get(r.rel);
    if (r.py) r.body = r.body.split('\n').slice(1).join('\n');
    else if (/^\s*(?:export\s+)?(?:async\s+)?function\b|^\s*(?:const|let|var)\s/.test(r.body)) r.body = r.body.slice(r.body.indexOf('{'));
    const hits = [];
    if (own && !own.via && !own.placeholder) {
      const re = new RegExp(SDK_CALL.source, 'g');
      let m;
      while ((m = re.exec(r.body))) { const p = kindOfCall(own, r.body, m.index, m[0]); if (!hits.some((h) => h.idx === m.index)) hits.push({ kind: p.kind, label: ('' + (excerpt(m[0], 40)) + ' (' + p.how + ')'), idx: m.index, origin: r.rel }); }
      if (!hits.length) { const h = paidLineIn(r.body, own); if (h) { const p = kindOfCall(own, r.body, h.index, h[0]); hits.push({ kind: p.kind, label: ('' + (excerpt(h[0], 40)) + ' (' + p.how + ')'), idx: h.index, origin: r.rel }); } }
    }
    for (const e of exprFor(r.rel, f.text)) { const m = e.re.exec(r.body); if (m && !hits.some((h) => h.label === e.label)) hits.push({ ...e, label: e.fn ? e.label : e.label.replace('<fn>', m[1]), idx: m.index }); }
    if (!hits.length) continue;
    const real = hits.filter((h) => !h.placeholder);
    const use = real.length ? real : hits;
    const placeholder = !real.length;
    reported++;
    const fnBodies = functionsOf(r.rel, f.text).filter((fn) => new RegExp(('\\b' + fn.name + '\\s*\\(')).test(r.body)).map((fn) => fn.body);
    const who = r.py ? callerPy(r, settingsText) : callerJs(r, f.text, files);
    const rl = rateLimit(r, f.text, fnBodies, settingsText);
    const provText = use.map((h) => paid.get(h.origin)?.text || '').join('\n');
    const kinds = [...new Set(use.map((h) => h.kind))];
    const isAI = kinds.includes('ai');
    const cap = /quota|credits?\b|usage_?(?:count|limit)|remaining|daily_?limit|monthly_?limit|max_?(?:requests|messages|calls|generations|per_?user)|plan\.\w*limit|tokens_?used|limit_?per_?user/i.test(('' + r.body + '\n' + (fnBodies.join('\n'))));
    const maxTok = /max_tokens|maxTokens|max_output_tokens|maxOutputTokens|max_completion_tokens|max_new_tokens/.test(('' + r.body + '\n' + provText));
    const lenCheck = /\.length\s*>=?\s*\d|len\([^)]*\)\s*>=?\s*\d|max_length|maxLength|\.max\(\s*\d+|\.slice\(\s*0\s*,\s*\d+\)|\[\s*:\s*\d+\s*\]|truncat/i.test(r.body);
    const bodyLimit = (f.text.match(/(?:express|bodyParser)\.(?:json|urlencoded|text|raw)\(\s*\{[^}]*limit\s*:\s*[\x27\x22]?([\w.]+)/) || [])[1];
    const bigBody = bodyLimit && /(\d+)\s*mb/i.test(bodyLimit) && parseInt(bodyLimit, 10) > 1;
    const loop = use.some((h) => inLoop(r.body, h.idx, r.py) || (h.fn && paid.get(h.origin)?.fns.get(h.fn)?.loop)) || /Promise\.all\(\s*\w+\.map\(/.test(r.body);
    const growing = /SELECT\b(?:(?!\bLIMIT\b)[^\x27\x22\x60])*[\x27\x22\x60]\s*\)\s*\.all\(|\.objects\.(?:all|filter)\([^)]*\)(?!\s*\[)/i.test(r.body) && isAI ? ' The prompt is built from stored rows with no LIMIT: its size (and cost) grows with the data.' : '';
    let sigNote = '';
    if (who.webhook) {
      if (/if\s+[\x27\x22]\w*signature\w*[\x27\x22]\s+in\s+\w+\s+and\s+not|if\s*\(\s*\w*(?:sig|signature)\w*\s*&&\s*!/i.test(r.body)) sigNote = ' Signature is checked only when the request includes one: a request without it is processed.';
      else if (!/signature|hmac|verify|constructEvent|x-hub|svix/i.test(r.body)) sigNote = ' No signature check seen in the handler.';
    }
    const anon = who.who === 'anonymous';
    let sev;
    if (placeholder) sev = 'INFO';
    else if (who.who === 'admin') sev = 'INFO';
    else if (anon && (!rl.has || rl.spoofable)) sev = 'HIGH';
    else if (anon) sev = loop ? 'MEDIUM' : 'LOW';
    else if (!rl.has) sev = 'MEDIUM';
    else sev = cap ? 'INFO' : 'LOW';
    const parts = [
      ('caller: ' + who.who + ' (' + who.why + ')'),
      ('rate limit: ' + (rl.has ? ('' + rl.how + (rl.spoofable ? ', keyed on X-Forwarded-For, which the caller can set to a new value each time' : '')) : 'none found')),
      ('per-user cap: ' + (cap ? 'yes' : 'none found')),
      ('input limit: ' + (isAI ? ('' + (maxTok ? 'max_tokens set' : 'no max_tokens') + ', ') : '') + (lenCheck ? 'length check in handler' : 'no length check in handler') + (bigBody ? (', request body limit raised to ' + bodyLimit) : '')),
      ('in a loop: ' + (loop ? 'yes' : 'no')),
    ];
    if (growing) parts.push(growing.trim().replace(/\.$/, ''));
    const onView = r.method === 'GET' && !who.webhook;
    if (onView) parts.push('a GET route, so it runs on every page view, link preview and crawler visit');
    const mockNote = use.some((h) => paid.get(h.origin)?.mock) ? ' A dev/mock switch exists: use it for the burst test.' : '';
    const fix = placeholder
      ? 'When a real provider is wired in, add a rate limit and per-user/per-recipient caps before launch.'
      : [anon && !who.webhook ? 'require sign-in, or add a captcha if the route must stay public (OTP, sign-up)' : '', who.webhook ? 'make the signature check mandatory and de-duplicate events by id' : '',
        !who.webhook && (!rl.has || rl.spoofable) ? ('add a rate limit keyed on ' + (anon ? 'the IP from the trusted proxy setting (not a raw header)' : 'the user id')) : '',
        !cap && !who.webhook ? ('add a per-' + (anon ? (kinds.some((k) => k !== 'ai') ? 'recipient' : 'IP') : 'user') + ' daily cap') : '',
        kinds.includes('sms/whatsapp') && anon && !who.webhook ? 'only send to numbers already registered or in allowed country codes' : '', isAI && !maxTok ? 'set max_tokens' : '', !lenCheck && (isAI || kinds.includes('email')) ? 'reject inputs over a set length' : '',
        loop ? 'cap the number of items per request' : '', onView ? 'cache the result for identical input' : '', 'set a spend limit and billing alert with the provider'].filter(Boolean).join('; ') + '.';
    add(sev, r.rel, r.line,
      ('[' + (kinds.join('+')) + (placeholder ? ', no provider yet' : '') + '] ' + (r.method ? ('' + r.method + ' ') : '') + r.path + ' -> ' + (use.map((h) => h.label).join(', ')) + '. ' + (parts.join('; ')) + '.' + sigNote + mockNote), fix);
  }

  // 3. paid providers no route reaches (jobs, scripts, or routes the parser missed)
  for (const [rel, p] of paid) {
    if (p.via || p.placeholder) continue;
    const used = findings.some((x) => x.what.includes(rel) || x.file === rel);
    if (!used) notes.push(('' + rel + ' calls a paid ' + p.kind + ' provider (' + p.how + ') but no route was traced to it: check which jobs, scripts or routes call ' + ([...p.fns.keys()].slice(0, 4).join(', ') || 'it') + '.'));
  }
  if (!paid.size) notes.push('No paid provider SDK or API host found. Check package.json / requirements for providers this scan does not know.');
  else if (!reported) notes.push('Paid providers found, but no route was traced to them; follow the calls by hand.');
  notes.push('Prices are not looked up here: use references/unit-economics.md for the per-call price, and the checklist for the burst test and the worst-night bill.');
  return { title: 'paid-routes (cost-explosion check)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write(('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
