// data-diet: personal fields the app collects and stores but never uses, and personal fields sent
// to third parties that the feature does not seem to need. Static, read-only lead finder.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, textFiles, lineOf, walk } from './_lib.mjs';

export const meta = {
  name: 'data-diet',
  idea: '#137',
  kind: 'static',
  summary: 'Data diet: personal fields collected but never read, and personal fields sent to third parties without a clear need',
  usage: 'node tminus.mjs data-diet <project-dir> [--json]',
};

// ---- shared personal-data core (same block in blast-radius, data-diet and dataflow; each file stays standalone)

const CODE_EXT = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.py', '.rb', '.php', '.go', '.sql', '.prisma', '.vue', '.svelte']);
const TPL_EXT = new Set(['.html', '.htm', '.ejs', '.hbs', '.njk', '.jinja', '.j2', '.vue', '.svelte', '.astro', '.jsx', '.tsx', '.liquid']);

function isHelperFile(rel, text) {
  return /(^|\/)scripts\/extras\/[^/]+\.mjs$/.test(rel) && text.includes('export const meta');
}
function isTestFile(rel) {
  return /(^|\/)(tests?|__tests__|spec|fixtures?|examples?)\//i.test(rel) || /\.(test|spec)\.[a-z]+$/i.test(rel);
}

function loadFiles(root) {
  const all = textFiles(root, (rel) => {
    const ext = path.extname(rel).toLowerCase();
    return CODE_EXT.has(ext) || TPL_EXT.has(ext);
  }).filter((f) => !isHelperFile(f.rel, f.text));
  for (const f of all) {
    const ext = path.extname(f.rel).toLowerCase();
    f.ext = ext;
    f.isCode = CODE_EXT.has(ext);
    f.isTpl = TPL_EXT.has(ext);
    f.isMigration = /(^|\/)migrations?\//.test(f.rel);
    f.isTest = isTestFile(f.rel);
    f.lines = f.text.split('\n');
  }
  return all;
}

function snake(n) {
  return String(n).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').toLowerCase().replace(/^_|_$/g, '');
}

const PERSON_TABLE = /(^|_)(users?|customers?|members?|profiles?|accounts?|tenants?|employees?|staffs?|patients?|students?|guests?|contacts?|persons?|people|clients?|subscribers?|applicants?|participants?|drivers?|sellers?|buyers?|parents?|children|kids?|leads?|riders?|owners?)($|_)/;

// Kinds, most to least serious for a breach.
const KIND_LABEL = {
  password: 'passwords', secret: 'stored codes/tokens', govid: 'ID numbers', idphoto: 'ID photos/scans',
  financial: 'financial', health: 'health', children: "children\x27s data", location: 'location',
  identity: 'identity/contact', freetext: 'free text',
};
const SENSITIVE_KINDS = new Set(['govid', 'idphoto', 'financial', 'health', 'children', 'location']);

// Classify one stored field by its name. Returns a kind or null.
function classifyField(rawName, table = '', opt = {}) {
  const n = snake(rawName);
  const t = snake(table);
  const person = opt.person ?? PERSON_TABLE.test(t);
  const file = opt.file || false;
  if (/^(id|pk|uuid|created_at|updated_at|deleted_at|is_\w+|has_\w+|role|status|lang|locale|timezone|points|.*_id|.*_count|.*_at)$/.test(n) && !/^(national_id|tax_id|ktp_id|nik_id)$/.test(n)) return null;
  if (/_(type|types|choices|kind|category|preference|pref)$/.test(n)) return null;
  if (/(message|sms|whatsapp|notification|outbox|mail_?log|email_?log)/.test(t) && /^(to|recipient|to_number|to_phone|to_email)$/.test(n)) return 'identity';
  if (/^(request_payload|payload|raw_payload|raw_body|metadata_json)$/.test(n)) return 'freetext';
  if (/(^|_)(password|passwd|pwd|pass_hash|password_hash|hashed_password|encrypted_password)($|_)/.test(n)) return 'password';
  if (/(ktp|id_card|idcard|identity|passport|selfie|kyc|license|licence|ktm|sim_card)/.test(n) && (file || /(photo|image|img|scan|file|picture|pic|upload|doc)/.test(n))) return 'idphoto';
  if (/(^|_)(nik|ktp|nkk|npwp|ssn|social_security|passport(_no|_number)?|national_id|nationalid|id_number|id_no|tax_id|tin|driver_licen[cs]e|licen[cs]e_number|kitas|nric|aadhaar|nin)($|_)/.test(n)) return 'govid';
  if (/(^|_)(api_?key|secret|token|otp|refresh_token|access_key|private_key|session_key|auth_key|reset_code|verify_code|verification_code)($|_)/.test(n)) return 'secret';
  if (n === 'code' && /(otp|reset|verif|session|token|auth|login|magic)/.test(t)) return 'secret';
  if (n === 'token' || (n === 'key' && /(session|token|api)/.test(t))) return 'secret';
  if (/(card_?number|card_no|cc_num|cvv|cvc|iban|swift|routing|bank|rekening|account_number|account_no|acct|balance|saldo|salary|gaji|income|credit_score|tax_return)/.test(n)) return 'financial';
  if (/(allerg|medical|diagnos|health|medication|prescription|blood|disab|pregnan|symptom|illness|disease|treatment|mental|therapy|vaccin|bpjs)/.test(n)) return 'health';
  if (/(^|_)(child|children|kid|kids|minor|son|daughter|parent_consent|guardian)($|_)/.test(n)) return 'children';
  if (/^(lat|lng|lon|long|latitude|longitude|geo|geolocation|coords?|location|gps|last_location|ip|ip_address|ip_addr|remote_addr|client_ip)$/.test(n) || /(^|_)(latitude|longitude|geoloc|gps)($|_)/.test(n)) return 'location';
  if (/(^|_)(e_?mail|email_address|phone|phone_number|mobile|msisdn|whatsapp|wa_number|hp|telp|telephone|birth|birthday|birth_date|birthdate|dob|date_of_birth|tanggal_lahir|gender|sex|emergency_contact|religion|agama|ethnic|race|marital|nationality)($|_)/.test(n)) return 'identity';
  if (/(^|_)(home_address|billing_address|shipping_address|street|alamat|postcode|postal_code|zip|zipcode)($|_)/.test(n)) return 'identity';
  if (/^(full_name|first_name|last_name|display_name|customer_name|nickname|surname|given_name|legal_name|nama|nama_lengkap|maiden_name|username|user_name|bank_holder|cardholder)$/.test(n)) return 'identity';
  if (person && /^(name|address|city|photo|avatar|picture|bio)$/.test(n)) return n === 'photo' || n === 'avatar' || n === 'picture' ? 'identity' : (n === 'bio' ? 'freetext' : 'identity');
  if (/^(note|notes|message|messages|content|body|text|comment|comments|bio|about|request_payload|payload|raw|transcript|prompt|reply)$/.test(n) && (opt.userLinked || person || /(message|sms|whatsapp|chat|notification|outbox|mail)/.test(t))) return 'freetext';
  return null;
}

// --- tiny parser helpers
function matchClose(text, open) {
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const oc = text[open]; const cc = pairs[oc];
  let depth = 0; let q = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '\x22' || c === "\x27" || c === '\x60') { q = c; continue; }
    if (c === oc) depth++;
    else if (c === cc) { depth--; if (depth === 0) return i; }
  }
  return -1;
}
function splitTop(s) {
  const out = []; let depth = 0; let cur = ''; let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '\x22' || c === "\x27" || c === '\x60') { q = c; cur += c; continue; }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
function topKeys(body) {
  // keys of an object literal body at depth 0: "name: ..." or "name," shorthand
  return splitTop(body).map((p) => {
    const m = /^\s*(?:\/\/[^\n]*\n\s*)*[\x27\x22]?([A-Za-z_$][\w$]*)[\x27\x22]?\s*:/.exec(p);
    return m ? m[1] : null;
  }).filter(Boolean);
}

// --- schema extraction: tables from SQL strings, Django, Prisma, Mongoose, Sequelize, TypeORM, SQLAlchemy
function extractSchema(files) {
  const tables = [];
  const regions = []; // [rel, startLine, endLine] where fields are defined (not uses)
  const push = (t) => { if (t.cols.length) tables.push(t); };
  const djangoClasses = new Map();
  for (const f of files) {
    if (!f.isCode || f.isTest) continue;
    const { text, rel } = f;
    // SQL CREATE TABLE (in .sql files and in strings inside code)
    if (!f.isMigration || /\.sql$/.test(rel) || true) {
      const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[\x60\x22[]?(\w+)[\x60\x22\]]?(?:\.[\x60\x22[]?(\w+)[\x60\x22\]]?)?\s*\(/gi;
      let m;
      while ((m = re.exec(text))) {
        const name = m[2] || m[1];
        const open = m.index + m[0].length - 1;
        const close = matchClose(text, open);
        if (close < 0) continue;
        const body = text.slice(open + 1, close);
        const startLine = lineOf(text, open);
        const cols = [];
        let off = open + 1;
        for (const part of splitTop(body)) {
          const p = part.trim();
          const cm = /^[\x60\x22[]?(\w+)[\x60\x22\]]?\s+(\w+)?/.exec(p);
          if (cm && !/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT|KEY|INDEX)$/i.test(cm[1])) {
            const idx = text.indexOf(cm[1], off);
            cols.push({ name: cm[1], type: (cm[2] || '').toUpperCase(), file: rel, line: lineOf(text, idx >= 0 ? idx : open) });
          }
          off += part.length + 1;
        }
        regions.push([rel, startLine, lineOf(text, close)]);
        push({ name, source: 'sql', file: rel, line: lineOf(text, m.index), cols });
      }
    }
    if (f.isMigration) continue;
    // Django models
    if (/\.py$/.test(rel) && /models\.\w+Field\(|models\.Model\b/.test(text)) {
      const app = rel.split('/').slice(-2, -1)[0] || '';
      const cre = /^class\s+(\w+)\s*\(([^)]*)\)\s*:/gm;
      let m;
      const marks = [];
      while ((m = cre.exec(text))) marks.push({ name: m[1], bases: m[2], idx: m.index });
      marks.forEach((c, i) => {
        const end = i + 1 < marks.length ? marks[i + 1].idx : text.length;
        const body = text.slice(c.idx, end);
        const cols = [];
        const fre = /^[ \t]+(\w+)\s*=\s*models\.(\w+)\(/gm;
        let fm;
        while ((fm = fre.exec(body))) {
          if (/Manager$/.test(fm[2])) continue;
          const line = lineOf(text, c.idx + fm.index + 1);
          cols.push({ name: fm[1], type: fm[2], file: rel, line, isFile: /^(File|Image)Field$/.test(fm[2]) });
          regions.push([rel, line, line]);
        }
        const abstract = /abstract\s*=\s*True/.test(body);
        const userBase = /\bAbstract(Base)?User\b/.test(c.bases);
        if (/\bAbstractUser\b/.test(c.bases)) {
          for (const n of ['username', 'first_name', 'last_name', 'email', 'password']) cols.push({ name: n, type: 'inherited', file: rel, line: lineOf(text, c.idx), inherited: true });
        } else if (/\bAbstractBaseUser\b/.test(c.bases)) cols.push({ name: 'password', type: 'inherited', file: rel, line: lineOf(text, c.idx), inherited: true });
        const rec = { name: ('' + app + '_' + (c.name.toLowerCase())), model: c.name, source: 'django', file: rel, line: lineOf(text, c.idx), cols, userBase, abstract, bases: c.bases };
        djangoClasses.set(c.name, rec);
      });
    }
    // Prisma
    if (/\.prisma$/.test(rel)) {
      const re = /model\s+(\w+)\s*\{/g;
      let m;
      while ((m = re.exec(text))) {
        const open = m.index + m[0].length - 1; const close = matchClose(text, open);
        if (close < 0) continue;
        const cols = [];
        const body = text.slice(open + 1, close);
        let off = open + 1;
        for (const ln of body.split('\n')) {
          const fm = /^\s*(\w+)\s+(\w+)/.exec(ln);
          if (fm && !ln.trim().startsWith('@@') && !ln.trim().startsWith('//')) cols.push({ name: fm[1], type: fm[2], file: rel, line: lineOf(text, off) });
          off += ln.length + 1;
        }
        regions.push([rel, lineOf(text, open), lineOf(text, close)]);
        push({ name: m[1], source: 'prisma', file: rel, line: lineOf(text, m.index), cols });
      }
    }
    // Mongoose / Sequelize define / Model.init
    const objRes = [
      [/(?:(\w+)\s*=\s*)?new\s+(?:mongoose\.)?Schema\s*\(\s*\{/g, 'mongoose'],
      [/\.define\(\s*[\x27\x22](\w+)[\x27\x22]\s*,\s*\{/g, 'sequelize'],
      [/(\w+)\.init\(\s*\{/g, 'sequelize'],
    ];
    for (const [re, src] of objRes) {
      if (src === 'mongoose' && !/mongoose|Schema/.test(text)) continue;
      if (src === 'sequelize' && !/sequelize|DataTypes/i.test(text)) continue;
      let m;
      while ((m = re.exec(text))) {
        const open = m.index + m[0].length - 1; const close = matchClose(text, open);
        if (close < 0) continue;
        const keys = topKeys(text.slice(open + 1, close));
        let name = m[1] || 'schema';
        if (src === 'mongoose') {
          name = name.replace(/Schema$/i, '') || 'schema';
          const mm = new RegExp(('model\\(\\s*[\x27\x22](\\w+)[\x27\x22]\\s*,\\s*' + (m[1] || '\\w+') + '\\b')).exec(text);
          if (mm) name = mm[1];
        }
        const cols = keys.map((k) => ({ name: k, type: '', file: rel, line: lineOf(text, text.indexOf(k, open)) }));
        regions.push([rel, lineOf(text, open), lineOf(text, close)]);
        push({ name, source: src, file: rel, line: lineOf(text, m.index), cols });
      }
    }
    // TypeORM
    if (/@Entity\(/.test(text)) {
      const re = /@Entity\([^)]*\)\s*(?:export\s+)?class\s+(\w+)/g;
      let m;
      while ((m = re.exec(text))) {
        const open = text.indexOf('{', m.index); const close = matchClose(text, open);
        if (open < 0 || close < 0) continue;
        const body = text.slice(open, close);
        const cols = [];
        const cre = /@(?:Column|PrimaryGeneratedColumn|PrimaryColumn|CreateDateColumn|UpdateDateColumn)\([^)]*\)\s*(\w+)\s*[!?]?\s*:/g;
        let cm;
        while ((cm = cre.exec(body))) cols.push({ name: cm[1], type: '', file: rel, line: lineOf(text, open + cm.index) });
        regions.push([rel, lineOf(text, open), lineOf(text, close)]);
        push({ name: m[1], source: 'typeorm', file: rel, line: lineOf(text, m.index), cols });
      }
    }
    // SQLAlchemy
    if (/\.py$/.test(rel) && /__tablename__/.test(text)) {
      const re = /__tablename__\s*=\s*[\x27\x22](\w+)[\x27\x22]/g;
      let m;
      while ((m = re.exec(text))) {
        const next = text.indexOf('\nclass ', m.index);
        const body = text.slice(m.index, next < 0 ? text.length : next);
        const cols = [];
        const cre = /^[ \t]+(\w+)\s*(?::\s*Mapped\[[^\]]*\]\s*)?=\s*(?:db\.|sa\.)?(?:Column|mapped_column)\(/gm;
        let cm;
        while ((cm = cre.exec(body))) { const line = lineOf(text, m.index + cm.index + 1); cols.push({ name: cm[1], type: '', file: rel, line }); regions.push([rel, line, line]); }
        push({ name: m[1], source: 'sqlalchemy', file: rel, line: lineOf(text, m.index), cols });
      }
    }
  }
  // Django: resolve inheritance from abstract models in the project
  for (const rec of djangoClasses.values()) {
    if (rec.abstract) continue;
    for (const b of rec.bases.split(',').map((s) => s.trim().split('.').pop())) {
      const base = djangoClasses.get(b);
      if (base && base.abstract) rec.cols.push(...base.cols.filter((c) => !rec.cols.some((x) => x.name === c.name)));
    }
    if (rec.cols.length) tables.push(rec);
  }
  // de-duplicate tables of the same name (keep the one with most columns)
  const byName = new Map();
  for (const t of tables) {
    const k = t.name.toLowerCase();
    if (!byName.has(k) || byName.get(k).cols.length < t.cols.length) byName.set(k, t);
  }
  return { tables: [...byName.values()], regions };
}

function inRegion(regions, rel, line) {
  return regions.some(([r, a, b]) => r === rel && line >= a && line <= b);
}

function annotateTables(tables) {
  for (const t of tables) {
    const names = t.cols.map((c) => snake(c.name));
    const person = PERSON_TABLE.test(snake(t.model || t.name)) || t.userBase || (names.includes('password') && names.some((n) => /email|phone|username/.test(n)));
    const userLinked = person || names.some((n) => /^(user|author|tenant|customer|member|owner|sender|patient|student)(_id)?$/.test(n));
    t.person = person;
    for (const c of t.cols) c.kind = classifyField(c.name, t.model || t.name, { person, userLinked, file: c.isFile });
  }
  return tables;
}

// --- SQLite files: read-only, counts only, never values
const SQLITE_EXT = /\.(db|sqlite|sqlite3|db3)$/i;
function findSqliteFiles(root) {
  const out = [];
  for (const rel of walk(root)) {
    if (!SQLITE_EXT.test(rel)) continue;
    try {
      const fd = fs.openSync(path.join(root, rel), 'r');
      const buf = Buffer.alloc(16); fs.readSync(fd, buf, 0, 16, 0); fs.closeSync(fd);
      if (buf.toString('latin1').startsWith('SQLite format 3')) out.push(rel);
    } catch { /* unreadable */ }
  }
  return out;
}

function valueShape(v) {
  if (v == null) return 'empty';
  if (typeof v !== 'string') return typeof v === 'number' ? 'number' : 'other';
  const s = v.trim();
  if (!s) return 'empty';
  if (/^\$2[abxy]?\$\d\d\$/.test(s)) return 'bcrypt';
  if (/^\$argon2(id|i|d)\$/.test(s)) return 'argon2';
  if (/^(pbkdf2_|\$pbkdf2)/.test(s)) return 'pbkdf2';
  if (/^(scrypt|\$scrypt|\$7\$)/.test(s)) return 'scrypt';
  if (/^(bcrypt_sha256|bcrypt)\$/.test(s)) return 'bcrypt';
  if (/^(argon2)\$/.test(s)) return 'argon2';
  if (/^(md5|unsalted_md5)\$/.test(s)) return 'md5';
  if (/^(sha1|unsalted_sha1)\$/.test(s)) return 'sha1';
  if (/^!/.test(s)) return 'unusable';
  if (/^[a-f0-9]{32}$/i.test(s)) return 'md5';
  if (/^[a-f0-9]{40}$/i.test(s)) return 'sha1';
  if (/^[a-f0-9]{64}$/i.test(s)) return 'sha256';
  if (/^(gAAAA|enc:|ENC\(|\$enc\$)/.test(s) || (/^[A-Za-z0-9+/=]{40,}$/.test(s) && /[+/=]/.test(s))) return 'encrypted?';
  return 'plain';
}

async function readSqlite(abs, wantCols) {
  // wantCols(table, cols) -> array of column names to sample; returns null when node:sqlite is missing
  let DatabaseSync;
  const origEmit = process.emitWarning;
  try {
    process.emitWarning = () => {};
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch { return null; } finally { process.emitWarning = origEmit; }
  let db;
  try {
    process.emitWarning = () => {};
    db = new DatabaseSync(abs, { readOnly: true });
    const out = [];
    const tnames = db.prepare("SELECT name FROM sqlite_master WHERE type=\x27table\x27 AND name NOT LIKE \x27sqlite_%\x27").all().map((r) => r.name);
    for (const name of tnames) {
      const q = ('\x22' + (name.replace(/\x22/g, '\x22\x22')) + '\x22');
      const cols = db.prepare(('PRAGMA table_info(' + q + ')')).all().map((r) => ({ name: r.name, type: String(r.type || '').toUpperCase() }));
      let rows = 0;
      try { rows = Number(db.prepare(('SELECT COUNT(*) AS n FROM ' + q)).get().n); } catch { /* ignore */ }
      const stats = {};
      for (const c of wantCols(name, cols)) {
        const shapes = {};
        try {
          const cq = ('\x22' + (c.replace(/\x22/g, '\x22\x22')) + '\x22');
          for (const r of db.prepare(('SELECT ' + cq + ' AS v FROM ' + q + ' LIMIT 2000')).all()) {
            const s = valueShape(r.v);
            shapes[s] = (shapes[s] || 0) + 1;
          }
        } catch { /* ignore */ }
        stats[c] = shapes;
      }
      out.push({ name, cols, rows, stats });
    }
    return out;
  } catch (e) {
    return { error: e.message };
  } finally {
    try { db && db.close(); } catch { /* ignore */ }
    process.emitWarning = origEmit;
  }
}

// --- third parties seen in code
const PROVIDERS = [
  { id: 'openai', label: 'OpenAI', cat: 'ai', re: /\bopenai\b|api\.openai\.com/i, names: ['openai', 'chatgpt', 'gpt'] },
  { id: 'anthropic', label: 'Anthropic', cat: 'ai', re: /@anthropic-ai\/sdk|\bimport anthropic\b|from anthropic\b|api\.anthropic\.com/i, names: ['anthropic', 'claude'] },
  { id: 'gemini', label: 'Google Gemini', cat: 'ai', re: /@google\/generative-ai|@google\/genai|google\.generativeai|generativelanguage\.googleapis/i, names: ['gemini', 'google'] },
  { id: 'otherai', label: 'AI provider', cat: 'ai', re: /\b(groq|mistralai|cohere|replicate|huggingface|together\.ai|openrouter|ollama)\b/i, names: ['ai', 'artificial intelligence'] },
  { id: 'stripe', label: 'Stripe', cat: 'payment', re: /\bstripe\b/i, names: ['stripe'] },
  { id: 'midtrans', label: 'Midtrans', cat: 'payment', re: /midtrans/i, names: ['midtrans'] },
  { id: 'xendit', label: 'Xendit', cat: 'payment', re: /xendit/i, names: ['xendit'] },
  { id: 'paypal', label: 'PayPal', cat: 'payment', re: /\bpaypal\b/i, names: ['paypal'] },
  { id: 'twilio', label: 'Twilio', cat: 'sms', re: /\btwilio\b/i, names: ['twilio'] },
  { id: 'whatsapp', label: 'WhatsApp gateway', cat: 'sms', re: /whatsapp|fonnte|wablas|graph\.facebook\.com\/v[\d.]+\/\w+\/messages/i, names: ['whatsapp', 'fonnte', 'wablas'] },
  { id: 'sendgrid', label: 'SendGrid', cat: 'email', re: /sendgrid/i, names: ['sendgrid', 'twilio'] },
  { id: 'mailgun', label: 'Mailgun', cat: 'email', re: /mailgun/i, names: ['mailgun'] },
  { id: 'resend', label: 'Resend', cat: 'email', re: /from\s+[\x27\x22]resend[\x27\x22]|require\([\x27\x22]resend[\x27\x22]\)|\bimport resend\b/i, names: ['resend'] },
  { id: 'postmark', label: 'Postmark', cat: 'email', re: /postmark/i, names: ['postmark'] },
  { id: 'ses', label: 'Amazon SES', cat: 'email', re: /client-ses|SESClient|boto3\.client\(\s*[\x27\x22]ses[\x27\x22]/i, names: ['amazon', 'aws', 'ses'] },
  { id: 'smtp', label: 'Email (SMTP)', cat: 'email', re: /nodemailer|smtplib|send_mail\(|EmailMessage\(|EMAIL_HOST/i, names: [] },
  { id: 'gtag', label: 'Google Analytics', cat: 'analytics', re: /googletagmanager|google-analytics|gtag\(/i, names: ['google analytics', 'google'] },
  { id: 'mixpanel', label: 'Mixpanel', cat: 'analytics', re: /mixpanel/i, names: ['mixpanel'] },
  { id: 'posthog', label: 'PostHog', cat: 'analytics', re: /posthog/i, names: ['posthog'] },
  { id: 'segment', label: 'Segment', cat: 'analytics', re: /analytics\.segment|@segment\//i, names: ['segment'] },
  { id: 'amplitude', label: 'Amplitude', cat: 'analytics', re: /amplitude/i, names: ['amplitude'] },
  { id: 'hotjar', label: 'Hotjar', cat: 'analytics', re: /hotjar/i, names: ['hotjar'] },
  { id: 'sentry', label: 'Sentry', cat: 'errors', re: /@sentry\/|sentry_sdk|Sentry\.init/i, names: ['sentry'] },
  { id: 'cloudinary', label: 'Cloudinary', cat: 'storage', re: /cloudinary/i, names: ['cloudinary'] },
  { id: 's3', label: 'Amazon S3', cat: 'storage', re: /@aws-sdk\/client-s3|boto3\.client\(\s*[\x27\x22]s3[\x27\x22]|S3Client/i, names: ['amazon', 'aws', 's3'] },
  { id: 'firebase', label: 'Firebase', cat: 'storage', re: /firebase/i, names: ['firebase', 'google'] },
  { id: 'supabase', label: 'Supabase', cat: 'storage', re: /@supabase\/|supabase\.co/i, names: ['supabase'] },
];
const NEEDED_BY_CAT = { email: ['identity'], sms: ['identity'], payment: ['identity'], ai: [], analytics: [], errors: [], storage: ['identity', 'idphoto', 'freetext'], logs: [] };

// Personal field names in a piece of code (word match against known field names plus a generic classifier)
const GENERIC_NAMES = new Set(['name', 'address', 'city', 'photo', 'avatar', 'picture', 'bio', 'note', 'notes', 'text', 'body', 'content', 'message', 'title', 'code', 'token', 'key', 'description']);
function personalNamesIn(code, knownNames) {
  const found = new Map();
  const words = code.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
  for (const w of words) {
    if (found.has(w)) continue;
    const kind = (GENERIC_NAMES.has(w) ? null : knownNames.get(w)) || classifyField(w, '', { person: false, userLinked: false });
    if (kind && kind !== 'freetext') found.set(w, kind);
  }
  return found;
}

// Which code files use which provider; also local "mailer"-style wrapper modules.
function detectProviders(files) {
  const uses = []; // {prov, rel, line}
  for (const f of files) {
    if (!f.isCode || f.isTest || f.isMigration) continue;
    for (const p of PROVIDERS) {
      const m = p.re.exec(f.text);
      if (!m) continue;
      // require a real use: an import, an SDK call or an API host, not a word in a comment
      const lineText = f.lines[lineOf(f.text, m.index) - 1] || '';
      if (/^\s*(\/\/|#|\*)/.test(lineText) && !/(import|require)/.test(f.text.slice(0, 2000))) continue;
      uses.push({ prov: p, rel: f.rel, line: lineOf(f.text, m.index) });
    }
    // local mail wrapper: a file named mail*/email*/mailer* that defines a send function
    if (/(^|\/)(mail|mailer|email|emails|notify|notifications?)\.(js|mjs|cjs|ts|py)$/i.test(f.rel) && /(function|def|const)\s+send\w*/.test(f.text)
      && !uses.some((u) => u.rel === f.rel && u.prov.cat === 'email')) {
      uses.push({ prov: { id: 'mailer', label: ('Email (' + f.rel + ')'), cat: 'email', re: null, names: [] }, rel: f.rel, line: 1, local: true });
    }
  }
  return uses;
}

// Function names defined in a file (used to link callers to provider files)
function definedFunctions(text) {
  const out = new Set();
  const re = /(?:^|\n)\s*(?:export\s+)?(?:async\s+)?(?:function\s+(\w+)|def\s+(\w+)|const\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)/g;
  let m;
  while ((m = re.exec(text))) out.add(m[1] || m[2] || m[3]);
  return out;
}

// --- routes (Express-style and Django-style), with handler bodies and an auth guess
const AUTH_MW = /\b(auth|requireAuth|requireUser|requireLogin|isAuthenticated|ensureAuth\w*|ensureLoggedIn|authenticate\w*|verifyToken|verifyJWT|protect|loggedIn|requireSession|withAuth|jwtAuth|checkAuth|mustBeLoggedIn|requireStaff|requireAdmin|requireOwner|isAdmin|authorize)\b|passport\.authenticate/;
function extractRoutes(files) {
  const routes = [];
  for (const f of files) {
    if (!f.isCode || f.isTest || f.isMigration) continue;
    const { text, rel } = f;
    // Express / Koa / Hono style
    const re = /\b(app|router|api|server|r)\.(get|post|put|patch|delete|all)\(\s*([\x27\x22\x60])([^\x27\x22\x60]+)\3\s*,/g;
    let m;
    const marks = [];
    while ((m = re.exec(text))) marks.push({ method: m[2].toUpperCase(), path: m[4], idx: m.index, argStart: m.index + m[0].length });
    marks.forEach((r, i) => {
      const open = text.indexOf('(', r.idx);
      let close = matchClose(text, open);
      if (close < 0) close = i + 1 < marks.length ? marks[i + 1].idx : text.length;
      const call = text.slice(r.argStart, close);
      const fnStart = call.search(/(async\s*)?\(\s*req\b|(async\s*)?function\s*\(|(async\s*)?\(\s*\w+\s*,\s*\w+\s*\)\s*=>|(async\s*)?\(\s*\{/);
      const pre = fnStart >= 0 ? call.slice(0, fnStart) : call;
      routes.push({ method: r.method, path: r.path, file: rel, line: lineOf(text, r.idx), body: call, auth: AUTH_MW.test(pre), fw: 'express' });
    });
  }
  // Django: map url paths to view names, then find the view function body
  const urlMap = new Map(); // viewName -> path
  for (const f of files) {
    if (!/urls\.py$/.test(f.rel)) continue;
    const re = /(?:re_)?path\(\s*r?[\x27\x22]([^\x27\x22]*)[\x27\x22]\s*,\s*(?:[\w.]*\.)?(\w+)(?:\.as_view\(\))?/g;
    let m;
    while ((m = re.exec(f.text))) if (m[2] !== 'include') urlMap.set(m[2], m[1]);
  }
  for (const f of files) {
    if (!/\.py$/.test(f.rel) || f.isTest || f.isMigration || /urls\.py$|models\.py$|admin\.py$|settings/.test(f.rel)) continue;
    const re = /((?:^[ \t]*@[^\n]+\n)*)^([ \t]*)def\s+(\w+)\s*\(\s*(self\s*,\s*)?request\b[^)]*\)\s*:/gm;
    let m;
    while ((m = re.exec(f.text))) {
      const decos = m[1] || '';
      const indent = m[2];
      const start = m.index + m[0].length;
      const rest = f.text.slice(start);
      const endRe = new RegExp(('\\n' + indent + '(?=\\S)'));
      const em = endRe.exec(rest);
      const body = rest.slice(0, em ? em.index : rest.length);
      const name = m[3];
      const isMethod = !!m[4];
      let auth = /login_required|IsAuthenticated|permission_required|staff_member_required|_login_required|user_passes_test|LoginRequired|IsOwner|IsAdmin/.test(decos);
      if (isMethod) {
        // class-based view or viewset: look at the class header and its permission settings
        const before = f.text.slice(0, m.index);
        const ci = before.lastIndexOf('\nclass ');
        const cls = ci >= 0 ? f.text.slice(ci, m.index) : '';
        if (/LoginRequiredMixin|permission_classes\s*=\s*\[[^\]]*IsAuthenticated|OwnerScoped|Authenticated/.test(cls)) auth = true;
        if (/ViewSet|APIView|GenericAPIView/.test(cls) && !/permission_classes\s*=\s*\[\s*AllowAny/.test(cls)) auth = auth || 'default';
      }
      if (/request\.user\.is_authenticated|if not request\.user/.test(body)) auth = auth || 'inline';
      const p = urlMap.get(name);
      const apiList = /(?:api_view|methods\s*=)\s*\(?\s*\[([^\]]*)\]/i.exec(decos);
      const method = /require_POST/.test(decos) ? 'POST' : (apiList ? apiList[1].replace(/[\x27\x22\s]/g, '').toUpperCase().replace(/,/g, '/') : (/request\.method\s*==\s*[\x27\x22]POST/.test(body) ? 'GET/POST' : 'GET'));
      routes.push({ method, path: p != null ? ('/' + p) : ('' + name + '()'), view: name, file: f.rel, line: lineOf(f.text, m.index + (m[1] || '').length), body, auth: !!auth, authGuess: auth, fw: 'django' });
    }
  }
  return routes;
}

// request fields a handler reads
function requestFields(body) {
  const out = new Set();
  let m;
  const res = [
    /(?:req|request|ctx\.request)\.(?:body|query)\.(\w+)/g,
    /(?:request\.(?:POST|GET|data|FILES)|\bdata|\bbody|\bpayload|\bform)\.get\(\s*[\x27\x22](\w+)[\x27\x22]/g,
    /(?:request\.(?:POST|GET|data|FILES))\[\s*[\x27\x22](\w+)[\x27\x22]\s*\]/g,
  ];
  for (const re of res) while ((m = re.exec(body))) out.add(m[1]);
  const d = /(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:req|request|ctx\.request)\.(?:body|query)\b/g;
  while ((m = d.exec(body))) for (const k of m[1].split(',')) { const n = k.trim().split(/[:=\s]/)[0]; if (n && !n.startsWith('...')) out.add(n); }
  return out;
}

// Function bodies in a file: [{ name, line, body }]
function functionBodies(f) {
  const out = [];
  const { text } = f;
  if (/\.py$/.test(f.rel)) {
    const re = /^([ \t]*)(?:async\s+)?def\s+(\w+)\s*\([^)]*\)[^:]*:/gm;
    let m;
    while ((m = re.exec(text))) {
      const rest = text.slice(m.index + m[0].length);
      const em = new RegExp(('\\n' + (m[1]) + '(?=\\S)')).exec(rest);
      out.push({ name: m[2], line: lineOf(text, m.index), body: rest.slice(0, em ? em.index : rest.length) });
    }
    return out;
  }
  const re = /(?:async\s+)?function\s+(\w+)\s*\([^)]*\)\s*\{|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>\s*\{|^\s*(?:async\s+)?(\w+)\s*\([^)]*\)\s*\{/gm;
  let m;
  while ((m = re.exec(text))) {
    const name = m[1] || m[2] || m[3];
    if (['if', 'for', 'while', 'switch', 'catch', 'function', 'return'].includes(name)) continue;
    const open = m.index + m[0].length - 1;
    const close = matchClose(text, open);
    if (close < 0) continue;
    out.push({ name, line: lineOf(text, m.index), body: text.slice(open, close + 1) });
  }
  return out;
}

const SENDS_RE = /requests\.(?:post|put|get)\(|httpx\.|urllib\.request\.urlopen|\bfetch\(|axios|https?\.request\(|\.messages\.create|\.chat\.|completions\.create|generateContent|\bsend_mail\(|transporter\.sendMail|\.emails\.send|sgMail\.send|\.checkout\.sessions\.create|\.paymentIntents\.create|\.customers\.create|Snap\(|\.createTransaction|client\.messages|\.capture\(|\.track\(|\.identify\(|\.upload\(|putObject|PutObjectCommand/;

// What each provider-facing function sends: [{ prov, rel, fn, line, bodyNames, callers:[{ rel, line, argNames, argText }] }]
function importBinding(g, rel, fn) {
  // how file g reaches function fn of file rel: 'bare' (named import or same file), a namespace var, or null
  if (g.rel === rel) return { bare: true };
  const base = rel.replace(/\.(js|mjs|cjs|ts|py)$/, '');
  const mod = base.split('/').pop();
  const dotted = base.split('/').join('.');
  const t = g.text;
  let m;
  const ns = new RegExp(('(?:const|let|var)\\s+(\\w+)\\s*=\\s*require\\(\\s*[\x27\x22][^\x27\x22]*\\b' + mod + '(?:\\.\\w+)?[\x27\x22]\\s*\\)|import\\s+(?:\\*\\s+as\\s+)?(\\w+)\\s+from\\s+[\x27\x22][^\x27\x22]*\\b' + mod + '(?:\\.\\w+)?[\x27\x22]|^\\s*import\\s+[\\w.]*\\b' + mod + '\\s+as\\s+(\\w+)|^\\s*from\\s+[\\w.]+\\s+import\\s+[^\\n]*\\b(' + mod + ')\\b'), 'm');
  const named = new RegExp(('\\{[^}]*\\b' + fn + '\\b[^}]*\\}\\s*=\\s*require\\(\\s*[\x27\x22][^\x27\x22]*\\b' + mod + '|import\\s*\\{[^}]*\\b' + fn + '\\b[^}]*\\}\\s*from\\s*[\x27\x22][^\x27\x22]*\\b' + mod + '|from\\s+[.\\w]*\\b(?:' + mod + '|' + dotted + ')\\s+import\\s+[^\\n]*\\b' + fn + '\\b'));
  if (named.test(t)) return { bare: true };
  if ((m = ns.exec(t))) return { ns: m[1] || m[2] || m[3] || m[4] };
  return null;
}

function providerSends(files, uses, knownNames) {
  const out = [];
  const byRel = new Map();
  for (const u of uses) (byRel.get(u.rel) || byRel.set(u.rel, []).get(u.rel)).push(u.prov);
  for (const [rel, provs] of byRel) {
    const f = files.find((x) => x.rel === rel);
    if (!f) continue;
    const fbs = functionBodies(f);
    for (const prov of provs) {
      const sending = new Set(fbs.filter((fb) => SENDS_RE.test(fb.body) || (prov.id === 'mailer' && /console\.log|print\(|logger\./.test(fb.body))).map((fb) => fb.name));
      let grew = true;
      while (grew) {
        grew = false;
        for (const fb of fbs) if (!sending.has(fb.name) && [...sending].some((n) => new RegExp(('\\b' + n + '\\s*\\(')).test(fb.body))) { sending.add(fb.name); grew = true; }
      }
      for (const fb of fbs) {
        if (!sending.has(fb.name)) continue;
        const callers = [];
        for (const g of files) {
          if (!g.isCode || g.isTest || g.isMigration) continue;
          const b = importBinding(g, rel, fb.name);
          if (!b) continue;
          const cre = b.ns ? new RegExp(('\\b' + b.ns + '\\.' + fb.name + '\\s*\\('), 'g') : new RegExp(('(?<![.\\w])' + fb.name + '\\s*\\('), 'g');
          let m;
          while ((m = cre.exec(g.text))) {
            const before = g.text.slice(Math.max(0, m.index - 16), m.index);
            if (/(function|def|const|let|var)\s+$/.test(before)) continue;
            const open = m.index + m[0].length - 1;
            const close = matchClose(g.text, open);
            const argText = g.text.slice(open, close > 0 ? close + 1 : open + 200);
            callers.push({ rel: g.rel, line: lineOf(g.text, m.index), argText, argNames: personalNamesIn(argText, knownNames), callRe: cre.source });
          }
        }
        out.push({ prov, rel, fn: fb.name, line: fb.line, body: fb.body, bodyNames: personalNamesIn(fb.body, knownNames), callers });
      }
    }
  }
  return out;
}

function neededFor(cat, name) {
  const n = snake(name);
  if (cat === 'email') return /(e_?mail|name|^to$|recipient)/.test(n);
  if (cat === 'sms') return /(phone|mobile|msisdn|whatsapp|^wa|^to$|recipient|target)/.test(n);
  if (cat === 'payment') return /(e_?mail|name|phone|mobile)/.test(n);
  if (cat === 'storage') return true;
  return false;
}


const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const REQ_LINE = /\b(?:req|request|ctx\.request)\.(?:body|query|params|POST|GET|data|FILES)\b|=\s*(?:req|request)\.(?:body|query)\b|\bbody\(\s*request\s*\)/;
const RESP_LINE = /\bres\.(?:json|send|render)\(|\brender\(|\bResponse\(|JsonResponse\(|\breturn\s*\{|\bsend\w*\(|\bmail\w*\(|\btemplate/i;

// Classify one occurrence of field F on a line: 'write' | 'read' | 'admin' | null
function occurrence(line, F, file) {
  const f = esc(F);
  if (/(^|\/)admin\.py$/.test(file.rel)) return 'admin';
  if (new RegExp('\\bINSERT\\s+INTO\\b', 'i').test(line)) return 'write';
  if (new RegExp(('\\bUPDATE\\b[^\\n]*\\bSET\\b[^\\n]*\\b' + f + '\\s*='), 'i').test(line)) return 'write';
  if (new RegExp(('\\.' + f + '\\.(?:save|delete)\\(')).test(line)) return 'write';
  if (new RegExp(('[.\\]]' + f + '\\s*=(?!=)|\\[\\s*[\x27\x22]' + f + '[\x27\x22]\\s*\\]\\s*=(?!=)|setattr\\(')).test(line)) return 'write';
  if (new RegExp(('\\bname\\s*=\\s*[\x22\x27]' + f + '[\x22\x27]')).test(line) && file.isTpl) return 'write';
  if (REQ_LINE.test(line)) return 'write';
  if (new RegExp('\\b(?:create|update|update_or_create|get_or_create|insert\\w*|bulk_create|save)\\s*\\(').test(line) && new RegExp(('\\b' + f + '\\s*[=:]')).test(line)) return 'write';
  if (new RegExp(('[\x27\x22]' + f + '[\x27\x22]')).test(line) && /(editable|allowed|permitted|fillable|whitelist|update_fields|writable|for\s+\w+\s+in\s*\()/i.test(line)) return 'write';
  // reads
  if (new RegExp(('\\{\\{[^}]*\\b' + f + '\\b[^}]*\\}\\}|\\{%[^%]*\\b' + f + '\\b[^%]*%\\}|\\$\\{[^}]*\\b' + f + '\\b[^}]*\\}|<%[^%]*\\b' + f + '\\b[^%]*%>')).test(line)) return 'read';
  if (/\bSELECT\b/i.test(line) && new RegExp(('\\b' + f + '\\b')).test(line.replace(/SELECT\s+\*/i, ''))) return 'read';
  if (new RegExp(('\\b(?:WHERE|AND|OR|ORDER\\s+BY|GROUP\\s+BY)\\b[^\x27\x22\x60]*\\b' + f + '\\b'), 'i').test(line)) return 'read';
  if (new RegExp(('\\b(?:filter|exclude|get|get_object_or_404|order_by|values|values_list|only|annotate|aggregate|first|findOne|findMany|find|where)\\s*\\([^)]*(?:\\b' + f + '(?:__\\w+)?\\s*[=:]|[\x27\x22]-?' + f + '[\x27\x22])')).test(line)) return 'read';
  if (new RegExp(('source\\s*=\\s*[\x27\x22][\\w.]*\\b' + f + '[\x27\x22]|fields\\s*=\\s*[[(][^\\])]*[\x27\x22]' + f + '[\x27\x22]')).test(line)) return 'read';
  if (new RegExp(('\\.' + f + '\\b(?!\\s*=[^=])')).test(line) && !new RegExp(('(?:req|request)\\.(?:body|query|POST|data)\\.' + f + '\\b')).test(line)) return 'read';
  if (new RegExp(('\\[\\s*[\x27\x22]' + f + '[\x27\x22]\\s*\\]|\\.get\\(\\s*[\x27\x22]' + f + '[\x27\x22]')).test(line)) return 'read';
  if (new RegExp(('\\{[^}]*\\b' + f + '\\b[^}]*\\}\\s*=\\s*(?!req\\b|request\\b)[\\w.]+')).test(line)) return 'read';
  if (RESP_LINE.test(line) && new RegExp(('\\b' + f + '\\b')).test(line)) return 'read';
  return null;
}

export async function scan(root) {
  const findings = [];
  const notes = [];
  const files = loadFiles(root);
  const { tables, regions } = extractSchema(files);
  annotateTables(tables);

  // field universe: stored personal fields + personal request/form fields
  const fields = new Map(); // name -> { kind, tables:Set, def:{file,line} }
  const addField = (name, kind, table, file, line) => {
    if (!kind || ['password', 'secret', 'freetext'].includes(kind)) return;
    if (!fields.has(name)) fields.set(name, { kind, tables: new Set(), def: { file, line } });
    if (table) fields.get(name).tables.add(table);
  };
  for (const t of tables) for (const c of t.cols) if (!c.inherited) addField(c.name, c.kind, t.name, c.file, c.line);
  for (const f of files) {
    if (f.isTest || f.isMigration) continue;
    if (f.isTpl) {
      const re = /<(?:input|select|textarea)\b[^>]*\bname\s*=\s*[\x22\x27]([\w-]+)[\x22\x27]/gi;
      let m;
      while ((m = re.exec(f.text))) addField(m[1], classifyField(m[1], '', { person: false, file: /type\s*=\s*[\x22\x27]file/i.test(m[0]) }), null, f.rel, lineOf(f.text, m.index));
    }
  }

  // echo: whole rows returned without naming fields (SELECT * / serializer exclude or __all__)
  const echoTables = new Set();
  for (const f of files) {
    if (!f.isCode || f.isTest) continue;
    let m;
    const re = /SELECT\s+(?:\w+\.)?\*\s+FROM\s+[\x60\x22]?(\w+)/gi;
    while ((m = re.exec(f.text))) echoTables.add(m[1].toLowerCase());
    const sre = /model\s*=\s*(\w+)[\s\S]{0,200}?(?:exclude\s*=|fields\s*=\s*[\x27\x22]__all__[\x27\x22])/g;
    while ((m = sre.exec(f.text))) for (const t of tables) if (t.model === m[1]) echoTables.add(t.name.toLowerCase());
  }

  const scanFiles = files.filter((f) => !f.isTest && !f.isMigration);
  for (const [name, info] of fields) {
    const re = new RegExp(('\\b' + (esc(name)) + '\\b'));
    const reads = []; const writes = []; const admin = [];
    for (const f of scanFiles) {
      f.lines.forEach((ln, i) => {
        if (!re.test(ln)) return;
        if (inRegion(regions, f.rel, i + 1)) return;
        if (/^\s*(\/\/|#|\*|<!--)/.test(ln)) return;
        const o = occurrence(ln, name, f);
        const at = { file: f.rel, line: i + 1 };
        if (o === 'read') reads.push(at); else if (o === 'write') writes.push(at); else if (o === 'admin') admin.push(at);
      });
    }
    info.reads = reads; info.writes = writes; info.admin = admin;
    if (reads.length || !writes.length) continue;
    if (!info.tables.size && tables.length) continue; // form-only name: its value may be stored under another column
    const sensitive = SENSITIVE_KINDS.has(info.kind);
    const tlist = [...info.tables];
    const echoed = tlist.some((t) => echoTables.has(t.toLowerCase()));
    const where = tlist.length ? (' (stored in ' + (tlist.join(', ')) + ')') : ' (form/request field)';
    const extra = [];
    if (echoed) extra.push('the whole row is returned by a SELECT * or a catch-all serializer, but no page or logic uses this field by name');
    if (admin.length) extra.push('it only shows up in the admin panel');
    const w = writes[0];
    findings.push({
      sev: sensitive ? 'MEDIUM' : 'LOW', file: w.file, line: w.line,
      what: ('Collected but unused: ' + name + ' [' + (KIND_LABEL[info.kind]) + ']' + where + ' is written ' + writes.length + ' time(s) and never read for any purpose' + (extra.length ? ('; ' + (extra.join('; '))) : '') + '.'),
      fix: 'Ask the owner whether the product needs it. If not, stop collecting it, drop the column and delete stored values; if yes, write down the purpose in the data map and privacy policy.',
      field: name, kind: info.kind, writes: writes.length, reads: 0,
    });
  }

  // third parties: personal fields sent that the feature does not seem to need
  const known = new Map([...fields].map(([n, v]) => [n, v.kind]));
  const uses = detectProviders(files);
  const sends = providerSends(files, uses, known);
  const seen = new Set();
  for (const s of sends) {
    if (['logs', 'errors'].includes(s.prov.cat)) continue;
    const names = new Map(s.bodyNames);
    for (const c of s.callers) for (const [k, v] of c.argNames) names.set(k, v);
    const extra = [...names].filter(([n, k]) => !['password', 'secret'].includes(k) && !neededFor(s.prov.cat, n));
    if (!extra.length) continue;
    const key = ('' + s.prov.id + ':' + s.rel + ':' + s.fn);
    if (seen.has(key)) continue;
    seen.add(key);
    const sens = extra.some(([, k]) => SENSITIVE_KINDS.has(k));
    findings.push({
      sev: sens ? 'MEDIUM' : 'LOW', file: s.rel, line: s.line,
      what: ('Lead: ' + s.fn + '() sends ' + (extra.map(([n, k]) => ('' + n + ' [' + (KIND_LABEL[k]) + ']')).join(', ')) + ' to ' + s.prov.label + ' (' + s.prov.cat + '); this kind of service does not usually need ' + (extra.length > 1 ? 'them' : 'it') + '.'),
      fix: 'Check what the feature really needs and send only that; name the service and the fields in the privacy policy.',
      field: extra.map(([n]) => n).join(','),
    });
  }
  const used = [...fields.values()].filter((v) => v.reads && v.reads.length).length;
  notes.push(('' + fields.size + ' personal field(s) found: ' + used + ' read somewhere, ' + (findings.filter((f) => /^Collected/.test(f.what)).length) + ' collected but unused. Reads are matched by field name, so a common name (name, email) used elsewhere counts as a read: unused fields are under-reported, not over-reported.'));
  notes.push('Removing a field is a product decision: ask the owner, and record the risk if they keep it.');
  return { title: 'Data diet', findings, notes, fields: [...fields].map(([n, v]) => ({ name: n, kind: v.kind, tables: [...v.tables], reads: v.reads.length, writes: v.writes.length, admin: v.admin.length })) };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.usage + '\n' + meta.summary + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
