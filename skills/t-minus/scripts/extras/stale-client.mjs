// t-minus extra check: stale-client (idea #293, "old clients after a deploy").
// After a release, some people still run the old code: a tab left open, a service
// worker serving cached files, a phone app nobody updated. This looks for service
// workers with cache-first strategies and no versioning, cache cleanup, skipWaiting
// or update prompt; single-page apps with no version check against the server;
// Expo / React Native / Flutter / Capacitor apps with no minimum-version check;
// and APIs with no version (no /v1 prefix or versioning header) that outside
// clients use. Mostly LOW. Static, read-only lead finder. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'stale-client',
  idea: '#293',
  kind: 'static',
  summary: 'Old clients after a deploy: cache-first service workers with no versioning or update prompt, SPAs with no version check, mobile apps with no minimum version, unversioned APIs',
  usage: 'node tminus.mjs stale-client <project-dir> [--json]',
};

const SW_NAME = /(^|\/)(sw|service-?worker|serviceworker|worker-sw)\.(js|mjs|ts)$/i;
const CLIENT_EXT = /\.(js|mjs|ts|tsx|jsx|vue|svelte|astro|html?)$/;
const CODE_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|php|go|dart|kt|swift)$/;
const VERSION_CHECK = /app_?version|appVersion|APP_VERSION|BUILD_?ID|buildId|__BUILD__|build_?hash|BUILD_SHA|GIT_SHA|COMMIT_SHA|x-app-version|x-client-version|version\.json|meta\.json|\/api\/version|\/version\b|checkForUpdate|check_for_update|new version (?:is )?available|versi baru|refresh to update|reload to update|skew|deploymentId|deployment_id/i;
const MIN_VERSION = /min(?:imum)?_?(?:app_?|supported_?|required_?|client_?)?version|minVersion|minAppVersion|force_?update|forceUpdate|required_?version|expo-updates|checkForUpdateAsync|fetchUpdateAsync|in_app_update|InAppUpdate|upgrader|new_version_plus|react-native-version-check|sp-react-native-in-app-updates|AppUpdateManager|store_?version|update_?required|kill_?switch/i;
const API_VERSION = /\/v\d+\b|\bapi[_-]?version\b|Accept-Version|X-API-Version|DEFAULT_VERSIONING_CLASS|versioning_class|URLPathVersioning|NamespaceVersioning|AcceptHeaderVersioning|apiVersion\s*:|@Version\(|enableVersioning/i;

function isHelperFile(rel, text) { return /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta'); }
function readJSON(abs) { try { return JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { return null; } }

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root).filter((f) => !isHelperFile(f.rel, f.text) && !/(^|\/)(tests?|__tests__|e2e)\//.test(f.rel) && !/\.(test|spec)\./.test(f.rel));
  const pkgs = files.filter((f) => /(^|\/)package\.json$/.test(f.rel)).map((f) => ({ rel: f.rel, j: readJSON(path.join(root, f.rel)) || {} }));
  const deps = new Set(pkgs.flatMap((p) => Object.keys({ ...(p.j.dependencies || {}), ...(p.j.devDependencies || {}) })));
  const has = (d) => deps.has(d);
  const allText = files.map((f) => f.text).join('\n');
  const clientFiles = files.filter((f) => CLIENT_EXT.test(f.rel) && !/(^|\/)(server|api|backend|routes|controllers|models|migrations)(\/|\.)/.test(f.rel));
  const clientText = clientFiles.map((f) => f.text).join('\n');

  // ---- service workers
  const sws = files.filter((f) => SW_NAME.test(f.rel) || /self\.addEventListener\(\s*[\x22\x27](?:fetch|install)[\x22\x27]/.test(f.text));
  const pwaPlugin = /VitePWA\(|withPWA\(|next-pwa|@ducanh2912\/next-pwa|workbox-webpack-plugin|GenerateSW|InjectManifest/.test(allText);
  const pwaUpdates = /registerType\s*:\s*[\x22\x27](?:autoUpdate|prompt)|skipWaiting\s*:\s*true|onNeedRefresh|useRegisterSW/.test(allText);
  const prompt = /registration\.waiting|reg\w*\.waiting|onupdatefound|updatefound|controllerchange|workbox-window|registerSW\(|onNeedRefresh|useRegisterSW|\.update\(\)\s*[;)]|SKIP_WAITING/.test(clientText + '\n' + allText);
  for (const sw of sws) {
    const t = sw.text;
    const workbox = /workbox|precacheAndRoute|__WB_MANIFEST/.test(t);
    const fetchH = /addEventListener\(\s*[\x22\x27]fetch[\x22\x27]/.test(t) || /registerRoute\(/.test(t);
    if (!fetchH && !workbox) continue;
    const cacheFirst = /caches\.match\([^)]*\)\s*\.then\(\s*\(?\s*\w+\s*\)?\s*=>\s*\w+\s*\|\|\s*fetch|respondWith\(\s*caches\.match|await\s+caches\.match\([^)]*\)[\s\S]{0,80}\|\|\s*(?:await\s+)?fetch|\|\|\s*fetch\(|new\s+(?:workbox\.strategies\.)?CacheFirst\(|strategies\.CacheFirst|handler\s*:\s*[\x22\x27]CacheFirst/.test(t);
    const cfDocs = cacheFirst && !/request\.mode\s*===?\s*[\x22\x27]navigate[\x22\x27][\s\S]{0,200}fetch\(|destination\s*===?\s*[\x22\x27](?:image|font)[\x22\x27]/.test(t);
    const versioned = workbox && /__WB_MANIFEST|revision/.test(t) || /(?:CACHE|cache)\w*\s*=\s*[\x22\x27\x60][^\x22\x27\x60]*(?:v\d|\d+\.\d+|\d{4,}|\$\{|__)[^\x22\x27\x60]*[\x22\x27\x60]|VERSION|BUILD|self\.__\w+|import\.meta\.env|process\.env\.\w*(?:VERSION|SHA|BUILD)/.test(t);
    const cleanup = /caches\.keys\(\)[\s\S]{0,400}caches\.delete\(|cleanupOutdatedCaches/.test(t);
    const skip = /skipWaiting\(|clientsClaim|clients\.claim\(/.test(t);
    const L = lineOf(t, Math.max(0, t.search(/caches\.match|CacheFirst|addEventListener\(\s*[\x22\x27]fetch/)));
    if (cfDocs && !versioned) add('MEDIUM', sw.rel, L, 'Service worker answers from the cache first and its cache name never changes: after a deploy, returning visitors keep getting the old HTML and JS (and old JS calling the new API) until they clear site data',
      'Put the build version or hash in the cache name, precache files by content hash, serve page requests network-first, and delete old caches in the activate event.');
    else if (!versioned && !pwaPlugin) add('LOW', sw.rel, L, 'Service worker cache has no version in its name, so a deploy does not replace what it cached', 'Name the cache with the build version or hash (or use a precache manifest with revisions) and bump it on every release.');
    if (!cleanup && !workbox) add('LOW', sw.rel, L, 'Service worker never deletes old caches (no caches.keys() / caches.delete() in activate): old files pile up and can be served again', 'In the activate event, delete every cache whose name is not the current one.');
    if (!skip && !prompt && !pwaUpdates) add('LOW', sw.rel, L, 'A new service worker waits until every tab of the site is closed (no skipWaiting and no "new version available" prompt): people who keep a tab open stay on the old version for days', 'Show a "new version available, reload" prompt when registration.waiting is set, and on click post SKIP_WAITING and reload on controllerchange.');
  }
  if (sws.length) notes.push(sws.length + ' service worker file(s) checked.');

  // ---- single-page apps (and plain pages that call the API with fetch)
  const framework = ['react', 'react-dom', 'vue', 'svelte', '@angular/core', 'solid-js', 'preact', '@sveltejs/kit', 'next', 'nuxt', 'astro', 'vite'].find(has);
  const plainSpa = !framework && clientFiles.some((f) => /\.(js|mjs|ts)$/.test(f.rel) && /(^|\/)(public|static|www|client|frontend|src)\//.test(f.rel) && /fetch\(\s*[\x22\x27\x60]?\/?api\b|fetch\(\s*\w+|axios\.|XMLHttpRequest/.test(f.text));
  const mobile = has('react-native') || has('expo') || has('@capacitor/core') || has('cordova') || files.some((f) => /(^|\/)pubspec\.yaml$/.test(f.rel) && /flutter/.test(f.text)) || walkHas(root, 'pubspec.yaml');
  if ((framework || plainSpa) && !mobile && !VERSION_CHECK.test(clientText)) {
    const auto = framework === 'next' || framework === 'nuxt' || framework === '@sveltejs/kit';
    const where = framework ? (pkgs.find((p) => (p.j.dependencies || {})[framework] || (p.j.devDependencies || {})[framework]) || {}).rel : (clientFiles.find((f) => /fetch\(/.test(f.text)) || {}).rel;
    add(auto ? 'INFO' : 'LOW', where || null, 0, (framework ? 'Single-page app (' + framework + ')' : 'Browser client that calls the API with fetch') + ' never compares its own version with the server: a tab opened before a deploy keeps running old JS against the new API' + (auto ? ' (the framework reloads on some navigations, but long-lived tabs and open forms still run old code)' : ''),
      'Put the build id in the bundle and in a response header or /version endpoint; when they differ, show "a new version is available, reload" (and reload on the next navigation). Keep API changes backward compatible for at least one release.');
  }

  // ---- mobile apps
  if (mobile) {
    const kind = has('expo') ? 'Expo' : has('react-native') ? 'React Native' : has('@capacitor/core') ? 'Capacitor' : has('cordova') ? 'Cordova' : 'Flutter';
    const mf = pkgs.find((p) => ['expo', 'react-native', '@capacitor/core', 'cordova'].some((d) => (p.j.dependencies || {})[d])) || {};
    if (!MIN_VERSION.test(allText)) add('MEDIUM', mf.rel || 'pubspec.yaml', 0, kind + ' app has no minimum-version check: after a breaking API change or a security fix, old installs keep calling the API and you cannot make them update',
      'Have the app ask the server for the minimum supported version at start (or read it from a header) and show a blocking "please update" screen below it; use OTA updates (expo-updates) only for JS-only fixes.');
  }

  // ---- API versioning
  const code = files.filter((f) => CODE_EXT.test(f.rel));
  const routes = [];
  for (const f of code) {
    for (const m of f.text.matchAll(/\b(?:app|router|api|server)\.(?:get|post|put|patch|delete)\(\s*[\x22\x27\x60](\/[^\x22\x27\x60]*)/g)) routes.push({ rel: f.rel, line: lineOf(f.text, m.index), p: m[1] });
    for (const m of f.text.matchAll(/\b(?:path|re_path)\(\s*r?[\x22\x27]([^\x22\x27]*)[\x22\x27]/g)) routes.push({ rel: f.rel, line: lineOf(f.text, m.index), p: '/' + m[1].replace(/^\^?\/?/, '') });
    for (const m of f.text.matchAll(/@(?:app|router|bp|api)\.(?:get|post|put|patch|delete|route)\(\s*[\x22\x27]([^\x22\x27]*)/g)) routes.push({ rel: f.rel, line: lineOf(f.text, m.index), p: m[1] });
  }
  const apiRoutes = routes.filter((r) => /^\/?api\b/.test(r.p) || /(^|\/)api(?:_urls|_views|\.py|\/)/.test(r.rel));
  const versioned = apiRoutes.filter((r) => /\/v\d+\b/.test(r.p));
  const headerVersioning = API_VERSION.test(code.map((f) => f.text).join('\n').replace(/\/v\d+\/\w+\/messages|graph\.facebook\.com\/v[\d.]+|api\.\w+\.com\/v\d+|https?:\/\/[^\s\x22\x27]+\/v\d+/g, ''));
  const outside = mobile || files.some((f) => /(^|\/)(openapi|swagger)\.(json|ya?ml)$/.test(f.rel)) || /drf_spectacular|drf_yasg|swagger-ui|@nestjs\/swagger|fastapi/.test(allText) || /rest_framework/.test(allText);
  if (apiRoutes.length >= 3) {
    if (versioned.length && versioned.length < apiRoutes.length) {
      const un = apiRoutes.find((r) => !/\/v\d+\b/.test(r.p));
      add('INFO', un.rel, un.line, 'Some API routes have a version prefix and some do not (' + versioned.length + ' of ' + apiRoutes.length + ', e.g. ' + excerpt(un.p, 40) + ' has none)', 'Pick one scheme; keep old versions running until the clients that use them are gone.');
    } else if (!versioned.length && !headerVersioning) {
      const r0 = apiRoutes[0];
      add(mobile ? 'LOW' : 'INFO', r0.rel, r0.line, 'API has no version (no /v1 prefix or versioning header) across ' + apiRoutes.length + ' routes' + (outside ? (mobile ? ' and a mobile app uses it' : ' and it looks meant for outside clients (REST framework or API docs)') : '') + ': renaming or removing a response field breaks clients still running old code',
        'Before a breaking change, add the new field next to the old one and remove the old one only after old clients are gone; for bigger changes serve /api/v2 next to /api/v1.');
    }
  }
  if (!sws.length && !framework && !plainSpa && !mobile) notes.push('No service worker, single-page client or mobile app found; old-client risk is low for a server-rendered app.');
  notes.push('Removed or renamed response fields are not detected statically: diff the API responses against the last release by hand (see the page).');
  return { title: 'Stale clients after a deploy', findings, notes };
}

function walkHas(root, name) { try { return fs.existsSync(path.join(root, name)); } catch { return false; } }

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
