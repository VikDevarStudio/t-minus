// t-minus extra check: licenses (idea #195, "rights check").
// Inventories the third-party rights in a project: npm packages (installed
// node_modules, else package-lock.json, else direct deps as unknown), Python
// packages (dist-info METADATA in a virtualenv inside the project, else the
// requirements as unknown), fonts, images and media in asset folders, and
// copied files that carry their own license header. Flags copyleft or unknown
// licenses, a missing third-party notices file, self-hosted paid fonts and
// stock-photo or watermark file names. Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { walk, textFiles, excerpt, args, render } from './_lib.mjs';

export const meta = {
  name: 'licenses',
  idea: '#195',
  kind: 'static',
  summary: 'Rights inventory: npm/Python package licenses, fonts, images and media, copied snippets; flags copyleft, unknown, missing notices, paid fonts, stock files',
  usage: 'node tminus.mjs licenses <project-dir> [--list] [--json]',
};

const NOTICE_FILE = /(^|\/)(attributions?|credits?|notices?|third[-_ ]?party[\w.-]*|third[-_ ]?party[-_ ]?notices?|oss[-_ ]?licen[sc]es?|open[-_ ]?source[-_ ]?licen[sc]es?|licenses)(\.(md|txt|html?|json))?$/i;
const FONT_EXT = /\.(woff2?|ttf|otf|eot)$/i;
const MEDIA_EXT = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|mp4|webm|mov|m4v|mp3|wav|ogg|m4a|flac|lottie)$/i;
const ASSET_DIR = /(^|\/)(public|static|assets?|media|images?|img|icons?|fonts?|res|resources|www)\//i;
const STOCK_NAME = /(shutterstock|istock(photo)?|gettyimages|getty[-_]|dreamstime|depositphotos|adobestock|adobe[-_]stock|123rf|alamy|bigstock|stock[-_]?photo|watermark|[-_.]preview[-_.]|[-_.]comp[-_.]|envato|freepik[-_]premium)/i;
// Commercial typefaces that need a paid web/app license when self-hosted.
const PAID_FONTS = /\b(proxima[ -]?nova|gotham|futura(?! ?pt)|avenir|helvetica[ -]?neue|helvetica|circular(?:[ -]?std)?|brandon[ -]?grotesque|gilroy|akzidenz|neue[ -]?haas|graphik|sofia[ -]?pro|museo[ -]?sans|din[ -]?(?:pro|next)|frutiger|myriad|univers|gill[ -]?sans|segoe[ -]?ui|san[ -]?francisco|sf[ -]?pro|trade[ -]?gothic|benton[ -]?sans|freight|tt[ -]?(?:norms|commons|hoves)|apercu|gt[ -]?(?:walsheim|america|eesti)|aktiv[ -]?grotesk|calibre|canela|sohne|söhne)\b/i;
const COPYLEFT = /\b(A?GPL|LGPL|SSPL|EUPL|OSL|CPAL|MPL|EPL|CDDL|CC-BY-SA|CC-BY-NC|Commons Clause|BUSL|Elastic)/i;
const STRONG = /\b(AGPL|SSPL|CPAL|OSL|EUPL|Commons Clause|CC-BY-NC|BUSL|Elastic)/i;
const PERMISSIVE = /^(MIT|ISC|BSD|Apache|0BSD|Unlicense|CC0|Zlib|Python-2\.0|PSF|BlueOak|WTFPL|MIT-0|CC-BY-[34]|Artistic|Ruby|OFL|X11|BSL-1\.0|PostgreSQL|HPND)/i;
const DISTRIBUTED_DEPS = ['react', 'react-dom', 'vue', 'svelte', 'next', 'nuxt', '@angular/core', 'preact', 'solid-js', 'astro', 'vite', 'webpack', 'parcel', 'esbuild', 'rollup', '@sveltejs/kit', 'gatsby', '@remix-run/react', 'react-native', 'expo', '@capacitor/core', 'cordova', 'electron', '@tauri-apps/api', 'ionic', '@ionic/core'];
const MOBILE_DEPS = ['react-native', 'expo', '@capacitor/core', 'cordova', 'electron', '@tauri-apps/api', '@ionic/core'];

function readJSON(abs) { try { return JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { return null; } }
function exists(abs) { try { fs.accessSync(abs); return true; } catch { return false; } }

function licenseOf(pj) {
  let l = pj.license;
  if (l && typeof l === 'object') l = l.type;
  if (!l && Array.isArray(pj.licenses)) l = pj.licenses.map((x) => (typeof x === 'string' ? x : x && x.type)).filter(Boolean).join(' OR ');
  return (l && String(l).trim()) || '';
}

function guessFromLicenseFile(dir) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => /^(licen[sc]e|copying)(\.|$)/i.test(n)); } catch { return ''; }
  for (const n of names) {
    let t = '';
    try { t = fs.readFileSync(path.join(dir, n), 'utf8').slice(0, 3000); } catch { continue; }
    if (/GNU AFFERO/i.test(t)) return 'AGPL (from LICENSE file)';
    if (/GNU LESSER/i.test(t)) return 'LGPL (from LICENSE file)';
    if (/GNU GENERAL PUBLIC/i.test(t)) return 'GPL (from LICENSE file)';
    if (/Apache License/i.test(t)) return 'Apache-2.0 (from LICENSE file)';
    if (/Permission is hereby granted, free of charge/i.test(t)) return 'MIT (from LICENSE file)';
    if (/Redistribution and use in source and binary forms/i.test(t)) return 'BSD (from LICENSE file)';
    if (/Permission to use, copy, modify, and\/or distribute/i.test(t)) return 'ISC (from LICENSE file)';
    if (/Mozilla Public License/i.test(t)) return 'MPL-2.0 (from LICENSE file)';
  }
  return '';
}

function classify(lic) {
  if (!lic || /^(UNKNOWN|NONE|UNLICENSED|SEE LICENSE IN|Custom|Proprietary|Commercial|Other)/i.test(lic)) return 'unknown';
  // "(MIT OR GPL-3.0)" lets the user pick the permissive one.
  const parts = lic.replace(/[()]/g, '').split(/\s+OR\s+|\s*\/\s*/i);
  if (parts.some((p) => PERMISSIVE.test(p.trim()))) return /\bAND\b/i.test(lic) && COPYLEFT.test(lic) ? 'copyleft' : 'permissive';
  if (COPYLEFT.test(lic)) return 'copyleft';
  return 'unknown';
}

// ---------- npm ----------
function npmInventory(root, pkgDir) {
  const base = path.join(root, pkgDir);
  const pj = readJSON(path.join(base, 'package.json')) || {};
  const lock = readJSON(path.join(base, 'package-lock.json'));
  const lockPk = (lock && lock.packages) || {};
  const items = []; // { name, version, license, dev, source }
  const nm = path.join(base, 'node_modules');
  if (exists(nm)) {
    const stack = [nm];
    let guard = 0;
    while (stack.length && guard++ < 20000) {
      const dir = stack.pop();
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (!e.isDirectory() || e.name.startsWith('.')) continue;
        const d = path.join(dir, e.name);
        if (e.name.startsWith('@')) { stack.push(d); continue; }
        const p = readJSON(path.join(d, 'package.json'));
        if (!p || !p.name) continue;
        const relKey = path.relative(base, d).split(path.sep).join('/');
        let lic = licenseOf(p);
        if (!lic) lic = guessFromLicenseFile(d);
        const lk = lockPk[relKey] || {};
        items.push({ name: p.name, version: p.version || '', license: lic || 'none recorded', dev: !!(lk.dev || lk.devOptional), source: 'node_modules' });
        if (exists(path.join(d, 'node_modules'))) stack.push(path.join(d, 'node_modules'));
      }
    }
    return { items, from: ('' + (pkgDir || '.') + '/node_modules'), pj };
  }
  if (lock && lock.packages) {
    for (const [k, v] of Object.entries(lockPk)) {
      if (!k) continue;
      const name = v.name || k.replace(/^.*node_modules\//, '');
      items.push({ name, version: v.version || '', license: v.license ? String(v.license) : 'none recorded', dev: !!(v.dev || v.devOptional), source: 'package-lock.json' });
    }
    return { items, from: ('' + (pkgDir || '.') + '/package-lock.json'), pj };
  }
  for (const [n, v] of Object.entries(pj.dependencies || {})) items.push({ name: n, version: v, license: 'unknown until installed', dev: false, source: 'package.json' });
  for (const [n, v] of Object.entries(pj.devDependencies || {})) items.push({ name: n, version: v, license: 'unknown until installed', dev: true, source: 'package.json' });
  return { items, from: ('' + (pkgDir || '.') + '/package.json (not installed)'), pj };
}

// ---------- Python ----------
function findVenvs(root) {
  const out = [];
  const stack = [['', 0]];
  while (stack.length) {
    const [rel, depth] = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    if (entries.some((e) => e.isFile() && e.name === 'pyvenv.cfg')) { out.push(rel); continue; }
    if (depth >= 2) continue;
    for (const e of entries) {
      if (e.isDirectory() && !['node_modules', '.git', '__pycache__'].includes(e.name)) stack.push([rel ? ('' + rel + '/' + e.name) : e.name, depth + 1]);
    }
  }
  return out;
}

function pyInventory(root, venvRel) {
  const items = [];
  const libs = [path.join(root, venvRel, 'lib'), path.join(root, venvRel, 'Lib')];
  for (const lib of libs) {
    let pys = [];
    try { pys = fs.readdirSync(lib).filter((n) => /^python/i.test(n) || n === 'site-packages'); } catch { continue; }
    for (const py of pys) {
      const sp = py === 'site-packages' ? path.join(lib, py) : path.join(lib, py, 'site-packages');
      let dis = [];
      try { dis = fs.readdirSync(sp).filter((n) => n.endsWith('.dist-info')); } catch { continue; }
      for (const di of dis) {
        let t = '';
        try { t = fs.readFileSync(path.join(sp, di, 'METADATA'), 'utf8').split(/\r?\n\r?\n/)[0]; } catch { continue; }
        const get = (k) => { const m = t.match(new RegExp(('^' + k + ':\\s*(.+)$'), 'mi')); return m ? m[1].trim() : ''; };
        const classifiers = [...t.matchAll(/^Classifier:\s*License ::\s*(.+)$/gmi)].map((m) => m[1].replace(/^OSI Approved ::\s*/i, '').trim());
        let lic = get('License-Expression') || '';
        const licField = get('License');
        if (!lic && licField && licField.length < 60 && !/^UNKNOWN$/i.test(licField)) lic = licField;
        if (!lic && classifiers.length) lic = classifiers.join(' OR ');
        lic = lic.replace(/MIT License/i, 'MIT').replace(/BSD License/i, 'BSD').replace(/Apache Software License/i, 'Apache-2.0')
          .replace(/GNU Affero General Public License[^,]*/i, 'AGPL').replace(/GNU Lesser General Public License[^,]*/i, 'LGPL').replace(/GNU General Public License[^,]*/i, 'GPL');
        items.push({ name: get('Name') || di.replace(/-[\d.]+\.dist-info$/, ''), version: get('Version'), license: lic || 'none recorded', dev: false, source: ('' + venvRel + '/') });
      }
    }
  }
  return items;
}

function pyRequirements(files) {
  const items = [];
  for (const { rel, text } of files) {
    if (/(^|\/)requirements[\w.-]*\.txt$/.test(rel)) {
      const dev = /dev|test/i.test(rel);
      for (const l of text.split('\n')) {
        const m = l.trim().match(/^([A-Za-z0-9][A-Za-z0-9._-]*)/);
        if (m && !l.trim().startsWith('-')) items.push({ name: m[1], version: (l.split(/[=<>~!]=?/)[1] || '').trim(), license: 'unknown until installed', dev, source: rel });
      }
    } else if (/(^|\/)pyproject\.toml$/.test(rel)) {
      const block = text.match(/^dependencies\s*=\s*\[([\s\S]*?)\]/m);
      if (block) for (const m of block[1].matchAll(/[\x22\x27]([A-Za-z0-9][A-Za-z0-9._-]*)/g)) items.push({ name: m[1], version: '', license: 'unknown until installed', dev: false, source: rel });
    }
  }
  return items;
}

// ---------- project ----------
function projectStance(root, rootFiles, pj) {
  const licFile = rootFiles.find((n) => /^(licen[sc]e|copying)(\.|$)/i.test(n));
  let own = '';
  if (licFile) own = guessFromLicenseFile(root).replace(/ \(from LICENSE file\)/, '') || 'own LICENSE file';
  if (!own && pj && pj.license && !/UNLICENSED/i.test(pj.license)) own = String(pj.license);
  const closed = !own || (pj && (pj.private === true && !licFile)) || /UNLICENSED|proprietary/i.test(String(pj && pj.license || ''));
  return { own: own || 'none (treated as closed source)', closed, openCopyleft: /GPL/i.test(own) };
}

export async function scan(root, opt = {}) {
  const out = [];
  const notes = [];
  const all = walk(root);
  const rootFiles = (() => { try { return fs.readdirSync(root); } catch { return []; } })();
  const noticeFiles = all.filter((r) => NOTICE_FILE.test(r) && !/(^|\/)node_modules\//.test(r) && r.split('/').length <= 3);
  const textAll = textFiles(root, (rel) => !/(^|\/)(\.claude|\.cursor|\.t-minus|skills\/t-minus)\//.test(rel));

  // package.json files (root + workspaces, not node_modules)
  const pkgDirs = all.filter((r) => /(^|\/)package\.json$/.test(r)).map((r) => path.dirname(r)).map((d) => (d === '.' ? '' : d)).filter((d) => d.split('/').length <= 3);
  const rootPj = readJSON(path.join(root, 'package.json'));
  const stance = projectStance(root, rootFiles, rootPj);

  let distributed = false; let mobile = false;
  const npmItems = [];
  const sources = [];
  for (const d of pkgDirs) {
    const inv = npmInventory(root, d);
    const deps = { ...(inv.pj.dependencies || {}), ...(inv.pj.devDependencies || {}) };
    if (DISTRIBUTED_DEPS.some((x) => x in deps)) distributed = true;
    if (MOBILE_DEPS.some((x) => x in deps)) mobile = true;
    if (inv.items.length) sources.push(inv.from);
    npmItems.push(...inv.items);
  }
  // Libraries copied into served folders ship to every visitor's browser.
  const vendored = all.filter((r) => ASSET_DIR.test(r) && /(\.min\.js|vendor\/.*\.js|lib\/.*\.min\.css)$/i.test(r));
  if (vendored.length) distributed = true;
  const isFlutterOrNative = all.some((r) => /(^|\/)(pubspec\.yaml|Podfile|build\.gradle(\.kts)?|AndroidManifest\.xml)$/.test(r));
  if (isFlutterOrNative) { distributed = true; mobile = true; }

  // Python
  const venvs = findVenvs(root);
  let pyItems = [];
  for (const v of venvs) { pyItems.push(...pyInventory(root, v)); sources.push(('' + v + '/ (virtualenv)')); }
  if (!pyItems.length) {
    pyItems = pyRequirements(textAll);
    if (pyItems.length) {
      sources.push('Python requirements (no virtualenv inside the project)');
      notes.push('Python packages: no virtualenv inside the project, so their licenses are unknown here. Run \x22pip-licenses\x22 (or read each package\x27s METADATA) in the environment the app uses.');
    }
  }

  // De-duplicate by name+version
  const seen = new Set();
  const pkgs = [...npmItems.map((x) => ({ ...x, eco: 'npm' })), ...pyItems.map((x) => ({ ...x, eco: 'python' }))].filter((x) => {
    const k = ('' + x.eco + ':' + x.name + '@' + x.version); if (seen.has(k)) return false; seen.add(k); return true;
  });

  const counts = {};
  const prodPkgs = pkgs.filter((p) => !p.dev);
  for (const p of prodPkgs) counts[p.license] = (counts[p.license] || 0) + 1;
  const devCount = pkgs.length - prodPkgs.length;

  const unknownInstalled = [];
  for (const p of prodPkgs) {
    const c = classify(p.license);
    const label = ('' + p.eco + ' ' + p.name + (p.version ? ('@' + p.version) : ''));
    if (c === 'copyleft') {
      const strong = STRONG.test(p.license);
      const weak = /\b(LGPL|MPL|EPL|CDDL)/i.test(p.license) && !/\bA?GPL\b/.test(p.license.replace(/LGPL/gi, ''));
      if (stance.openCopyleft && !strong) continue;
      let sev = 'MEDIUM';
      let why;
      if (strong) { sev = 'HIGH'; why = 'network-use or field-of-use terms apply even to a server app nobody downloads'; }
      else if (weak) { sev = distributed ? 'MEDIUM' : 'LOW'; why = 'weak copyleft: changes to that library must be shared, and the user must be able to replace it'; }
      else if (distributed) { sev = 'HIGH'; why = 'GPL code shipped in a browser bundle, mobile or desktop app can require releasing the whole app\x27s source'; }
      else { sev = 'LOW'; why = 'GPL code that only runs on your server is not distributed, so it is usually fine; it matters again if you ship the code to users'; }
      out.push({ sev, file: p.source, what: ('' + label + ' is ' + p.license + ': ' + why + '. The app is ' + (stance.closed ? 'closed source' : ('licensed ' + stance.own)) + '.'),
        fix: 'Ask the user how the app is distributed (server only, web bundle, app store, sold to customers). If the terms conflict, replace the package with a permissive one or get legal advice.' });
    } else if (c === 'unknown' && p.source !== 'package.json' && !/^unknown until installed$/.test(p.license)) {
      unknownInstalled.push(('' + label + ' (' + p.license + ')'));
    }
  }
  if (unknownInstalled.length) {
    out.push({ sev: 'MEDIUM', file: sources.join(', '), what: ('' + unknownInstalled.length + ' shipped package(s) with no clear license: ' + (excerpt(unknownInstalled.join('; '), 300)) + '. No license means no permission to use.'),
      fix: 'Open each package\x27s repository and LICENSE file. If it really has none, ask the author or replace it.' });
  }
  const notInstalled = prodPkgs.filter((p) => /^unknown until installed$/.test(p.license));
  if (notInstalled.length) {
    out.push({ sev: 'LOW', file: [...new Set(notInstalled.map((p) => p.source))].join(', '), what: ('' + notInstalled.length + ' direct dependenc' + (notInstalled.length === 1 ? 'y' : 'ies') + ' with license unknown until installed: ' + (excerpt(notInstalled.map((p) => p.name).join(', '), 200)) + '. Their own dependencies are not counted.'),
      fix: 'Install them (npm ci / pip install in a virtualenv) and re-run, or run a license tool in the environment the app uses.' });
  }

  // Notices file. Packages not installed yet count too: almost all npm and PyPI packages are
  // MIT/BSD/Apache, and each pulls in more. A container image built from the project carries
  // every installed package, so handing it out is distribution (legal.md 4.3b).
  const permissiveShipped = prodPkgs.filter((p) => classify(p.license) === 'permissive').length + vendored.length;
  const noticeBase = permissiveShipped + notInstalled.length;
  const imageFile = all.find((r) => /(^|\/)(Dockerfile|Containerfile)([.-][\w.-]+)?$/.test(r) || r.endsWith('.Dockerfile'));
  if (!noticeFiles.length && noticeBase) {
    const what0 = permissiveShipped ? ('' + permissiveShipped + ' MIT/BSD/Apache-style package(s)') : ('' + notInstalled.length + ' direct dependenc' + (notInstalled.length === 1 ? 'y' : 'ies') + ' (licenses unknown until installed, usually MIT/BSD/Apache, each with its own dependencies)');
    if (distributed) {
      out.push({ sev: 'MEDIUM', file: '(project)', what: ('No third-party notices file (ATTRIBUTIONS, NOTICE, THIRD_PARTY_LICENSES, credits page) but ' + what0 + ' ship to users in a ' + (mobile ? 'mobile/desktop app' : 'browser bundle') + '. MIT and BSD require keeping the copyright notice; Apache-2.0 also requires passing on NOTICE files.'),
        fix: 'Generate a notices file (license-checker / rollup-plugin-license / pip-licenses), ship it with the build and link it from an \x22Open-source licenses\x22 page or the app\x27s About screen.' });
    } else if (imageFile) {
      out.push({ sev: 'MEDIUM', file: imageFile, what: ('No third-party notices file, and ' + imageFile + ' builds a container image that carries ' + what0 + ' with all their dependencies. Publishing or handing out that image is distribution, so MIT and BSD copyright notices (and Apache-2.0 NOTICE files) must go with it. Never mark this not applicable while the app has dependencies.'),
        fix: 'Generate THIRD-PARTY-NOTICES from the installed production packages (npm ls --omit=dev --all with license-checker, or pip-licenses), commit it, copy it into the image, and link it from the app\x27s About or legal page.' });
    } else {
      out.push({ sev: 'LOW', file: '(project)', what: ('No third-party notices file. The app has ' + what0 + ' that seem to run only on the server, which is not distribution, so a notices file is good practice rather than required today. Record it as an Open LOW item, not \x22not applicable\x22: a front-end bundle or a Docker image later needs it.'),
        fix: 'Generate THIRD-PARTY-NOTICES from the installed production packages (license-checker or pip-licenses) and keep it in the repo.' });
    }
  }

  // Fonts
  const fontFiles = all.filter((r) => FONT_EXT.test(r));
  const fontFaces = [];
  const googleFonts = [];
  const typekit = [];
  for (const { rel, text } of textAll) {
    if (/\.(css|scss|html?|ejs|hbs|njk|jsx|tsx|vue|svelte|astro|js|ts|jinja|j2|liquid)$/.test(rel)) {
      const lines = text.split('\n');
      lines.forEach((l, i) => {
        if (/fonts\.(googleapis|gstatic)\.com|fonts\.bunny\.net/.test(l)) googleFonts.push(('' + rel + ':' + (i + 1)));
        if (/use\.typekit\.net|p\.typekit\.net|fonts\.adobe\.com|fast\.fonts\.net|cloud\.typography\.com|fonts\.com\//.test(l)) typekit.push({ rel, line: i + 1, t: l });
      });
      for (const m of text.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
        const fam = (m[1].match(/font-family\s*:\s*[\x27\x22]?([^;\x27\x22]+)/i) || [])[1] || '?';
        const line = text.slice(0, m.index).split('\n').length;
        fontFaces.push({ rel, line, fam: fam.trim(), body: m[1] });
      }
    }
  }
  for (const ff of fontFaces) {
    if (PAID_FONTS.test(ff.fam)) out.push({ sev: 'HIGH', file: ff.rel, line: ff.line, what: ('@font-face self-hosts \x22' + ff.fam + '\x22, a commercial typeface. Serving it from your site needs a paid web-font license (desktop licenses don\x27t cover it).'), fix: 'Find the license receipt and its page-view limits, or switch to a free alternative (Inter, Manrope, Plus Jakarta Sans, Figtree, Work Sans from Google Fonts / Fontsource).' });
  }
  for (const r of fontFiles) {
    if (PAID_FONTS.test(path.basename(r).replace(/[-_]/g, ' '))) out.push({ sev: 'HIGH', file: r, what: ('Font file looks like a commercial typeface (' + (path.basename(r)) + '). Shipping the file needs a web or app embedding license.'), fix: 'Confirm the license covers web/app embedding, or replace it with an open font (SIL OFL).' });
  }
  for (const t of typekit) out.push({ sev: 'INFO', file: t.rel, line: t.line, what: 'Fonts come from a paid font service (Adobe Fonts / Monotype / Hoefler). They stop loading if the subscription lapses.', fix: 'Keep the subscription active, or note it as a running cost.' });
  if (fontFiles.length && !fontFiles.some((r) => PAID_FONTS.test(path.basename(r)))) {
    const ofl = all.some((r) => /(^|\/)(OFL|LICENSE)[\w.-]*$/i.test(r) && /fonts?\//i.test(r));
    if (!ofl && !noticeFiles.length) out.push({ sev: 'LOW', file: path.dirname(fontFiles[0]), what: ('' + fontFiles.length + ' font file(s) self-hosted with no license file next to them: ' + (excerpt(fontFiles.map((r) => path.basename(r)).join(', '), 160)) + '.'), fix: 'Record each font\x27s source and license (OFL fonts require keeping the license text with the files).' });
  }

  // Images, icons, media
  const settingsPy = textAll.find((f) => /settings\.py$/.test(f.rel) && /MEDIA_ROOT/.test(f.text));
  const uploadDirs = new Set();
  if (settingsPy) { const m = settingsPy.text.match(/MEDIA_ROOT\s*=.*?[\x27\x22]([\w./-]+)[\x27\x22]/); uploadDirs.add(((m && m[1]) || 'media').replace(/^\/+|\/+$/g, '')); }
  for (const r of all) { const m = r.match(/^(.*?(?:^|\/)uploads?)\//i); if (m) uploadDirs.add(m[1]); }
  const isUpload = (r) => [...uploadDirs].some((d) => r === d || r.startsWith(('' + d + '/')));
  const media = all.filter((r) => MEDIA_EXT.test(r) && ASSET_DIR.test(r) && !/(^|\/)node_modules\//.test(r) && !/(^|\/)(favicon|apple-touch-icon|android-chrome)[\w.-]*$/i.test(r));
  const shipped = media.filter((r) => !isUpload(r));
  const uploads = media.filter(isUpload);
  for (const r of all.filter((x) => MEDIA_EXT.test(x) || FONT_EXT.test(x))) {
    if (STOCK_NAME.test(path.basename(r))) out.push({ sev: 'MEDIUM', file: r, what: ('File name suggests a stock or watermarked preview image (' + (path.basename(r)) + '). Preview/comp files are not licensed for use.'), fix: 'Buy the license and download the full file, or replace it with your own or a free-licensed image (Unsplash, Pexels, unDraw); record the source.' });
  }
  if (shipped.length && !noticeFiles.length) {
    out.push({ sev: 'LOW', file: [...new Set(shipped.map((r) => path.dirname(r)))].slice(0, 4).join(', '), what: ('' + shipped.length + ' image/icon/media file(s) ship with the app and none has a recorded source (no ATTRIBUTIONS/CREDITS file): ' + (excerpt(shipped.map((r) => path.basename(r)).join(', '), 160)) + '.'),
      fix: 'Ask the user where each came from (own work, AI-generated, free library, bought). Record source and license in a CREDITS file; replace anything with no clear source.' });
  }
  if (uploads.length) notes.push(('' + uploads.length + ' file(s) under ' + ([...uploadDirs].join(', ')) + ' look like user uploads, not app assets: their rights belong to the uploaders (terms of service), and they should not be in the repo at all.'));

  // Copied files and snippets with their own license header
  const OWN = /(^|\/)(node_modules|vendor|third[_-]?party|venv|\.venv)\//;
  for (const { rel, text } of textAll) {
    if (OWN.test(rel) || NOTICE_FILE.test(rel) || /(^|\/)(licen[sc]e|copying)(\.|$)/i.test(path.basename(rel)) || /\.(md|txt|json|lock|csv)$/i.test(rel)) continue;
    const head = text.slice(0, 1500);
    const lines = text.split('\n');
    let hit = null;
    const h = head.match(/SPDX-License-Identifier:\s*([^\s*]+)|@license\s+([^\s*]+)|\/\*!\s*([^\n]*?(?:license|\(c\)|copyright)[^\n]*)|Licensed under the ([\w .-]+?License)|(GNU (?:Affero |Lesser )?General Public License)/i);
    if (h) hit = { lic: (h[1] || h[2] || h[3] || h[4] || h[5] || '').trim(), line: head.slice(0, h.index).split('\n').length };
    if (hit) {
      const c = classify(hit.lic) === 'copyleft' || /General Public/i.test(hit.lic) ? 'copyleft' : 'other';
      out.push({ sev: c === 'copyleft' && stance.closed ? 'HIGH' : 'INFO', file: rel, line: hit.line, what: ('File carries a third-party license header: ' + (excerpt(hit.lic, 90)) + '.' + (c === 'copyleft' && stance.closed ? ' Copyleft code inside a closed-source app.' : ' Keep the header and list it in the notices file.')),
        fix: c === 'copyleft' ? 'Ask the user whether this code is copied; if so replace it or license the app compatibly.' : 'Keep the header intact and add the library to the notices file.' });
      continue;
    }
    lines.forEach((l, i) => {
      if (/^\s*(\/\/|#|\*|\/\*|<!--)/.test(l) && /stackoverflow\.com\/(questions|a)\/\d+/.test(l)) {
        out.push({ sev: 'INFO', file: rel, line: i + 1, what: 'Code copied from Stack Overflow (link in comment). Posts are CC BY-SA: attribution is required, and share-alike terms are unclear for code.', fix: 'Keep the link as attribution, or rewrite the snippet in your own words.' });
      }
    });
  }

  // Scripts loaded from other hosts run under that service's terms, not a package license.
  const hosts = new Set();
  for (const { rel, text } of textAll) {
    if (!/\.(html?|ejs|hbs|njk|jinja|j2|liquid|php|jsx|tsx|vue|svelte|astro)$/.test(rel)) continue;
    for (const m of text.matchAll(/<script[^>]+src=[\x22\x27]https?:\/\/([^/\x22\x27]+)/gi)) hosts.add(m[1]);
  }
  if (hosts.size) notes.push(('Scripts loaded from other hosts (their service terms apply; list them in the privacy policy too): ' + ([...hosts].join(', ')) + '.'));

  // Summary
  const countStr = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => ('' + k + ' ' + v)).join(', ');
  notes.unshift(('Project license: ' + stance.own + '. Distribution: ' + (distributed ? (mobile ? 'ships to users as an app' : 'ships code to browsers (bundler, frontend framework or vendored files)') : 'server only as far as the code shows') + (imageFile && !distributed ? (', but ' + imageFile + ' builds a container image that carries the packages') : '') + '.'));
  if (pkgs.length) notes.unshift(('Packages: ' + prodPkgs.length + ' shipped' + (devCount ? (', ' + devCount + ' dev-only (not counted)') : '') + ', from ' + (sources.join(', ')) + '. By license: ' + (countStr || 'none') + '.'));
  else notes.unshift('No npm or Python packages found.');
  notes.push(('Fonts: ' + fontFiles.length + ' file(s), ' + fontFaces.length + ' @font-face rule(s), ' + googleFonts.length + ' Google/Bunny Fonts link(s) (SIL OFL or Apache: free, no notice needed on a website). Media: ' + shipped.length + ' shipped asset(s). Notices file: ' + (noticeFiles.length ? noticeFiles.join(', ') : 'none') + '.'));
  if (opt.list) {
    const by = {};
    for (const p of pkgs) (by[p.license] ||= []).push(('' + p.name + (p.dev ? ' (dev)' : '')));
    for (const [k, v] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) notes.push(('' + k + ': ' + (v.sort().join(', '))));
  }
  notes.push('Lead list, not legal advice. Every copyleft or unknown item needs the user\x27s answer on how the app is distributed.');
  return { title: 'licenses', findings: out, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n  --list  also print every package grouped by license\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
