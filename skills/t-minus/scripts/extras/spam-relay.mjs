// spam-relay: routes that send an email, SMS or WhatsApp message to an address or number
// taken from the request (invite, share, gift, contact, copy-to-self, OTP, welcome mail).
// Spammers use these to send their text from your domain, and SMS/WhatsApp ones are used
// for toll fraud (SMS pumping). Notes whether the person's own text or links go into the
// message and whether any limit is visible. Static and read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, excerpt } from './_lib.mjs';
import { handlers, matchClose, MAIL } from './get-writes.mjs';

export const meta = {
  name: 'spam-relay',
  idea: '#257',
  kind: 'static',
  summary: 'Routes that email/SMS/WhatsApp an address or number from the request: free text or links in the message, limits seen nearby',
  usage: 'node tminus.mjs spam-relay <project-dir> [--json]',
};

const CODE = /\.(m?js|cjs|jsx|tsx?|py)$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|migrations|fixtures?|scripts\/extras)\//i;
const SMS = /whatsapp|sms|twilio|messages\.create|otp|wa_|vonage|nexmo/i;
const LIMIT = /rateLimit|rate_limit|ratelimit|RateLimiter|limiter|throttle|slowDown|@ratelimit|throttle_classes|Throttle|(?<![\w.])cache\.(?:get|incr|add)\(|redis\.\w*incr|\.incr\(|count\(\)\s*>=?|\.count\(\s*\)\s*[><]=?|per_?hour|per_?day|daily_?limit|max_?per|quota/i;
const ROLE = /requireAuth|requireUser|requireLogin|auth\b|authenticate|login_required|IsAuthenticated|isAuthenticated|requireStaff|requireAdmin|requireRole|IsAdminUser|permission_classes|_json_login_required|protect|verifyToken|withAuth/;
const PROFILE_TEXT = /\b(?:req\.user|request\.user|ctx\.state\.user|user|me|profile|sender|inviter)\.(?:name|full_name|first_name|last_name|display_name|displayName|username|company|shop_name|bio|message|note)\b/;

function taintNames(body, py) {
  const names = new Set();
  const SRC = py
    ? /request\.(?:data|POST|GET|query_params|json|form|args|values|get_json\(\)|body)|json\.loads\(\s*request\.body|\bbody\(\s*request\s*\)/
    : /\breq\.(?:body|query|params)|ctx\.request\.(?:body|query)|ctx\.(?:query|params)|request\.(?:body|query)|await\s+(?:req|request)\.(?:json|formData)\(\)|searchParams\.get\(|formData\.get\(/;
  const exprOf = (rhs) => SRC.test(rhs) || [...names].some((n) => new RegExp('(^|[^\\w.])' + n + '\\b').test(rhs));
  for (let pass = 0; pass < 3; pass++) {
    if (!py) {
      for (const m of body.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*([^;\n]+)/g)) if (exprOf(m[2])) for (const part of m[1].split(',')) { const n = part.split(':').pop().split('=')[0].trim(); if (/^\w+$/.test(n)) names.add(n); }
      for (const m of body.matchAll(/(?:const|let|var)?\s*\b(\w+)\s*=\s*([^;\n=][^;\n]*)/g)) if (!/^(if|return)$/.test(m[1]) && exprOf(m[2])) names.add(m[1]);
    } else {
      for (const m of body.matchAll(/^\s*([\w, ]+?)\s*=\s*([^=\n][^\n]*)$/gm)) if (exprOf(m[2])) for (const n of m[1].split(',')) if (/^\w+$/.test(n.trim())) names.add(n.trim());
    }
  }
  return { names, SRC };
}

function callArgs(body, idx) {
  const open = body.indexOf('(', idx);
  if (open < 0) return [];
  const inner = body.slice(open + 1, matchClose(body, open));
  const out = []; let depth = 0; let cur = '';
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export async function scan(root) {
  const findings = []; const notes = [];
  const files = textFiles(root, (rel) => CODE.test(rel) && !SKIP.test(rel) && !/\.(test|spec)\.\w+$/.test(rel));
  const byRel = new Map(files.map((f) => [f.rel, f.text]));
  const hs = handlers(files);
  const seen = new Set();
  let senders = 0;
  for (const h of hs) {
    const { names, SRC } = taintNames(h.body, !!h.py);
    const isT = (s) => SRC.test(s) || [...names].some((n) => new RegExp('(^|[^\\w.])' + n + '\\b').test(s));
    const re = new RegExp(MAIL.source, 'g');
    let m;
    while ((m = re.exec(h.body))) {
      const lineStart = h.body.lastIndexOf('\n', m.index) + 1;
      if (/^\s*(\/\/|#)/.test(h.body.slice(lineStart, m.index))) continue;
      senders++;
      const a = callArgs(h.body, m.index);
      if (!a.length) continue;
      let to = a[0];
      const obj = /^\{/.test(to) ? to : '';
      if (obj) to = ((/(?:[{,]\s*)(?:to|target|recipient|phone|number)\s*:\s*([^,}]+)/.exec(obj) || [])[1] || ((/[{,]\s*(to|recipient|phone|email)\s*(?=[,}])/.exec(obj) || [])[1]) || '');
      const kw = a.find((x) => /^(to|recipient_list|recipients|target|phone)\s*=/.test(x));
      if (kw) to = kw.split('=').slice(1).join('=');
      if (!to) continue;
      const base = (/^\s*(\w+)(?:\.\w+)*\.(?:email|phone|mobile|number)\s*$/.exec(to) || [])[1];
      const lookup = base && new RegExp('\\b' + base + '\\s*=\\s*[^\\n]*(?:\\.get\\(|\\.first\\(|find\\w*\\(|objects\\.|prepare\\(|query\\(|select|fetch\\w*\\(|get_object_or_404)').test(h.body);
      if (lookup && /webhook|notification|callback|ipn|hook/i.test(h.path + ' ' + h.name)) continue;
      const own = /\b(?:req\.user|request\.user|ctx\.state\.user|session\.user|currentUser|current_user)\b/.test(to);
      const tainted = !lookup && isT(to);
      const existing = !own && (lookup || (!tainted && /\b(?:user|account|customer|member|owner)\.(?:email|phone|mobile)\b/.test(to)));
      if (!tainted && !existing) continue;
      const key = h.file + ':' + m[0] + ':' + to;
      if (seen.has(key)) continue; seen.add(key);
      const msgParts = obj ? [obj.replace(/([{,]\s*)(?:to|target|recipient)\s*(?::\s*[^,}]+)?(?=[,}])/, '$1')] : a.slice(1);
      const msg = msgParts.join(' ');
      const free = [];
      for (const n of names) if (new RegExp('(^|[^\\w.])' + n + '\\b').test(msg) && n !== to.trim()) free.push(n);
      if (SRC.test(msg)) free.push('request field');
      const prof = PROFILE_TEXT.exec(msg);
      if (prof) free.push(prof[0] + ' (a profile field the sender typed)');
      const link = /https?:\/\/|\$\{[^}]*(?:url|link|host)[^}]*\}|\{(?:url|link)\}/i.test(msg);
      const sms = SMS.test(m[0]);
      const fileText = byRel.get(h.file) || '';
      const near = h.body + '\n' + h.middleware;
      const lim = LIMIT.exec(near);
      const elsewhere = !lim && LIMIT.test(fileText);
      let scope = '';
      if (lim) {
        const before = near.slice(0, lim.index).split('\n').slice(-3).join('\n');
        const lineEnd = near.indexOf('\n', lim.index);
        const win = before + near.slice(lim.index, lineEnd < 0 ? undefined : lineEnd);
        const toVar = (to.trim().split(/\W+/).filter(Boolean).pop() || 'zzz');
        scope = new RegExp('\\b' + toVar + '\\b').test(win) ? 'per recipient' : /\bip\b|_ip\b|REMOTE_ADDR|forwarded/i.test(win) ? 'per IP' : /user|account/i.test(win) ? 'per account' : 'scope unclear';
      }
      const spoofIp = scope === 'per IP' && /x[-_]forwarded[-_]for/i.test(fileText);
      const role = ROLE.test(h.middleware) || /@login_required|IsAuthenticated|_json_login_required/.test(h.middleware + h.body);
      let sev;
      if (existing) sev = 'LOW';
      else if (free.length || sms) sev = 'HIGH';
      else sev = 'MEDIUM';
      if (lim && !spoofIp && scope !== 'scope unclear' && sev !== 'LOW') sev = sev === 'HIGH' ? 'MEDIUM' : 'LOW';
      const label = h.method + ' ' + h.path + (h.name ? ' (' + h.name + ')' : '');
      const bits = [];
      bits.push((sms ? 'sends SMS/WhatsApp' : 'sends email') + ' to ' + (existing ? 'an existing account found from the request (' + excerpt(to, 30) + ')' : excerpt(to, 40) + ', taken from the request'));
      bits.push(free.length ? 'message carries text the sender controls: ' + [...new Set(free)].slice(0, 3).join(', ') : 'message text is fixed by the server');
      if (link) bits.push('message has a link');
      bits.push(lim ? 'limit seen: ' + scope + (spoofIp ? ', but the IP is read from X-Forwarded-For, which the client can set' : '') : elsewhere ? 'a limiter exists elsewhere in the file: check it covers this route' : 'no limit seen in the handler');
      bits.push(role ? 'signed-in callers only' : 'anyone can call it');
      const fix = existing
        ? 'Limit how often one account can be sent this (for example 3 per hour per address) and answer the same whether or not the account exists.'
        : 'Add a limit per account and per recipient (and a daily cap for the whole app), keep the sender\x27s own text and links out of the message or show it as plain text under your fixed wording, and send to a new address only after it is confirmed.' + (sms ? ' For SMS/WhatsApp also block premium and unexpected country prefixes and alert on spikes in spend.' : '');
      findings.push({ sev, file: h.file, line: h.line, what: label + ': ' + bits.join('; '), fix });
    }
  }
  if (!hs.length) notes.push('No route handlers found; look for send calls by hand.');
  else notes.push('Read ' + hs.length + ' handlers with ' + senders + ' send calls. Sends done in background jobs, signals or a helper that takes the address as a parameter are only seen when the route passes the address straight in: check those by hand.');
  return { title: 'spam-relay (messages to addresses from the request)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
