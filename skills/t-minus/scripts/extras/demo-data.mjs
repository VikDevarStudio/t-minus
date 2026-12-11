// demo-data: placeholder and demo content that would ship to real users.
// Lorem ipsum, example.com links, fake names, placeholder images, "coming soon", seeded accounts with
// known passwords, seeded reviews, sample prices and template company names. Static and read-only.
// SQLite files (.db, .sqlite, .sqlite3) are sampled read-only when node:sqlite is available (Node 22+).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { args, render, textFiles, walk, lineOf, excerpt } from './_lib.mjs';

export const meta = {
  name: 'demo-data',
  idea: '#151',
  kind: 'static',
  summary: 'placeholder and demo content that would ship: lorem ipsum, example.com, fake names, seeded logins, fake reviews',
  usage: 'node tminus.mjs demo-data <project-dir> [--no-db] [--json]',
};

const TEST_PATH = /(^|\/)(tests?|__tests__|spec|specs|e2e|cypress|playwright|__mocks__|stories|storybook|examples?|docs?|benchmarks?)\//i;
const TEST_FILE = /(\.(test|spec|stories)\.[a-z]+|(^|\/)test_[^/]+\.py|_test\.(py|go))$/i;
const UI_FILE = /\.(html?|ejs|hbs|njk|liquid|jinja|j2|jsx|tsx|vue|svelte|astro|mdx)$/i;
const CODE_FILE = /\.(m?js|cjs|jsx|tsx?|vue|svelte|astro|py|rb|php|go|sql|json|ya?ml|html?|ejs|hbs|njk|liquid|jinja|j2|csv)$/i;
const SEED_PATH = /(^|\/)(seeds?|seeders?|fixtures?|migrations?|demo|sample|mock-?data|data\/seed)[^/]*(\/|$)|seed[^/]*\.(m?js|ts|py|sql|json|rb|php)$|(^|\/)db\.(m?js|ts)$|init[^/]*\.sql$/i;
const SEED_CODE = /\b(INSERT\s+INTO|objects\.create|bulk_create|create_user|create_superuser|\.create\(|\.insert\(|insertMany|createMany|\.run\(|make_password|loaddata|User\(|upsert)/i;

const WEAK = ['password', 'password1', 'password123', 'passw0rd', 'admin', 'admin1', 'admin123', 'admin1234', 'administrator', 'root', 'toor', '123456', '1234567', '12345678', '123456789', '1234', '12345', 'qwerty', 'letmein', 'changeme', 'change_me', 'secret', 'secret123', 'test', 'test123', 'test1234', 'testing', 'demo', 'demo123', 'guest', 'welcome', 'welcome1', 'pass', 'pass123', 'p@ssw0rd', 'abc123', 'default'];
const WEAK_SET = new Set(WEAK);
const NAME123 = /^[a-z]{2,14}(1|12|123|1234|12345|!|2024|2025|2026)$/i;
const HASHES = new Map();
for (const w of WEAK) {
  for (const alg of ['md5', 'sha1', 'sha256']) HASHES.set(crypto.createHash(alg).update(w).digest('hex'), ('' + alg + '(\x22' + w + '\x22)'));
}

const PLACEHOLDER_IMG = /\b(via\.placeholder\.com|placeholder\.com|placehold\.(co|it|jp)|picsum\.photos|source\.unsplash\.com|dummyimage\.com|placekitten\.com|placecage\.com|loremflickr\.com|fakeimg\.pl|lorempixel\.com|randomuser\.me\/api\/portraits|i\.pravatar\.cc|placebear\.com)\b/i;
const LOREM = /\blorem\s+ipsum\b|\bdolor\s+sit\s+amet\b|\bconsectetur\s+adipiscing\b/i;
const EXAMPLE_DOMAIN = /(?:[\w.+-]+@|https?:\/\/(?:www\.)?)((?:[\w-]+\.)*(?:example\.(?:com|org|net)|test\.com|foo\.com|domain\.com|yourdomain\.com|yoursite\.com|mysite\.com|email\.com)|(?:[\w-]+\.)+(?:example|test|invalid))\b(?![\w-]|\.[\w])/i;
const FAKE_NAME = /\b(John\s+Doe|Jane\s+Doe|John\s+Smith|Test\s+User|Foo\s+Bar|Lorem\s+Name|Demo\s+User|Sample\s+User|Firstname\s+Lastname|asdf+|qwerty)\b/i;
const COMPANY = /\b(Acme(\s+(Inc|Corp|Co)\.?)?|Your\s+Company|your-company|Company\s+Name|Your\s+Brand|Your\s+App|App\s+Name|My\s+App|Brand\s+Name|example\s+inc)\b/;
const UNFINISHED = /\b(coming\s+soon|under\s+construction|work\s+in\s+progress|TODO|FIXME|TBD|placeholder\s+text|insert\s+(text|content)\s+here|your\s+text\s+here)\b/i;
const TEST_CARD = /\b4242[\s-]?4242[\s-]?4242[\s-]?4242\b|\b4000[\s-]?0000[\s-]?0000[\s-]?0002\b/;
const SAMPLE_PRICE = /\b(price|amount|cost|total)\w*[\x22\x27]?\s*[:=,(]\s*[\x22\x27]?(0\.01|999999(\.\d+)?|99999(\.\d+)?|9999999|1234\.56|12345)\b/i;
const REVIEW_SEED = /\b(INSERT\s+INTO\s+[\x22\x60]?(reviews?|ratings?|testimonials?|feedbacks?)\b|(Review|Rating|Testimonial|Feedback)s?\.objects\.create|(review|rating|testimonial)s?\.(create|insert|insertMany|createMany)\(|add(Review|Rating|Testimonial)\b)/i;

function isPlaceholderAttr(line, idx) {
  const before = line.slice(0, idx);
  return /placeholder\s*[=:]\s*\{?\s*[\x22\x27\x60][^\x22\x27\x60]*$/i.test(before) || /\b(hint|example|eg|e\.g\.)\s*[:=]?\s*[\x22\x27\x60]?[^\x22\x27\x60]*$/i.test(before);
}

function visibleText(line) {
  // drop tags, attributes and template tags; keep text a user could read
  return line.replace(/<!--.*?-->/g, ' ').replace(/<script\b.*?<\/script>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\{%.*?%\}|\{#.*?#\}/g, ' ');
}

function inComment(line, idx) {
  const before = line.slice(0, idx);
  return /^\s*(\/\/|#|\*|\/\*|<!--|\{#)/.test(line) || /(^|[^:])\/\/[^\x27\x22\x60]*$/.test(before) || /<!--(?!.*-->)/.test(before) || /\{#(?!.*#\})/.test(before);
}

function scanText(rel, text, findings, seen) {
  const isUi = UI_FILE.test(rel) || /(^|\/)(public|static|templates|views|pages|components|app)\//i.test(rel);
  const isSeed = SEED_PATH.test(rel);
  const lines = text.split('\n');
  const add = (sev, i, what, fix, key) => {
    const k = ('' + key + '|' + rel);
    if (seen.has(k)) return; seen.add(k);
    findings.push({ sev, file: rel, line: i + 1, what, fix });
  };
  const isJson = rel.endsWith('.json');
  lines.forEach((line, i) => {
    if (line.length > 2000) return;
    // placeholder images (any shipped file)
    let m = line.match(PLACEHOLDER_IMG);
    if (m && !inComment(line, m.index)) add('MEDIUM', i, ('Placeholder image service ' + (m[1]) + ' would ship: ' + (excerpt(line.trim(), 90))), 'Replace with real images stored in the project or your own storage.', ('img' + i));
    // lorem ipsum
    m = line.match(LOREM);
    if (m && !inComment(line, m.index) && !isPlaceholderAttr(line, m.index)) add('MEDIUM', i, ('Lorem ipsum text would ship: ' + (excerpt(line.trim(), 90))), 'Write the real copy, or remove the section until it exists.', 'lorem');
    // test card numbers on screens
    m = line.match(TEST_CARD);
    if (m && isUi && !inComment(line, m.index)) add('MEDIUM', i, ('Test card number shown in a shipped page: ' + (excerpt(line.trim(), 90))), 'Remove test card numbers from production pages; a real checkout comes from the payment provider.', ('card' + i));
    if (isUi && !isJson) {
      // example domains in links or visible text (not in placeholder attributes)
      m = line.match(EXAMPLE_DOMAIN);
      if (m && !inComment(line, m.index) && !isPlaceholderAttr(line, m.index) && !/\b(xmlns|schema\.org|w3\.org)/.test(line)) {
        add('MEDIUM', i, ('Placeholder domain ' + (m[1]) + ' in a user-facing file (a link, script or contact address that goes nowhere): ' + (excerpt(line.trim(), 90))), 'Use the real domain and a mailbox someone reads.', ('dom' + (m[1])));
      }
      const vis = /\.(jsx|tsx|vue|svelte|m?js)$/.test(rel) ? line : visibleText(line);
      m = vis.match(FAKE_NAME);
      if (m && !inComment(vis, m.index) && !isPlaceholderAttr(vis, m.index) && !/\b(name|id|class|key)=[\x22\x27]?$/i.test(vis.slice(0, m.index))) add('LOW', i, ('Demo name \x22' + (m[1]) + '\x22 in a user-facing file: ' + (excerpt(line.trim(), 90))), 'Replace with real content or an empty state.', ('name' + (m[1].toLowerCase())));
      m = vis.match(COMPANY);
      if (m && !inComment(vis, m.index) && !isPlaceholderAttr(vis, m.index)) add('MEDIUM', i, ('Template company or app name \x22' + (m[1]) + '\x22 would ship: ' + (excerpt(line.trim(), 90))), 'Use the real business name everywhere.', ('co' + (m[1].toLowerCase())));
      if (/\.(html?|ejs|hbs|njk|liquid|jinja|j2)$/i.test(rel)) {
        const v = visibleText(line);
        m = v.match(UNFINISHED);
        if (m && v.trim() && !/^\s*$/.test(v)) add('MEDIUM', i, ('Unfinished text \x22' + (m[1]) + '\x22 visible on a page: ' + (excerpt(v.trim(), 90))), 'Finish the section or remove it before launch.', ('unf' + i));
      }
    }
    if (isSeed || SEED_CODE.test(line)) {
      // seeded accounts with known passwords
      const pwRe = /(?:password|passwd|pwd|pass)\w*[\x22\x27]?\s*[:=]\s*(?:\w+\()?\s*[\x22\x27]([^\x22\x27\s]{3,40})[\x22\x27]|(?:make_password|md5|sha1|sha256|hash\w*|bcrypt\.\w+|hashSync|hashpw|generate_password_hash)\(\s*[\x22\x27]([^\x22\x27\s]{3,40})[\x22\x27]|create_(?:super)?user\([^)]*[\x22\x27]([^\x22\x27\s]{3,40})[\x22\x27]\s*\)/ig;
      for (const pm of line.matchAll(pwRe)) {
        const pw = pm[1] || pm[2] || pm[3];
        if (!pw || pw.startsWith('!') || /^\$|^\{|process\.env|os\.environ|getenv/i.test(pw)) continue;
        const known = WEAK_SET.has(pw.toLowerCase()) || NAME123.test(pw);
        if (!known) continue;
        const admin = /\b(admin|superuser|is_superuser|is_staff|root|moderator)\b/i.test(line.replace(/[\x22\x27][^\x22\x27@]*@[^\x22\x27]*[\x22\x27]/g, '')) || /[\x27\x22](admin|owner|staff|superuser)[\x27\x22]/.test(line);
        add(admin ? 'HIGH' : 'MEDIUM', i, ('Seeded ' + (admin ? 'admin/staff ' : '') + 'account with a guessable password \x22' + pw + '\x22 (runs when the app or its migrations start): ' + (excerpt(line.trim(), 90))), 'Do not seed real logins in production. Create the first admin with a one-time command that asks for a strong password; remove demo users from the live database.', ('pw' + pw + i));
      }
      if (/[\x22\x27][\w.+-]+@[\w.-]+[\x22\x27]/.test(line) && !/(password|passwd|pwd|hash|md5|sha\d*)\w*\s*[:=(]/i.test(line)) {
        for (const lm of line.matchAll(/[\x22\x27]([^\x22\x27\s@]{3,40})[\x22\x27]/g)) {
          const pw = lm[1];
          if (!(WEAK_SET.has(pw.toLowerCase()) && !/^(admin|root|test|demo|guest|default|administrator)$/i.test(pw)) && !NAME123.test(pw)) continue;
          const admin = /[\x27\x22](admin|owner|staff|superuser)[\x27\x22]/.test(line);
          add(admin ? 'HIGH' : 'MEDIUM', i, ('Seeded ' + (admin ? 'admin/staff ' : '') + 'account with a guessable password \x22' + pw + '\x22 next to its email (runs when the app starts): ' + (excerpt(line.trim(), 90))), 'Do not seed real logins in production. Create the first admin with a one-time command that asks for a strong password; remove demo users from the live database.', ('pw' + pw + i));
        }
      }
      // seeded reviews / ratings
      m = line.match(REVIEW_SEED);
      if (m && !inComment(line, m.index) && (isSeed || /VALUES\s*\([^)]*[\x27\x22][^\x27\x22?]{3,}[\x27\x22]/i.test(line))) add('MEDIUM', i, ('Reviews or ratings are inserted by seed or setup code; they would show to real users as genuine reviews: ' + (excerpt(line.trim(), 90))), 'Seed reviews only in development. Fake reviews in production can break consumer law and store rules.', 'review');
      // demo identities in seeds
      m = line.match(EXAMPLE_DOMAIN);
      if (m && /@/.test(m[0]) && !inComment(line, m.index)) add('LOW', i, ('Demo user with a placeholder email (' + (m[0]) + ') is created by seed or setup code: ' + (excerpt(line.trim(), 90))), 'Keep demo users out of the production database (seed only when NODE_ENV/DEBUG says development).', 'seedmail');
      m = line.match(FAKE_NAME);
      if (m && !inComment(line, m.index)) add('LOW', i, ('Demo name \x22' + (m[1]) + '\x22 in seed or setup code: ' + (excerpt(line.trim(), 90))), 'Seed demo content only in development.', ('seedname' + (m[1].toLowerCase())));
      m = line.match(SAMPLE_PRICE);
      if (m && !inComment(line, m.index)) add('LOW', i, ('Sample price ' + (m[2]) + ' in seed or setup code: ' + (excerpt(line.trim(), 90))), 'Check real prices are loaded in production.', ('price' + i));
    } else if (isUi) {
      m = line.match(SAMPLE_PRICE);
      if (m && !inComment(line, m.index)) add('LOW', i, ('Sample price ' + (m[2]) + ' in a user-facing file: ' + (excerpt(line.trim(), 90))), 'Use real prices from the catalog.', ('price' + i));
    }
  });
}

// Django pbkdf2_sha256$iter$salt$hash: try a short list of weak passwords (staff/admin rows only)
let pbkdf2Budget = 6;
function pbkdf2Weak(v, row) {
  const m = /^pbkdf2_sha256\$(\d+)\$([^$]+)\$(.+)$/.exec(v);
  if (!m || pbkdf2Budget <= 0) return null;
  const iter = Number(m[1]);
  if (iter > 1_500_000) return null;
  pbkdf2Budget--;
  const user = String(row.username || row.email || '').split('@')[0].toLowerCase();
  const cands = [...new Set(['admin123', 'password', 'admin', '123456', 'changeme', 'password123', 'admin1234', 'secret', 'test123', 'demo123', ...(user && /^[a-z]{2,14}$/.test(user) ? [('' + user + '123'), user] : [])])];
  for (const c of cands) {
    const d = crypto.pbkdf2Sync(c, m[2], iter, 32, 'sha256').toString('base64');
    if (d === m[3]) return c;
  }
  return null;
}

function scanSqlite(root, rel, findings, notes) {
  let DatabaseSync;
  const origWarn = process.emitWarning;
  process.emitWarning = (w, ...a) => { if (/SQLite/i.test(String(w && w.message ? w.message : w))) return; origWarn.call(process, w, ...a); };
  try { ({ DatabaseSync } = require('node:sqlite')); } catch { notes.push(('' + rel + ': node:sqlite not available (Node 22+ needed); database not sampled.')); return; }
  let db;
  try {
    db = new DatabaseSync(path.join(root, rel), { readOnly: true });
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type=\x27table\x27 AND name NOT LIKE \x27sqlite_%\x27").all().map((r) => r.name);
    let hits = 0;
    for (const t of tables) {
      if (hits > 20) break;
      const cols = db.prepare(('PRAGMA table_info(\x22' + (t.replace(/\x22/g, '')) + '\x22)')).all();
      const textCols = cols.filter((c) => !c.type || /CHAR|TEXT|CLOB|VARCHAR/i.test(c.type)).map((c) => c.name);
      if (!textCols.length) continue;
      const flagCols = cols.filter((c) => /^(is_superuser|is_staff|is_admin|role|username|email|name)$/i.test(c.name)).map((c) => c.name).filter((c) => !textCols.includes(c));
      const rows = db.prepare(('SELECT ' + ([...textCols, ...flagCols].map((c) => ('\x22' + (c.replace(/\x22/g, '')) + '\x22')).join(',')) + ' FROM \x22' + (t.replace(/\x22/g, '')) + '\x22 LIMIT 300')).all();
      const flagged = new Set();
      for (const row of rows) {
        for (const c of textCols) {
          const v = row[c];
          if (typeof v !== 'string' || !v) continue;
          let what = null;
          if (/pass(word)?|pwd/i.test(c)) {
            let h = HASHES.get(v.toLowerCase());
            const who = String(row.username || row.email || row.name || '').split('@')[0].toLowerCase().replace(/[^a-z]/g, '');
            if (!h && who && /^[0-9a-f]{32,64}$/i.test(v)) {
              for (const c of [('' + who + '123'), who, ('' + who + '1234')]) for (const alg of ['md5', 'sha1', 'sha256']) if (!h && crypto.createHash(alg).update(c).digest('hex') === v.toLowerCase()) h = ('' + alg + '(\x22' + c + '\x22)');
            }
            const privileged = Object.entries(row).some(([k, x]) => (/^(is_superuser|is_staff|is_admin)$/i.test(k) && x) || (/^role$/i.test(k) && /admin|owner|staff/i.test(String(x))));
            const dj = privileged && pbkdf2Weak(v, row);
            if (h) what = ('stores ' + h + ', a guessable password (first match shown; check every row)');
            else if (dj) what = ('stores a Django hash of \x22' + dj + '\x22 for a staff or admin account, a guessable password');
            else if (WEAK_SET.has(v.toLowerCase()) || NAME123.test(v)) what = 'stores a guessable plain-text password';
          } else if (LOREM.test(v)) what = 'holds lorem ipsum';
          else if (PLACEHOLDER_IMG.test(v)) what = 'points at a placeholder image service';
          else if (FAKE_NAME.test(v)) what = ('holds a demo name (' + ((v.match(FAKE_NAME) || [])[1]) + ')');
          else if (EXAMPLE_DOMAIN.test(v) && /@/.test(v)) what = ('holds placeholder email addresses (' + (excerpt(v, 40)) + ')');
          if (!what) continue;
          const key = ('' + t + '.' + c + '.' + (what.split(' ')[0]));
          if (flagged.has(key)) continue; flagged.add(key); hits++;
          const pw = /guessable/.test(what);
          findings.push({ sev: pw ? 'HIGH' : 'LOW', file: rel, line: 0, what: ('Database ' + rel + ' table ' + t + ', column ' + c + ' ' + what + '.' + (pw ? ' If this database (or its seed) reaches production, that account can be logged into.' : ' Demo rows would show to real users if this file ships.')), fix: pw ? 'Remove demo accounts from any database that goes live and keep .db files out of the deploy.' : 'Start production with a clean database; keep demo data for development only.' });
        }
      }
    }
    notes.push(('' + rel + ': sampled ' + tables.length + ' tables read-only.'));
  } catch (e) {
    notes.push(('' + rel + ': could not read (' + e.message + ').'));
  } finally { try { db && db.close(); } catch { /* ignore */ } }
}

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

export async function scan(root, opt = {}) {
  const findings = []; const notes = []; const seen = new Set();
  const files = textFiles(root, (rel) => CODE_FILE.test(rel) && !TEST_FILE.test(rel) && (!TEST_PATH.test(rel) || SEED_PATH.test(rel)) && !/(^|\/)(package(-lock)?\.json|tsconfig[^/]*\.json|\.eslintrc[^/]*|composer\.json)$/.test(rel) && !/\.min\.(js|css)$/.test(rel) && !/(^|\/)(\.github|\.claude|\.cursor|\.t-minus|skills\/t-minus)\//.test(rel));
  for (const { rel, text } of files) scanText(rel, text, findings, seen);
  if (!opt['no-db']) {
    const dbs = walk(root).filter((r) => /\.(db|sqlite3?|db3)$/i.test(r) && !TEST_PATH.test(r));
    for (const rel of dbs.slice(0, 5)) {
      try { if (fs.statSync(path.join(root, rel)).size > 200_000_000) { notes.push(('' + rel + ': too large to sample.')); continue; } } catch { continue; }
      scanSqlite(root, rel, findings, notes);
    }
    if (dbs.length) notes.push(('' + dbs.length + ' database file(s) in the project. A committed database ships its rows (and any demo logins) to whoever deploys or clones it.'));
  }
  notes.push('Markdown docs, tests and placeholder=\x22...\x22 hints are not scanned. Open the running app and read every screen too.');
  return { title: 'demo-data (placeholder and demo content that would ship)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.usage + '\n' + meta.summary + '\n  --no-db   skip sampling SQLite files\n')); return 0; }
  const r = await scan(path.resolve(pos[0] || '.'), opt);
  return render(r, opt.json);
}
