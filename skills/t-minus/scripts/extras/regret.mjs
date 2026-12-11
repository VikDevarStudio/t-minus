// regret: dark patterns and the forgiveness audit. Static, read-only lead finder.
// Finds pre-ticked consent boxes, fake urgency, and destructive actions, and labels each
// delete/cancel action forgiving / harsh / trap from its client confirm and server undo.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'regret',
  idea: '#35 #157',
  kind: 'static',
  summary: 'Dark patterns and forgiveness: pre-ticked consent, fake urgency, delete/cancel without confirm or undo',
  usage: 'node tminus.mjs regret <project-dir> [--json]',
};

const CODE_EXT = new Set(['.py', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.php', '.rb', '.go', '.vue', '.svelte']);
const MARKUP_EXT = new Set(['.html', '.htm', '.ejs', '.hbs', '.njk', '.jinja', '.j2', '.vue', '.svelte', '.astro', '.jsx', '.tsx', '.js', '.mjs', '.php', '.erb']);

const CONSENT_SHARE = /share|partner|third[- ]?part|sell my|data with|bagikan|mitra|pihak ketiga/i;
const CONSENT_MKT = /newsletter|marketing|promo|offers?\b|deals|updates|subscribe|email me|send me|kirimi|penawaran|berlangganan|info terbaru|personali[sz]ed|ads\b|iklan/i;
const CONSENT_TERMS = /terms|agree|consent|privacy|setuju|syarat|ketentuan|persetujuan/i;
const CONFIRM = /\bconfirm\s*\(|showModal|\bmodal\b|dialog|Swal\.fire|swal\(|areYouSure|AlertDialog|ConfirmDialog|useConfirm|confirmation|data-confirm|hx-confirm|onsubmit\s*=\s*[\x22\x27]return\s+confirm/i;
const HARD = /DELETE\s+FROM|\.delete\(\s*\)|\.delete\(\s*(?:save|using)|\.destroy\(|deleteOne|deleteMany|findByIdAndDelete|findOneAndDelete|\.remove\(|\.unlink\(|prisma\.\w+\.delete|db\.session\.delete|os\.remove|\.rmSync|\.drop\(/i;
const SOFT = /deleted_at|deletedAt|is_deleted|isDeleted|soft.?delete|archived|archive\(|is_active\s*=\s*False|\bactive\s*=\s*(?:false|False|0)\b|trash|status\s*=\s*[\x27\x22](?:cancel|deleted|archived|inactive|refund)|SET\s+[^;]*\b(?:deleted|archived|status)\b/i;
const UNDO = /\bundo\b|restore|recover|grace.?period|scheduled_?deletion|deletion_?(?:date|scheduled)/i;
const DESTRUCT_PATH = /delete|remove|destroy|cancel|unsubscribe|deactivate|close-?account|hapus|batal|refund/i;
const MONEY = /refund|payout|transfer|withdraw/i; // cannot be undone by a soft delete

function isHelperFile(rel, text) {
  return /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta');
}
const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const norm = (p) => p.replace(/\$\{[^}]*\}|<[^>]+>|:\w+|\{[^}]+\}|\[[^\]]+\]/g, ':p').replace(/^\/+/, '');
const litPrefix = (p) => { const n = norm(p); const i = n.indexOf(':p'); return (i >= 0 ? n.slice(0, i) : n).replace(/^\/+/, ''); };

function jsBody(ls, start) {
  const out = [];
  const indent = (ls[start].match(/^\s*/) || [''])[0].length;
  for (let i = start; i < Math.min(ls.length, start + 45); i++) {
    out.push(ls[i]);
    if (i > start && new RegExp(('^\\s{0,' + indent + '}\\}\\)?;?\\s*$')).test(ls[i])) break;
  }
  return out.join('\n');
}
function pyBody(ls, start) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length;
  const out = [ls[start]];
  for (let i = start + 1; i < Math.min(ls.length, start + 70); i++) {
    const ln = ls[i];
    if (ln.trim() && (ln.match(/^\s*/) || [''])[0].length <= indent && !/^\s*[)\]]/.test(ln)) break;
    out.push(ln);
  }
  return out.join('\n');
}
function findPyDef(files, name) {
  for (const f of files) {
    if (!f.rel.endsWith('.py')) continue;
    const ls = f.text.split('\n');
    const i = ls.findIndex((ln) => new RegExp(('^\\s*(?:async\\s+)?def\\s+' + name + '\\s*\\(')).test(ln));
    if (i >= 0) return { rel: f.rel, line: i + 1, body: pyBody(ls, i) };
  }
  return null;
}

export async function scan(root) {
  const findings = [];
  const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root, (rel) => {
    const ext = path.extname(rel).toLowerCase();
    return CODE_EXT.has(ext) || MARKUP_EXT.has(ext) || ext === '.sql' || ext === '.prisma';
  }).filter((f) => !isHelperFile(f.rel, f.text) && !/(^|\/)(?:migrations|tests?|__tests__|spec)\//.test(f.rel));
  const markup = files.filter((f) => MARKUP_EXT.has(path.extname(f.rel).toLowerCase()));

  // ---- 1. Pre-ticked consent boxes
  for (const { rel, text } of markup) {
    const re = /<(?:input|Checkbox|checkbox|v-checkbox)\b[^>]*>/g;
    let m;
    while ((m = re.exec(text))) {
      const tag = m[0];
      if (/^<input/i.test(tag) && !/type\s*=\s*[\x22\x27]?checkbox/i.test(tag)) continue;
      const checked = /\bchecked(?!\s*=\s*(?:[\x22\x27]?false|\{\s*false))(?:\s*=\s*(?:[\x22\x27]?(?:checked|true)[\x22\x27]?|\{\s*true\s*\}))?(?=[\s/>])/i.test(tag)
        || /defaultChecked(?!\s*=\s*\{\s*false)/.test(tag) || /:checked\s*=\s*[\x22\x27]true/.test(tag) || /:value\s*=\s*[\x22\x27]true/.test(tag);
      if (!checked) continue;
      if (/checked\s*=\s*\{(?!\s*true)/.test(tag) || /\{%\s*if[^%]*%\}\s*checked/.test(text.slice(Math.max(0, m.index - 60), m.index + tag.length))) continue; // bound to state
      // label text that belongs to this box only: after it up to the next tag boundary, before it only inside the same <label>
      const after = text.slice(m.index + tag.length, m.index + tag.length + 240).split(/<\/(?:label|span|div|p|li|td)>|<input|<br|<button|<\/form|\n\s*\n/i)[0];
      const pre = text.slice(Math.max(0, m.index - 150), m.index);
      const lab = pre.lastIndexOf('<label');
      const before = lab >= 0 && !/<\/label>/i.test(pre.slice(lab)) ? pre.slice(lab) : '';
      const attrs = (tag.match(/\b(?:name|id)\s*=\s*[\x22\x27]?([\w-]+)/g) || []).join(' ').replace(/[_-]/g, ' ');
      const ctx = ('' + (strip(before)) + ' ' + attrs + ' ' + (strip(after)));
      let sev = null; let kind = '';
      if (CONSENT_SHARE.test(ctx)) { sev = 'HIGH'; kind = 'sharing data with others'; }
      else if (CONSENT_MKT.test(ctx)) { sev = 'MEDIUM'; kind = 'marketing'; }
      else if (CONSENT_TERMS.test(ctx)) { sev = 'MEDIUM'; kind = 'terms/consent'; }
      if (!sev) continue;
      add(sev, rel, lineOf(text, m.index), ('Pre-ticked ' + kind + ' checkbox: \x22' + (excerpt(strip(before + ' ' + after), 90)) + '\x22'),
        'Leave consent boxes unticked; consent must be an active choice (UU PDP, GDPR). Keep marketing and data sharing separate from Terms.');
    }
    // JS that ticks a consent box
    const ls = text.split('\n');
    ls.forEach((ln, i) => {
      if (/\.checked\s*=\s*true/.test(ln) && (CONSENT_SHARE.test(ln) || CONSENT_MKT.test(ln) || CONSENT_TERMS.test(ln))) {
        add('MEDIUM', rel, i + 1, ('Script ticks a consent box: ' + (excerpt(ln.trim(), 80))), 'Do not pre-tick consent in code either.');
      }
    });
  }
  // Server-side opt-in defaults
  for (const { rel, text } of files) {
    text.split('\n').forEach((ln, i) => {
      const nameRe = /(marketing|newsletter|promo|opt_?in|optin|share_?data|subscribed?|consent)\w*/i;
      let hit = null;
      if (/BooleanField\(\s*[^)]*default\s*=\s*True/.test(ln) && nameRe.test(ln.split('=')[0])) hit = 'model field defaults to True';
      else if (/\b(?:INTEGER|BOOLEAN|BOOL|TINYINT)\b[^,\n]*DEFAULT\s+(?:1|TRUE)\b/i.test(ln) && nameRe.test(ln)) hit = 'column defaults to yes';
      else if (/Boolean\s+@default\(true\)/.test(ln) && nameRe.test(ln)) hit = 'Prisma field defaults to true';
      else if (/type:\s*Boolean\s*,\s*default:\s*true/.test(ln) && nameRe.test(ln)) hit = 'schema field defaults to true';
      else if (/(?:marketing|newsletter|opt_?in|promo)\w*[\x27\x22]?\s*[:=][^\n]*(?:\?\?|\|\||\bor\b)\s*(?:true|True|1)\b/i.test(ln)) hit = 'falls back to yes when the field is missing';
      if (hit) add('MEDIUM', rel, i + 1, ('Opt-in ' + hit + ': ' + (excerpt(ln.trim(), 80)) + '. Anyone who never saw the box (API sign-ups, imports, a missing field) is counted as agreeing'),
        'Default to False / no and record when and how consent was given.');
    });
  }

  // ---- 2. Fake urgency
  const URG = /stock|viewers|viewing|watching|remaining|itemsLeft|left_in|inStock|\d+\s+left\b|only\s+\$\{|left in stock|people (?:are )?(?:viewing|looking|watching)|bought|sold|sisa|tersisa|terjual|melihat|orang lain|hampir habis/i;
  for (const { rel, text } of files) {
    const ls = text.split('\n');
    ls.forEach((ln, i) => {
      if (/Math\.random\(|random\.(?:randint|random|choice|uniform)\(|\brand\(|mt_rand\(|new Random\(|faker\./.test(ln)) {
        const win = ls.slice(Math.max(0, i - 2), i + 3).join('\n');
        if (URG.test(win)) add('HIGH', rel, i + 1, ('Random number next to stock/viewer wording (fake scarcity): ' + (excerpt(ln.trim(), 80))), 'Show real stock or viewer counts from the server, or remove the message.');
      }
      if (/Date\.now\(\)\s*\+\s*[\d(]|new Date\(\)\.getTime\(\)\s*\+\s*[\d(]|setHours\(\s*23\s*,\s*59/.test(ln)) {
        const win = ls.slice(Math.max(0, i - 3), i + 4).join('\n');
        if (/deadline|ends?At|endTime|expire|countdown|timer|offer|sale|promo|berakhir|hurry|flash/i.test(win) && !/localStorage|sessionStorage|fetch\(|api\(/.test(win)) {
          add('MEDIUM', rel, i + 1, ('Countdown deadline computed from page load time (restarts every visit): ' + (excerpt(ln.trim(), 80))), 'Use a real end time from the server, or drop the timer.');
        }
      }
    });
    if (MARKUP_EXT.has(path.extname(rel).toLowerCase())) {
      const re = /only \d+ left|\d+ people are (?:viewing|looking|watching)|selling fast|almost gone|tinggal \d+|hampir habis|\d+ orang (?:sedang )?melihat/gi;
      let m;
      while ((m = re.exec(text))) add('LOW', rel, lineOf(text, m.index), ('Hard-coded urgency text \x22' + (m[0]) + '\x22 (lead: check it comes from real data)'), 'Render the number from real data or remove it.');
    }
  }

  // ---- 3. Destructive actions
  const server = []; // { rel, line, method, path, body, how }
  for (const { rel, text } of files) {
    const ls = text.split('\n');
    ls.forEach((ln, i) => {
      let m;
      if ((m = /\b(?:app|router|server|api|fastify)\.(delete|del)\(\s*[\x27\x22\x60]([^\x27\x22\x60]+)[\x27\x22\x60]/.exec(ln))) server.push({ rel, line: i + 1, method: 'DELETE', path: m[2], body: jsBody(ls, i) });
      else if ((m = /\b(?:app|router|server|api|fastify)\.(post|put|patch)\(\s*[\x27\x22\x60]([^\x27\x22\x60]+)[\x27\x22\x60]/.exec(ln)) && DESTRUCT_PATH.test(m[2])) server.push({ rel, line: i + 1, method: m[1].toUpperCase(), path: m[2], body: jsBody(ls, i) });
      else if ((m = /@(?:app|router|bp|blueprint)\.(delete)\(\s*[\x27\x22]([^\x27\x22]+)/.exec(ln))) { const d = ls.findIndex((x, j) => j > i && /^\s*(?:async\s+)?def\s/.test(x)); if (d > 0) server.push({ rel, line: i + 1, method: 'DELETE', path: m[2], body: pyBody(ls, d) }); }
      else if ((m = /@\w+\.route\(\s*[\x27\x22]([^\x27\x22]+)[\x27\x22][^)]*methods\s*=\s*\[([^\]]*)\]/.exec(ln)) && (/DELETE/.test(m[2]) || DESTRUCT_PATH.test(m[1]))) { const d = ls.findIndex((x, j) => j > i && /^\s*(?:async\s+)?def\s/.test(x)); if (d > 0) server.push({ rel, line: i + 1, method: /DELETE/.test(m[2]) ? 'DELETE' : 'POST', path: m[1], body: pyBody(ls, d) }); }
      else if ((m = /\b(?:re_)?path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*([\w.]+)/.exec(ln)) && DESTRUCT_PATH.test(m[1]) && /urls?\.py$/.test(rel)) {
        const name = m[2].split('.').pop();
        const def = findPyDef(files, name);
        server.push({ rel, line: i + 1, method: 'POST', path: m[1], body: def ? def.body : '', where: def ? ('' + def.rel + ':' + def.line) : '' });
      }
    });
    if (/(?:^|\/)app\/.*route\.(?:ts|js)$/.test(rel) && /export\s+(?:async\s+)?function\s+DELETE/.test(text)) {
      const i = ls.findIndex((x) => /export\s+(?:async\s+)?function\s+DELETE/.test(x));
      server.push({ rel, line: i + 1, method: 'DELETE', path: '/' + rel.replace(/^.*?app\//, '').replace(/\/route\.(?:ts|js)$/, ''), body: jsBody(ls, i) });
    }
  }
  // DRF ModelViewSets expose DELETE (destroy) unless http_method_names leaves it out
  const pyFiles = files.filter((f) => f.rel.endsWith('.py'));
  const vsBases = new Set(['ModelViewSet', 'DestroyModelMixin', 'DestroyAPIView', 'RetrieveUpdateDestroyAPIView', 'RetrieveDestroyAPIView']);
  const classes = [];
  for (const f of pyFiles) {
    const ls = f.text.split('\n');
    ls.forEach((ln, i) => { const m = /^class\s+(\w+)\(([^)]*)\)/.exec(ln); if (m) classes.push({ f, i, name: m[1], bases: m[2], body: pyBody(ls, i) }); });
  }
  for (let pass = 0; pass < 3; pass++) for (const c of classes) if (!vsBases.has(c.name) && c.bases.split(',').some((b) => vsBases.has(b.trim().split('.').pop()))) vsBases.add(c.name);
  // Models whose delete() is overridden to soft-delete (and their subclasses)
  const softModels = new Set(classes.filter((c) => /def\s+delete\s*\(/.test(c.body) && SOFT.test(c.body)).map((c) => c.name));
  for (let pass = 0; pass < 3; pass++) for (const c of classes) if (c.bases.split(',').some((b) => softModels.has(b.trim().split('.').pop()))) softModels.add(c.name);
  const destroyOverride = new Map(classes.filter((c) => /def\s+(?:perform_destroy|destroy)\s*\(/.test(c.body)).map((c) => [c.name, c.body]));
  for (const c of classes) {
    if (!/ViewSet|APIView|Mixin/.test(c.bases) && !c.bases.split(',').some((b) => vsBases.has(b.trim().split('.').pop()))) continue;
    let reg = '';
    for (const f of pyFiles) { const m = new RegExp(('register\\(\\s*r?[\x27\x22]([^\x27\x22]+)[\x27\x22]\\s*,\\s*[\\w.]*\\b' + c.name + '\\b')).exec(f.text); if (m) { reg = m[1]; break; } }
    // DRF @action methods with destructive names (refund, cancel, delete...)
    const cls = c.body.split('\n');
    cls.forEach((ln, j) => {
      if (!/@action\(/.test(ln)) return;
      const d = cls.findIndex((x, k) => k > j && /^\s*def\s+\w+/.test(x));
      if (d < 0) return;
      const name = /def\s+(\w+)/.exec(cls[d])[1];
      const up = (/url_path\s*=\s*[\x27\x22]([^\x27\x22]+)/.exec(ln) || [])[1] || name;
      if (DESTRUCT_PATH.test(up)) server.push({ rel: c.f.rel, line: c.i + 1 + d, method: 'POST', path: ('' + (reg || c.name) + '/:p/' + up), body: pyBody(cls, d) });
    });
    if (!c.bases.split(',').some((b) => vsBases.has(b.trim().split('.').pop()))) continue;
    const hm = /http_method_names\s*=\s*\[([^\]]*)\]/.exec(c.body);
    if (hm && !/[\x27\x22]delete[\x27\x22]/.test(hm[1])) continue;
    if (!reg && classes.some((o) => o.bases.split(',').some((b) => b.trim().split('.').pop() === c.name))) continue; // shared base class, reported through its subclasses
    const own = destroyOverride.get(c.name) || [...c.bases.split(',')].map((b) => destroyOverride.get(b.trim())).find(Boolean) || '';
    const model = (/queryset\s*=\s*(\w+)\.(?:objects|all_objects)/.exec(c.body) || /model\s*=\s*(\w+)/.exec(c.body) || [])[1];
    const dflt = model && softModels.has(model) ? ('soft delete: the ' + model + ' model delete method only sets a flag') : 'instance.delete()  # default ModelViewSet.destroy';
    server.push({ rel: c.f.rel, line: c.i + 1, method: 'DELETE', path: reg ? ('' + reg + '/:p') : ('(' + c.name + ')'), body: own || dflt, how: 'viewset' });
  }

  // Client-side callers
  const clients = []; // { rel, line, url, method, confirm, trigger }
  for (const { rel, text } of markup) {
    const ls = text.split('\n');
    ls.forEach((ln, i) => {
      const call = /\b(?:fetch|api|axios(?:\.(delete|post|put|patch))?|request|\$\.ajax|http\.(delete|post))\s*\(\s*([\x60\x27\x22])([^\x60\x27\x22]+)\3([^\n]*)/.exec(ln);
      if (!call) return;
      const url = call[4];
      const method = /method\s*:\s*[\x27\x22]DELETE/i.test(ln + (ls[i + 1] || '')) || call[1] === 'delete' || call[2] === 'delete' ? 'DELETE' : 'POST';
      if (method !== 'DELETE' && !DESTRUCT_PATH.test(url + call[5])) return;
      if (/^https?:\/\//.test(url) && !/localhost|127\.0\.0\.1/.test(url)) return;
      let s = i; let fname = '';
      for (let j = i; j >= Math.max(0, i - 30); j--) {
        const fm = /(?:async\s+)?function\s+(\w+)|(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>|(\w+)\.(?:onclick|onsubmit)\s*=|addEventListener\(\s*[\x27\x22](?:click|submit)/.exec(ls[j]);
        if (fm) { s = j; fname = fm[1] || fm[2] || fm[3] || ''; break; }
      }
      const win = ls.slice(s, i + 2).join('\n');
      let trigger = '';
      if (fname) {
        for (const g of markup) { const tm = new RegExp(('<(\\w+)[^>]*on(?:click|Click)\\s*=\\s*[\x22\x27{][^\x22\x27}]*\\b' + fname + '\\b')).exec(g.text); if (tm) { trigger = tm[1].toLowerCase(); break; } }
      }
      clients.push({ rel, line: i + 1, url, method, confirm: CONFIRM.test(win), trigger, fname });
    });
  }

  const used = new Set();
  for (const r of server) {
    const sp = litPrefix(r.path);
    const cs = clients.filter((c) => { const cp = norm(c.url); return sp.length >= 3 && (cp.endsWith(sp) || cp.includes(sp)) && (c.method === r.method || r.method !== 'DELETE'); });
    cs.forEach((c) => used.add(c));
    const hard = HARD.test(r.body); const soft = SOFT.test(r.body); const undo = UNDO.test(r.body);
    const money = MONEY.test(r.path);
    const recover = !money && (soft || undo) && !(hard && !soft);
    const confirm = cs.length ? cs.every((c) => c.confirm) : null;
    let label;
    if (confirm === null) label = recover ? 'forgiving' : 'harsh';
    else if (confirm && recover) label = 'forgiving';
    else if (confirm || recover) label = 'harsh';
    else label = 'trap';
    const srv = money ? 'money action, cannot be undone' : r.body ? (hard ? 'hard delete' : soft ? 'soft delete/status change' : undo ? 'undo/restore' : 'no delete call seen') : 'handler body not found';
    const cli = cs.length ? cs.map((c) => ('' + c.rel + ':' + c.line + ' ' + (c.confirm ? 'asks first' : 'no confirm') + (c.trigger && !/^(button|a|input|form)$/.test(c.trigger) ? (', triggered by a <' + c.trigger + '> (not a button)') : ''))).join('; ') : 'no client caller found';
    const sev = label === 'trap' ? 'MEDIUM' : label === 'harsh' ? 'LOW' : 'INFO';
    const acct = /account|\bme\b|user|profile|akun/i.test(r.path) && /delete|deactivate|close|hapus/i.test(r.path);
    add(sev, r.rel, r.line, ('[' + label + '] ' + r.method + ' ' + r.path + ': server ' + srv + (r.where ? (' (' + r.where + ')') : '') + '; client: ' + cli),
      label === 'forgiving' ? (acct && soft ? 'Soft delete on account deletion: make sure personal data is really erased after a stated period (UU PDP / GDPR).' : 'Keep it.')
        : 'Ask before acting (or offer undo for a few seconds), and prefer soft delete with a restore window for user data; hard-delete later on a schedule.');
    if (acct && soft && !hard) notes.push(('' + r.rel + ':' + r.line + ' account deletion only sets a flag: check personal data is erased or anonymised later, and the person can no longer sign in.'));
  }
  for (const c of clients) {
    if (used.has(c)) continue;
    add(c.confirm ? 'INFO' : 'LOW', c.rel, c.line, ('[' + (c.confirm ? 'harsh?' : 'trap?') + '] client ' + c.method + ' ' + c.url + ' ' + (c.confirm ? 'asks first' : 'with no confirm') + '; server route not matched, check what it does'), 'Ask before destructive actions, or offer undo.');
  }

  // ---- 4. Leaving is harder than joining
  const all = files.map((f) => f.text).join('\n');
  const paths = server.map((r) => r.path).join(' ');
  const appLike = server.length > 0 || /\b(?:app|router)\.(?:get|post|use)\(\s*[\x27\x22\x60]\/|urlpatterns\s*=|@\w+\.route\(\s*[\x27\x22]\/|export\s+(?:async\s+)?function\s+(?:GET|POST)\b/.test(all);
  const signup = appLike && /\b(?:app|router)\.post\(\s*[\x27\x22\x60][^\x27\x22\x60]*(?:signup|sign-up|register|daftar)|\bpath\(\s*r?[\x27\x22][^\x27\x22]*(?:signup|register|daftar)|@\w+\.(?:route|post)\(\s*[\x27\x22][^\x27\x22]*(?:signup|register)|purpose[\x27\x22]?\s*[:=,]\s*[\x27\x22]signup|(?:^|\/)app\/(?:\(\w+\)\/)?(?:signup|register)\//im.test(all + '\n' + files.map((f) => f.rel).join('\n'));
  const accountDelete = server.some((r) => /account|\bme\b|user|profile|akun/i.test(r.path) && /delete|deactivate|close|hapus/i.test(r.path)) || /def\s+delete_account|deleteAccount\s*[(=]/.test(all);
  if (signup && !accountDelete) add('LOW', '', 0, 'Sign-up exists but no self-serve account deletion route was found', 'Add in-app account deletion (UU PDP / GDPR deletion right; app stores require it for apps with sign-up).');
  if (appLike && /subscription|recurring|langganan|billing_?cycle|free.?trial/i.test(all) && !/cancel|unsubscribe|portal/i.test(paths + all.match(/billing_portal|customer_portal|cancel_at_period_end/i)?.[0])) {
    add('MEDIUM', '', 0, 'Recurring billing words found but no self-serve cancel route', 'Cancel online in no more steps than signing up.');
  }
  if (appLike && /newsletter|marketing_?(?:email|opt)|promo/i.test(all) && /send_?(?:mail|email|whatsapp)|sendMail|transporter|send_whatsapp/i.test(all) && !/unsubscribe|opt.?out|berhenti langganan/i.test(all)) {
    add('LOW', '', 0, 'Marketing opt-in and message sending exist, but no unsubscribe / opt-out wording or route was found', 'Every marketing message gets a one-step unsubscribe, and the setting can be turned off in the account.');
  }
  notes.push('Step counts for sign-up vs cancel/delete are not measured statically: walk both flows in the running app and count screens and clicks.');
  return { title: 'regret (dark patterns and forgiveness)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write(('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
