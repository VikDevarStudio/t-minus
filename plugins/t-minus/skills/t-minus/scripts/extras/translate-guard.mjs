// translate-guard: static leads for browser auto-translation problems (Chrome/Google Translate, Edge, Safari).
// Missing or wrong <html lang>, language switches that don't update lang, brand names without translate="no",
// and React patterns known to crash when a translator rewraps text nodes. Static and read-only: crashes are
// leads until reproduced in a real browser with translation turned on.

import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'translate-guard',
  idea: '#241',
  kind: 'static',
  summary: 'auto-translate hazards: missing or wrong html lang, brand without translate=\x22no\x22, React text-node crash patterns',
  usage: 'node tminus.mjs translate-guard <project-dir> [--json]',
};

const TEST_PATH = /(^|\/)(tests?|__tests__|spec|e2e|cypress|playwright|__mocks__|stories|examples?|docs?|fixtures?)\//i;
const DOC_EXT = /\.(html?|ejs|hbs|njk|liquid|jinja|j2|astro|php)$/i;
const JSX_EXT = /\.(jsx|tsx)$/i;

const WORDS = {
  en: 'the and you your to of for with is are this that in on now here sign log in out welcome back new create account search menu order orders cart pay checkout help our price total save send add cancel delete edit view all my have has please forgot password name email phone date review reviews more next previous continue home about contact privacy terms policy'.split(' '),
  id: 'dan yang di ke untuk dengan kamu anda ini itu tidak sudah belum masuk daftar keluar cari bayar akun saya dari atau lupa nama kirim simpan tambah harga batal hapus ubah lihat semua baru lahir tanggal undang pesanan ulasan catatan keranjang selamat datang syarat ketentuan kebijakan privasi bantuan hubungi kami lengkapi profil sekarang berhasil gagal pemilik kamar bulan'.split(' '),
  es: 'el la los las y que para con tu su es una por del al iniciar sesión cuenta buscar carrito pagar ayuda precio guardar enviar cancelar eliminar nuevo contraseña nombre correo'.split(' '),
  fr: 'le les et des pour avec vous est une sur dans du au connexion compte rechercher panier payer aide prix enregistrer envoyer annuler supprimer nouveau mot passe nom'.split(' '),
  de: 'der die das und für mit sie ist ein eine nicht auf anmelden konto suchen warenkorb bezahlen hilfe preis speichern senden abbrechen löschen neu passwort'.split(' '),
  pt: 'os as que para com você uma não em do da entrar conta buscar carrinho pagar ajuda preço salvar enviar cancelar excluir novo senha nome'.split(' '),
};
const SETS = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, new Set(v)]));

function visible(text) {
  return text.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}|\{#[\s\S]*?#\}|<%[\s\S]*?%>/g, ' ')
    .replace(/<[^>]*\b(placeholder|title|alt|aria-label)\s*=\s*\x22([^\x22]*)\x22[^>]*>/gi, ' $2 ').replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z]+;/g, ' ');
}
export function guessLang(s) {
  const toks = s.toLowerCase().split(/[^a-zà-ÿ]+/).filter((t) => t.length > 1);
  if (toks.length < 12) return null;
  const score = {};
  for (const [k, set] of Object.entries(SETS)) score[k] = toks.filter((t) => set.has(t)).length;
  const r = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (r[0][1] < 6 || r[0][1] < r[1][1] * 1.8) return null;
  return { lang: r[0][0], hits: r[0][1], runner: r[1] };
}

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root, (rel) => !TEST_PATH.test(rel) && !/(^|\/)(\.github|\.claude|\.cursor)\//.test(rel));
  const docs = files.filter((f) => DOC_EXT.test(f.rel));
  const title = 'translate-guard (browser auto-translate hazards)';
  // children: templates that extend a base
  const children = new Map();
  for (const f of docs) {
    const m = f.text.match(/\{%\s*extends\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]/) || f.text.match(/\{%\s*layout\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]/);
    if (m) { const b = path.posix.basename(m[1]); (children.get(b) || children.set(b, []).get(b)).push(f); }
  }
  let disabled = false; let declared = 0;
  for (const f of docs) {
    const h = f.text.match(/<html\b[^>]*>/i);
    if (!h) continue;
    const line = lineOf(f.text, h.index);
    if (/translate\s*=\s*[\x22\x27]?no/i.test(h[0]) || /<meta[^>]+name=[\x22\x27]google[\x22\x27][^>]+notranslate/i.test(f.text)) disabled = true;
    const langAttr = (h[0].match(/\blang\s*=\s*[\x22\x27]?([\w-]*)/i) || [])[1];
    if (!langAttr) { add('MEDIUM', f.rel, line, '<html> has no lang attribute. Browsers guess the language, may offer to translate a page that is already in the reader\x27s language, and screen readers use the wrong voice.', 'Add <html lang=\x22xx\x22> with the language the page is written in.'); continue; }
    if (/\{\{|\{%|<%/.test(h[0]) && /lang\s*=\s*[\x22\x27]?\s*(\{\{|\{%|<%)/.test(h[0])) { declared++; continue; } // set from a variable
    declared++;
    const kids = children.get(path.posix.basename(f.rel)) || [];
    const text = [f, ...kids].map((x) => visible(x.text)).join(' ');
    const g = guessLang(text);
    const base = langAttr.toLowerCase().split('-')[0];
    if (g && g.lang !== base) add('MEDIUM', f.rel, line, ('<html lang=\x22' + langAttr + '\x22> but the page text looks like ' + g.lang + ' (' + g.hits + ' common ' + g.lang + ' words' + (kids.length ? (' across this file and ' + kids.length + ' templates that extend it') : '') + '). Chrome may offer to translate it, or translate it badly, and screen readers read it with the wrong voice.'), ('Set lang=\x22' + g.lang + '\x22 (or the real language), and change it when the user switches language.'));
  }
  // language switch that never updates <html lang>
  const switchers = files.filter((f) => /\.(m?js|jsx|tsx?|vue|svelte)$/.test(f.rel) && /(localStorage\.(get|set)Item\(\s*[\x27\x22](lang|locale|language)[\x27\x22]|i18n(ext)?\.changeLanguage|setLocale\(|locale\.value\s*=|\$i18n\.locale)/.test(f.text));
  const setsLang = files.some((f) => /documentElement\.(lang|setAttribute\(\s*[\x27\x22]lang)|<html[^>]*lang=\{|htmlAttrs\s*:\s*\{[^}]*lang|\blang\s*:\s*locale/.test(f.text));
  for (const f of switchers) if (!setsLang) {
    const m = f.text.match(/localStorage\.(get|set)Item\(\s*[\x27\x22](lang|locale|language)[\x27\x22]|changeLanguage|setLocale|\$i18n\.locale|locale\.value/);
    add('LOW', f.rel, m ? lineOf(f.text, m.index) : undefined, 'The app switches language in code but never updates <html lang>. After a switch the declared language is wrong, so the browser offers to translate (or translates) text that is already in the reader\x27s language.', 'Set document.documentElement.lang to the chosen language on every switch.');
  }
  // brand name without translate="no"
  for (const f of docs) {
    const header = (f.text.match(/<header\b[\s\S]*?<\/header>/i) || [null])[0];
    if (!header) continue;
    const hb = header.match(/<(a|h1|strong|span|div)\b([^>]*class\s*=\s*[\x22\x27][^\x22\x27]*\b(brand|logo|site-title|navbar-brand)\b[^\x22\x27]*[\x22\x27][^>]*)>([^<]{2,40})</i) || header.match(/<(h1|strong)\b([^>]*)>([^<]{2,40})</i);
    if (!hb) continue;
    const tagAttrs = hb[2] || '';
    const textNode = (hb[4] || hb[3] || '').trim();
    if (!textNode || /translate\s*=\s*[\x22\x27]?no|notranslate/i.test(tagAttrs) || /translate\s*=\s*[\x22\x27]?no|notranslate/i.test(header.slice(0, 200)) || disabled) continue;
    if (/^[A-Z][a-z]+[A-Z]|^[A-Z][a-z]+$|^[A-Z][a-z]+ [A-Z][a-z]+$/.test(textNode) || /[a-z][A-Z]/.test(textNode)) {
      add('LOW', f.rel, lineOf(f.text, f.text.indexOf(header) + header.indexOf(hb[0])), ('Brand \x22' + textNode + '\x22 in the header has no translate=\x22no\x22; translators may turn it into ordinary words.'), 'Add translate=\x22no\x22 (or class=\x22notranslate\x22) to the element that holds the brand name.');
    }
  }
  // React patterns: conditional bare text next to siblings (Google Translate wraps text in <font>; React then fails removeChild/insertBefore)
  let jsxLeads = 0;
  for (const f of files.filter((x) => JSX_EXT.test(x.rel))) {
    const t = f.text;
    const re = /\{\s*[\w.!?()[\]\s]+?\s*(&&\s*([\x27\x22\x60])[^\x27\x22\x60{}\n]{1,80}\2|\?\s*([\x27\x22\x60])[^\x27\x22\x60{}\n]{0,80}\3\s*:\s*([\x27\x22\x60])[^\x27\x22\x60{}\n]{0,80}\4)\s*\}/g;
    for (const m of t.matchAll(re)) {
      const before = t.slice(Math.max(0, m.index - 60), m.index);
      const after = t.slice(m.index + m[0].length, m.index + m[0].length + 60);
      const soleChild = />\s*$/.test(before) && /^\s*</.test(after) && !/^\s*<[a-zA-Z]/.test(after);
      if (soleChild) continue;
      if (!/>[^<{}]*$/.test(before) && !/^[^<{}]*</.test(after)) continue; // not inside element children
      if (jsxLeads++ > 30) break;
      const toggles = /&&/.test(m[1]);
      add('LOW', f.rel, lineOf(t, m.index), toggles
        ? ('Conditional bare text next to other children: ' + (excerpt(m[0], 60)) + '. With Google Translate on, React can crash (\x22Failed to execute \x27removeChild\x27 on \x27Node\x27\x22) when this text appears or disappears.')
        : ('Bare text that changes next to other children: ' + (excerpt(m[0], 60)) + '. With Google Translate on, React updates the hidden original text node, so the screen keeps showing the old value.'), 'Wrap the changing text in its own element, e.g. {cond && <span>text</span>}, and test with translation on.');
    }
  }
  if (!docs.some((f) => /<html\b/i.test(f.text)) && !files.some((f) => JSX_EXT.test(f.rel))) notes.push('No HTML documents or JSX found.');
  if (disabled) notes.push('Translation is switched off (translate=\x22no\x22 or notranslate meta) on at least one page. That avoids crashes but blocks readers who need translation; prefer fixing the hazards.');
  notes.push('Static leads only. Confirm in Chrome: right-click > Translate to another language, then use every screen that changes text (switch tabs, open menus, submit forms, toggle loading states) and watch the console.');
  return { title, findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.usage + '\n' + meta.summary + '\n')); return 0; }
  const r = await scan(path.resolve(pos[0] || '.'), opt);
  return render(r, opt.json);
}
