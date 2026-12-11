// t-minus extra check: copy-scan (idea #193, "every word audit").
// Pulls the words users see out of the code: HTML and template text, button,
// label, placeholder, title and alt text, JS pop-ups, toasts, DOM text, API
// error messages, Django messages and JSON errors, email templates. Flags raw
// technical errors shown to users, native pop-ups, vague or blaming errors,
// one thing called by different names, mixed languages in one screen,
// hard-coded strings when the app has a translation setup, and money or dates
// formatted by hand. Prints counts plus the worst 20; --out writes the full
// sheet as CSV. Read-only on the project. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { textFiles, excerpt, args, render } from './_lib.mjs';

export const meta = {
  name: 'copy-scan',
  idea: '#193',
  kind: 'static',
  summary: 'Every word users see: raw errors, pop-ups, vague errors, mixed terms and languages, hard-coded strings, hand-made money/date formats',
  usage: 'node tminus.mjs copy-scan <project-dir> [--out sheet.csv] [--all] [--json]',
};

const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|cypress|mocks?|__mocks__|fixtures?|stories|migrations|docs?|examples?|samples?|\.github|\.claude|\.cursor|\.t-minus|locales?|i18n|translations?|lang)\/|\.(test|spec|stories|min)\.\w+$|\.d\.ts$/i;
const MARKUP = /\.(html?|ejs|hbs|njk|liquid|jinja|j2|vue|svelte|astro|php|erb)$/i;
const SCRIPT = /\.(m?js|cjs|jsx|tsx?|vue|svelte)$/i;
const JSX = /\.(jsx|tsx)$/i;
const PY = /\.py$/i;
const EMAILISH = /(^|\/)(e?mails?|notifications?)\/|(^|[/_.-])e?mail[\w-]*\.(html?|txt|hbs|ejs|njk|jinja|j2|mjml)$/i;

const STOP = {
  en: /\b(the|your|you|to|and|please|not|is|are|with|for|of|this|in|now|here|my|log|sign|order|cart|new|try|again|only|has|have|been|was|account|code|pay|add|items?|welcome|check|wrong|invalid|saved|sent|search|book|verify|logout|login|save|download|upload|submit|cancel|delete|edit|next|back|view|more|all|month|price|profile|privacy|policy|terms|required|provided|credentials|signature|valid)\b/gi,
  id: /\b(yang|dan|di|ke|kamu|anda|tidak|belum|sudah|silakan|dengan|untuk|akun|masuk|daftar|pesanan|coba|lagi|kode|dulu|saya|sekarang|cek|keluar|lupa|nama|bayar|ulasan|keranjang|terkirim|ditambahkan|salah|wajib|diunggah|nomor|terdaftar|kedai|selamat|datang|poin|cukup|halaman|kembali|simpan|hapus|ubah|kirim|cari|pilih|lihat|semua|harga|bulan|tanggal|alamat|foto|halo|mulai|biaya|layanan|lengkapi|profil|hubungi|syarat|ketentuan|pemilik|unduh|wajib|berhasil|gagal|baru|jumlah|tambah|batal|ya|tidak)\b/gi,
  es: /\b(el|los|las|una?|para|con|por|que|está|usuario|contraseña|iniciar|sesión|carrito|pedido|gracias)\b/gi,
  fr: /\b(le|les|une?|pour|avec|vous|votre|est|connexion|panier|commande|merci|mot de passe)\b/gi,
  de: /\b(der|die|das|und|ist|nicht|mit|für|sie|ihr|anmelden|warenkorb|bestellung|danke)\b/gi,
};
const TERMS = [
  ['cart', { cart: /\bcart\b/i, basket: /\bbasket\b/i, bag: /\b(shopping )?bag\b/i }],
  ['sign in', { 'sign in': /\bsign[ -]?in\b/i, 'log in': /\blog[ -]?in\b/i }],
  ['sign out', { 'sign out': /\bsign[ -]?out\b/i, 'log out': /\blog[ -]?out\b/i }],
  ['sign up', { 'sign up': /\bsign[ -]?up\b/i, register: /\bregist(er|ration)\b/i, 'create account': /\bcreate (an )?account\b/i }],
  ['order', { order: /\border(s|ed)?\b/i, purchase: /\bpurchases?\b/i }],
  ['booking', { booking: /\bbookings?\b/i, reservation: /\breservations?\b/i }],
  ['email', { email: /\bemail\b/i, 'e-mail': /\be-mail\b/i }],
];
const TECH = /\b(undefined|null|NaN|\[object Object\]|Traceback|stack ?trace|Internal Server Error|Exception|SQLSTATE|SQLITE_\w+|ER_\w+|syntax error|ECONNREFUSED|ETIMEDOUT|TypeError|ReferenceError|Cannot read propert)|\bError:|^\s*500\b|\b(SELECT|INSERT INTO|UPDATE)\s+\S+\s+(FROM|SET|VALUES)\b/;
const VAGUE = /(something went wrong|an error (has )?occurred|unknown error|unexpected error|\boops\b|^error\.?$|^failed\.?$|^invalid( (input|request|data|value|link|code|entry))?\.?$|bad request|request failed|terjadi kesalahan|ada yang salah|gagal\.?$|tidak valid\.?$)/i;
const BLAME = /(you (entered|typed|made|did|forgot)|your (mistake|fault)|illegal|wrong password|incorrect password|kamu salah|anda salah)/i;
const NEXT = /\b(try|please|check|contact|again|later|retry|refresh|reload|make sure|use|enter|choose|coba|silakan|hubungi|periksa|pastikan|ulangi|nanti|gunakan|masukkan|pilih)\b/i;

function stripNonText(src) {
  // Keep line numbers: replace script/style/comments with their newlines.
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  return src.replace(/<script\b[\s\S]*?<\/script>/gi, blank).replace(/<style\b[\s\S]*?<\/style>/gi, blank).replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/\{#[\s\S]*?#\}/g, blank).replace(/<%--[\s\S]*?--%>/g, blank);
}
function cleanText(t) {
  return t.replace(/<\/?[a-zA-Z][^>]*>/g, ' ').replace(/\{%\s*(trans|translate)\s+[\x22\x27]([^\x22\x27]+)[\x22\x27][^%]*%\}/g, '$2').replace(/\{%[\s\S]*?%\}/g, ' ').replace(/\{\{[\s\S]*?\}\}/g, '{x}').replace(/<%[\s\S]*?%>/g, '{x}').replace(/\$\{[^}]*\}/g, '{x}')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z]+;|&#\d+;/g, ' ').replace(/\s+/g, ' ').trim();
}
function hasWords(t) { return /\p{L}{2,}/u.test(t.replace(/\{x\}/g, '')); }
function lineAt(text, idx) { let n = 1; for (let i = 0; i < idx; i++) if (text.charCodeAt(i) === 10) n++; return n; }
function langOf(t) {
  const scores = {};
  for (const [k, re] of Object.entries(STOP)) scores[k] = (t.match(re) || []).length;
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (!best[0][1] || best[0][1] === best[1][1]) return '';
  return best[0][0];
}

function extract(rel, text) {
  const out = [];
  const add = (idx, kind, raw, extra = {}) => {
    const t = cleanText(raw);
    if (!t || !hasWords(t) || t.length > 400) return;
    out.push({ file: rel, line: typeof idx === 'number' ? lineAt(text, idx) : idx, kind, text: t, ...extra });
  };
  const email = EMAILISH.test(rel);
  if (MARKUP.test(rel) || JSX.test(rel)) {
    const body = stripNonText(text);
    for (const m of body.matchAll(/>([^<>]+)</g)) {
      const raw = m[1];
      if (JSX.test(rel) && /[;=]|=>|\)\s*$|^\s*[{(]/.test(raw.replace(/\{[^}]*\}/g, ''))) continue;
      if (/^\s*[{}()[\];,.:|]*\s*$/.test(raw)) continue;
      const tagStart = body.lastIndexOf('<', m.index);
      const tag = body.slice(tagStart, m.index + 1);
      const translated = /\bdata-(t|i18n)\b|\{%\s*(trans|blocktrans)|\bv-t\b|\$t\(|\bt\(|<Trans\b|FormattedMessage/.test(tag + raw);
      add(m.index + 1, email ? 'email' : 'text', raw, { translated });
    }
    for (const m of body.matchAll(/\b(placeholder|title|alt|aria-label|label)\s*=\s*([\x22\x27])([^\x22\x27{}]*?)\2/gi)) add(m.index, ('attr:' + (m[1].toLowerCase())), m[3]);
    for (const m of body.matchAll(/<input\b[^>]*type=[\x22\x27](submit|button)[\x22\x27][^>]*\bvalue=([\x22\x27])([^\x22\x27]+)\2/gi)) add(m.index, 'attr:value', m[3]);
    // Empty elements with data-t keys are translated: count them for the i18n setup check.
    for (const m of body.matchAll(/\bdata-(t|i18n)=[\x22\x27][^\x22\x27]+[\x22\x27]/g)) out.push({ file: rel, line: lineAt(text, m.index), kind: 'i18n-key', text: '', translated: true });
  }
  if (SCRIPT.test(rel)) {
    const S = '(?<q>[\x27\x22\\\x60])((?:\\\\.|(?!\\k<q>)[^\\\\\\n])*)\\k<q>';
    const rules = [
      ['popup', new RegExp('\\b(?:window\\.)?(alert|confirm|prompt)\\s*\\(\\s*' + S, 'g')],
      ['toast', new RegExp('\\b(?:toast|notify|notification|message|snackbar|enqueueSnackbar|showToast|showError|showMessage|flash)(?:\\.\\w+)?\\s*\\(\\s*' + S, 'g')],
      ['dom-text', new RegExp('\\.(?:textContent|innerText|innerHTML|placeholder|title)\\s*\\+?=\\s*' + S, 'g')],
      ['api-error', new RegExp('\\b(?:error|message|msg|detail|reason)\\s*:\\s*' + S, 'g')],
      ['api-error', new RegExp('\\bres\\.(?:status\\(\\d+\\)\\.)?send\\s*\\(\\s*' + S, 'g')],
      ['message', new RegExp('(?:\\|\\||\\?\\?)\\s*' + S, 'g')],
      ['email', new RegExp('\\b(?:subject|text)\\s*:\\s*' + S, 'g')],
    ];
    for (const [kind, re] of rules) {
      for (const m of text.matchAll(re)) {
        const lit = m[m.length - 1];
        if (kind === 'message' && !/\s/.test(lit)) continue;
        if (kind === 'api-error' && !/\s|^[A-Z]/.test(lit)) continue;
        if (kind === 'email' && !/\b(mail|send|nodemailer|transporter|resend)\b/i.test(text)) continue;
        const k = kind === 'popup' ? ('popup:' + (m[1])) : kind;
        add(m.index, k, lit);
      }
    }
    // Translation dictionaries: { en: { key: 'text' }, id: {...} } on one line per language.
    for (const m of text.matchAll(/^\s*[\x27\x22]?([a-z]{2}(?:[-_][A-Za-z]{2})?)[\x27\x22]?\s*:\s*\{(.*)\}\s*,?\s*$/gm)) {
      const pairs = [...m[2].matchAll(/\w+\s*:\s*([\x27\x22])((?:\\.|(?!\1).)*)\1/g)];
      if (pairs.length >= 3) for (const p of pairs) out.push({ file: rel, line: lineAt(text, m.index), kind: 'i18n-dict', text: cleanText(p[2]), translated: true, dictLang: m[1] });
    }
  }
  if (PY.test(rel)) {
    const S = '[fFrRbBuU]?(?<q>[\x27\x22])((?:\\\\.|(?!\\k<q>)[^\\\\\\n])*)\\k<q>';
    const rules = [
      ['flash', new RegExp('\\bmessages\\.(?:success|error|info|warning|debug|add_message)\\s*\\(\\s*\\w+\\s*,\\s*(?:\\w+\\.\\w+\\s*,\\s*)?(_\\(\\s*)?' + S, 'g')],
      ['api-error', new RegExp('[\x27\x22](?:detail|error|message|msg|non_field_errors)[\x27\x22]\\s*:\\s*(_\\(\\s*)?' + S, 'g')],
      ['api-error', new RegExp('\\b(?:ValidationError|Http404|PermissionDenied|HttpResponse(?:BadRequest|Forbidden|NotFound)?)\\s*\\(\\s*(_\\(\\s*)?' + S, 'g')],
      ['email', new RegExp('\\b(?:send_mail|EmailMessage|EmailMultiAlternatives|mail_admins)\\s*\\(\\s*(_\\(\\s*)?' + S, 'g')],
    ];
    for (const [kind, re] of rules) for (const m of text.matchAll(re)) add(m.index, kind, m[m.length - 1], { translated: !!m[1] });
  }
  return out;
}

function codeSmells(rel, text) {
  const out = [];
  const lines = text.split('\n');
  const isScript = SCRIPT.test(rel); const isPy = PY.test(rel); const isMarkup = MARKUP.test(rel);
  lines.forEach((l, i) => {
    const n = i + 1;
    if (/^\s*(\/\/|#|\*)/.test(l)) return;
    if (isScript) {
      if (/\b(json|send)\s*\(\s*\{[^}]*\b(err|error|e|ex)\.(message|stack)\b/.test(l) || /\bstack\s*:\s*(err|error|e)\.stack\b/.test(l) || /\.send\s*\(\s*(err|error|e)(\.message|\.stack)?\s*\)/.test(l)) out.push({ sev: 'HIGH', file: rel, line: n, flag: 'raw-error', what: ('Raw error text sent to the user: ' + (excerpt(l.trim(), 90)) + '. Users see internals (file paths, SQL, library names) instead of a message they can act on.'), fix: 'Log the error on the server; send a fixed, plain message with what to do next (and a reference id if support needs one).' });
      if (/\b(alert|textContent\s*=|innerText\s*=|innerHTML\s*=|toast(\.\w+)?\()\s*\(?\s*(err|error|e)(\.message)?\s*\)?\s*;?\s*$/.test(l.trim()) || /\b(alert|toast(\.\w+)?)\s*\(\s*(err|error|e)(\.message)?\s*\)/.test(l)) out.push({ sev: 'MEDIUM', file: rel, line: n, flag: 'raw-error', what: ('Exception text shown to the user as is: ' + (excerpt(l.trim(), 90)) + '.'), fix: 'Map errors to plain messages; show the raw text only in logs.' });
      const moneyWord = /price|total|amount|cost|fee|sum\b|balance|harga|subtotal|cents|salary|budget/i.test(l);
      if (/toFixed\(\d\)/.test(l) && moneyWord && /([\x27\x22\x60]\s*(?:\$(?!\{)|[€£¥₹])|\bRp\b|\b(USD|EUR|IDR|GBP)\b|\$\$\{)/.test(l) || /([\x27\x22\x60](?:\$|[€£¥₹])[\x27\x22\x60]|[\x27\x22\x60]Rp\.?\s?[\x27\x22\x60])\s*\+/.test(l) || moneyWord && /\x60[^\x60]*(?<!\$)\$\$\{/.test(l)) out.push({ sev: 'LOW', file: rel, line: n, flag: 'money-format', what: ('Money formatted by hand: ' + (excerpt(l.trim(), 90)) + '. Wrong separators and symbol position for other locales, floating-point rounding.'), fix: 'Use Intl.NumberFormat(locale, { style: \x22currency\x22, currency }) on integer minor units.' });
      if (/\.replace\([^)]*\\B\(\?=\(\\d\{3\}\)/.test(l) || /toLocaleString\(\)\.replace\(/.test(l)) out.push({ sev: 'LOW', file: rel, line: n, flag: 'money-format', what: ('Thousands separators built by hand: ' + (excerpt(l.trim(), 90)) + '.'), fix: 'Use Intl.NumberFormat with the user\x27s locale.' });
      if (/get(Month|Date|FullYear|Day|Hours)\(\)\s*(\+\s*1)?\s*\)?\s*\+\s*[\x27\x22\x60][/.\-: ]/.test(l) || /[\x27\x22\x60][/.\-][\x27\x22\x60]\s*\+\s*\w+\.get(Month|Date|FullYear)\(/.test(l)) out.push({ sev: 'LOW', file: rel, line: n, flag: 'date-format', what: ('Date built by hand from parts: ' + (excerpt(l.trim(), 90)) + '.'), fix: 'Use Intl.DateTimeFormat / toLocaleDateString with the user\x27s locale and time zone.' });
      const fixed = l.match(/toLocale(Date|Time)?String\(\s*[\x27\x22]([a-z]{2}(?:-[A-Z]{2})?)[\x27\x22]/);
      if (fixed) out.push({ sev: 'LOW', file: rel, line: n, flag: 'date-format', what: ('Locale fixed to \x22' + (fixed[2]) + '\x22 in the code: ' + (excerpt(l.trim(), 80)) + '. Users of the other language(s) get this format.'), fix: 'Pass the active app language (or undefined for the browser\x27s) instead of a fixed locale.' });
    }
    if (isPy) {
      if (/(JsonResponse|Response|HttpResponse|messages\.\w+)\s*\(.*\bstr\((e|err|exc|ex|error)\)/.test(l) || /[\x27\x22](detail|error)[\x27\x22]\s*:\s*str\((e|err|exc|ex|error)\)/.test(l) || /traceback\.format_exc\(\)/.test(l) && /Response|render|messages/.test(l)) out.push({ sev: 'HIGH', file: rel, line: n, flag: 'raw-error', what: ('Exception text returned to the user: ' + (excerpt(l.trim(), 90)) + '.'), fix: 'Log the exception; return a plain message with the next step.' });
      if (/f?[\x22\x27]\s*Rp\.?\s*\{[^}]*:,|[\x22\x27]Rp\.?\s*[\x22\x27]\s*\+|\{:,(\.\d+f)?\}[\x22\x27]\.format\(.*\)\.replace\(|:,\}[\x22\x27]?\.replace\([\x27\x22],[\x27\x22]/.test(l)) out.push({ sev: 'LOW', file: rel, line: n, flag: 'money-format', what: ('Money formatted by hand: ' + (excerpt(l.trim(), 90)) + '.'), fix: 'Use Django\x27s humanize/intcomma with localization, or babel.numbers.format_currency.' });
      if (/strftime\(\s*[\x27\x22][^\x27\x22]*%[dmYbB][^\x27\x22]*[\x27\x22]\s*\)/.test(l) && !/log|iso|filename|path|key|code/i.test(l)) out.push({ sev: 'LOW', file: rel, line: n, flag: 'date-format', what: ('Display date with a fixed strftime pattern: ' + (excerpt(l.trim(), 80)) + '.'), fix: 'Use the template date filter with localization (USE_L10N/formats) or babel.dates.' });
    }
    if (isMarkup) {
      if (/\{\{\s*(exception|error|e|err|traceback)(\.message)?\s*\}\}|<%=\s*(err|error)\.(message|stack)/.test(l)) out.push({ sev: 'MEDIUM', file: rel, line: n, flag: 'raw-error', what: ('Template prints a raw error object: ' + (excerpt(l.trim(), 80)) + '.'), fix: 'Show a plain message; keep the raw error in logs.' });
      const cur = l.match(/(?:Rp\.?|\$|€|£|¥|₹|\b(?:IDR|USD|EUR|GBP))\s*\{\{\s*[\w.]+\s*\}\}|\{\{\s*[\w.]+\s*\}\}\s*(?:€|\b(?:IDR|USD|EUR)\b)/);
      if (cur) out.push({ sev: 'LOW', file: rel, line: n, flag: 'money-format', what: ('Currency typed next to a raw number (no separators or localization): ' + (excerpt(cur[0], 60)) + '.'), fix: 'Format money in one helper or template filter (intcomma with localization, Intl.NumberFormat) and use it everywhere.' });
      const df = l.match(/\|\s*date\s*:\s*[\x22\x27]([^\x22\x27]*\b[mdnj][/.-][mdnj]\b[^\x22\x27]*|[^\x22\x27]*[mdnj]\/[mdnj]\/[yY][^\x22\x27]*)[\x22\x27]/);
      if (df) out.push({ sev: 'LOW', file: rel, line: n, flag: 'date-format', what: ('Fixed numeric date pattern \x22' + (df[1]) + '\x22: day/month order is ambiguous across countries.'), fix: 'Use a localized format (DATE_FORMAT with USE_L10N, or a written month) that matches the app language.' });
      if (/\{\{[^}]*\|\s*floatformat[^}]*\}\}/.test(l) && /Rp|\$|€|£/.test(l)) out.push({ sev: 'LOW', file: rel, line: n, flag: 'money-format', what: ('Currency symbol typed next to a number filter: ' + (excerpt(l.trim(), 80)) + '.'), fix: 'Use one currency format helper (with localization) everywhere.' });
    }
  });
  return out;
}

function i18nSetup(files) {
  const reasons = [];
  for (const { rel, text } of files) {
    if (/(^|\/)package\.json$/.test(rel) && /\x22(i18next|react-i18next|next-i18next|react-intl|vue-i18n|next-intl|@lingui\/core|svelte-i18n|@formatjs\/intl|typesafe-i18n)\x22/.test(text)) reasons.push(('' + rel + ' (i18n library)'));
    if (PY.test(rel) && /LocaleMiddleware|\bgettext(_lazy)?\b\s*(as\s+_)?|from django\.utils\.translation import/.test(text)) reasons.push(('' + rel + ' (Django translation)'));
    if (MARKUP.test(rel) && /\{%\s*load i18n\s*%\}|\{%\s*(trans|blocktrans)\b/.test(text)) reasons.push(('' + rel + ' (trans tags)'));
  }
  return reasons;
}

export async function scan(root, opt = {}) {
  const files = textFiles(root, (rel) => !SKIP.test(rel) || /(^|\/)package\.json$/.test(rel) && !/node_modules/.test(rel));
  const ui = files.filter(({ rel }) => !SKIP.test(rel) && (MARKUP.test(rel) || SCRIPT.test(rel) || PY.test(rel)) && !/(^|\/)(scripts|bin|tools|cli)\/|(^|\/)(manage|setup|conftest)\.py$|(^|\/)(settings|apps|admin|urls|wsgi|asgi)\.py$|\.config\.\w+$/.test(rel));
  const sheet = [];
  const smells = [];
  for (const { rel, text } of ui) { sheet.push(...extract(rel, text)); smells.push(...codeSmells(rel, text)); }
  const setup = i18nSetup(files);
  const dictFiles = new Set(sheet.filter((s) => s.kind === 'i18n-dict').map((s) => s.file));
  const keyFiles = new Set(sheet.filter((s) => s.kind === 'i18n-key').map((s) => s.file));
  if (dictFiles.size && keyFiles.size) setup.push(('' + ([...dictFiles].join(', ')) + ' (own dictionary + data-t keys)'));
  const visible = sheet.filter((s) => s.kind !== 'i18n-key');
  for (const s of visible) { s.lang = langOf(s.text); s.flags = []; }

  // One finding per file for money and date formats, listing the lines.
  const grouped = {};
  const out = [];
  for (const f of smells) {
    if (f.flag !== 'money-format' && f.flag !== 'date-format') { out.push(f); continue; }
    const k = ('' + f.flag + '|' + f.file);
    if (!grouped[k]) { grouped[k] = { ...f, lines: [f.line] }; out.push(grouped[k]); } else grouped[k].lines.push(f.line);
  }
  for (const g of Object.values(grouped)) if (g.lines.length > 1) { g.what = ('' + g.lines.length + ' places, lines ' + (g.lines.slice(0, 8).join(', ')) + (g.lines.length > 8 ? ', ...' : '') + '. First: ' + g.what); }
  for (const g of Object.values(grouped)) delete g.lines;
  for (const s of visible) {
    if (s.kind === 'i18n-dict') continue;
    if (TECH.test(s.text)) { s.flags.push('technical'); out.push({ sev: 'MEDIUM', file: s.file, line: s.line, flag: 'technical', what: ('Technical wording in a user-facing ' + s.kind + ' string: \x22' + (excerpt(s.text, 80)) + '\x22.'), fix: 'Say what happened in plain words and what the user can do next.' }); }
    if (s.kind.startsWith('popup')) { s.flags.push('popup'); out.push({ sev: 'LOW', file: s.file, line: s.line, flag: 'popup', what: ('Native ' + (s.kind.split(':')[1]) + '() pop-up: \x22' + (excerpt(s.text, 70)) + '\x22. It blocks the page, can\x27t be styled or translated well, and browsers let users mute it.'), fix: 'Show the message inline next to the action (or a toast); use a styled dialog for confirms that destroy data.' }); }
    const vague = VAGUE.test(s.text);
    if (vague || BLAME.test(s.text)) {
      const next = NEXT.test(s.text);
      s.flags.push(vague ? 'vague' : 'blaming');
      out.push({ sev: next ? 'LOW' : 'MEDIUM', file: s.file, line: s.line, flag: vague ? 'vague' : 'blaming', what: ('' + (vague ? 'Vague' : 'Blaming') + ' error \x22' + (excerpt(s.text, 70)) + '\x22' + (next ? ' (offers a next step but not what went wrong)' : ': no next step') + '.'), fix: 'Say what went wrong, why if known, and the one thing to do next, without blaming the user.' });
    }
  }
  // Popups whose text is a variable: alert(data.error) and similar.
  for (const { rel, text } of ui) {
    if (!SCRIPT.test(rel)) continue;
    text.split('\n').forEach((l, i) => {
      const m = l.match(/\b(?:window\.)?(alert|confirm|prompt)\s*\(\s*(?![\x27\x22\x60])([^)]{1,80})\)/);
      if (m && !/^\s*(\/\/|\*)/.test(l)) out.push({ sev: 'LOW', file: rel, line: i + 1, flag: 'popup', what: ('Native ' + (m[1]) + '() pop-up showing ' + (excerpt(m[2], 50)) + '. Server error text lands in a blocking browser dialog.'), fix: 'Show the message inline next to the action; map server errors to plain messages.' });
    });
  }

  // Same thing, different names (only in words users see)
  for (const [group, variants] of TERMS) {
    const found = {};
    for (const s of visible) {
      if (s.dictLang && s.dictLang !== 'en') continue;
      for (const [name, re] of Object.entries(variants)) if (re.test(s.text)) (found[name] ||= []).push(s);
    }
    if (group === 'sign in') for (const k of Object.keys(found)) found[k] = found[k].filter((s) => !/log[ -]?in (with|to|link|code)\b/i.test(s.text) || k !== 'log in');
    const used = Object.entries(found).filter(([, v]) => v.length);
    if (used.length >= 2) {
      const detail = used.map(([k, v]) => ('\x22' + k + '\x22 ' + v.length + 'x (' + (v[0].file) + ':' + (v[0].line) + ')')).join(', ');
      out.push({ sev: 'MEDIUM', file: used[0][1][0].file, line: used[0][1][0].line, flag: 'terms', what: ('One thing, several names (' + group + '): ' + detail + '.'), fix: 'Pick one word per concept, write it in a short glossary, and use it on every screen, email and error.' });
    }
  }

  // Mixed languages in one screen (one file = one screen or one script)
  const byFile = {};
  for (const s of visible) if (s.lang && s.kind !== 'i18n-dict') (byFile[s.file] ||= []).push(s);
  const appLangs = {};
  for (const [file, list] of Object.entries(byFile)) {
    const c = {};
    for (const s of list) { c[s.lang] = (c[s.lang] || 0) + 1; appLangs[s.lang] = (appLangs[s.lang] || 0) + 1; }
    const langs = Object.entries(c).sort((a, b) => b[1] - a[1]);
    if (langs.length >= 2 && langs[1][1] >= 2) {
      const minor = list.find((s) => s.lang === langs[1][0]);
      out.push({ sev: 'MEDIUM', file, line: minor.line, flag: 'mixed-language', what: ('Mixed languages in one screen: ' + (langs.map(([k, v]) => ('' + k + ' ' + v)).join(', ')) + ' strings (e.g. \x22' + (excerpt(minor.text, 50)) + '\x22). Lead: check whether both show to the same user.'), fix: 'Choose the screen\x27s language (or translate every string through the app\x27s i18n setup).' });
    }
    const htmlLang = (files.find((f) => f.rel === file)?.text.match(/<html[^>]*\blang=[\x22\x27]([a-z]{2})/i) || [])[1];
    if (htmlLang && langs[0] && langs[0][0] !== htmlLang && langs[0][1] >= 3 && STOP[htmlLang]) out.push({ sev: 'LOW', file, line: 1, flag: 'mixed-language', what: ('<html lang=\x22' + htmlLang + '\x22> but most text is \x22' + (langs[0][0]) + '\x22. Screen readers and translators use the wrong language.'), fix: ('Set lang=\x22' + (langs[0][0]) + '\x22 (or switch it with the active language).') });
  }

  const langTotal = Object.values(appLangs).reduce((a, b) => a + b, 0);
  const ranked = Object.entries(appLangs).sort((a, b) => b[1] - a[1]);
  if (ranked.length >= 2 && ranked[1][1] >= 3 && ranked[1][1] / langTotal >= 0.12 && !setup.length) {
    const minor = visible.filter((s) => s.lang === ranked[1][0] && s.kind !== 'i18n-dict');
    out.push({ sev: 'MEDIUM', file: minor[0].file, line: minor[0].line, flag: 'mixed-language', what: ('App mixes languages with no translation setup: mostly \x22' + (ranked[0][0]) + '\x22 (' + (ranked[0][1]) + ') but ' + (ranked[1][1]) + ' \x22' + (ranked[1][0]) + '\x22 strings, e.g. ' + (minor.slice(0, 4).map((s) => ('\x22' + (excerpt(s.text, 28)) + '\x22 (' + s.file + ':' + s.line + ')')).join(', ')) + '.'), fix: 'Pick the app language and rewrite the stray strings, error messages and emails included.' });
  }

  // Hard-coded strings when the app has a translation setup
  if (setup.length) {
    const per = {};
    for (const s of visible) if (!s.translated && s.kind !== 'i18n-dict' && s.text.length > 1) (per[s.file] ||= []).push(s);
    for (const [file, list] of Object.entries(per)) {
      out.push({ sev: 'MEDIUM', file, line: list[0].line, flag: 'hard-coded', what: ('' + list.length + ' hard-coded string(s) skip the app\x27s translation setup, e.g. ' + (list.slice(0, 3).map((s) => ('\x22' + (excerpt(s.text, 30)) + '\x22 (line ' + s.line + ')')).join(', ')) + '.'), fix: 'Move them into the translation files and look them up by key, including errors from the server.' });
      for (const s of list) s.flags.push('hard-coded');
    }
  }

  const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };
  out.sort((a, b) => (order[a.sev] - order[b.sev]) || a.file.localeCompare(b.file) || (a.line || 0) - (b.line || 0));
  const counts = {};
  for (const f of out) counts[f.flag] = (counts[f.flag] || 0) + 1;
  const kinds = {};
  for (const s of visible) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
  const notes = [
    ('Sheet: ' + visible.length + ' user-visible string(s) in ' + (new Set(visible.map((s) => s.file)).size) + ' file(s). By kind: ' + (Object.entries(kinds).map(([k, v]) => ('' + k + ' ' + v)).join(', ') || 'none') + '.'),
    ('Languages detected: ' + (Object.entries(appLangs).map(([k, v]) => ('' + k + ' ' + v)).join(', ') || 'none') + '. Translation setup: ' + (setup.length ? setup.slice(0, 3).join('; ') : 'none found') + '.'),
    ('Flags: ' + (Object.entries(counts).map(([k, v]) => ('' + k + ' ' + v)).join(', ') || 'none') + '.' + (!opt.all && out.length > 20 ? (' Showing the worst 20 of ' + out.length + '; --all shows every one.') : '')),
  ];
  if (opt.out && typeof opt.out === 'string') {
    const dest = path.resolve(opt.out);
    const rootAbs = path.resolve(root);
    if (dest.startsWith(rootAbs + path.sep) && !dest.startsWith(path.join(rootAbs, '.t-minus') + path.sep)) {
      notes.push(('Did not write ' + opt.out + ': the helper is read-only on the project (write outside it or under .t-minus/).'));
    } else {
      const q = (v) => ('\x22' + (String(v ?? '').replace(/\x22/g, '\x22\x22')) + '\x22');
      const rows = [['file', 'line', 'kind', 'language', 'flags', 'text'].join(',')];
      for (const s of visible) rows.push([s.file, s.line, s.kind, s.lang, (s.flags || []).join(' '), s.text].map(q).join(','));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, ('' + (rows.join('\n')) + '\n'));
      notes.push(('Wrote the full sheet (' + visible.length + ' rows) to ' + dest + '.'));
    }
  }
  notes.push('Leads, not verdicts: open each line. The sheet misses strings built at runtime and text inside images.');
  const findings = (opt.all ? out : out.slice(0, 20)).map(({ flag, ...f }) => ({ ...f, what: ('[' + flag + '] ' + f.what) }));
  return { title: 'copy-scan', findings, notes, total: out.length };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n  --out FILE  write every string as CSV (outside the project or under .t-minus/)\n  --all       list every flag, not only the worst 20\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
