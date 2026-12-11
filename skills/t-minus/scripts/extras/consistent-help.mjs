// t-minus extra check: consistent-help (benchmark miss M8, WCAG 2.2 "Consistent Help").
// Finds help, support and contact links across screens (standalone pages, and sections
// of a single-page app) and compares them: the same kind of help should have the same
// label, in the same language as the page, in the same place on every screen.
// Flags differing labels, label languages that differ from each other or from the page's
// <html lang>, different places (header, footer, top or bottom of the screen), and
// screens that leave it out. Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { textFiles, lineOf, excerpt, args, render } from './_lib.mjs';

export const meta = {
  name: 'consistent-help',
  idea: 'M8',
  kind: 'static',
  summary: 'Help, support and contact links across screens: different labels, mixed languages, moved position, missing on some screens (WCAG 2.2 Consistent Help)',
  usage: 'node tminus.mjs consistent-help <project-dir> [--json]',
};

const MARKUP = /\.(html?|ejs|hbs|njk|jinja|j2|liquid|php|erb|vue|svelte|astro|jsx|tsx|js|mjs|ts)$/i;

// Label words by language. Small on purpose: these are help-link labels, not a dictionary.
const LANG_WORDS = {
  en: /\b(help|need|support|contact|us|get|customer|service|ask|questions?|faq|center|centre|chat|talk|reach)\b/i,
  id: /\b(bantuan|butuh|perlu|hubungi|kami|kontak|pusat|layanan|pelanggan|tanya|pertanyaan|bantu|obrolan)\b/i,
  es: /\b(ayuda|contacto|soporte|cont[a\u00e1]ctanos|preguntas)\b/i,
  fr: /\b(aide|assistance|contactez|nous)\b/i,
  de: /\b(hilfe|kontakt|kundendienst)\b/i,
  pt: /\b(ajuda|suporte|fale|conosco)\b/i,
};
const HELP_LABEL = /\b(help|need help|get help|support|contact|contact us|faq|customer service|ask us|help center|help centre|live chat|chat with us|bantuan|butuh bantuan|hubungi kami|kontak|pusat bantuan|layanan pelanggan|ayuda|contacto|soporte|aide|contactez|hilfe|kontakt|ajuda|suporte|fale conosco)\b/i;
const HELP_HREF = /(\/|#|^)(help|support|contact|contact-us|faq|bantuan|kontak|hubungi|ayuda|contacto|soporte|aide|hilfe|kontakt|ajuda)(\b|\/|\.|$)|^mailto:(help|support|contact|cs|care|bantuan|hello)@|^tel:|wa\.me\/|api\.whatsapp\.com|t\.me\//i;
const WIDGET = /(widget\.intercom\.io|js\.intercomcdn|client\.crisp\.chat|embed\.tawk\.to|static\.zdassets\.com|wchat\.freshchat|code\.tidio\.co|cdn\.livechatinc|js\.hs-scripts\.com)/i;

const ANCHOR = /<(a|Link|NuxtLink|router-link|RouterLink|button)\b([^>]*)>([\s\S]{0,240}?)<\/\1>/gi;
const SCREEN_OPEN = /<(section|main|div|template|article)\b[^>]*\b(?:id|class|data-screen|data-page|data-view)\s*=\s*[\x22\x27]([^\x22\x27]*)[\x22\x27][^>]*>/gi;
const SCREEN_HINT = /\b(screen|page|view|step|panel|route)\b|^[a-z][\w-]*$/i;

function labelOf(inner) {
  return inner.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim();
}
function attr(attrs, names) {
  for (const n of names) {
    const m = attrs.match(new RegExp('(?:^|\\s|:)' + n + '\\s*=\\s*(?:[\\x22\\x27]([^\\x22\\x27]*)[\\x22\\x27]|\\{\\s*[\\x22\\x27]([^\\x22\\x27]*)[\\x22\\x27]\\s*\\})', 'i'));
    if (m) return m[1] || m[2] || '';
  }
  return '';
}
function langOf(label) {
  const hits = Object.entries(LANG_WORDS).filter(([, re]) => re.test(label)).map(([k]) => k);
  if (hits.length === 1) return hits[0];
  if (hits.includes('en') && hits.length === 2) return hits.find((h) => h !== 'en');
  return hits.length ? hits[0] : '';
}
function kindOf(href, label) {
  const h = (href || '').toLowerCase();
  if (/^mailto:|^tel:|wa\.me|whatsapp|t\.me\/|contact|kontak|hubungi/.test(h) || /contact|hubungi|kontak/i.test(label)) return 'contact';
  if (/chat|obrolan/i.test(h + ' ' + label)) return 'chat';
  return 'self-help';
}
function normHref(h) {
  const s = (h || '').trim().toLowerCase();
  if (!s || s === '#') return '';
  return s.replace(/[?#].*$/, '').replace(/\/+$/, '');
}
function depth(text, idx, tag) {
  const before = text.slice(0, idx);
  const o = (before.match(new RegExp('<' + tag + '\\b', 'gi')) || []).length;
  const c = (before.match(new RegExp('</' + tag + '\\s*>', 'gi')) || []).length;
  return o > c;
}

function screensIn(rel, text) {
  // Single-page apps keep several screens in one file: sections or divs named like screens.
  const marks = [];
  for (const m of text.matchAll(SCREEN_OPEN)) {
    const tag = m[1].toLowerCase();
    const name = m[2].trim().split(/\s+/)[0];
    if (!name) continue;
    if (tag === 'section' || tag === 'template' || (SCREEN_HINT.test(m[2]) && /\b(screen|page|view|step|route)\b/i.test(m[2]))) {
      const close = text.indexOf('</' + tag, m.index + m[0].length);
      marks.push({ name, start: m.index, end: close > 0 ? close : text.length, tag });
    }
  }
  const sections = marks.filter((x) => x.tag === 'section' || x.tag === 'div' || x.tag === 'article');
  return sections.length >= 2 ? sections : [];
}

function regionOf(text, idx, screen) {
  for (const t of ['header', 'nav', 'footer', 'aside']) if (depth(text, idx, t)) return t;
  if (screen) {
    const span = Math.max(1, screen.end - screen.start);
    const r = (idx - screen.start) / span;
    return r < 0.34 ? 'top of the screen' : (r > 0.66 ? 'bottom of the screen' : 'middle of the screen');
  }
  return 'page body';
}

export async function scan(root) {
  const out = [];
  const notes = [];
  const files = textFiles(root, (rel) => MARKUP.test(rel));
  const links = []; // { rel, line, screen, label, href, lang, pageLang, region, kind }
  const screensSeen = []; // { id, hasHelp }
  const widgets = [];
  for (const { rel, text } of files) {
    if (/(^|\/)(tests?|__tests__|spec|e2e|fixtures?)\//i.test(rel) || /\.(test|spec)\.\w+$/.test(rel)) continue;
    if (/(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel)) continue;
    for (const m of text.matchAll(/<script[^>]+src\s*=\s*[\x22\x27]([^\x22\x27]+)/gi)) if (WIDGET.test(m[1])) widgets.push(rel + ':' + lineOf(text, m.index));
    const pageLang = ((text.match(/<html\b[^>]*\blang\s*=\s*[\x22\x27]([a-zA-Z]{2})/i) || [])[1] || '').toLowerCase();
    const standalone = /<html\b|<body\b/i.test(text);
    const extendsLayout = /\{%\s*extends\b|\{\{<\s*layout|layout\s*:\s*[\x22\x27]/.test(text);
    const screens = screensIn(rel, text);
    const found = [];
    for (const m of text.matchAll(ANCHOR)) {
      const attrs = m[2];
      const label = labelOf(m[3]) || attr(attrs, ['aria-label', 'title']);
      const href = attr(attrs, ['href', 'to']);
      if (!(HELP_LABEL.test(label) || (href && HELP_HREF.test(href)))) continue;
      if (!label || label.length > 40) continue;
      const screen = screens.find((s) => m.index > s.start && m.index < s.end) || null;
      found.push({ rel, line: lineOf(text, m.index), screen: screen ? (rel + '#' + screen.name) : rel, label, href, lang: langOf(label), pageLang, region: regionOf(text, m.index, screen), kind: kindOf(href, label), standalone });
    }
    links.push(...found);
    if (extendsLayout && !found.length) {
      // The page inherits the shared layout, which is checked on its own.
    } else if (screens.length) {
      const inShared = found.some((f) => f.screen === rel); // in a shared header or footer, outside every screen
      for (const s of screens) screensSeen.push({ id: rel + '#' + s.name, hasHelp: inShared || found.some((f) => f.screen === rel + '#' + s.name) });
    } else if (standalone && !extendsLayout) {
      screensSeen.push({ id: rel, hasHelp: found.length > 0 });
    }
  }

  const fmt = (l) => ('\x22' + l.label + '\x22 (' + l.screen + ', line ' + l.line + ', ' + l.region + ')');
  const byKind = {};
  for (const l of links) (byKind[l.kind] ||= []).push(l);
  for (const [kind, group] of Object.entries(byKind)) {
    const screens = [...new Set(group.map((l) => l.screen))];
    if (screens.length < 2) continue;
    const first = group[0];
    const labels = [...new Set(group.map((l) => l.label.toLowerCase().replace(/[?!.:]+$/, '')))];
    if (labels.length > 1) {
      out.push({ sev: 'MEDIUM', file: first.rel, line: first.line, what: ('The same ' + kind + ' option has ' + labels.length + ' different labels across screens: ' + excerpt(group.map(fmt).join('; '), 300) + '. People look for help by its name; a new name on another screen reads as a different thing (WCAG 2.2 Consistent Help).'),
        fix: 'Use one label for it everywhere, in the page\x27s language (or from the translation file), for example one shared component or partial.' });
    }
    const langs = [...new Set(group.map((l) => l.lang).filter(Boolean))];
    if (langs.length > 1) {
      out.push({ sev: 'MEDIUM', file: first.rel, line: first.line, what: ('The ' + kind + ' link changes language between screens (' + langs.join(' and ') + '): ' + excerpt(group.map(fmt).join('; '), 300) + '.'),
        fix: 'Pick the label from the same translation key on every screen, so it follows the language the user chose.' });
    }
    const regions = [...new Set(group.map((l) => l.region))];
    if (regions.length > 1) {
      out.push({ sev: 'MEDIUM', file: first.rel, line: first.line, what: ('The ' + kind + ' link moves between screens (' + regions.join(' vs ') + '): ' + excerpt(group.map(fmt).join('; '), 300) + '. WCAG 2.2 Consistent Help (level A) asks for the same relative place on every screen that offers it.'),
        fix: 'Put the help link in one shared place (the header or the footer) rendered on every screen, instead of a different spot per screen.' });
    }
  }
  for (const l of links) {
    if (l.lang && l.pageLang && l.lang !== l.pageLang && Object.keys(LANG_WORDS).includes(l.pageLang)) {
      out.push({ sev: 'LOW', file: l.rel, line: l.line, what: ('Help label \x22' + l.label + '\x22 is ' + l.lang + ' but the page says lang=\x22' + l.pageLang + '\x22, so screen readers read it with the wrong voice and users of the other language miss it.'),
        fix: 'Translate the label to the page language, or mark it with lang=\x22' + l.lang + '\x22 if mixing is intended.' });
    }
  }
  const withHelp = screensSeen.filter((s) => s.hasHelp);
  const without = screensSeen.filter((s) => !s.hasHelp);
  if (withHelp.length >= 1 && without.length && links.length) {
    out.push({ sev: 'LOW', file: links[0].rel, what: ('' + withHelp.length + ' screen(s) offer a help link but ' + without.length + ' do not: ' + excerpt(without.map((s) => s.id).join(', '), 200) + '. People get stuck on the screens without it (checkout, sign-in and errors matter most).'),
      fix: 'Render the help link from the shared layout (header or footer) so every screen has it in the same place.' });
  }
  notes.push('Found ' + links.length + ' help/support/contact link(s) on ' + new Set(links.map((l) => l.screen)).size + ' screen(s); ' + screensSeen.length + ' screen(s) checked.');
  if (widgets.length) notes.push('Chat or help widget script(s): ' + excerpt(widgets.join(', '), 160) + '. A widget loaded from the shared layout is consistent by construction; check it shows on every screen.');
  if (!links.length) notes.push('No help links found. If the app offers help in an unusual way (icon-only button, menu item built in code), check it by hand on each screen.');
  notes.push('Lead list from the source. Confirm in a browser: open each screen in each language and note where the help link is and what it says.');
  return { title: 'consistent-help', findings: out, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
