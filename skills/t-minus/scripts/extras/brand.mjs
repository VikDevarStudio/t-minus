// brand: every place the app shows its name and icon, and whether they agree.
// Page titles, Open Graph tags, favicon and touch icons (and whether the files exist), the web manifest,
// theme-color, email sender names, package and store names, Stripe statement descriptors. Static and read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, walk, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'brand',
  idea: '#214',
  kind: 'static',
  summary: 'one brand everywhere: titles, og tags, favicon, manifest, sender names, store names, missing icon files',
  usage: 'node tminus.mjs brand <project-dir> [--all] [--json]',
};

const TEST_PATH = /(^|\/)(tests?|__tests__|spec|e2e|cypress|playwright|__mocks__|stories|examples?|docs?|fixtures?)\//i;
const PAGE_EXT = /\.(html?|ejs|hbs|njk|liquid|jinja|j2|astro|vue|svelte|jsx|tsx|php)$/i;
const DEFAULT_TITLES = /^(React App|Vite App|Vite \+ \w+(?: \+ TS)?|Create Next App|Next\.js|Nuxt|SvelteKit( App)?|Svelte App|Angular|Ionic App|Expo|Document|Untitled|Home Page|My App|App|Welcome to Django|Django|Laravel|Rails|Index|Title|Page Title)$/i;
const SEP = /\s+[|\-–—·•:]\s+|\s*[|–—·•]\s*/;

function attr(tag, name) {
  const m = tag.match(new RegExp(('\\b' + name + '\\s*=\\s*(?:\x22([^\x22]*)\x22|\x27([^\x27]*)\x27|\\{\\s*[\x22\x27\x60]([^\x22\x27\x60]*)[\x22\x27\x60]\\s*\\}|([^\\s>]+))'), 'i'));
  return m ? (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '') : null;
}
const clean = (s) => String(s || '').replace(/\{%.*?%\}|\{\{.*?\}\}|\$\{.*?\}|\{[^}]*\}/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export async function scan(root, opt = {}) {
  const findings = []; const notes = []; const touch = []; // {kind, value, file, line}
  const all = walk(root);
  const fileSet = new Set(all);
  const files = textFiles(root, (rel) => !TEST_PATH.test(rel) && !/(^|\/)(\.github|\.claude|\.cursor)\//.test(rel));
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });

  function assetExists(ref, fromRel) {
    if (!ref || /^(https?:)?\/\//i.test(ref) || /^data:/.test(ref)) return null; // remote: not checked
    let r = ref.replace(/[?#].*$/, '');
    const st = r.match(/\{%\s*static\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*%\}/);
    if (st) r = ('static/' + (st[1]));
    if (/\{\{|\{%|\$\{|^\{/.test(r)) return null; // dynamic
    r = r.replace(/^\.\//, '');
    const candidates = [];
    if (r.startsWith('/')) {
      const p = r.slice(1);
      candidates.push(p, ('public/' + p), ('static/' + p), ('app/' + p), ('src/' + p), ('assets/' + p), ('www/' + p), ('dist/' + p));
    } else {
      candidates.push(path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), r)), r, ('public/' + r), ('static/' + r));
    }
    if (candidates.some((c) => fileSet.has(c))) return true;
    const tail = ('/' + (r.replace(/^\/+/, '').replace(/^static\//, '')));
    return all.some((f) => f.endsWith(tail) && !/node_modules/.test(f));
  }

  // ---- pages ----
  let pages = 0; let anyIcon = false; let anyTouch = false; let anyManifestLink = false; let anyTheme = false; let anyOg = false;
  for (const { rel, text } of files) {
    if (!PAGE_EXT.test(rel)) continue;
    const isDoc = /<html[\s>]|<head[\s>]|<title[\s>]|\{%\s*block\s+title|<Head[\s>]|export\s+const\s+metadata|<svelte:head>/i.test(text);
    if (!isDoc) continue;
    pages++;
    for (const m of text.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)) {
      const raw = m[1];
      const block = raw.match(/\{%\s*block\s+title\s*%\}([\s\S]*?)\{%\s*endblock/);
      const v = clean(block ? block[1] : raw);
      const line = lineOf(text, m.index);
      if (!v) continue;
      touch.push({ kind: 'title', value: v, file: rel, line });
      if (DEFAULT_TITLES.test(v)) add('MEDIUM', rel, line, ('Page title is a framework or template default: \x22' + v + '\x22. It shows in tabs, bookmarks, search results and link previews.'), 'Set the real app name (and the page name) as the title.');
    }
    for (const m of text.matchAll(/\{%\s*block\s+title\s*%\}([\s\S]*?)\{%\s*endblock/g)) {
      if (text.slice(Math.max(0, m.index - 200), m.index).includes('<title')) continue;
      const v = clean(m[1]); if (v) touch.push({ kind: 'title', value: v, file: rel, line: lineOf(text, m.index) });
    }
    const mt = text.match(/\btitle\s*:\s*[\x22\x27\x60]([^\x22\x27\x60]+)[\x22\x27\x60]/);
    if (/export\s+const\s+metadata/.test(text) && mt) touch.push({ kind: 'title', value: mt[1], file: rel, line: lineOf(text, mt.index) });
    for (const m of text.matchAll(/<meta\b[^>]*>/gi)) {
      const tag = m[0]; const line = lineOf(text, m.index);
      const key = (attr(tag, 'property') || attr(tag, 'name') || '').toLowerCase();
      const content = clean(attr(tag, 'content'));
      if (['og:title', 'og:site_name', 'twitter:title', 'application-name', 'apple-mobile-web-app-title'].includes(key)) { anyOg = anyOg || key.startsWith('og'); if (content) touch.push({ kind: key, value: content, file: rel, line }); }
      if (['og:image', 'twitter:image'].includes(key)) {
        anyOg = true;
        touch.push({ kind: key, value: attr(tag, 'content'), file: rel, line });
        const ex = assetExists(attr(tag, 'content'), rel);
        if (ex === false) add('MEDIUM', rel, line, ('' + key + ' points at ' + (attr(tag, 'content')) + ', which is not in the project. Link previews will show no image.'), 'Add the image (1200x630 is the common size) or fix the path; og:image should be an absolute https URL in production.');
        else if (ex === true && /^\//.test(attr(tag, 'content') || '')) add('LOW', rel, line, ('' + key + ' is a relative path (' + (attr(tag, 'content')) + '). Most link-preview crawlers need an absolute https URL.'), 'Use the full https URL of the image.');
      }
      if (key === 'theme-color') { anyTheme = true; touch.push({ kind: 'theme-color', value: attr(tag, 'content'), file: rel, line }); }
    }
    for (const m of text.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0]; const line = lineOf(text, m.index);
      const relAttr = (attr(tag, 'rel') || '').toLowerCase();
      const href = attr(tag, 'href');
      if (/\bicon\b/.test(relAttr) || /apple-touch-icon/.test(relAttr) || relAttr === 'manifest' || /mask-icon/.test(relAttr)) {
        if (/apple-touch-icon/.test(relAttr)) anyTouch = true; else if (relAttr === 'manifest') anyManifestLink = true; else anyIcon = true;
        touch.push({ kind: relAttr, value: href, file: rel, line });
        if (assetExists(href, rel) === false) add('MEDIUM', rel, line, ('<link rel=\x22' + relAttr + '\x22> points at ' + href + ', which is not in the project (browsers get a 404).'), 'Add the file or fix the path.');
      }
    }
    // header brand text and logo
    const header = (text.match(/<header\b[\s\S]*?<\/header>/i) || text.match(/<nav\b[\s\S]*?<\/nav>/i) || [null])[0];
    if (header) {
      const hb = header.match(/<a\b[^>]*class\s*=\s*[\x22\x27][^\x22\x27]*\b(brand|logo|navbar-brand|site-title)\b[^\x22\x27]*[\x22\x27][^>]*>([\s\S]*?)<\/a>/i) || header.match(/<(h1|strong|b)\b[^>]*>([\s\S]*?)<\/\1>/i);
      const v = hb && clean(hb[2].replace(/<[^>]*>/g, ' '));
      if (v && v.length < 40) touch.push({ kind: 'header', value: v, file: rel, line: lineOf(text, text.indexOf(header)) });
      for (const im of header.matchAll(/<img\b[^>]*>/gi)) {
        const alt = attr(im[0], 'alt'); const src = attr(im[0], 'src');
        const line = lineOf(text, text.indexOf(header) + im.index);
        if (alt == null || !alt.trim()) add('LOW', rel, line, ('Header logo ' + (src || '') + ' has no alt text, so screen readers don\x27t hear the app name.'), 'Add alt=\x22<app name>\x22 to the logo image.');
        if (src && assetExists(src, rel) === false) add('MEDIUM', rel, line, ('Header logo ' + src + ' is not in the project (broken image).'), 'Add the logo file or fix the path.');
      }
    }
    for (const m of text.matchAll(/(?:©|&copy;|\(c\)|copyright)\s*(\d{4})?\s*[-–]?\s*(\d{4})?\s*([^<\n.]{0,40})/gi)) {
      const year = Number(m[2] || m[1]);
      const who = clean(m[3]);
      if (who) touch.push({ kind: 'copyright', value: who, file: rel, line: lineOf(text, m.index) });
      const now = new Date().getFullYear();
      if (year && year < now - 1) add('LOW', rel, lineOf(text, m.index), ('Copyright year ' + year + ' looks stale (it is ' + now + ').'), 'Update the year, or render it from the current date.');
    }
  }

  // ---- manifest files ----
  const manifests = files.filter((f) => /(^|\/)(manifest\.json|[\w.-]*\.webmanifest)$/.test(f.rel) && !/(^|\/)(\.vscode|chrome-extension|extension)\//.test(f.rel));
  for (const { rel, text } of manifests) {
    let j; try { j = JSON.parse(text); } catch { continue; }
    if (!j || (typeof j !== 'object') || !('icons' in j || 'short_name' in j || 'start_url' in j)) continue;
    if (j.name) touch.push({ kind: 'manifest name', value: j.name, file: rel, line: 1 });
    if (j.short_name) touch.push({ kind: 'manifest short_name', value: j.short_name, file: rel, line: 1 });
    if (j.theme_color) touch.push({ kind: 'manifest theme_color', value: j.theme_color, file: rel, line: 1 });
    if (!j.name || !j.short_name) add('LOW', rel, 1, ('Web manifest is missing ' + (!j.name ? 'name' : 'short_name') + '.'), 'Set name and a short_name of 12 characters or fewer.');
    const icons = Array.isArray(j.icons) ? j.icons : [];
    const sizes = new Set(icons.flatMap((i) => String(i.sizes || '').split(/\s+/)));
    const missing = ['192x192', '512x512'].filter((s) => !sizes.has(s) && !sizes.has('any'));
    if (missing.length) add('LOW', rel, 1, ('Web manifest has no ' + (missing.join(' or ')) + ' icon (needed for install prompts and splash screens).'), 'Add PNG icons at 192x192 and 512x512.');
    if (!icons.some((i) => /maskable/.test(i.purpose || ''))) add('LOW', rel, 1, 'Web manifest has no maskable icon, so Android crops the icon into a circle badly.', 'Add a 512x512 icon with purpose \x22maskable\x22 and safe padding.');
    for (const i of icons) if (i.src && assetExists(i.src.startsWith('/') || /^https?:/.test(i.src) ? i.src : ('/' + i.src), rel) === false && assetExists(i.src, rel) === false) add('MEDIUM', rel, 1, ('Manifest icon ' + i.src + ' is not in the project.'), 'Add the icon file or fix the path.');
  }

  // ---- code touchpoints: mail senders, package/store names, statement descriptors ----
  for (const { rel, text } of files) {
    const base = path.posix.basename(rel);
    if (base === 'package.json' && !rel.includes('node_modules')) {
      try { const j = JSON.parse(text); if (j.name) touch.push({ kind: 'package name', value: j.name, file: rel, line: 1 }); if (j.productName) touch.push({ kind: 'productName', value: j.productName, file: rel, line: 1 }); } catch { /* ignore */ }
      continue;
    }
    if (base === 'app.json' || base === 'app.config.json') {
      try { const j = JSON.parse(text); const e = j.expo || j; if (e.name) touch.push({ kind: 'app name (expo)', value: e.name, file: rel, line: 1 }); } catch { /* ignore */ }
      continue;
    }
    if (/strings\.xml$/.test(rel)) { const m = text.match(/name=\x22app_name\x22[^>]*>([^<]+)</); if (m) touch.push({ kind: 'android app_name', value: m[1], file: rel, line: lineOf(text, m.index) }); continue; }
    if (base === 'capacitor.config.json' || base === 'capacitor.config.ts') { const m = text.match(/appName[\x22\x27]?\s*:\s*[\x22\x27]([^\x22\x27]+)/); if (m) touch.push({ kind: 'capacitor appName', value: m[1], file: rel, line: lineOf(text, m.index) }); continue; }
    if (!/\.(m?js|cjs|ts|py|rb|php|go)$/.test(rel)) continue;
    for (const m of text.matchAll(/\b(?:from|sender|DEFAULT_FROM_EMAIL|SERVER_EMAIL|MAIL_FROM\w*|from_email|EMAIL_FROM)\s*[:=]\s*(?:f)?[\x22\x27\x60]([^\x22\x27\x60\n]{3,80})[\x22\x27\x60]/g)) {
      const v = m[1];
      if (!/@|\w+\s*</.test(v)) continue;
      const display = clean(v.replace(/<[^>]*>/, '').replace(/[\x22\x27]/g, '')) || v;
      touch.push({ kind: 'email sender', value: display, raw: v, file: rel, line: lineOf(text, m.index) });
      if (!/</.test(v) && /@/.test(v)) add('LOW', rel, lineOf(text, m.index), ('Email sender \x22' + v + '\x22 has no display name, so inboxes show a bare address.'), 'Use \x22App Name <hello@yourdomain>\x22.');
      if (/@(gmail|yahoo|hotmail|outlook)\.com|example\.(com|org)|\.example\b|localhost/i.test(v)) add('MEDIUM', rel, lineOf(text, m.index), ('Email sender ' + v + ' is a personal or placeholder address; mail from it lands in spam or can\x27t be replied to.'), 'Send from an address on your own domain with SPF/DKIM set up.');
    }
    for (const m of text.matchAll(/statement_descriptor(?:_suffix)?[\x22\x27]?\s*[:=]\s*[\x22\x27\x60]([^\x22\x27\x60]+)[\x22\x27\x60]/g)) touch.push({ kind: 'stripe statement_descriptor', value: m[1], file: rel, line: lineOf(text, m.index) });
    for (const m of text.matchAll(/\b(?:SITE_NAME|APP_NAME|appName|siteName|BRAND_NAME|PRODUCT_NAME)\b\s*[:=]\s*[\x22\x27\x60]([^\x22\x27\x60\n]{2,40})[\x22\x27\x60]/g)) touch.push({ kind: 'name constant', value: m[1], file: rel, line: lineOf(text, m.index) });
  }

  const title = 'brand (name and icon in every touchpoint)';
  if (!pages && !touch.length) { notes.push('No pages or brand touchpoints found.'); return { title, findings, notes }; }

  // ---- brand name and spellings ----
  const votes = new Map(); // normalized -> {count, spellings:Set}
  const vote = (s, w = 1) => {
    const v = clean(s); if (!v || v.length > 40) return;
    const k = norm(v); if (k.length < 3 || DEFAULT_TITLES.test(v)) return;
    const e = votes.get(k) || { count: 0, spellings: new Map() };
    e.count += w; e.spellings.set(v, (e.spellings.get(v) || 0) + 1); votes.set(k, e);
  };
  for (const t of touch) {
    if (['og:site_name', 'manifest name', 'manifest short_name', 'header', 'application-name', 'name constant', 'app name (expo)', 'android app_name', 'capacitor appName', 'productName'].includes(t.kind)) vote(t.value, 2);
    if (['title', 'og:title', 'twitter:title', 'copyright', 'email sender'].includes(t.kind)) {
      const parts = clean(t.value).split(SEP).map((p) => p.trim()).filter(Boolean);
      for (const p of parts) vote(p, 1);
      const first = clean(t.value).split(/\s+/)[0]; if (first && parts.length === 1 && first !== clean(t.value)) vote(first, 0.5);
    }
  }
  const ranked = [...votes.entries()].sort((a, b) => b[1].count - a[1].count);
  const brand = ranked[0];
  if (brand) {
    const [key, e] = brand;
    const best = [...e.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0];
    notes.push(('App name looks like \x22' + best + '\x22 (seen ' + (Math.round(e.count)) + ' times across titles, headers, manifest and senders).'));
    // spellings across every touchpoint
    const spell = new Map();
    for (const t of touch) {
      if (!t.value || t.kind === 'package name' || /icon|manifest$|image|theme/.test(t.kind)) continue;
      const re = new RegExp(key.split('').join('[\\s._-]?'), 'ig');
      for (const m of String(t.value).matchAll(re)) {
        const s = m[0];
        if (!spell.has(s)) spell.set(s, []);
        spell.get(s).push(t);
      }
    }
    if (spell.size > 1) {
      const list = [...spell.entries()].map(([s, ts]) => ('\x22' + s + '\x22 (' + ts.length + 'x, e.g. ' + (ts[0].file) + ':' + (ts[0].line) + ')')).join(', ');
      const minority = [...spell.entries()].sort((a, b) => a[1].length - b[1].length)[0][1][0];
      add('LOW', minority.file, minority.line, ('The app name is spelled ' + spell.size + ' ways: ' + list + '.'), ('Pick one spelling (\x22' + best + '\x22) and use it everywhere users see the name.'));
    }
    for (const t of touch.filter((x) => x.kind === 'title')) {
      if (!norm(t.value).includes(key) && !DEFAULT_TITLES.test(t.value)) {
        if (opt.all) add('INFO', t.file, t.line, ('Title \x22' + (excerpt(t.value, 60)) + '\x22 does not include the app name.'), 'Add the app name, e.g. \x22Page - App\x22.');
      }
    }
    const others = ranked.slice(1).filter(([k, e2]) => e2.count >= 2 && !k.includes(key) && !key.includes(k) && [...e2.spellings.keys()].some((s) => /^[A-Z][\w]+(?:\s?[A-Z][\w]+)?$/.test(s)));
    if (others.length) notes.push(('Other names seen: ' + (others.slice(0, 4).map(([, e2]) => ('\x22' + ([...e2.spellings.keys()][0]) + '\x22')).join(', ')) + '. If one is an old or template name, replace it.'));
  }

  // ---- missing touchpoints ----
  const hasFaviconFile = all.some((f) => /(^|\/)(favicon\.(ico|png|svg)|icon\.(png|svg|ico))$/.test(f) && !TEST_PATH.test(f));
  const firstPage = touch.find((t) => t.kind === 'title') || { file: undefined, line: undefined };
  if (pages) {
    if (!anyIcon && !hasFaviconFile) add('MEDIUM', firstPage.file, undefined, 'No favicon: no <link rel=\x22icon\x22> and no favicon file. Tabs and bookmarks show a blank or the host\x27s default icon.', 'Add favicon.ico (or an SVG/PNG icon) and link it from every page head.');
    else if (!anyIcon && hasFaviconFile) add('INFO', undefined, undefined, 'A favicon file exists but no page links it; browsers only find /favicon.ico at the site root.', 'Link it with <link rel=\x22icon\x22 href=\x22...\x22>.');
    if (!anyTouch) add('LOW', firstPage.file, undefined, 'No apple-touch-icon: iPhone home-screen shortcuts show a screenshot instead of the icon.', 'Add a 180x180 PNG and <link rel=\x22apple-touch-icon\x22 href=\x22...\x22>.');
    if (!anyOg) add('LOW', firstPage.file, undefined, 'No Open Graph tags (og:title, og:image): shared links show a bare URL with no name or image.', 'Add og:title, og:site_name, og:image (absolute URL) on public pages.');
    if (!anyTheme && !manifests.length) add('INFO', undefined, undefined, 'No theme-color meta tag or web manifest (only matters if the app should feel installable on phones).', 'Add <meta name=\x22theme-color\x22> and a manifest with 192/512/maskable icons if the app is used on phones.');
    if (anyManifestLink && !manifests.length) add('MEDIUM', undefined, undefined, 'A page links a web manifest but no manifest file was found.', 'Add the manifest or remove the link.');
  }
  const mailCode = files.find((f) => /\.(m?js|cjs|ts|py|rb|php)$/.test(f.rel) && /\b(sendMail|send_mail|EmailMessage|nodemailer|mailer\.send|resend\.emails|sgMail|postmark|mail\.send)\b/.test(f.text));
  if (mailCode && !touch.some((t) => t.kind === 'email sender')) add('LOW', mailCode.rel, undefined, 'The app sends email but no sender (From) with the app name was found in code; check what inboxes will show.', 'Set a From like \x22App Name <hello@yourdomain>\x22 in the mail code or settings.');
  const stripeUsed = files.some((f) => /\bstripe\b/i.test(f.text) && /\.(m?js|ts|py|rb|php)$/.test(f.rel));
  if (stripeUsed && !touch.some((t) => t.kind === 'stripe statement_descriptor')) notes.push('Stripe is used but no statement_descriptor is set in code; card statements show the Stripe account default. Check it in the Stripe dashboard.');

  // inventory
  const kinds = {};
  for (const t of touch) (kinds[t.kind] = kinds[t.kind] || new Set()).add(clean(t.value) || t.value);
  notes.push(('Touchpoints: ' + (Object.entries(kinds).map(([k, v]) => ('' + k + ': ' + ([...v].slice(0, 4).map((x) => ('\x22' + (excerpt(x, 40)) + '\x22')).join(', ')) + (v.size > 4 ? (' +' + (v.size - 4)) : ''))).join('; ') || 'none') + '.'));
  if (opt.all) for (const t of touch) add('INFO', t.file, t.line, ('' + t.kind + ': ' + (excerpt(t.value || '', 80))));
  return { title, findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.usage + '\n' + meta.summary + '\n  --all   also list every touchpoint and titles without the app name\n')); return 0; }
  const r = await scan(path.resolve(pos[0] || '.'), opt);
  return render(r, opt.json);
}
