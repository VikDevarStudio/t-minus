// t-minus extra check: data-cost (idea #144, "what does one visit cost on a prepaid plan?").
// Estimates the weight of the main entry pages from built or static files on disk:
// the HTML plus the scripts, styles, images and fonts it references that exist in
// the project, and the fonts and images those stylesheets pull in. Reports MB per
// first visit and the biggest files. Converts to money only when the user passes
// --price-per-gb and --currency (no built-in prices). Flags images over 300 KB,
// fonts that are not woff2 and scripts over 300 KB. Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, lf } from './_lib.mjs';

export const meta = {
  name: 'data-cost',
  idea: '#144',
  kind: 'static',
  summary: 'Page weight per first visit from built/static files (MB, biggest files), optional cost with --price-per-gb; flags heavy images, JS and non-woff2 fonts',
  usage: 'node tminus.mjs data-cost <project-dir> [--price-per-gb <amount> --currency <code>] [--json]',
};

const STATIC_DIRS = ['dist', 'build', 'out', 'public', 'static', 'www', 'docs', '_site'];
const SKIP = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'site-packages']);
const IMG = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i; const FONT = /\.(woff2?|ttf|otf|eot)$/i; const JS = /\.(m?js)$/i; const CSS = /\.css$/i;
const TEXTY = /\.(html?|m?js|css|svg|json|txt|xml)$/i;
const KB = 1024; const MB = 1024 * 1024;

function listDir(root, rel, depth, out) {
  if (depth > 6 || out.length > 5000) return;
  let ents = []; try { ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { if (!SKIP.has(e.name)) listDir(root, r, depth + 1, out); } else if (e.isFile()) out.push(r);
  }
}
const size = (root, rel) => { try { return fs.statSync(path.join(root, rel)).size; } catch { return -1; } };
const read = (root, rel) => { try { return lf(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { return ''; } };
const fmt = (b) => (b >= MB ? (b / MB).toFixed(2) + ' MB' : (b / KB).toFixed(1) + ' KB');

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const assets = []; // all files in static/built folders
  const roots = [];
  for (const d of STATIC_DIRS) if (fs.existsSync(path.join(root, d))) { roots.push(d); listDir(root, d, 0, assets); }
  // app-level static folders (Django app/static, Flask static) one level down
  for (const e of (() => { try { return fs.readdirSync(root, { withFileTypes: true }); } catch { return []; } })()) {
    if (e.isDirectory() && !SKIP.has(e.name) && !STATIC_DIRS.includes(e.name) && fs.existsSync(path.join(root, e.name, 'static'))) { roots.push(e.name + '/static'); listDir(root, e.name + '/static', 0, assets); }
  }
  const tmplDirs = ['templates', ...fs.readdirSync(root).filter((n) => fs.existsSync(path.join(root, n, 'templates')) && n !== 'templates').map((n) => n + '/templates')].filter((d) => fs.existsSync(path.join(root, d)));
  const tmpl = []; for (const d of tmplDirs) listDir(root, d, 0, tmpl);
  const htmlAll = [...assets.filter((r) => /\.html?$/i.test(r)), ...tmpl.filter((r) => /\.html?$/i.test(r))];
  if (fs.existsSync(path.join(root, 'index.html'))) htmlAll.unshift('index.html');
  const rank = (r) => (/(^|\/)index\.html?$/i.test(r) ? 0 : /base\.html$/.test(r) ? 1 : /(home|landing|main)\.html?$/i.test(r) ? 2 : 3) * 10 + r.split('/').length;
  const pages = [...new Set(htmlAll)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).slice(0, opt.pages ? Number(opt.pages) : 3);
  if (!pages.length) return { title: 'data-cost', findings, notes: ['No HTML entry page found in ' + STATIC_DIRS.join(', ') + ', templates or the project root. Build the app first (npm run build) and re-run, or measure on the running app with the browser network panel.'] };

  const resolveRef = (fromRel, ref) => {
    ref = ref.split(/[?#]/)[0]; if (!ref || /^(https?:)?\/\//i.test(ref) || /^(data|mailto|tel|javascript):/i.test(ref) || /\{\{|\$\{/.test(ref)) return null;
    const st = /\{%\s*static\s+[\x27\x22]([^\x27\x22]+)/.exec(ref); if (st) ref = '/' + st[1];
    const cands = [];
    if (ref.startsWith('/')) { const p = ref.replace(/^\/+/, '').replace(/^static\//, ''); for (const r of roots) cands.push(r + '/' + p, r + '/' + ref.replace(/^\/+/, '')); cands.push(ref.replace(/^\/+/, '')); }
    else cands.push(path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), ref)), ...roots.map((r) => r + '/' + ref));
    return cands.find((c) => size(root, c) >= 0) || null;
  };
  const pageRows = [];
  for (const page of pages) {
    let html = read(root, page);
    for (let i = 0, cur = html; i < 3; i++) { // Django/Jinja {% extends %}: the parent's assets load too
      const ex = /\{%\s*extends\s+[\x27\x22]([^\x27\x22]+)/.exec(cur); if (!ex) break;
      const parent = tmplDirs.map((d) => d + '/' + ex[1]).find((c) => size(root, c) >= 0); if (!parent) break;
      cur = read(root, parent); html += '\n' + cur;
    }
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    const got = new Map([[page, size(root, page)]]); const external = new Set();
    const refs = [];
    for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*[\x27\x22]([^\x27\x22]+)/gi)) refs.push(m[1]);
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) { if (/rel\s*=\s*[\x27\x22]?(stylesheet|preload|modulepreload|icon)/i.test(m[0])) { const h = /href\s*=\s*[\x27\x22]([^\x27\x22]+)/i.exec(m[0]); if (h) refs.push(h[1]); } }
    for (const m of html.matchAll(/<(?:img|source|video|audio)\b[^>]*>/gi)) { const s = /\ssrc\s*=\s*[\x27\x22]([^\x27\x22]+)/i.exec(m[0]); if (s) refs.push(s[1]); const ss = /srcset\s*=\s*[\x27\x22]([^\x27\x22]+)/i.exec(m[0]); if (ss) refs.push(ss[1].split(',')[0].trim().split(/\s+/)[0]); const po = /poster\s*=\s*[\x27\x22]([^\x27\x22]+)/i.exec(m[0]); if (po) refs.push(po[1]); }
    for (const m of html.matchAll(/url\(\s*[\x27\x22]?([^\x27\x22)]+)/gi)) refs.push(m[1]);
    for (const m of html.matchAll(/\{%\s*static\s+[\x27\x22]([^\x27\x22]+)[\x27\x22]\s*%\}/g)) refs.push('{% static \x27' + m[1] + '\x27');
    const queue = refs.map((r) => [page, r]);
    while (queue.length) {
      const [from, ref] = queue.shift();
      if (/^(https?:)?\/\//i.test(ref)) { try { external.add(new URL(ref, 'https://x').host); } catch { /* ignore */ } continue; }
      const f = resolveRef(from, ref); if (!f || got.has(f)) continue;
      got.set(f, size(root, f));
      if (CSS.test(f)) for (const m of read(root, f).matchAll(/url\(\s*[\x27\x22]?([^\x27\x22)]+)|@import\s+[\x27\x22]([^\x27\x22]+)/gi)) queue.push([f, m[1] || m[2]]);
    }
    const files = [...got].filter(([, s]) => s >= 0);
    const raw = files.reduce((s, [, n]) => s + n, 0);
    const wire = files.reduce((s, [f, n]) => s + (TEXTY.test(f) ? n * 0.3 : n), 0);
    pageRows.push({ page, raw, wire, files: files.sort((a, b) => b[1] - a[1]), external: [...external] });
  }
  for (const p of pageRows) {
    notes.push(p.page + ': ' + fmt(p.raw) + ' on disk, about ' + fmt(p.wire) + ' over the wire if text is gzip/brotli compressed (' + p.files.length + ' file(s)). Biggest: ' + p.files.slice(0, 5).map(([f, n]) => path.posix.basename(f) + ' ' + fmt(n)).join(', ') + '.' + (p.external.length ? ' Not counted, loaded from other hosts: ' + p.external.slice(0, 6).join(', ') + '.' : ''));
  }
  const worst = pageRows.reduce((a, b) => (b.wire > a.wire ? b : a));
  const price = opt['price-per-gb'] != null && opt['price-per-gb'] !== true ? Number(opt['price-per-gb']) : null;
  if (price != null && !Number.isNaN(price)) {
    const cur = opt.currency && opt.currency !== true ? String(opt.currency).toUpperCase() : '(currency not given)';
    const per = (worst.wire / (1024 * MB)) * price;
    notes.push('Cost of one first visit to ' + worst.page + ' at ' + price + ' ' + cur + ' per GB: ' + per.toFixed(4) + ' ' + cur + ' (' + (per * 1000).toFixed(2) + ' ' + cur + ' per 1000 visits). Price supplied by the user; say where and when it was looked up.');
  } else notes.push('No cost computed: pass --price-per-gb <amount> --currency <code> with a current local prepaid data price you looked up (and note the date).');
  if (worst.wire > 2 * MB) findings.push({ sev: 'MEDIUM', file: worst.page, what: 'First visit weighs about ' + fmt(worst.wire) + ' over the wire. On a slow or prepaid connection that is slow and costs the visitor money.', fix: 'Compress and resize images (WebP/AVIF, srcset), split and lazy-load scripts, subset fonts; aim under 1 MB for the first view and re-run.' });
  // asset flags over every static/built file
  const flagged = (re, limit) => assets.filter((r) => re.test(r) && size(root, r) > limit).map((r) => [r, size(root, r)]).sort((a, b) => b[1] - a[1]);
  const big = flagged(IMG, 300 * KB); const bigJs = flagged(JS, 300 * KB);
  const oldFonts = assets.filter((r) => FONT.test(r) && !/\.woff2$/i.test(r));
  if (big.length) findings.push({ sev: 'MEDIUM', file: big[0][0], what: big.length + ' image(s) over 300 KB: ' + big.slice(0, 5).map(([f, n]) => f + ' ' + fmt(n)).join(', ') + (big.length > 5 ? ', ' + (big.length - 5) + ' more' : '') + '.', fix: 'Resize to the largest size shown on screen, convert to WebP or AVIF, serve srcset sizes, and lazy-load images below the fold.' });
  if (bigJs.length) findings.push({ sev: 'MEDIUM', file: bigJs[0][0], what: bigJs.length + ' script file(s) over 300 KB: ' + bigJs.slice(0, 5).map(([f, n]) => f + ' ' + fmt(n)).join(', ') + '.', fix: 'Code-split by route, lazy-load heavy widgets (maps, editors, charts), drop unused libraries; check with a bundle analyzer.' });
  if (oldFonts.length) findings.push({ sev: 'LOW', file: oldFonts[0], what: oldFonts.length + ' font file(s) not in woff2: ' + oldFonts.slice(0, 5).join(', ') + '.', fix: 'Convert to woff2 (often 30% smaller than woff, far smaller than ttf), subset to the characters used, and drop the old formats from @font-face.' });
  notes.push('Static estimate from files on disk: lazy-loaded chunks, API data and third-party scripts are not counted. Confirm on the running app with the browser network panel (disable cache, throttle to a slow mobile profile).');
  return { title: 'data-cost', findings, notes, pages: pageRows.map((p) => ({ page: p.page, bytes: p.raw, wireBytes: Math.round(p.wire), files: p.files.length })) };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n  --pages <n>  how many entry pages to weigh (default 3)\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
