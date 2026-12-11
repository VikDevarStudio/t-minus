// logout-leftovers: what the next person on a shared phone or computer can still see.
// Sign-out handlers that leave tokens or personal data in localStorage / sessionStorage /
// IndexedDB / Cache Storage, server sign-out that only clears the cookie, push tokens that
// stay registered after sign-out or account deletion, personal data written to browser
// storage, private server-rendered pages sent without Cache-Control: no-store (the Back
// button shows them after sign-out), and carts or drafts kept per device instead of per
// user. cache-leak covers shared caches keyed without the user; this adds the rest.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, excerpt } from './_lib.mjs';
import { handlers, matchClose, jsFunction } from './get-writes.mjs';

export const meta = {
  name: 'logout-leftovers',
  idea: '#267',
  kind: 'static',
  summary: 'Shared devices: sign-out that leaves tokens/personal data in browser storage, cookie-only server logout, push tokens kept, private pages without no-store, per-device carts',
  usage: 'node tminus.mjs logout-leftovers <project-dir> [--json]',
};

const CODE = /\.(m?js|cjs|jsx|tsx?|vue|svelte|astro|html?|py|ejs|hbs|njk|jinja|j2)$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|fixtures?|migrations|scripts\/extras|stories)\//i;
const PERSONAL = /token|jwt|auth|session|user|profile|e-?mail|phone|name|address|\blat\b|\blng\b|lat$|lng$|latitude|longitude|location|geo|cart|basket|order|chat|message|history|draft|account|\bme\b|customer|birth|health|allerg|card|wishlist|recent/i;
const HARMLESS = /^(lang|language|locale|theme|dark\w*|color\w*|consent\w*|cookie\w*|tour\w*|onboard\w*|sidebar\w*|tz|timezone|currency|font\w*|a11y\w*|seen\w*|dismiss\w*)$/i;
const TOKENISH = /token|jwt|auth|session|sid|refresh|access/i;
const DEVICE_KEYED = /cart|basket|draft|checkout|wishlist|recent|history/i;
const LOGOUT_FN = /(?:async\s+)?function\s+(logout|logOut|signOut|signout|handleLogout|handleSignOut|doLogout|onLogout|keluar)\s*\(|\b(logout|logOut|signOut|handleLogout|handleSignOut|doLogout|onLogout)\s*[:=]\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>|\$\(\s*[\x27\x22]#?(?:logout|signout|keluar)[\x27\x22]\s*\)\s*\.\s*(?:onclick\s*=|on\(\s*[\x27\x22]click|click\()|getElementById\(\s*[\x27\x22](?:logout|signout|sign-out|keluar)\w*[\x27\x22]\s*\)\s*\.\s*(?:onclick\s*=|addEventListener\()|\.auth\.signOut\(|\bsignOut\(\s*(?:auth|\{)|\bauth\(\)\.signOut\(/;
const CLEARS_ALL = /localStorage\.clear\(\)|AsyncStorage\.clear\(\)|storage\.clear\(\)/;
const SESSION_CLEAR = /sessionStorage\.clear\(\)/;
const IDB_USE = /indexedDB\.open\(|\blocalforage\b|new\s+Dexie\(|\bopenDB\(|idb-keyval|caches\.open\(|serviceWorker\.register\(|workbox/;
const IDB_CLEAR = /indexedDB\.deleteDatabase\(|\.delete\(\)\s*;?\s*\/\/?\s*dexie|db\.delete\(\)|localforage\.clear\(|\bclear\(\)\s*;?\s*\/\/\s*idb|caches\.delete\(|caches\.keys\(|Clear-Site-Data|registration\.unregister\(|\bunregister\(\)/;
const PUSH_REG = /getToken\(\s*messaging|messaging\(\)\.getToken|pushManager\.subscribe\(|getExpoPushTokenAsync|registerForPushNotifications|PushNotifications\.register\(|OneSignal\.(?:login|setExternalUserId)|\b(?:fcm|device|push|expo_push)_?[tT]oken\b|webpush\.sendNotification|pywebpush/;
const PUSH_UNREG = /deleteToken\(|\.unsubscribe\(\)|PushNotifications\.unregister|OneSignal\.logout|removeExternalUserId|(?:device|push|fcm)_?[tT]okens?[^\n]{0,60}(?:delete|remove|destroy|filter\()|DELETE\s+FROM\s+\w*(?:device|push|token)/i;

export async function scan(root) {
  const findings = []; const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const files = textFiles(root, (rel) => CODE.test(rel) && !SKIP.test(rel) && !/\.(test|spec)\.\w+$/.test(rel));
  const client = files.filter((f) => !/\.py$/.test(f.rel) && /localStorage|sessionStorage|document\.|window\.|AsyncStorage|SecureStore|navigator\./.test(f.text));
  // 1. what the browser keeps
  const writes = []; // { key, rel, line, tokenish, personal, deviceKeyed, value }
  for (const f of client) for (const m of f.text.matchAll(/\b(localStorage|sessionStorage|AsyncStorage|SecureStore)\.(?:setItem|setItemAsync)\(\s*([^,]+?)\s*,\s*([^)\n]*)|\b(localStorage|sessionStorage)(?:\.(\w+)|\[\s*[\x27\x22](\w+)[\x27\x22]\s*\])\s*=(?!=)\s*([^;\n]*)/g)) {
    const store = m[1] || m[4]; const rawKey = m[2] || m[5] || m[6] || ''; const val = m[3] || m[7] || '';
    if (/^(getItem|setItem|removeItem|clear|length|key)$/.test(rawKey)) continue;
    const lit = (/^[\x27\x22\x60]([^\x27\x22\x60$]*)[\x27\x22\x60]$/.exec(rawKey.trim()) || [])[1];
    const key = lit !== undefined ? lit : rawKey.trim();
    const personal = (PERSONAL.test(key) && !HARMLESS.test(key)) || /JSON\.stringify\(\s*(?:user|me|profile|data|account|customer)/.test(val);
    writes.push({ key, lit: lit !== undefined, store, rel: f.rel, line: lineOf(f.text, m.index), tokenish: TOKENISH.test(key), personal, deviceKeyed: DEVICE_KEYED.test(key) && lit !== undefined });
  }
  const tokens = writes.filter((w) => w.tokenish && w.store === 'localStorage');
  if (tokens.length) add('LOW', tokens[0].rel, tokens[0].line, 'sign-in token kept in localStorage (' + [...new Set(tokens.map((w) => w.key))].join(', ') + '): it survives closing the browser and any injected script can read it', 'Prefer an HttpOnly, Secure, SameSite cookie for the session; if you keep the token in storage, remove it on sign-out and give it a short lifetime.');

  // 2. client sign-out handlers
  const logouts = [];
  for (const f of client) {
    const re = new RegExp(LOGOUT_FN.source, 'g');
    let m;
    while ((m = re.exec(f.text))) {
      const brace = f.text.indexOf('{', m.index + m[0].length - 1);
      let body = brace >= 0 && brace - m.index < 160 ? f.text.slice(m.index, matchClose(f.text, brace) + 1) : f.text.slice(m.index, m.index + 300);
      for (const c of body.matchAll(/(?<![.\w])([A-Za-z_]\w{3,})\s*\(/g)) { const d = jsFunction(f.text, c[1]); if (d && !body.includes(d.body)) body += '\n' + d.body; }
      logouts.push({ rel: f.rel, line: lineOf(f.text, m.index), body });
    }
  }
  const hs = handlers(files);
  const serverLogout = hs.filter((h) => /log-?out|sign-?out|keluar|logoff|session\/destroy/i.test(h.path + ' ' + h.name));
  const signin = /\/(api\/)?(login|signin|sign-in|auth|otp|masuk)/i.test(hs.map((h) => h.path).join(' ')) || writes.some((w) => w.tokenish);
  const personalKeys = [...new Set(writes.filter((w) => w.personal || w.tokenish).map((w) => w.key))];
  if (!logouts.length && signin) {
    if (tokens.length) add('HIGH', tokens[0].rel, tokens[0].line, 'no sign-out found in the client, and the sign-in token stays in localStorage: the next person on this device is signed in as the last one', 'Add a visible Sign out that calls the server to end the session and removes every stored key (' + personalKeys.slice(0, 5).join(', ') + ').');
    else if (!serverLogout.length) add('MEDIUM', '', 0, 'the app has sign-in but no sign-out was found (client or server)', 'Add a Sign out control that ends the server session and clears what the browser keeps.');
  }
  for (const lo of logouts) {
    const all = CLEARS_ALL.test(lo.body);
    const left = personalKeys.filter((k) => !all && !new RegExp('removeItem(?:Async)?\\(\\s*[\x27\x22\x60]' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\x27\x22\x60]|delete\\s+localStorage\\.' + k + '\\b|deleteItemAsync\\(\\s*[\x27\x22]' + k).test(lo.body) && !(SESSION_CLEAR.test(lo.body) && writes.filter((w) => w.key === k).every((w) => w.store === 'sessionStorage')));
    if (left.length) {
      const tok = left.filter((k) => TOKENISH.test(k));
      add(tok.length ? 'HIGH' : 'MEDIUM', lo.rel, lo.line, 'sign-out leaves ' + left.slice(0, 6).join(', ') + ' in browser storage' + (tok.length ? ' (including the token: the next person may still be signed in)' : '') + (/location\.(reload|href|replace)/.test(lo.body) ? '; reloading the page does not clear storage' : ''), 'On sign-out remove each key (or call localStorage.clear() and sessionStorage.clear() if the app stores nothing else), clear in-memory stores and query caches, then reload.');
    }
    if (IDB_USE.test(files.map((f) => f.text).join('\n')) && !IDB_CLEAR.test(lo.body)) add('MEDIUM', lo.rel, lo.line, 'the app uses IndexedDB, Cache Storage or a service worker, and sign-out does not clear them', 'Delete the user\x27s IndexedDB data and Cache Storage entries on sign-out (or send Clear-Site-Data: "cache", "storage" from the server logout response).');
  }
  const clearedBy = (k) => logouts.length && logouts.every((l) => CLEARS_ALL.test(l.body) || new RegExp('removeItem(?:Async)?\\(\\s*[\x27\x22\x60]' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\x27\x22\x60]').test(l.body));
  const byFile = new Map();
  for (const w of writes.filter((x) => x.personal && !x.tokenish && x.store === 'localStorage' && !clearedBy(x.key))) { if (!byFile.has(w.rel)) byFile.set(w.rel, []); byFile.get(w.rel).push(w); }
  for (const [rel, ws] of byFile) add('MEDIUM', rel, ws[0].line, 'personal data written to localStorage: ' + [...new Set(ws.map((w) => w.key))].join(', ') + ' (it stays on the device after the browser closes, readable by any script on the page)', 'Keep personal data in memory or on the server; if it must persist, key it by user and remove it on sign-out.');
  // 3. server sign-out
  for (const h of serverLogout) {
    if (/logout\(\s*request|req\.logout\(|session\.destroy|session\.flush|\.revoke|blacklist|denylist|DELETE\s+FROM\s+\w*session|sessions?\.(?:delete|remove|destroy)|Session\.objects[^\n]*delete|sessionCache\.delete|token_?version|redis\.del|signOut\(/i.test(h.body)) continue;
    if (/Max-Age=0|clearCookie|delete_cookie|expires\s*=\s*0|Expires=Thu, 01 Jan 1970/i.test(h.body)) add('MEDIUM', h.file, h.line, h.method + ' ' + h.path + ' only clears the cookie: the session token stays valid on the server, so a copied cookie still works', 'Delete the session on the server (or bump a token version) and then clear the cookie; consider Clear-Site-Data: "cache", "cookies", "storage" on the response.');
  }
  // 4. push tokens
  const allText = files.map((f) => f.text).join('\n');
  const push = PUSH_REG.exec(allText);
  if (push) {
    const unreg = logouts.some((l) => PUSH_UNREG.test(l.body)) || serverLogout.some((h) => PUSH_UNREG.test(h.body));
    const pf = files.find((f) => PUSH_REG.test(f.text));
    if (!unreg) add('MEDIUM', pf.rel, lineOf(pf.text, pf.text.search(PUSH_REG)), 'push notifications are registered (' + excerpt(push[0], 30) + ') but sign-out does not unregister the device token: the next person on the device gets the last user\x27s notifications', 'On sign-out delete the token on the device (deleteToken / unsubscribe) and remove it from the server\x27s device list.');
    const del = hs.filter((h) => /delete|account|me\/?$|deactivate|close/i.test(h.path + ' ' + h.name) && /delete|is_deleted|deleted_at|destroy|deactivat/i.test(h.body) && /account|user|me/i.test(h.path + ' ' + h.name));
    for (const h of del) if (!PUSH_UNREG.test(h.body)) add('MEDIUM', h.file, h.line, 'account deletion (' + h.method + ' ' + h.path + ') does not remove the user\x27s push tokens', 'Delete the user\x27s device tokens and unsubscribe them when the account is deleted.');
  }
  // 5. private server-rendered pages without no-store
  const globalNoStore = /never_cache|cache_control\([^)]*no_store\s*=\s*True|Cache-Control[\x27\x22]?\s*[,:]\s*[\x27\x22][^\x27\x22]*no-store|nocache\(\)|noCache\(|add_never_cache_headers|patch_cache_control\([^)]*no_store/i;
  const priv = new Map();
  for (const h of hs) {
    if (!/GET|ANY/.test(h.method)) continue;
    const isPrivate = /login_required|LoginRequired|IsAuthenticated|requireAuth|requireLogin|ensureAuth|isAuthenticated|\bauth\b|protect/.test(h.middleware + (h.py ? h.body.split('\n')[0] : ''));
    const html = h.py ? /\brender\(|TemplateResponse|render_template\(/.test(h.body) : /res\.render\(|res\.sendFile\([^)]*\.html|res\.send\(\s*[\x27\x22\x60]<|res\.type\(\s*[\x27\x22]html/.test(h.body);
    if (!isPrivate || !html || globalNoStore.test(h.body + h.middleware)) continue;
    if (!priv.has(h.file)) priv.set(h.file, []);
    priv.get(h.file).push(h);
  }
  const hasGlobal = files.some((f) => /middleware|settings\.py|app\.(m?js|ts)$|server\.(m?js|ts)$/.test(f.rel) && globalNoStore.test(f.text) && /app\.use|MIDDLEWARE|def\s+__call__|process_response/.test(f.text));
  const privList = [...priv.values()].flat();
  if (!hasGlobal && privList.length) add('MEDIUM', privList[0].file, privList[0].line, privList.length + ' signed-in page(s) sent without Cache-Control: no-store (' + privList.slice(0, 5).map((h) => h.path + ' ' + h.file + ':' + h.line).join(', ') + (privList.length > 5 ? ', ...' : '') + '): after sign-out, Back shows them from the browser cache on a shared computer', 'Add never_cache / Cache-Control: no-store, private to signed-in pages (a middleware for every authenticated response is simplest). Verify live with cache-leak.');
  // 6. carts and drafts kept per device
  const devKeyed = writes.filter((w) => w.deviceKeyed);
  for (const w of devKeyed) if (!logouts.some((l) => CLEARS_ALL.test(l.body) || new RegExp('removeItem\\(\\s*[\x27\x22\x60]' + w.key).test(l.body))) add('MEDIUM', w.rel, w.line, '"' + w.key + '" is kept per device, not per user, and survives sign-out: the next person sees (and can check out) the last person\x27s ' + (/draft/i.test(w.key) ? 'draft' : 'items'), 'Key it by user (for example cart:<userId>), merge a guest cart into the account on sign-in, and clear it on sign-out.');
  for (const f of files) { const m = /\breq\.cookies\.(cart|device|guest|anon)\w*|request\.COOKIES\.get\(\s*[\x27\x22](cart|device|guest|anon)\w*/.exec(f.text); if (m) add('LOW', f.rel, lineOf(f.text, m.index), 'server cart or data looked up by a device cookie (' + m[0] + ')', 'On sign-in move it to the user; on sign-out start a fresh one so the next person does not inherit it.'); }
  notes.push('Browser storage writes: ' + writes.length + ', client sign-out handlers: ' + logouts.length + ', server sign-out routes: ' + serverLogout.length + '. Check by hand on a real device: sign in, browse, sign out, press Back, reopen the app, and look in DevTools > Application.');
  notes.push('Shared caches serving one user\x27s page to another are cache-leak\x27s job (it also reads live headers); this check adds what stays on the device.');
  return { title: 'logout-leftovers (what the next person on the device sees)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
