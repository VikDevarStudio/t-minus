// dormant: hidden, dormant or undocumented features. Feature switches that default off,
// remote-config switches, debug menus behind build or runtime flags, hidden switches read
// from the query string, headers or localStorage, screens and pages nothing links to,
// easter eggs (key combos, tap counters, Konami code) and commented-out features.
// App Store Review Guideline 2.3.1 asks for no hidden, dormant or undocumented features,
// and the same code is often an unguarded way in. Server API routes that no client calls
// are ghost-routes' job; this check only adds what that one does not look at.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, walk, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'dormant',
  idea: '#255',
  kind: 'static',
  summary: 'Hidden or dormant features: flags defaulting off, remote switches, debug UI, query/header/localStorage switches, unlinked screens, easter eggs, commented-out features',
  usage: 'node tminus.mjs dormant <project-dir> [--json]',
};

const CODE = /\.(m?js|cjs|jsx|tsx?|vue|svelte|astro|py|rb|php|dart|swift|kt|html?|ejs|hbs|njk|jinja|j2)$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|cypress|fixtures?|migrations|scripts\/extras|stories|storybook|docs?)\//i;
const RISKY = /admin|debug|dev\b|devtools|test|secret|hidden|internal|playground|sandbox|beta|staging|qa\b|god|backdoor|impersonat|preview|experimental/i;
const FLAG_OFF = /\b((?:FEATURE|FF|ENABLE|SHOW|ALLOW)_[A-Z0-9_]+|[A-Z0-9_]+_(?:ENABLED|FLAG|FEATURE)|(?:enable|show|allow|use)[A-Z]\w*|is[A-Z]\w*Enabled|feature\w*\.\w+|flags?\.\w+)\s*[:=]\s*(?:false|False|0|[\x27\x22](?:false|off|0)[\x27\x22])\b/;
const FLAG_ENV = /(?:process\.env\.|import\.meta\.env\.|os\.getenv\(\s*[\x27\x22]|os\.environ\.get\(\s*[\x27\x22])((?:FEATURE|FF|ENABLE)_\w+|\w+_(?:ENABLED|FLAG|FEATURE))/;
const FLAG_SDK = /\b(?:useFlag|useFeature\w*|isFeatureEnabled|featureEnabled|isEnabled|variation|boolVariation|isOn|getFeatureValue|useFeatureIsOn|getBooleanValue|getValue)\(\s*[\x27\x22]([\w.-]+)[\x27\x22]/;
const REMOTE = /\b(remoteConfig|getRemoteConfig|fetchAndActivate|RemoteConfig|firebase_remote_config|ConfigCat|configcat|LaunchDarkly|launchdarkly|GrowthBook|growthbook|unleash|Unleash|Statsig|statsig|flagsmith|Split(?:Factory|io))\b/;
const BUILD_GATE = /(__DEV__|process\.env\.NODE_ENV\s*!==?\s*[\x27\x22]production[\x27\x22]|process\.env\.NODE_ENV\s*===?\s*[\x27\x22]development[\x27\x22]|import\.meta\.env\.DEV|kDebugMode|BuildConfig\.DEBUG|\bDEBUG\b|settings\.DEBUG|isDev\b|isDebug\b)/;
const RUNTIME_GATE = /localStorage\.getItem\(\s*[\x27\x22](debug|dev\w*|admin|god\w*|test\w*|beta|internal|secret\w*)[\x27\x22]|searchParams\.get\(\s*[\x27\x22](debug|dev|admin|test|beta|internal|preview)[\x27\x22]|[?&](debug|dev|admin|god|internal)=(1|true)|document\.cookie[^\n]*(debug|admin|internal)/i;
const REQ_SWITCH = /\b(?:req|ctx)\.(?:query|cookies)\.(debug|admin|role|test|byp\x61ss|internal|preview|god|mode|isAdmin|is_admin|staff|skip\w*)\b|\brequest\.(?:GET|COOKIES|query_params|args)\.get\(\s*[\x27\x22](debug|admin|role|test|byp\x61ss|internal|preview|god|is_admin|staff)[\x27\x22]|\b(?:req\.headers|req\.get\(|request\.headers)[\[\(.]\s*[\x27\x22]?x-(debug|admin|internal|byp\x61ss|test|role|user|overr\x69de|god)[\w-]*|HTTP_X_(DEBUG|ADMIN|INTERNAL|BYP\x41SS|TEST|ROLE|USER|OVERR\x49DE)\w*/i;
const EGG = /[\x27\x22]ArrowUp[\x27\x22]\s*,\s*[\x27\x22]ArrowUp[\x27\x22]|\b38\s*,\s*38\s*,\s*40\s*,\s*40\b|\b(?:clicks?|taps?|tapCount|clickCount|presses|logoTaps|secretTaps)\s*(?:>=|===|==)\s*(?:[5-9]|\d{2})\b|e(?:vent)?\.(?:ctrlKey|metaKey)\s*&&\s*e(?:vent)?\.(?:shiftKey|altKey)\s*&&\s*e(?:vent)?\.(?:key|code)\s*===?\s*[\x27\x22]\w+[\x27\x22]|konami|easter.?egg/i;
const CODELIKE = /[(){};=]|<\/?[A-Za-z]|\bdef\s|\breturn\b|\bimport\b|=>/;
const FEATURELIKE = /\b(app|router)\.(get|post|put|patch|delete)\(|<Route\b|path\(\s*[\x27\x22]|<(?:button|a|Button|Link|form)\b|@app\.route|\bfunction\s+\w+|\bdef\s+\w+|onClick|href=/;

export async function scan(root) {
  const findings = []; const notes = [];
  const seen = new Set();
  const add = (sev, file, line, what, fix) => { const k = file + ':' + line + ':' + what.slice(0, 40); if (seen.has(k)) return; seen.add(k); findings.push({ sev, file, line, what, fix }); };
  const files = textFiles(root, (rel) => CODE.test(rel) && !SKIP.test(rel) && !/\.(test|spec|stories)\.\w+$/.test(rel));
  const all = walk(root);
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { /* none */ }
  const deps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
  const mobile = deps.some((d) => /^(react-native|expo|@capacitor\/core|@ionic\/core|cordova)$/.test(d)) || all.some((r) => /(^|\/)pubspec\.yaml$|\.xcodeproj\/|\.swift$|AndroidManifest\.xml$/.test(r));
  const flags = []; let remoteFile = null;
  for (const { rel, text } of files) {
    const ls = text.split('\n');
    const isMarkup = /\.(html?|ejs|hbs|njk|jinja|j2|vue|svelte|astro)$/i.test(rel);
    ls.forEach((ln, i) => {
      const n = i + 1; const t = ln.trim();
      const isComment = /^(\/\/|#|\*|\/\*|<!--)/.test(t);
      if (!isComment) {
        let m;
        if ((m = FLAG_OFF.exec(ln)) && !/^(enabled|disabled|show|loading|visible|open)$/i.test(m[1])) flags.push({ rel, n, name: m[1], how: 'set to off in code' });
        else if ((m = FLAG_ENV.exec(ln))) flags.push({ rel, n, name: m[1], how: 'read from the environment (off unless set)' });
        else if ((m = FLAG_SDK.exec(ln)) && /flag|feature|variation|isOn|remote|config/i.test(ln)) flags.push({ rel, n, name: m[1], how: 'feature-flag service' });
        if (!remoteFile && REMOTE.test(ln)) remoteFile = { rel, n, what: (REMOTE.exec(ln) || [])[1] };
        const rs = REQ_SWITCH.exec(ln);
        if (rs) {
          const win = ls.slice(i, i + 6).join('\n');
          const authy = /role|admin|user|internal|byp\x61ss|staff|god|overr\x69de/i.test(rs[0]) || /request\.user\s*=|req\.user\s*=|is_staff|isAdmin|login\(|startSession/.test(win);
          add(authy ? 'HIGH' : 'MEDIUM', rel, n, 'hidden switch read from the request (' + rs[0].replace(/\s+/g, '') + '): anyone who learns the name can flip it' + (authy ? '; it decides who the caller is or what role they have' : ''), authy ? 'Decide roles and identity only from the signed-in session or a verified token; remove the switch.' : 'Remove the switch, or allow it only for signed-in staff and log each use.');
        }
        const rg = RUNTIME_GATE.exec(ln);
        if (rg && !/^\s*(\/\/|#)/.test(ln)) add('MEDIUM', rel, n, 'debug/admin mode turned on from the browser (' + excerpt(rg[0], 50) + '): any visitor can enable it', 'Gate it on a server-checked staff role, or drop it from release builds.');
        if (BUILD_GATE.test(ln) && /(&&|\?|if\s*\(|\{\s*%?\s*if)/.test(ln)) {
          const win = ls.slice(i, i + 4).join('\n');
          if (/<\w|render|Menu|Panel|Debug\w*|DevTools|Inspector|Overlay|Drawer|Button|Screen/.test(win) && /debug|dev|tools|menu|panel|inspector|overlay|admin|fake|mock|seed|reset/i.test(win) && (isMarkup || /\.(jsx|tsx|vue|svelte|dart|swift|kt)$|\.m?js$/i.test(rel))) add('LOW', rel, n, 'debug UI shown behind a build flag: ' + excerpt(t, 80), 'Check a release build really drops it (open the production bundle or the store build and look for it).');
        }
        if (EGG.test(ln)) add('LOW', rel, n, 'hidden gesture or easter egg: ' + excerpt(t, 80), 'Remove it, or describe it in the store review notes and the help pages; make sure it unlocks nothing that needs a permission.');
      }
      if (isComment && FEATURELIKE.test(t) && CODELIKE.test(t)) {
        let j = i; while (j + 1 < ls.length && /^\s*(\/\/|#|\*|<!--)/.test(ls[j + 1]) && CODELIKE.test(ls[j + 1])) j++;
        const prevCommented = i > 0 && /^\s*(\/\/|#|\*|<!--)/.test(ls[i - 1]) && CODELIKE.test(ls[i - 1]) && FEATURELIKE.test(ls[i - 1]);
        if (!prevCommented) add('INFO', rel, n, 'commented-out feature (' + (j - i + 1) + ' line' + (j > i ? 's' : '') + '): ' + excerpt(t, 80), 'Delete it (git keeps the history) or finish and ship it; commented code gets switched back on without review.');
      }
    });
    if (isMarkup) for (const m of text.matchAll(/<(div|section|nav|ul|li|a|button|span)\b[^>]*(?:\shidden\b|display\s*:\s*none|\bd-none\b|\binvisible\b|sr-only)[^>]*>([\s\S]{0,300}?)<\/\1>/gi)) {
      if (/\/(admin|debug|dev|internal|test)\b|>\s*(Admin|Debug|Dev tools|Developer|Internal|Test mode)/i.test(m[2])) add('LOW', rel, lineOf(text, m.index), 'hidden element holds an admin/debug link: ' + excerpt(m[2].replace(/<[^>]+>/g, ' '), 70), 'Remove it from the page for normal users (render it only for staff on the server).');
    }
  }
  for (const f of flags.slice(0, 15)) add(RISKY.test(f.name) ? 'MEDIUM' : 'LOW', f.rel, f.n, 'feature switch \x22' + f.name + '\x22 ' + f.how + ': the code behind it ships but is hidden', 'List every switch with its owner and default; remove dead ones; for store apps say in the review notes what each one turns on, or ship it on.');
  if (flags.length > 15) notes.push((flags.length - 15) + ' more feature switches not shown.');
  if (remoteFile) add(mobile ? 'MEDIUM' : 'INFO', remoteFile.rel, remoteFile.n, 'remote config / feature flag service in use (' + remoteFile.what + ')' + (mobile ? ': it can change what the store build does after review' : ''), mobile ? 'Use remote switches only for gradual rollout of reviewed features and kill switches; never to turn on features the reviewer did not see.' : 'Keep a list of the remote switches and who can flip them; protect the dashboard with two-factor sign-in.');

  // client screens and pages nothing links to
  const screens = [];
  for (const { rel, text } of files) {
    if (/\.py$/.test(rel)) continue;
    for (const m of text.matchAll(/<Route\b[^>]*\bpath\s*=\s*\{?\s*[\x27\x22\x60](\/[^\x27\x22\x60]*)|\{\s*path\s*:\s*[\x27\x22\x60](\/[^\x27\x22\x60]*)[\x27\x22\x60]\s*,\s*(?:element|component|name|loadComponent|lazy|children)/g)) screens.push({ p: m[1] || m[2], rel, line: lineOf(text, m.index) });
  }
  for (const rel of all) {
    let m;
    if ((m = /(?:^|\/)(?:src\/)?pages\/(?!api\/|_)(.+)\.(?:jsx?|tsx?|vue|svelte|astro|mdx?)$/.exec(rel))) screens.push({ p: '/' + m[1].replace(/(^|\/)index$/, '').replace(/\[([^\]]+)\]/g, ':$1'), rel, line: 1, file: true });
    else if ((m = /(?:^|\/)(?:src\/)?app\/(.*?)\/?page\.(?:jsx?|tsx?|mdx)$/.exec(rel))) screens.push({ p: '/' + m[1].replace(/\([^)]*\)\/?/g, '').replace(/\/$/, ''), rel, line: 1, file: true });
    else if ((m = /^(?:public|static|www|dist-static)\/(?!.*\/)(.+\.html)$/.exec(rel)) && !/^index\.html$|^404\.html$|^offline\.html$/.test(m[1])) screens.push({ p: '/' + m[1], rel, line: 1, file: true, html: true });
  }
  const corpus = files.map((f) => ({ rel: f.rel, text: f.text }));
  let unlinked = 0;
  for (const s of screens) {
    if (s.p === '/' || /:\w|\*|\[/.test(s.p)) continue;
    const base = s.p.replace(/\/$/, '');
    const name = base.split('/').pop();
    const needle = s.html ? new RegExp('[\x27\x22\x60/(=]' + name.replace(/\./g, '\\.') + '\\b') : new RegExp('[\x27\x22\x60]' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:[\x27\x22\x60/?#]|\\$\\{)');
    const linked = corpus.some((f) => (f.rel !== s.rel || !s.file) && needle.test(s.file ? f.text : f.text.replace(new RegExp('path\\s*[:=]\\s*\\{?\\s*[\x27\x22\x60]' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\x27\x22\x60]', 'g'), '')));
    if (linked) continue;
    unlinked++;
    add(RISKY.test(base) ? 'MEDIUM' : 'LOW', s.rel, s.line, 'screen ' + base + ' is reachable by its address but nothing in the app links to it' + (RISKY.test(base) ? ' (name looks like admin/debug/test)' : ''), 'Link it from the app if it is a real feature; otherwise delete it, or protect it on the server and list it in the review notes.');
  }
  notes.push('Screens checked: ' + screens.length + ' (React Router, Vue Router, Next.js pages/app, static HTML), ' + unlinked + ' unlinked. Server API routes that no client calls are listed by ghost-routes; run it too.');
  notes.push('For store apps, Apple\x27s App Store Review Guideline 2.3.1 asks that hidden, dormant or undocumented features are not included; check the current text before relying on it.');
  return { title: 'dormant (hidden, dormant and undocumented features)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
