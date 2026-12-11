// t-minus extra check: store-listing (idea #256, "will the store listing text pass review?").
// Reads store listing text in fastlane metadata folders (iOS deliver and Android supply
// layouts) and in store/ or listing files: prices or discounts in short fields and
// screenshot captions, unverifiable claims (best, #1, free forever), the other platform
// named (Android in iOS text and the reverse), other apps' names in keywords, too few
// screenshots per device folder, and text over the usual length limits. The limits are
// the commonly documented ones: check the current store guidelines before relying on them.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, walk, readText } from './_lib.mjs';

export const meta = {
  name: 'store-listing',
  idea: '#256',
  kind: 'static',
  summary: 'Store listing text: prices in short fields, unverifiable claims, other platform named, other apps in keywords, too few screenshots, over-length fields',
  usage: 'node tminus.mjs store-listing <project-dir> [--json]',
};

// Commonly documented limits (characters). Re-check the current store pages.
export const LIMITS = { ios: { name: 30, subtitle: 30, keywords: 100, promotional_text: 170, description: 4000 }, android: { title: 30, short_description: 80, full_description: 4000 } };
const SHORT_FIELDS = /^(name|subtitle|keywords|promotional_text|title|short_description|caption)$/;
const PRICE = /(?:[$\u20ac\u00a3\u00a5\u20b9]|\bRp\.?\s?|\bUSD\b|\bEUR\b|\bIDR\b)\s?\d|\d+\s?%\s?(off|discount|diskon)|\b(sale|discount|diskon|promo|half price|limited time)\b/i;
const CLAIM = /(?:^|[^\w#])(the best|best app|#\s?1\b|number one|no\.\s?1\b|top[- ]rated|free forever|world\x27?s (?:best|first|leading)|market[- ]leading|guaranteed|100%\s(?:safe|secure|free|accurate))(?![\w])/i;
const ANDROID_WORDS = /\b(android|google play|play store)\b/i;
const IOS_WORDS = /\b(ios|iphone|ipad|app store|apple watch)\b/i;
const OTHER_APPS = /\b(whatsapp|instagram|tiktok|facebook|snapchat|uber|spotify|netflix|youtube|telegram|tinder|venmo|paypal|gojek|grab|shopee|tokopedia|zoom|slack|duolingo|chatgpt|notion|canva|airbnb|doordash|pinterest|linkedin)\b/i;
const IMG = /\.(png|jpe?g)$/i;

function platformOf(rel) {
  if (/(^|\/)fastlane\/metadata\/android\/|(^|[\/_.-])(android|play|google)([\/_.-]|$)/i.test(rel)) return 'android';
  if (/(^|\/)fastlane\/(metadata|screenshots)\/|(^|[\/_.-])(ios|apple|appstore|app-store|iphone)([\/_.-]|$)/i.test(rel)) return 'ios';
  return 'unknown';
}

export async function scan(root) {
  const files = walk(root); const findings = []; const notes = [];
  const fields = []; // { rel, platform, field, text, line }
  const isListing = (f) => /(^|\/)fastlane\/(metadata|screenshots)\//.test(f) || /(^|\/)(store|store-listing|listing|app-store|play-store|marketing\/store)\//i.test(f) || /(^|\/)(store[-_]?listing|app[-_]?store|play[-_]?store)[\w.-]*\.(md|txt|json|ya?ml)$/i.test(f);
  for (const rel of files.filter((f) => isListing(f) && /\.(txt|md|json|ya?ml|strings)$/i.test(f))) {
    const text = readText(root, rel); if (text == null) continue;
    const platform = platformOf(rel); const base = path.basename(rel).replace(/\.\w+$/, '').toLowerCase();
    if (/\.strings$/.test(rel) && /screenshots/.test(rel)) { for (const m of text.matchAll(/=\s*\x22([^\x22]*)\x22/g)) fields.push({ rel, platform: 'ios', field: 'caption', text: m[1], line: text.slice(0, m.index).split('\n').length }); continue; }
    if (/(^|\/)fastlane\/metadata\//.test(rel) && /\.txt$/.test(rel)) { fields.push({ rel, platform, field: base === 'promotional_text' ? 'promotional_text' : base, text: text.replace(/\r?\n$/, ''), line: 1 }); continue; }
    if (/\.json$/.test(rel)) { try { const j = JSON.parse(text); for (const [k, v] of Object.entries(j)) if (typeof v === 'string') fields.push({ rel, platform, field: k.toLowerCase().replace(/[\s-]+/g, '_'), text: v, line: 1 }); } catch { /* skip */ } continue; }
    // markdown / yaml / plain: "Field: value" lines or "## Field" sections
    const lines = text.split(/\r?\n/); let cur = null;
    lines.forEach((l, i) => {
      const kv = /^\s*[-*]?\s*\**(name|app name|title|subtitle|keywords|promotional text|promo text|short description|full description|description|caption\s*\d*)\**\s*[:=]\s*(.+)$/i.exec(l);
      const h = /^#{1,4}\s*(name|title|subtitle|keywords|promotional text|short description|full description|description|captions?)\s*$/i.exec(l);
      const norm = (s) => s.toLowerCase().replace(/^app name$/, 'name').replace(/^promo(tional)? text$/, 'promotional_text').replace(/^captions?\s*\d*$/, 'caption').replace(/\s+/g, '_');
      if (kv) { fields.push({ rel, platform, field: norm(kv[1]), text: kv[2].trim(), line: i + 1 }); cur = null; }
      else if (h) { cur = { rel, platform, field: norm(h[1]), text: '', line: i + 2 }; fields.push(cur); }
      else if (cur && l.trim()) cur.text += (cur.text ? '\n' : '') + l.trim();
    });
  }
  // screenshots per device folder
  const shots = files.filter((f) => IMG.test(f) && (/(^|\/)fastlane\/screenshots\//.test(f) || /(^|\/)fastlane\/metadata\/android\/[^/]+\/images\/\w*Screenshots\//.test(f) || /(^|\/)(store|listing)\/[^/]*screenshots?\b/i.test(f)));
  const groups = new Map();
  for (const f of shots) {
    const and = /images\/(\w*Screenshots)\//.exec(f);
    const key = and ? path.posix.dirname(f) : path.posix.dirname(f) + ' :: ' + (path.basename(f).replace(/[-_ ]?\d+(_framed)?\.\w+$/i, '').replace(/^\d+[-_ ]?/, '') || 'device');
    groups.set(key, (groups.get(key) || 0) + 1);
  }
  for (const [g, n] of groups) {
    const min = /phoneScreenshots/.test(g) ? 2 : 3;
    if (n < min) findings.push({ sev: 'LOW', file: g.split(' :: ')[0], what: 'Only ' + n + ' screenshot(s) for ' + g.replace(/.*\//, '') + '; the usual minimum here is ' + min + ' (Google Play asks for at least 2 phone screenshots; Apple needs at least 1 per device size, and 3 or more show the main flows).', fix: 'Add screenshots of the main flows for this device size; check the current store requirements for counts and pixel sizes.' });
  }
  if (!fields.length && !shots.length) return { title: 'store-listing', findings, notes: ['No store listing text found (fastlane/metadata, store/, listing files). Not applicable, or the listing lives only in App Store Connect / Play Console: copy it into a file and re-run.'] };
  for (const f of fields) {
    const plat = f.platform; const t = f.text;
    const lim = (LIMITS[plat] || {})[f.field] || (plat === 'unknown' ? { subtitle: 30, keywords: 100, short_description: 80, name: 30, title: 30 }[f.field] : null);
    if (lim && [...t].length > lim) findings.push({ sev: 'MEDIUM', file: f.rel, line: f.line, what: (plat !== 'unknown' ? plat + ' ' : '') + f.field + ' is ' + [...t].length + ' characters; the usual limit is ' + lim + '.', fix: 'Shorten it to ' + lim + ' characters or fewer (check the current store limit before relying on this number).' });
    if (SHORT_FIELDS.test(f.field) && PRICE.test(t)) findings.push({ sev: 'MEDIUM', file: f.rel, line: f.line, what: 'Price or discount in the ' + f.field + ': "' + t.slice(0, 80) + '". Stores reject prices and time-limited offers in names, subtitles, keywords and screenshots, and prices differ per country.', fix: 'Remove the price or offer from this field; use the store\x27s own pricing and in-app purchase listing, or in-app events / promotional content features.' });
    const claim = CLAIM.exec(t);
    if (claim) findings.push({ sev: 'MEDIUM', file: f.rel, line: f.line, what: 'Unverifiable claim "' + claim[1] + '" in the ' + f.field + '.', fix: 'Remove it or replace it with a specific, provable fact (a named award with year, a measured number with source).' });
    if (plat === 'ios' && ANDROID_WORDS.test(t)) findings.push({ sev: 'MEDIUM', file: f.rel, line: f.line, what: 'iOS listing ' + f.field + ' names another platform ("' + ANDROID_WORDS.exec(t)[0] + '").', fix: 'Remove references to other mobile platforms from the App Store text and screenshots.' });
    if (plat === 'android' && IOS_WORDS.test(t)) findings.push({ sev: 'MEDIUM', file: f.rel, line: f.line, what: 'Google Play listing ' + f.field + ' names another platform ("' + IOS_WORDS.exec(t)[0] + '").', fix: 'Remove references to the other platform from the Play listing and screenshots.' });
    if (/^(keywords|title|short_description|name|subtitle)$/.test(f.field) && OTHER_APPS.test(t)) findings.push({ sev: 'MEDIUM', file: f.rel, line: f.line, what: 'Another app or brand name ("' + OTHER_APPS.exec(t)[0] + '") in the ' + f.field + '. Using other apps\x27 names to rank is against both stores\x27 rules and can be a trademark problem.', fix: 'Remove other companies\x27 names; describe what the app does in your own words.' });
  }
  notes.push('Listing fields read: ' + fields.length + ' (' + [...new Set(fields.map((f) => f.platform + ':' + f.field))].slice(0, 12).join(', ') + '). Screenshot groups: ' + groups.size + '.');
  notes.push('Length limits and screenshot counts are the commonly documented ones: check the current App Store Review Guidelines, App Store Connect help and Google Play policy pages before relying on a number.');
  return { title: 'store-listing', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
