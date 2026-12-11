// names-deck: the world user test. Posts realistic real-world names, addresses,
// phone numbers and emails into one field of a local app and reports which are
// accepted, rejected, changed when stored, or crash the server. Live check,
// loopback only, writes only with --yes-send. --static greps validation rules
// in the code and tests each one against the same deck.

import fs from 'node:fs';
import path from 'node:path';
import { args, assertLoopback, sameOrigin, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'names-deck',
  idea: '#166',
  kind: 'live',
  summary: 'Post real-world names, addresses, phones and emails into one field (local app) or test the code\x27s validation rules against them',
  usage: 'names-deck --base http://127.0.0.1:PORT --path /api/signup --field name [--template \x27{\x22email\x22:\x22u{{n}}@example.test\x22,\x22name\x22:\x22{{value}}\x22}\x27] [--readback-url /api/me --readback-field name] --yes-send [--json]  |  names-deck --static <project-dir>',
};

// kind, value, note. Notes say when rejecting the value can be a fair choice.
export const DECK = [
  ['name', 'Sukarno', 'single word, no family name'],
  ['name', 'Conan O\x27Brien', 'apostrophe'],
  ['name', 'Anne-Marie Smith-Jones', 'hyphens'],
  ['name', 'José Núñez', 'accents'],
  ['name', 'Zoë Saldaña', 'diaeresis and tilde'],
  ['name', 'Nguyễn Văn An', 'Vietnamese diacritics'],
  ['name', 'Martin Luther King Jr.', 'period and suffix'],
  ['name', 'Maria Fernanda de los Ángeles García-López y Rodríguez', 'long, particles, accents'],
  ['name', 'Wolfeschlegelsteinhausenbergerdorff Hubert Blaine', 'very long word'],
  ['name', '李小龙', 'Chinese'],
  ['name', '山田 太郎', 'Japanese with space'],
  ['name', 'Арина Соболенко', 'Cyrillic'],
  ['name', 'محمد علي', 'Arabic (right to left)'],
  ['name', 'प्रिया शर्मा', 'Devanagari'],
  ['name', 'Dina 🌸', 'emoji (rejecting can be a fair choice)'],
  ['address', 'Jl. Melati No. 12, RT 03/RW 05, Kel. Tebet Barat, Kec. Tebet, Jakarta Selatan', 'Indonesian, RT/RW, no postcode'],
  ['address', 'Gg. Mawar II No. 7A RT.001 RW.002, Desa Sukamaju, Kab. Bogor', 'Indonesian village, no postcode'],
  ['address', 'Flat 3/2, 10 Downing St, London SW1A 2AA', 'UK postcode with letters'],
  ['address', '1600 Amphitheatre Pkwy, Mountain View, CA 94043', 'US'],
  ['address', '東京都千代田区丸の内1-1', 'Japanese'],
  ['address', 'Apt #4, Building B\nSector 7, Dubai', 'line break, no postcode'],
  ['postcode', '40135', 'Indonesian (5 digits)'],
  ['postcode', 'SW1A 2AA', 'UK, letters and a space'],
  ['postcode', '100-0005', 'Japan, with a dash'],
  ['postcode', 'H3Z 2Y7', 'Canada'],
  ['postcode', '2000', 'Australia (4 digits)'],
  ['phone', '081234567890', 'Indonesian mobile, local'],
  ['phone', '0812-3456-7890', 'Indonesian mobile with dashes'],
  ['phone', '+62 812 3456 7890', 'Indonesian, international with spaces'],
  ['phone', '+6281234567890', 'E.164'],
  ['phone', '(021) 5551234', 'Jakarta landline'],
  ['phone', '+1 (555) 123-4567', 'US international'],
  ['phone', '555-123-4567', 'US local'],
  ['phone', '+44 20 7946 0958', 'UK'],
  ['phone', '+61 412 345 678', 'Australia mobile'],
  ['email', 'nama+toko@example.com', 'plus addressing'],
  ['email', 'first.last@mail.example.co.id', 'subdomain and second-level country domain'],
  ['email', 'user@sub.domain.example.com', 'deep subdomain'],
  ['email', 'o\x27brien@example.com', 'apostrophe (valid)'],
  ['email', 'user@example.photography', 'long top-level domain'],
  ['email', 'UPPER@Example.COM', 'upper case'],
  ['email', 'josé@example.com', 'non-ASCII local part (rare; rejecting can be fair)'],
].map(([kind, value, note], i) => ({ id: ('' + kind + '-' + (i + 1)), kind, value, note }));

const FAIR = /fair/;

const HELP = 'names-deck (live, loopback only; sends only with --yes-send)\n\n  node tminus.mjs names-deck --base http://127.0.0.1:3000 --path /api/signup --field name \\\n    --template \x27{\x22email\x22:\x22deck{{n}}@example.test\x22,\x22password\x22:\x22Deck-pass-1\x22,\x22name\x22:\x22{{value}}\x22}\x27 \\\n    --readback-url /api/me --readback-field name --yes-send\n  node tminus.mjs names-deck --static <project-dir> [--json]\n\n--kind name|address|postcode|phone|email|all  (default: guessed from --field)\n--template  body with {{value}} (the deck value) and {{n}} (a unique number, for unique emails);\n            without it the body is {\x22<field>\x22: value}. --form sends a form instead of JSON.\n--method POST (default) | PATCH | PUT     --cookie / --headers \x27{...}\x27 for a signed-in user\n--readback-url GET after each write, --readback-field a.b.0.c picks the stored value.\n            Cookies set by the write (a new session after sign-up) are used for the read back;\n            --token-field token sends {\x22Authorization\x22: \x22Bearer <token>\x22} from the write\x27s JSON reply.\n--limit N   only the first N values of the chosen kind.\nOutcome per value: accepted / normalized / mangled (stored value differs) / rejected (4xx) / crashed (5xx or no reply).\nEvery accepted value is a real write: use a local copy with throwaway data.';

function guessKind(field) {
  const f = String(field || '').toLowerCase();
  if (/mail/.test(f)) return 'email';
  if (/phone|tel|mobile|hp|whatsapp|wa_?num|msisdn/.test(f)) return 'phone';
  if (/zip|postal|post_?code|kode_?pos/.test(f)) return 'postcode';
  if (/addr|alamat|street|domicile|domisili/.test(f)) return 'address';
  return 'name';
}

function pick(obj, dotted) {
  let cur = obj;
  for (const k of String(dotted).split('.')) { if (cur == null) return undefined; cur = cur[k]; }
  return cur;
}

function cookieJoin(...parts) {
  const jar = new Map();
  for (const p of parts) for (const c of String(p || '').split(/;\s*/)) { const i = c.indexOf('='); if (i > 0) jar.set(c.slice(0, i).trim(), c.slice(i + 1)); }
  return [...jar].map(([k, v]) => ('' + k + '=' + v)).join('; ');
}

function setCookies(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  return list.map((c) => c.split(';')[0]).filter((c) => !/=$/.test(c)).join('; ');
}

function message(text) {
  try { const j = JSON.parse(text); const m = j.error || j.detail || j.message || j.errors || j; return excerpt(typeof m === 'string' ? m : JSON.stringify(m), 90); } catch { return excerpt(text.replace(/<[^>]+>/g, ' '), 90); }
}

function compare(kind, sent, stored) {
  if (stored === undefined || stored === null) return { outcome: 'accepted', note: 'no value read back' };
  const s = String(stored);
  if (s === sent) return { outcome: 'accepted' };
  if (s.normalize('NFC') === sent.normalize('NFC')) return { outcome: 'normalized', note: 'Unicode form changed' };
  if (s.trim() === sent.trim()) return { outcome: 'normalized', note: 'spaces trimmed' };
  if (kind === 'email' && s.toLowerCase() === sent.toLowerCase()) return { outcome: 'normalized', note: 'case changed' };
  if (kind === 'phone' && s.replace(/\D/g, '') && (s.replace(/\D/g, '') === sent.replace(/\D/g, '') || s.replace(/^\+?62/, '0').replace(/\D/g, '') === sent.replace(/^\+?62/, '0').replace(/\D/g, ''))) return { outcome: 'normalized', note: ('stored as ' + s) };
  return { outcome: 'mangled', note: ('stored as ' + (JSON.stringify(excerpt(s, 70)))) };
}

async function live(opt) {
  const base = assertLoopback(String(opt.base));
  sameOrigin(String(opt.path), base);
  if (opt['readback-url']) sameOrigin(String(opt['readback-url']), base);
  const kind = String(opt.kind || guessKind(opt.field));
  let deck = DECK.filter((d) => kind === 'all' || d.kind === kind);
  if (opt.limit) deck = deck.slice(0, Math.max(1, parseInt(opt.limit, 10) || deck.length));
  if (!opt['yes-send']) {
    process.stdout.write(('names-deck: nothing sent. This would send ' + deck.length + ' ' + (String(opt.method || 'POST').toUpperCase()) + ' requests to ' + base.origin + opt.path + ' (one per value) and each accepted value is stored. Re-run with --yes-send on a local copy with throwaway data.\n'));
    return 1;
  }
  const method = String(opt.method || 'POST').toUpperCase();
  const baseHeaders = {};
  if (opt.headers) Object.assign(baseHeaders, JSON.parse(String(opt.headers)));
  const stamp = Date.now() % 1e8;
  const rows = [];
  for (let i = 0; i < deck.length; i++) {
    const d = deck[i];
    const n = ('' + stamp + i);
    let body;
    const headers = { ...baseHeaders };
    if (opt.cookie) headers.cookie = String(opt.cookie);
    if (opt.form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      const t = opt.template ? String(opt.template) : ('' + opt.field + '={{value}}');
      body = t.replace(/\{\{n\}\}/g, n).replace(/\{\{value\}\}/g, encodeURIComponent(d.value));
    } else {
      headers['content-type'] = 'application/json';
      body = opt.template
        ? String(opt.template).replace(/\{\{n\}\}/g, n).replace(/\{\{value\}\}/g, JSON.stringify(d.value).slice(1, -1))
        : JSON.stringify({ [opt.field]: d.value });
    }
    const row = { id: d.id, kind: d.kind, value: d.value, note: d.note };
    try {
      const res = await fetch(sameOrigin(String(opt.path), base), { method, headers, body, redirect: 'manual' });
      const text = await res.text();
      row.status = res.status;
      if (res.status >= 500) { row.outcome = 'crashed'; row.detail = message(text); } else if (res.status >= 400) { row.outcome = 'rejected'; row.detail = message(text); } else if (res.status >= 300) { row.outcome = 'redirect'; row.detail = res.headers.get('location') || ''; } else { row.outcome = 'accepted'; }
      if (row.outcome === 'accepted' && opt['readback-url']) {
        const rh = { ...baseHeaders };
        const cookie = cookieJoin(opt.cookie, setCookies(res));
        if (cookie) rh.cookie = cookie;
        if (opt['token-field']) { try { const tok = pick(JSON.parse(text), opt['token-field']); if (tok) rh.Authorization = ('Bearer ' + tok); } catch { /* no token */ } }
        const rb = await fetch(sameOrigin(String(opt['readback-url']).replace(/\{\{n\}\}/g, n), base), { headers: rh, redirect: 'manual' });
        const rbText = await rb.text();
        let stored;
        try { stored = opt['readback-field'] ? pick(JSON.parse(rbText), opt['readback-field']) : undefined; } catch { stored = undefined; }
        if (rb.status >= 400) row.detail = ('read back failed with ' + rb.status);
        else { const c = compare(d.kind, d.value, stored); row.outcome = c.outcome; if (c.note) row.detail = c.note; }
      }
    } catch (e) { row.status = 0; row.outcome = 'crashed'; row.detail = ('no reply: ' + e.message); }
    rows.push(row);
    await new Promise((ok) => setTimeout(ok, 40));
  }

  const findings = []; const notes = [];
  const groups = new Map();
  for (const r of rows) {
    if (r.outcome === 'accepted' || r.outcome === 'normalized' || r.outcome === 'redirect') continue;
    const key = ('' + r.outcome + '|' + r.status + '|' + (r.outcome === 'mangled' ? '' : r.detail));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const [key, list] of groups) {
    const [outcome, status, detail] = key.split('|');
    const allFair = list.every((r) => FAIR.test(r.note));
    const sev = outcome === 'crashed' ? 'HIGH' : allFair ? 'INFO' : outcome === 'mangled' ? 'MEDIUM' : (kind === 'name' || kind === 'phone' || kind === 'email' ? 'MEDIUM' : 'LOW');
    const examples = list.map((r) => ('' + (JSON.stringify(r.value)) + (outcome === 'mangled' ? (' (' + r.detail + ')') : ''))).slice(0, 6).join(', ');
    findings.push({
      sev,
      file: ('' + method + ' ' + opt.path + ' field ' + (opt.field || '(template)')),
      what: ('' + list.length + ' real-world value(s) ' + outcome + (status && status !== '0' ? (' with ' + status) : '') + (detail && outcome !== 'mangled' ? (' \x22' + detail + '\x22') : '') + ': ' + examples + (list.length > 6 ? ', ...' : '')),
      fix: outcome === 'crashed' ? 'Handle the input without a server error (validate, then store); check the log for the cause.'
        : outcome === 'mangled' ? 'Store text as UTF-8 end to end (database column, connection charset) and do not strip characters on save.'
          : ({ name: 'Accept any letters, spaces, apostrophes, hyphens and periods in one free-text name field.', phone: 'Accept phone numbers with a country code, spaces, dashes and brackets; normalize on the server (E.164).', email: 'Accept + in the local part and any top-level domain length; confirm by email instead of a strict pattern.', postcode: 'Make the postcode optional and accept letters, spaces and dashes.' }[kind] || 'Accept addresses without a postcode or region, with any script and line breaks.'),
    });
  }
  if (rows.length > 1 && new Set(rows.map((r) => ('' + r.outcome + '|' + r.status + '|' + (r.detail || '')))).size === 1 && rows[0].outcome !== 'accepted') notes.push('every value got the same result: the cause is probably the request (missing fields, credentials, CSRF), not the value. Check the template, then judge.');
  const table = rows.map((r) => ('  ' + (r.outcome.padEnd(10)) + ' ' + (String(r.status).padEnd(4)) + ' ' + (JSON.stringify(r.value).slice(0, 60).padEnd(62)) + ' ' + (r.detail ? ('' + r.detail) : ''))).join('\n');
  notes.push(('' + (rows.filter((r) => r.outcome === 'accepted' || r.outcome === 'normalized').length) + '/' + rows.length + ' accepted' + (opt['readback-url'] ? ' and read back' : ' (no read back given, so changed values cannot be seen)')));
  if (!opt.json) process.stdout.write(('' + table + '\n\n'));
  return render({ title: ('names-deck ' + kind + ' -> ' + method + ' ' + opt.path), findings, notes, rows }, !!opt.json);
}

// ----------------------------------------------------------------- static

const CONTEXT = [
  ['phone', /phone|tel\b|telp|mobile|\bhp\b|no_?hp|whatsapp|msisdn/i],
  ['email', /e-?mail/i],
  ['postcode', /zip|postal|post_?code|kode_?pos/i],
  ['address', /address|alamat|street/i],
  ['name', /\bname\b|_name\b|name_|Name\b|\bnama\b|full_?name|first_?name|last_?name|display_?name/],
];

function toJsRegex(src, flags, lang) {
  let s = src.replace(/\(\?P<(\w+)>/g, '(?<$1>').replace(/\(\?P=(\w+)\)/g, '\\k<$1>').replace(/\\A/g, '^').replace(/\\Z/g, '$');
  let f = flags.replace(/[gy]/g, '');
  if (lang === 'py') { s = s.replace(/\\w/g, '[\\p{L}\\p{N}_]').replace(/\\W/g, '[^\\p{L}\\p{N}_]'); if (!f.includes('u')) f += 'u'; }
  if (lang === 'html') { s = ('^(?:' + s + ')$'); if (!f.includes('u')) f += 'u'; }
  return new RegExp(s, f);
}

function candidates(rel, text) {
  const out = [];
  const lang = /\.py$/.test(rel) ? 'py' : /\.(html?|ejs|hbs|njk|jinja|j2|vue|svelte|astro|jsx|tsx)$/.test(rel) ? 'mixed' : 'js';
  let m;
  const jsLit = /(?<![\w)\]$])\/(\^(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+?)\/([dgimsuvy]*)/g;
  if (lang !== 'py') while ((m = jsLit.exec(text))) out.push({ src: m[1], flags: m[2], lang: 'js', index: m.index });
  const pyStr = /\br?([\x27\x22])(\^(?:\\.|(?!\1)[^\\\n])+?)\1/g;
  if (lang === 'py') while ((m = pyStr.exec(text))) if (/re\.|Regex|regex|validator|pattern/i.test(text.slice(Math.max(0, m.index - 80), m.index))) out.push({ src: m[2], flags: '', lang: 'py', index: m.index });
  const jsStr = /new RegExp\(\s*([\x27\x22\x60])((?:\\.|(?!\1)[^\\\n])+)\1\s*(?:,\s*[\x27\x22]([a-z]*)[\x27\x22])?/g;
  if (lang !== 'py') while ((m = jsStr.exec(text))) out.push({ src: m[2].replace(/\\\\/g, '\\'), flags: m[3] || '', lang: 'js', index: m.index });
  const htmlPat = /\bpattern\s*=\s*([\x22\x27])((?:(?!\1).)+)\1/g;
  while ((m = htmlPat.exec(text))) if (!/[{}]\s*\w+\s*[{}]/.test(m[2]) || /\\d|\[/.test(m[2])) out.push({ src: m[2], flags: '', lang: 'html', index: m.index });
  return out;
}

function contextKind(text, index) {
  const lines = text.split('\n');
  const at = lineOf(text, index) - 1;
  const test = (w) => { for (const [kind, re] of CONTEXT) if (re.test(w)) return kind; return null; };
  const own = test(lines[at] || '');
  if (own) return own;
  if (/^\s*(?:export\s+)?(?:const|let|var|def)\s+\w+|^\s*\w+\s*[:=]/.test(lines[at] || '')) return null; // the line names its own value
  return test(('' + (lines[at - 1] || '') + '\n' + (lines[at + 1] || '')));
}

export async function scan(root) {
  const findings = []; const notes = [];
  const files = textFiles(root, (r) => /\.(m?js|cjs|ts|tsx|jsx|py|html?|ejs|hbs|vue|svelte|astro|njk|jinja|j2)$/.test(r) && !/\.min\.js$/.test(r) && !/(^|\/)(test|tests|__tests__|spec)\//.test(r));
  let tested = 0;
  for (const { rel, text } of files) {
    for (const c of candidates(rel, text)) {
      if (c.lang !== 'html' && !/(^|[^\\])\$$/.test(c.src)) continue; // validation rules are anchored at both ends
      const kind = contextKind(text, c.index);
      if (!kind) continue;
      let re;
      try { re = toJsRegex(c.src, c.flags, c.lang === 'js' && /\.py$/.test(rel) ? 'py' : c.lang); } catch { continue; }
      const deck = DECK.filter((d) => d.kind === kind);
      const rejected = deck.filter((d) => !re.test(d.value));
      tested++;
      // A rule that rejects every value of its kind is most likely about something else (a prefix test, a file name).
      // (phone rules are the exception: a "exactly 10 digits" rule really does reject every phone in the deck)
      if (!rejected.length || (rejected.length === deck.length && !(kind === 'phone' && /\\d|\[0-9/.test(c.src)))) continue;
      const real = rejected.filter((d) => !FAIR.test(d.note));
      if (!real.length) continue;
      findings.push({
        sev: kind === 'name' || kind === 'phone' ? 'MEDIUM' : 'LOW',
        file: rel,
        line: lineOf(text, c.index),
        what: ('' + kind + ' rule /' + (excerpt(c.src, 50)) + '/ rejects ' + real.length + '/' + deck.length + ' real ' + kind + 's: ' + (real.slice(0, 4).map((d) => JSON.stringify(d.value)).join(', ')) + (real.length > 4 ? ', ...' : '')),
        fix: kind === 'name' ? 'Accept any letters (\\p{L} with the u flag), spaces, apostrophes, hyphens and periods; or only check length.'
          : kind === 'phone' ? 'Strip spaces, dashes and brackets, then accept an optional + and 8 to 15 digits (E.164); keep local formats like 08xx.'
            : kind === 'email' ? 'Accept + in the local part and any top-level domain length; send a confirmation email instead of a strict pattern.'
              : 'Make postcode and region optional; many countries and Indonesian addresses (RT/RW) have none.',
      });
    }
    if (/\.py$/.test(rel)) {
      const isalpha = /(\w*name\w*)[\w.()[\]\x27\x22]*\.(isalpha|isascii)\(\)/gi;
      let m;
      while ((m = isalpha.exec(text))) findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, m.index), what: ('' + (m[1]) + '.' + (m[2]) + '() rejects names with spaces, apostrophes or hyphens' + (m[2] === 'isascii' ? ' and every non-Latin name' : '')), fix: 'Check length and strip control characters instead.' });
    }
    const maxlen = /(\w*name\w*)\s*=\s*models\.CharField\([^)]*max_length\s*=\s*(\d+)/gi;
    let m2;
    while ((m2 = maxlen.exec(text))) if (Number(m2[2]) < 40 && !/user_?name|slug|code/i.test(m2[1])) findings.push({ sev: 'LOW', file: rel, line: lineOf(text, m2.index), what: ('' + (m2[1]) + ' allows only ' + (m2[2]) + ' characters; long real names (50+ characters) are cut or rejected'), fix: 'Allow at least 100 characters for a full name.' });
  }
  notes.push(('' + tested + ' validation pattern(s) near name, phone, email or address code tested against the deck. Patterns built in other ways (schema libraries, database constraints) are not seen: check those by hand or with the live mode.'));
  return { title: 'names-deck --static', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + HELP + '\n')); return 0; }
  try {
    if (opt.static || (!opt.base && pos[0])) {
      const root = path.resolve(String(typeof opt.static === 'string' ? opt.static : pos[0]));
      if (!fs.existsSync(root)) throw new Error(('' + root + ' not found'));
      return render(await scan(root, opt), !!opt.json);
    }
    if (!opt.base || !opt.path || (!opt.field && !opt.template)) { process.stderr.write(('' + HELP + '\n')); return 1; }
    return await live(opt);
  } catch (e) {
    process.stderr.write(('names-deck: ' + e.message + '\n'));
    return 1;
  }
}
