// t-minus extra check: history-scan (idea #201, "open-source release check").
// Reads the FULL git history of a repository (git log -p --all, read-only git
// commands only, output capped) and lists what would become public if the repo
// were published: secrets (known key formats and high-entropy values assigned
// to *_KEY / *_SECRET / *_TOKEN / password), .env, database, key and dump files
// that were ever committed, personal data in added lines (emails, phone numbers,
// ID-number-like strings) and author/committer emails that are not noreply.
// Each hit says the commit, the file, the kind and whether it is still at HEAD.
// Secret values are never printed: only the first 4 characters and the length.
// Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { args, render } from './_lib.mjs';

export const meta = {
  name: 'history-scan',
  idea: '#201',
  kind: 'static',
  summary: 'Before making a repo public: secrets, .env/db files, personal data and author emails anywhere in git history (masked)',
  usage: 'node tminus.mjs history-scan <repo-dir> [--max-mb 64] [--json]',
};

// Safe git: no pager, no external diff or textconv drivers, no fsmonitor hook.
const GIT_BASE = ['-c', 'core.fsmonitor=false', '-c', 'core.pager=cat', '-c', 'diff.external=', '-c', 'core.quotepath=off'];

function git(root, argv, maxBuffer = 16 * 1024 * 1024) {
  return new Promise((resolve) => {
    execFile('git', [...GIT_BASE, '-C', root, ...argv], { maxBuffer, encoding: 'utf8', env: { ...process.env, GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0' } },
      (err, stdout) => resolve(err ? null : stdout));
  });
}

function gitStream(root, argv, cap, onLine) {
  return new Promise((resolve) => {
    const p = spawn('git', [...GIT_BASE, '-C', root, ...argv], { env: { ...process.env, GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0' } });
    let bytes = 0; let rest = ''; let truncated = false;
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (chunk) => {
      if (truncated) return;
      bytes += Buffer.byteLength(chunk);
      const parts = (rest + chunk).split('\n');
      rest = parts.pop();
      for (const l of parts) onLine(l);
      if (bytes > cap) { truncated = true; p.kill(); }
    });
    p.on('close', (code) => { if (!truncated && rest) onLine(rest); resolve({ truncated, code }); });
    p.on('error', () => resolve({ truncated, code: -1 }));
  });
}

const SECRET_RULES = [
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Stripe secret/restricted key', /\b[sr]k_(?:live|test)_[0-9A-Za-z]{16,}/],
  ['Stripe webhook secret', /\bwhsec_[0-9A-Za-z]{20,}/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Private key block', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenAI API key', /\bsk-(?:proj-|svcacct-|admin-)?(?!ant-)[A-Za-z0-9_-]{20,}/],
  ['SendGrid API key', /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{20,}/],
  ['Payment gateway server key', /\b(?:SB-)?Mid-server-[A-Za-z0-9_-]{10,}/],
  ['JSON Web Token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['Database URL with password', /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp):\/\/[^:\s/\x27\x22@]+:([^@\s\x27\x22]{3,})@/],
];
const GENERIC = /\b([A-Za-z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PWD|API_?KEY|PRIVATE)[A-Za-z0-9_]*)[\x22\x27]?\s*[:=]\s*([\x22\x27\x60]?)([^\s\x22\x27\x60#,;)]{8,})\2/i;
const CONFIG_FILE = /(^|\/)(\.env[\w.-]*|[\w.-]+\.(ini|cfg|conf|properties|toml|ya?ml)|Dockerfile|docker-compose[\w.-]*)$/i;
const PLACEHOLDER = /(x{3,}|\*{3,}|\.{3}|<[^>]*>|\$\{|\{\{|your[_-]?|example|changeme|change[_-]?me|placeholder|dummy|sample|redacted|replace|todo|fixme|insert|^test$|^none$|^null$|^true$|^false$|1234567|abcdef|process\.env|os\.environ|getenv|env\(|config\[|settings\.|\(|^\w+\.\w+)/i;
// Package-manager and web-server login files (a dot, then one of these names).
const TOOL_LOGIN_FILES = ['npmrc', 'pypirc', 'netrc', 'htpasswd'].map((n) => ('\\.' + n)).join('|');

const SENSITIVE_FILE = [
  ['env file', /(^|\/)\.env(\.[\w-]+)?$/i, (p) => !/\.(example|sample|template|dist|defaults?)$/i.test(p)],
  ['database file', /\.(sqlite3?|db|mdb|accdb|realm)$/i],
  ['database dump', /(^|\/)[\w.-]*(dump|backup|bak)[\w.-]*\.(sql|gz|zip|tar|bson|archive)$|\.(bak|dump)$/i],
  ['private key / certificate', /(^|\/)(id_rsa|id_dsa|id_ecdsa|id_ed25519)$|\.(pem|key|p12|pfx|jks|keystore|ppk)$/i],
  ['identity document image', /(^|\/)[^/]*(ktp|passport|paspor|id[-_]?card|national[-_]?id|drivers?[-_]?licen[cs]e|selfie|kyc)[^/]*\.(jpe?g|png|pdf|heic|webp)$/i],
  ['cloud credentials file', new RegExp(('(^|/)(credentials(\\.json)?|service[-_]?account[\\w.-]*\\.json|gcloud[\\w.-]*\\.json|firebase[-_]adminsdk[\\w.-]*\\.json|' + TOOL_LOGIN_FILES + ')$'), 'i')],
];
const SKIP_CONTENT = /\.(pdf|png|jpe?g|gif|webp|ico|woff2?|ttf|otf|eot|zip|gz|tar|mp[34]|mov|wasm|sqlite3?|db)$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Pipfile\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|go\.sum)$|\.min\.(js|css)$|\.(map|svg)$/i;
const EMAIL = /(?<![\w.%+:/-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const SAFE_EMAIL = /(noreply|no-reply|donotreply|do-not-reply|@example\.(com|org|net)|@[\w.-]*\.example\b|@test\b|@test\.|@localhost|@[\w.-]*\.(test|invalid|local|localhost|internal|lan|corp|home|svc)\b|users\.noreply\.github\.com|@sentry\.io|@[\w.-]*\.(png|jpe?g|gif|svg|webp)$|^git@|@types\/|@\d+x\b|@2x|@3x|^user@|^name@|^email@|^you@|^your|^someone@|^foo@|^bar@|^admin@domain|@domain\.com|@email\.com|@company\.com|@yourdomain|@acme\.)/i;
const PHONE = /(?<![\w.:/-])(?:\+62[\s.-]?8\d{1,2}|\b08\d{2})[\s.-]?\d{3,4}[\s.-]?\d{3,5}\b|(?<![\w.])\+(?:[1-9]\d{0,2})[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b|\(\d{3}\)\s?\d{3}-\d{4}\b/g;
const ID_LIKE = [
  ['16-digit national ID-like number', /(?<![\w.-])\d{16}(?![\w.-])/g],
  ['SSN-like number', /(?<![\w.-])\d{3}-\d{2}-\d{4}(?![\w.-])/g],
];
const CARD = /(?<![\w.+-])[2-6](?:[ -]?\d){12,18}(?![\w.-])/g;
// Fallback values in code: os.getenv('X_KEY', 'value'), process.env.X_SECRET || 'value'.
const FALLBACK = [
  /(?:getenv|environ\.get|env\.get|env|config)\(\s*[\x27\x22]([A-Za-z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PWD)[A-Za-z0-9_]*)[\x27\x22]\s*,\s*(?:default\s*=\s*)?[\x27\x22]([^\x27\x22]{8,})[\x27\x22]/i,
  /process\.env\.([A-Za-z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PWD)[A-Za-z0-9_]*)\s*(?:\|\||\?\?)\s*[\x27\x22\x60]([^\x27\x22\x60]{8,})[\x27\x22\x60]/i,
];
const PUBLIC_NAME = /PUBLISHABLE|PUBLIC|ANON|CLIENT_ID|CLIENT_KEY|SITE_KEY|_NAME$|_ID$|_LENGTH$|_SIZE$|_TTL$|_EXPIRY$|_PATH$|_URL$|_HEADER$|_FIELD$|_COUNT$/i;
const CAMEL_PUBLIC = /(Header|Name|Id|Path|Url|Field|Prefix|Type|Length|Label|Key[sS]?Path)$/;
const DUMMY_DIGITS = /123456|234567|345678|456789|987654|876543|^(4242424242424242|4000000000000002|5555555555554444|4111111111111111|378282246310005)$/;

function mask(v) { return ('' + (String(v).slice(0, 4)) + '... (' + (String(v).length) + ' chars)'); }
function maskEmail(e) { const [u, d] = e.split('@'); return ('' + (u.slice(0, 2)) + '***@' + d); }
function entropy(s) {
  const f = {}; for (const c of s) f[c] = (f[c] || 0) + 1;
  let h = 0; for (const k in f) { const p = f[k] / s.length; h -= p * Math.log2(p); } return h;
}
function luhn(d) { let s = 0; let alt = false; for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; }
const PLACEHOLDER_WORDS = /(x{3,}|\*{3,}|\.{3}|<[^>]*>|\$\{|\{\{|your[_-]?|example|changeme|change[_-]?me|placeholder|dummy|sample|redacted|replace[_-]?me|todo|fixme|^test$|1234567|abcdef)/i;
function looksLikePlaceholder(v, quoted = false) { return (quoted ? PLACEHOLDER_WORDS : PLACEHOLDER).test(v) || /^(.)\1+$/.test(v) || /^[a-z]+$/i.test(v) && v.length < 12; }

export async function scan(root, opt = {}) {
  const notes = [];
  const out = [];
  const top = (await git(root, ['rev-parse', '--show-toplevel']) || '').trim();
  if (!top) return { title: 'history-scan', findings: [], notes: ['Not a git repository (or git is not installed): nothing to scan. Run this on the repo you plan to publish.'] };
  if (path.resolve(top) !== path.resolve(root)) notes.push(('Scanning the whole repository at ' + top + ' (the folder given is inside it).'));
  const capMb = Number(opt['max-mb']) > 0 ? Number(opt['max-mb']) : 64;

  const headFiles = new Set(((await git(top, ['ls-tree', '-r', '--name-only', 'HEAD'])) || '').split('\n').filter(Boolean));
  const headCache = new Map();
  async function headHas(file, value) {
    if (!headFiles.has(file)) return false;
    if (!headCache.has(file)) headCache.set(file, (await git(top, ['show', ('HEAD:' + file)], 8 * 1024 * 1024)) || '');
    return value == null ? true : headCache.get(file).includes(value);
  }

  // ---- one pass over the full patch history
  const secrets = new Map(); // value -> { kind, commit, file, count }
  const files = new Map(); // path -> { kind, commit, keys }
  const personal = new Map(); // '${kind}|${file}|${sample}' -> { kind, commit, file, count, sample }
  const uploads = new Map();
  let commit = ''; let file = ''; let commits = 0; let added = 0;
  const addPersonal = (kind, sample, display) => {
    const k = ('' + kind + '|' + file + '|' + sample);
    const cur = personal.get(k);
    if (cur) cur.count++; else personal.set(k, { kind, commit, file, count: 1, display });
  };
  const res = await gitStream(top, ['log', '--reverse', '-p', '--all', '--no-color', '--no-ext-diff', '--no-textconv', '--unified=0', '--format=@@COMMIT %h'], capMb * 1024 * 1024, (line) => {
    if (line.startsWith('@@COMMIT ')) { commit = line.slice(9).trim(); commits++; file = ''; return; }
    if (line.startsWith('diff --git ')) { const m = line.match(/ b\/(.+)$/); file = m ? m[1] : ''; registerFile(); return; }
    if (line.startsWith('+++ ')) { const p = line.slice(4).replace(/^b\//, ''); if (p !== '/dev/null') { file = p; registerFile(); } return; }
    if (!line.startsWith('+') || !file || SKIP_CONTENT.test(file) || /(^|\/)(\.t-minus|skills\/t-minus)\//.test(file)) return;
    const t = line.slice(1);
    if (t.length > 600) return;
    added++;
    const fileEntry = files.get(file);
    if (fileEntry && fileEntry.kind === 'env file' && /^\s*(export\s+)?[A-Z0-9_]+\s*=\s*\S/.test(t)) fileEntry.keys++;
    let matched = false;
    for (const [kind, re] of SECRET_RULES) {
      const m = t.match(re);
      if (!m) continue;
      const v = kind === 'Database URL with password' ? m[1] : m[0];
      if (looksLikePlaceholder(v) && kind !== 'Private key block') continue;
      if (kind === 'Database URL with password' && /^(password|pass|pwd|secret|postgres|root|user)$/i.test(v)) continue;
      matched = true;
      const cur = secrets.get(v);
      if (cur) cur.count++; else secrets.set(v, { kind, commit, file, count: 1, value: v });
      break;
    }
    if (!matched) {
      for (const re of FALLBACK) {
        const m = t.match(re);
        if (m && !PUBLIC_NAME.test(m[1]) && !looksLikePlaceholder(m[2], true) && entropy(m[2]) >= 3) {
          matched = true;
          const cur = secrets.get(m[2]);
          if (cur) cur.count++; else secrets.set(m[2], { kind: ('fallback value for ' + (m[1]) + ' in code'), commit, file, count: 1, value: m[2] });
          break;
        }
      }
    }
    if (!matched) {
      const g = t.match(GENERIC);
      if (g) {
        const [, name, quote, v] = g;
        const configy = CONFIG_FILE.test(file);
        const ok = (quote || configy) && !looksLikePlaceholder(v, !!quote) && (configy ? v.length >= 8 : entropy(v) >= 3.2 && v.length >= 12) && !/^(https?:|\/|\.\/)/.test(v) && !PUBLIC_NAME.test(name) && !CAMEL_PUBLIC.test(name) && (configy || (/\d/.test(v) && /[A-Za-z]/.test(v)));
        if (ok) {
          const cur = secrets.get(v);
          if (cur) cur.count++; else secrets.set(v, { kind: ('value assigned to ' + name), commit, file, count: 1, value: v });
        }
      }
    }
    if (/\.(md|mdx|txt)$/i.test(file) && /(^|\/)(CHANGELOG|AUTHORS|CONTRIBUTORS|LICENSE)/i.test(file)) return;
    for (const m of t.matchAll(EMAIL)) {
      const e = m[0];
      if (SAFE_EMAIL.test(e) || /\.(js|ts|css|png|svg|json|py|html|md)$/i.test(e)) continue;
      addPersonal('email address', e.toLowerCase(), maskEmail(e));
    }
    for (const m of t.matchAll(PHONE)) {
      const digits = m[0].replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 15 || /^(\d)\1+$/.test(digits) || /0{6,}$|(\d)\1{6,}/.test(digits) || DUMMY_DIGITS.test(digits)) continue;
      addPersonal('phone number', digits, mask(m[0].trim()));
    }
    for (const [kind, re] of ID_LIKE) for (const m of t.matchAll(re)) {
      if (/^(\d)\1+$/.test(m[0]) || /^1[5-9]\d{11}/.test(m[0]) || DUMMY_DIGITS.test(m[0].replace(/\D/g, ''))) continue; // repeated digits, ms timestamps
      addPersonal(kind, m[0], mask(m[0]));
    }
    for (const m of t.matchAll(CARD)) {
      const d = m[0].replace(/\D/g, '');
      if (d.length < 13 || d.length > 19 || !luhn(d) || /^(\d)\1+$/.test(d) || /^(4242424242424242|4000000000000002|5555555555554444|4111111111111111|378282246310005)$/.test(d)) continue;
      if (/^\d{16}$/.test(m[0])) continue; // already counted as ID-like
      addPersonal('payment-card-like number (passes Luhn)', d, mask(d));
    }
  });
  function registerFile() {
    if (!file || files.has(file)) return;
    if (/(^|\/)(media|uploads?|user[-_]?files)\/.+\.(jpe?g|png|gif|webp|heic|pdf|docx?|xlsx?|csv|mp4|mov)$/i.test(file) && !uploads.has(file)) uploads.set(file, commit);
    for (const [kind, re, extra] of SENSITIVE_FILE) {
      if (re.test(file) && (!extra || extra(file))) { files.set(file, { kind, commit, keys: 0 }); return; }
    }
  }
  if (res.truncated) notes.push(('History output passed ' + capMb + ' MB and was cut: the newest commits were not scanned (oldest first). Re-run with --max-mb <bigger> or use gitleaks/trufflehog for very large repos.'));

  // ---- secrets
  for (const s of secrets.values()) {
    const still = await headHas(s.file, s.value);
    out.push({ sev: still ? 'CRITICAL' : 'HIGH', file: s.file, what: ('commit ' + s.commit + ': ' + s.kind + ' ' + (mask(s.value)) + (s.count > 1 ? (', seen in ' + s.count + ' added lines') : '') + '. Still at HEAD: ' + (still ? 'yes' : 'no (history only)') + '.'),
      fix: 'Rotate it at the provider first (anyone who cloned the repo has it), then remove it from HEAD and from history before publishing.' });
  }
  // ---- sensitive files ever committed
  for (const [p, f] of files) {
    const still = headFiles.has(p);
    const extra = f.kind === 'env file' ? (' with ' + f.keys + ' variable line(s) added over time') : '';
    out.push({ sev: f.kind === 'database file' || f.kind === 'env file' || f.kind.startsWith('private key') || f.kind.startsWith('cloud') || f.kind.startsWith('identity') ? (still ? 'CRITICAL' : 'HIGH') : 'MEDIUM', file: p,
      what: ('commit ' + f.commit + ': ' + f.kind + ' was committed' + extra + '. Still at HEAD: ' + (still ? 'yes' : 'no (history only, but anyone can check out that commit)') + '.'),
      fix: f.kind === 'database file' || f.kind === 'database dump' ? 'Treat every record in it as public once the repo is: remove it from history and tell affected users if real data was in it.' : 'Rotate every value it held, add the pattern to .gitignore, then remove it from history.' });
  }
  if (uploads.size) {
    const still = [...uploads.keys()].filter((p) => headFiles.has(p)).length;
    out.push({ sev: 'HIGH', file: [...new Set([...uploads.keys()].map((p) => p.split('/').slice(0, 2).join('/')))].slice(0, 4).join(', '), what: ('commit ' + ([...uploads.values()][0]) + ': ' + uploads.size + ' file(s) in an upload folder were committed (user-uploaded media is user data). Still at HEAD: ' + still + ' of ' + uploads.size + '.'),
      fix: 'Keep uploads out of git (.gitignore the folder, store them in object storage); remove them from history before publishing.' });
  }
  // ---- personal data
  const byKind = {};
  for (const p of personal.values()) (byKind[('' + p.kind + '|' + p.file)] ||= []).push(p);
  for (const [k, list] of Object.entries(byKind)) {
    const [kind, f] = k.split('|');
    const still = await headHas(f, null);
    const first = list.sort((a, b) => a.commit.localeCompare(b.commit))[0];
    out.push({ sev: kind.startsWith('payment') || kind.includes('ID') || kind.startsWith('SSN') ? 'HIGH' : 'MEDIUM', file: f,
      what: ('commit ' + first.commit + ': ' + list.length + ' distinct ' + kind + (list.length === 1 ? '' : 's') + ' (e.g. ' + first.display + '). File still at HEAD: ' + (still ? 'yes' : 'no') + '.'),
      fix: 'Check whether these belong to real people. Seed and test data should use example.com addresses and fake numbers; real data has to leave the history before publishing.' });
  }
  // ---- author and committer emails
  const people = ((await git(top, ['log', '--all', '--format=%ae%n%ce'])) || '').split('\n').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const uniq = [...new Set(people)];
  const exposed = uniq.filter((e) => !/noreply|no-reply/.test(e));
  if (exposed.length) {
    out.push({ sev: 'LOW', file: '(git log)', what: ('' + exposed.length + ' author/committer email(s) are not noreply addresses and become public with the history: ' + (exposed.map(maskEmail).join(', ')) + '.'),
      fix: 'Use the git host\x27s noreply address for future commits (git config user.email). Rewriting old authors needs a history rewrite (git filter-repo --mailmap); ask the user whether it is worth it.' });
  }
  notes.unshift(('Scanned ' + commits + ' commit(s) on all branches, ' + added + ' added line(s); ' + headFiles.size + ' file(s) at HEAD. Author/committer emails: ' + uniq.length + ' (' + (uniq.length - exposed.length) + ' noreply).'));
  notes.push('Values are masked (first 4 characters and length). Only added lines are read, so each secret is reported at the commit that introduced it.');
  notes.push('Regex rules miss unusual formats: for a public release also run gitleaks or trufflehog on the full history.');
  return { title: 'history-scan', findings: out, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n  --max-mb N  stop reading history after N MB of patch output (default 64)\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
