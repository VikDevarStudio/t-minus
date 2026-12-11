// t-minus extra check: impersonation (idea #285, "name squatting").
// Finds the places where a user picks a name others will see (sign-up, rename,
// profile, shop or store name) and checks the guards that stop someone posing as
// staff or as another user: a reserved-name list (admin, support, staff, official,
// the app's own name), Unicode normalization (NFKC) or a confusable check,
// stripping invisible characters (U+200B-U+200D, U+2060, U+FEFF) and a length
// limit. Also flags verified/official flags that the user can set on themselves.
// Static, read-only lead finder. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'impersonation',
  idea: '#285',
  kind: 'static',
  summary: 'Name squatting: sign-up/rename/profile/shop names saved with no reserved list, NFKC/confusable check, invisible-character strip or length limit; self-set verified flags',
  usage: 'node tminus.mjs impersonation <project-dir> [--json]',
};

const CODE = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|php|go)$/;
const NAME_KEY = '(?:user_?name|display_?name|full_?name|first_?name|last_?name|nick_?name|handle|screen_?name|shop_?name|store_?name|seller_?name|brand_?name|business_?name|team_?name|org(?:anization)?_?name|channel_?name|nama(?:_?toko|_?lengkap)?|name)';
const NAME_RE = new RegExp('^' + NAME_KEY + '$', 'i');
const WRITE = /INSERT\s+INTO|UPDATE\s+\w+\s+SET|\.create\(|\.save\(|\.update\(|\.insert\(|\.upsert\(|updateOne|findOneAndUpdate|\.set\(|\.objects\.create|\.put\(|setDoc|addDoc|\.query\(/i;
const GENERIC_OK = /sign_?up|register|daftar|onboard|profile|account|akun|\/me\b|\bme\b|user|member|shop|store|seller|merchant|vendor|business|brand|team|org|channel|page|kos\b|kos\/|listing|rename|setting|toko/i;
const VERIFIED = /^(is_?)?(verified|official|is_?staff|badge|blue_?check|checkmark|is_?official|verified_?at)$/i;

// Guards: looked for in the handler and in the whole project.
const G_RESERVED = /reserved|forbidden_?names|blocked_?names|disallowed|deny_?list|denylist|block_?list|blacklist|banned_?names|[\x22\x27]admin[\x22\x27]\s*,\s*[\x22\x27](?:support|staff|root|official|moderator|administrator|system)[\x22\x27]/i;
const G_NORMALIZE = /normalize\(\s*[\x22\x27]NFK[CD][\x22\x27]|unicodedata\.normalize\(\s*[\x22\x27]NFK|\bNFKC\b|confusable|homoglyph|skeleton\(|unidecode|anyascii|transliterat/i;
const G_INVISIBLE = /\\u200[bBcCdD]|\\u2060|\\u[fF][eE][fF][fF]|\\x\{200[bB]\}|\\p\{(?:Cf|C|Default_Ignorable)|zero.?width|invisible|[\u200B-\u200D\u2060\uFEFF]/;
const G_LENGTH = /max_?length|maxlength|\.max\(\s*\d|isLength|len\(\s*\w+\s*\)\s*[<>]|\.length\s*[<>]=?\s*\d|\{\s*\d+\s*,\s*\d+\s*\}|Length\(\s*max|MaxLengthValidator|\bmax\s*:\s*\d|size\(\s*max/i;
// An ASCII allowlist like ^[a-z0-9_]{3,20}$ blocks invisibles and look-alikes and limits length.
const G_ALLOW = /\^\[(?:[a-zA-Z0-9_.\- ]|\\w|\\d|\\.|\\-)+\](?:\{\d+,\d+\}|\+|\*)\$/;

function isHelperFile(rel, text) { return /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta'); }

function block(ls, start, py) {
  const indent = (ls[start].match(/^\s*/) || [''])[0].length;
  const out = [ls[start]];
  for (let i = start + 1; i < Math.min(ls.length, start + (py ? 80 : 60)); i++) {
    const ln = ls[i];
    if (py) { if (ln.trim() && (ln.match(/^\s*/) || [''])[0].length <= indent && !/^\s*[)\]]/.test(ln)) break; out.push(ln); continue; }
    out.push(ln);
    if (new RegExp('^\\s{0,' + indent + '}\\}\\)?;?\\s*$').test(ln)) break;
  }
  return out.join('\n');
}

// Name fields a handler reads from the request.
function namesRead(body) {
  const out = new Set();
  const k = NAME_KEY;
  const res = [
    new RegExp('\\b(?:req|request|ctx\\.request)\\.(?:body|query)\\.(' + k + ')\\b', 'gi'),
    new RegExp('(?:request\\.(?:POST|data|json|form|GET)|body|data|payload|form)(?:\\.get\\(\\s*|\\[\\s*)[\\x22\\x27](' + k + ')[\\x22\\x27]', 'gi'),
    new RegExp('formData\\.get\\(\\s*[\\x22\\x27](' + k + ')[\\x22\\x27]', 'gi'),
  ];
  for (const re of res) for (const m of body.matchAll(re)) out.add(m[1]);
  for (const m of body.matchAll(/(?:const|let|var)\s*\{([^}]{1,300})\}\s*=\s*(?:await\s+)?(?:req\.body|request\.body|req\.json\(\)|request\.json\(\)|body|data|payload)/g)) {
    for (const part of m[1].split(',')) { const n = part.split(':')[0].replace(/=.*/, '').trim(); if (NAME_RE.test(n)) out.add(n); }
  }
  return [...out];
}

function appName(root, files) {
  try { const pj = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); if (pj.name && !/^(app|server|backend|frontend|web|api|my-app)$/i.test(pj.name)) return pj.name.replace(/^@[^/]+\//, ''); } catch { /* none */ }
  for (const f of files) {
    const m = f.text.replace(/\{[%{][^}]*[%}]\}/g, '').match(/<title>\s*([^<|\-{]{2,30})/i) || f.text.match(/\b(?:SITE_NAME|APP_NAME|appName|siteName|BRAND_NAME)\b\s*[:=]\s*[\x22\x27]([^\x22\x27\n]{2,30})[\x22\x27]/);
    if (m) return m[1].trim();
  }
  return path.basename(root);
}

export async function scan(root, opt = {}) {
  const findings = []; const notes = [];
  const files = textFiles(root).filter((f) => !isHelperFile(f.rel, f.text));
  const code = files.filter((f) => CODE.test(f.rel) && !/(^|\/)(tests?|__tests__|migrations)\//.test(f.rel) && !/\.(test|spec)\./.test(f.rel));
  const all = code.map((f) => f.text).join('\n');
  const proj = { reserved: G_RESERVED.test(all), normalize: G_NORMALIZE.test(all), invisible: G_INVISIBLE.test(all) };
  const app = appName(root, files);
  const sites = [];

  // ---- Express / Koa / Next-style handlers and Flask/FastAPI/Django function views
  for (const f of code) {
    const ls = f.text.split('\n');
    const py = f.rel.endsWith('.py');
    for (let i = 0; i < ls.length; i++) {
      const ln = ls[i];
      let label = null;
      const ex = /\b(?:app|router|api|server|r)\.(post|put|patch)\(\s*[\x22\x27\x60]([^\x22\x27\x60]+)/.exec(ln);
      const nx = /export\s+(?:async\s+)?function\s+(POST|PUT|PATCH)\b/.exec(ln);
      const pv = py ? /^\s*(?:async\s+)?def\s+(\w+)\s*\(\s*(?:self\s*,\s*)?request\b/.exec(ln) : null;
      if (ex) label = ex[1].toUpperCase() + ' ' + ex[2];
      else if (nx) label = nx[1] + ' ' + f.rel;
      else if (pv) label = 'view ' + pv[1] + '()';
      if (!label) continue;
      const body = block(ls, i, py);
      const names = namesRead(body);
      if (!names.length) continue;
      // a generic "editable fields" list that includes a name (PATCH /me with Object.keys(req.body))
      if (!WRITE.test(body)) continue;
      sites.push({ rel: f.rel, line: i + 1, label, names, body, file: f.text });
    }
    // editable-list pattern: const editable = ['name', ...]; ... Object.keys(req.body).filter(k => editable.includes(k))
    for (const m of f.text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*\[([^\]]{1,400})\]/g)) {
      const list = [...m[2].matchAll(/[\x22\x27](\w+)[\x22\x27]/g)].map((x) => x[1]);
      const nm = list.filter((x) => NAME_RE.test(x));
      const use = new RegExp('Object\\.keys\\(\\s*req\\.body\\s*\\)[^\\n]*\\b' + m[1] + '\\.includes|\\b' + m[1] + '\\.includes\\([^)]*\\)[^\\n]*req\\.body').exec(f.text);
      if (!use) continue;
      const before = f.text.slice(0, use.index);
      const rt = [...before.matchAll(/\b(?:app|router)\.(post|put|patch)\(\s*[\x22\x27\x60]([^\x22\x27\x60]+)/g)].pop();
      if (nm.length) sites.push({ rel: f.rel, line: lineOf(f.text, use.index), label: (rt ? rt[1].toUpperCase() + ' ' + rt[2] + ' via ' : '') + 'editable list ' + m[1], names: nm, body: f.text.slice(Math.max(0, use.index - 300), use.index + 600), file: f.text });
      const ver = list.filter((x) => VERIFIED.test(x));
      if (ver.length) findings.push({ sev: 'HIGH', file: f.rel, line: lineOf(f.text, m.index), what: 'Users can set ' + ver.join(', ') + ' on themselves through the editable field list ' + m[1] + ': anyone can copy the official or verified badge', fix: 'Remove ' + ver.join(', ') + ' from the user-editable list; set it only from an admin action after a real check, and render the badge from that server-side flag.' });
    }
  }

  // ---- Django REST serializers that write the whole user/shop model
  const models = new Map(); // model name -> { names, verified, maxLen }
  for (const f of code.filter((x) => x.rel.endsWith('.py'))) {
    for (const m of f.text.matchAll(/^class\s+(\w+)\(([^)]*)\):/gm)) {
      const body = block(f.text.split('\n'), lineOf(f.text, m.index) - 1, true);
      const fields = [...body.matchAll(/^\s+(\w+)\s*=\s*models\.(\w+)\(([^\n]*)/gm)].map((x) => ({ name: x[1], type: x[2], args: x[3] }));
      const names = fields.filter((x) => NAME_RE.test(x.name) && /Char|Text|Slug/.test(x.type));
      if (/AbstractUser/.test(m[2])) names.push({ name: 'username', type: 'CharField', args: 'max_length=150' }, { name: 'first_name', type: 'CharField', args: 'max_length=150' });
      models.set(m[1], { names, verified: fields.filter((x) => VERIFIED.test(x.name)).map((x) => x.name).concat(/AbstractUser/.test(m[2]) ? ['is_staff'] : []) });
    }
  }
  for (const f of code.filter((x) => x.rel.endsWith('.py'))) {
    for (const m of f.text.matchAll(/^class\s+(\w+)\(\s*serializers\.ModelSerializer\s*\):/gm)) {
      const body = block(f.text.split('\n'), lineOf(f.text, m.index) - 1, true);
      const model = (body.match(/model\s*=\s*(\w+)/) || [])[1];
      const info = models.get(model);
      if (!info) continue;
      const all = /fields\s*=\s*[\x22\x27]__all__[\x22\x27]|exclude\s*=/.test(body);
      const listed = (body.match(/fields\s*=\s*[\[(]([^\])]*)/) || [])[1] || '';
      const ro = (body.match(/read_only_fields\s*=\s*[\[(]([^\])]*)/) || [])[1] || '';
      const writable = (n) => (all || new RegExp('[\x22\x27]' + n + '[\x22\x27]').test(listed)) && !new RegExp('[\x22\x27]' + n + '[\x22\x27]').test(ro);
      const used = code.filter((x) => new RegExp('\\b' + m[1] + '\\([^)]*data\\s*=\\s*request\\.data|serializer_class\\s*=\\s*' + m[1] + '\\b').test(x.text));
      if (!used.length) continue;
      const nm = info.names.filter((x) => writable(x.name));
      if (nm.length) {
        const u = used[0]; let idx = u.text.search(new RegExp('\\b' + m[1] + '\\([^)]*data\\s*=\\s*request\\.data'));
        if (idx < 0) idx = u.text.search(new RegExp('serializer_class\\s*=\\s*' + m[1] + '\\b'));
        sites.push({ rel: u.rel, line: lineOf(u.text, Math.max(0, idx)), label: m[1] + ' (writes ' + model + ')', names: nm.map((x) => x.name), body: body + '\n' + nm.map((x) => x.args).join('\n'), file: f.text + '\n' + u.text });
      }
      const ver = info.verified.filter((n) => writable(n));
      if (ver.length) findings.push({ sev: 'HIGH', file: f.rel, line: lineOf(f.text, m.index), what: m[1] + ' writes every ' + model + ' field from request data, including ' + ver.join(', ') + ': a user can mark themselves verified or staff and copy the official badge', fix: 'List the editable fields explicitly in Meta.fields and put ' + ver.join(', ') + ' in read_only_fields; set them only from an admin action.' });
    }
  }

  const modelMax = new Set();
  for (const v of models.values()) for (const x of v.names) if (/max_length\s*=\s*\d/.test(x.args)) modelMax.add(x.name);

  // ---- judge each site
  const seen = new Set();
  let checked = 0;
  for (const s of sites) {
    const key = s.rel + ':' + s.line;
    if (seen.has(key)) continue; seen.add(key);
    // a plain "name" only matters where it names a person, account, shop or listing (not a product)
    if (s.names.every((n) => /^(name|nama)$/i.test(n)) && !GENERIC_OK.test(s.label)) continue;
    checked++;
    const local = s.body;
    const allow = G_ALLOW.test(local);
    const has = {
      reserved: G_RESERVED.test(local) || proj.reserved,
      normalize: allow || G_NORMALIZE.test(local) || proj.normalize,
      invisible: allow || G_INVISIBLE.test(local) || proj.invisible,
      length: allow || G_LENGTH.test(local) || (s.rel.endsWith('.py') && s.names.every((n) => modelMax.has(n))),
    };
    const missing = [];
    if (!has.reserved) missing.push('reserved-name list');
    if (!has.normalize) missing.push('NFKC/confusable check');
    if (!has.invisible) missing.push('invisible-character strip');
    if (!has.length) missing.push('length limit');
    if (!missing.length) continue;
    const shop = s.names.some((n) => /shop|store|seller|brand|business|toko|org|team|channel/i.test(n));
    const sev = missing.length >= 3 ? 'MEDIUM' : 'LOW';
    const fixes = [];
    if (!has.reserved) fixes.push('refuse reserved names (admin, support, staff, official, moderator, ' + app + ' and look-alikes such as ' + app + '_official) on sign-up and rename');
    if (!has.normalize) fixes.push('normalize with NFKC, lower-case, then compare a confusable skeleton against existing and reserved names');
    if (!has.invisible) fixes.push('strip U+200B-U+200D, U+2060, U+FEFF and other format characters, and collapse spaces');
    if (!has.length) fixes.push('enforce a length limit (for example 2 to 32 characters) on the server');
    fixes.push('show an official badge from a server-side flag that users cannot set or copy into their name');
    findings.push({ sev, file: s.rel, line: s.line, what: s.label + ' saves ' + (shop ? 'a shop/store name' : 'a user-visible name') + ' (' + s.names.slice(0, 4).join(', ') + ') from the request with no ' + missing.join(', ') + ': someone can register a name that looks like staff, support or another user', fix: fixes.join('; ') + '.' });
  }

  if (!checked) notes.push('No route found that saves a user-visible name from the request. Check sign-up, profile, rename and shop-settings code by hand if the app has them.');
  else notes.push(checked + ' name-saving place(s) checked. Project-wide guards found: reserved list ' + (proj.reserved ? 'yes' : 'no') + ', NFKC/confusable ' + (proj.normalize ? 'yes' : 'no') + ', invisible strip ' + (proj.invisible ? 'yes' : 'no') + '. A guard elsewhere in the project may not run on every route: confirm by trying the names in the page.');
  return { title: 'Impersonation (name squatting)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
