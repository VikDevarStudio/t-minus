// key-scope: smallest keys. Lists each secret or API key name found in env files, config
// and code, finds the calls the app makes with it, and says what the key is used for, what
// that key type could also do, and the narrower key to use instead. Values are read only to
// tell the key type apart (live/test, project key, service role) and are never printed
// beyond their first 4 characters. Static and read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, walk, textFiles, lineOf, excerpt, lf } from './_lib.mjs';

export const meta = {
  name: 'key-scope',
  idea: '#252',
  kind: 'static',
  summary: 'Each secret/key: what the code uses it for, what the key type can also do, and the narrower key to use (Stripe restricted, non-admin DB user, project AI key)',
  usage: 'node tminus.mjs key-scope <project-dir> [--json]',
};

const CODE = /\.(m?js|cjs|jsx|tsx?|py|rb|php|go|vue|svelte|html?|ya?ml)$/i;
const SKIP = /(^|\/)(tests?|__tests__|spec|e2e|fixtures?|scripts\/extras|docs?)\//i;
const ENV_NAME = /^\.env(\.[\w.-]+)?$/;
const SECRETISH = /KEY|SECRET|TOKEN|PASSWORD|PASSWD|DSN|DATABASE_URL|_DB_URL|MONGO\w*_URI|REDIS_URL|CREDENTIAL|AUTH_TOKEN|PRIVATE/i;
const SIGNING = /^(DJANGO_)?SECRET_KEY$|JWT_SECRET|SESSION_SECRET|COOKIE_SECRET|NEXTAUTH_SECRET|AUTH_SECRET|WEBHOOK_SECRET|SIGNING|HMAC|ENCRYPTION_KEY|PASSWORD_PEPPER|_SALT$/i;
const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|REACT_APP_|EXPO_PUBLIC_|NUXT_PUBLIC_|PUBLIC_|GATSBY_)/;
const PLACEHOLDER = /^$|x{4,}|\*{3,}|<[^>]*>|your[_-]?|example|changeme|change[_-]?me|placeholder|dummy|sample|replace|todo|^none$|^null$/i;
const ADMIN_DB_USERS = /^(postgres(\.\w+)?|root|admin|sa|doadmin|avnadmin|master|superuser|neondb_owner|rdsadmin|mysql)$/i;

const m4 = (v) => (v ? v.slice(0, 4) + '****' : '');
function jwtRole(v) {
  const p = String(v || '').split('.');
  if (p.length !== 3 || !/^eyJ/.test(p[0])) return '';
  try { return JSON.parse(Buffer.from(p[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')).role || ''; } catch { return ''; }
}

function classify(name, value) {
  const v = value || '';
  if (/^pk_(live|test)_/.test(v) || /PUBLISHABLE|ANON_KEY|CLIENT_KEY$/i.test(name) && !/SERVICE|SECRET/i.test(name)) return null; // public by design
  if (/^whsec_/.test(v) || SIGNING.test(name)) return null;
  if (/^rk_(live|test)_/.test(v)) return { kind: 'stripe', type: 'Stripe restricted key', narrow: true };
  if (/^sk_(live|test)_/.test(v) || /STRIPE/i.test(name)) return { kind: 'stripe', type: 'Stripe secret key' + (/^sk_live_/.test(v) ? ' (live)' : /^sk_test_/.test(v) ? ' (test)' : ''), can: 'every Stripe API: charges, refunds, payouts, customer and card details, account settings' };
  if (/^sk-ant-/.test(v) || /ANTHROPIC/i.test(name)) return { kind: 'anthropic', type: 'Anthropic API key', can: 'every model, up to the organization spend limit', suggest: 'a key in a separate workspace for this app, with its own monthly spend limit' };
  if (/^sk-proj-/.test(v)) return { kind: 'openai', type: 'OpenAI project key', narrow: true };
  if (/^sk-/.test(v) || /OPENAI/i.test(name)) return { kind: 'openai', type: 'OpenAI key (not a project key)', can: 'every model and endpoint (files, fine-tuning, batches, assistants) in the organization, up to its spend limit' };
  if (/SERVICE_ROLE|SERVICE_KEY/i.test(name) || jwtRole(v) === 'service_role') return { kind: 'supabase', type: 'Supabase service_role key', can: 'skip every row level security policy: read and write every table, manage auth users and storage' };
  if (/^AKIA|^ASIA/.test(v) || /^AWS_(ACCESS_KEY_ID|SECRET_ACCESS_KEY)$/i.test(name)) return { kind: 'aws', type: 'AWS access key', can: 'whatever the IAM user\x27s policies allow (on hobby accounts often AdministratorAccess)' };
  if (/^(postgres(ql)?|mysql|mariadb|mongodb(\+srv)?|redis|rediss):\/\//i.test(v) || /DATABASE_URL|_DB_URL|MONGO\w*_URI|REDIS_URL/i.test(name)) {
    const user = decodeURIComponent((/^\w[\w+]*:\/\/([^:@/]+)(?::[^@]*)?@/.exec(v) || [])[1] || '');
    return { kind: 'db', type: 'database URL' + (user ? ' (user ' + user + ')' : ''), user, can: ADMIN_DB_USERS.test(user) ? 'create, change and drop tables and roles and read every schema (this is an admin user)' : 'whatever the database grants this user' };
  }
  if (/^gh[pousr]_/.test(v) || /^(GITHUB|GH)_(TOKEN|PAT)$/i.test(name)) return /^github_pat_/.test(v) ? { kind: 'github', type: 'GitHub fine-grained token', narrow: true } : { kind: 'github', type: 'GitHub token (classic)', can: 'every repository the account can reach, with all the scopes picked when it was made (often repo and workflow)' };
  if (/^github_pat_/.test(v)) return { kind: 'github', type: 'GitHub fine-grained token', narrow: true };
  if (/TWILIO_AUTH_TOKEN/i.test(name)) return { kind: 'twilio', type: 'Twilio account auth token', can: 'the whole Twilio account, including buying numbers and managing subaccounts', suggest: 'an API key (SK...) and secret made for this app' };
  if (/^SG\./.test(v) || /SENDGRID/i.test(name)) return { kind: 'mail', type: 'SendGrid API key', can: 'whatever scopes it was made with (full access keys can change settings and read contacts)', suggest: 'a restricted API key with only Mail Send' };
  if (/^AIza/.test(v) || /GOOGLE_(MAPS_)?API_KEY|GEMINI/i.test(name)) return { kind: 'google', type: 'Google API key', can: 'every Google API enabled on the project, from any site or app', suggest: 'the same key restricted to the APIs used and to your site referrers or app id' };
  return { kind: 'other', type: 'key or secret', can: 'everything this provider account allows (check the provider dashboard)', suggest: 'a key limited to this app (per project or restricted scope if the provider offers one), separate keys for development and production, and a spend or rate limit' };
}

function usage(kind, files) {
  const used = new Map(); // label -> first location
  const note = (label, f, idx) => { if (!used.has(label)) used.set(label, f.rel + ':' + lineOf(f.text, idx)); };
  for (const f of files) {
    const t = f.text;
    if (kind === 'stripe') for (const m of t.matchAll(/\bstripe\.((?:[a-zA-Z]\w*\.){0,2}[a-zA-Z]\w*)\.(create|retrieve|update|list|del|delete|cancel|confirm|capture|search|modify|expire|finalize\w*|pay|void\w*)\s*\(/g)) {
      const res = m[1].split('.').map((s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')).join(' ').replace(/\b\w/g, (c) => c.toUpperCase());
      note(res + ': ' + (/^(retrieve|list|search)$/.test(m[2]) ? 'Read' : 'Write'), f, m.index);
    }
    if (kind === 'openai') {
      for (const m of t.matchAll(/\.(chat\.completions|completions|embeddings|images|audio\.\w+|moderations|files|fine_tuning\.jobs|batches|responses|beta\.assistants|beta\.threads|vector_stores)\.(create|\w+)\s*\(/g)) note(m[1].replace(/\./g, ' ') + ' (' + m[2] + ')', f, m.index);
      for (const m of t.matchAll(/api\.openai\.com\/v1\/([\w/]+)/g)) note('/v1/' + m[1], f, m.index);
      for (const m of t.matchAll(/\bmodel\s*[:=]\s*[\x27\x22]((?:gpt|o\d|text-embedding|dall-e|whisper|tts)[\w.-]*)[\x27\x22]/g)) note('model ' + m[1], f, m.index);
    }
    if (kind === 'aws') for (const m of t.matchAll(/new\s+(\w+?)Client\s*\(|boto3\.(?:client|resource)\(\s*[\x27\x22](\w+)|new\s+AWS\.(\w+)\s*\(/g)) note((m[1] || m[2] || m[3]), f, m.index);
    if (kind === 'supabase') {
      for (const m of t.matchAll(/\.from\(\s*[\x27\x22](\w+)[\x27\x22]\s*\)/g)) note('table ' + m[1], f, m.index);
      for (const m of t.matchAll(/auth\.admin\.(\w+)|storage\.from\(\s*[\x27\x22](\w+)/g)) note(m[1] ? 'auth.admin.' + m[1] : 'storage bucket ' + m[2], f, m.index);
    }
    if (kind === 'github') for (const m of t.matchAll(/octokit\.(?:rest\.)?(\w+)\.(\w+)\s*\(|api\.github\.com\/repos\/[^\s\x27\x22\x60]*?\/(issues|contents|pulls|releases|actions|dispatches)/g)) note(m[3] || (m[1] + '.' + m[2]), f, m.index);
    if (kind === 'db' && !/(^|\/)(migrations?|alembic|prisma)\//.test(f.rel)) for (const m of t.matchAll(/\b(CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE)\b|\.sync\(\s*\{\s*(?:force|alter)/gi)) note('runs ' + m[0].replace(/\s+/g, ' ').toUpperCase().replace(/\(.*/, '') + ' at run time', f, m.index);
  }
  return used;
}

function suggestion(c, used) {
  const list = [...used.keys()];
  if (c.kind === 'stripe') return 'a restricted key (rk_) with only ' + (list.length ? list.join(', ') : 'the resources the code calls') + ' (everything else None)';
  if (c.kind === 'openai') return 'a project key (sk-proj-) for a project that allows only ' + (list.filter((x) => !/^model /.test(x)).join(', ') || 'the endpoints used') + ', with a monthly budget and usage alerts';
  if (c.kind === 'supabase') return 'the anon key plus RLS policies for anything a signed-in user does; keep service_role only for server jobs that really need admin' + (list.length ? ' (used now: ' + list.slice(0, 5).join(', ') + ')' : '');
  if (c.kind === 'aws') return 'an IAM role or user allowed only ' + (list.length ? list.join(', ') : 'the services used') + ', on the named buckets/tables, with no IAM or billing rights';
  if (c.kind === 'db') return ADMIN_DB_USERS.test(c.user || '') ? 'an app user with only SELECT, INSERT, UPDATE, DELETE on the app tables; run migrations with a separate user' + (list.length ? ' (the app ' + list[0] + ' today: move that into migrations)' : '') : 'keep this user limited to the app tables (check its grants)';
  if (c.kind === 'github') return 'a fine-grained token for one repository with only ' + (list.length ? list.join(', ') : 'the permissions used') + ', with an expiry date';
  return c.suggest;
}

export async function scan(root) {
  const findings = []; const notes = [];
  const keys = new Map(); // name -> { value, where: [], fallback }
  const put = (name, value, where) => { if (!keys.has(name)) keys.set(name, { value: '', where: [] }); const k = keys.get(name); if (value && (!k.value || PLACEHOLDER.test(k.value))) k.value = value; k.where.push(where); };
  for (const rel of walk(root).filter((r) => ENV_NAME.test(path.basename(r)))) {
    let text = '';
    try { text = lf(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { continue; }
    const tmpl = /\.(example|sample|template|dist)$/.test(rel);
    text.split('\n').forEach((ln, i) => {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(ln);
      if (m && SECRETISH.test(m[1])) put(m[1], tmpl ? '' : m[2].trim().replace(/^[\x27\x22]|[\x27\x22]$/g, ''), rel + ':' + (i + 1));
    });
  }
  const files = textFiles(root, (rel) => CODE.test(rel) && !SKIP.test(rel) && !/\.(test|spec)\.\w+$/.test(rel));
  const refs = new Map(); // name -> [rel:line]
  const fallback = new Map();
  for (const f of files) {
    for (const m of f.text.matchAll(/(?:process\.env\.|import\.meta\.env\.|os\.getenv\(\s*[\x27\x22]|os\.environ(?:\.get)?\(?\[?\s*[\x27\x22]|\benv\(\s*[\x27\x22]|Deno\.env\.get\(\s*[\x27\x22]|settings\.|secrets\.)([A-Z][A-Z0-9_]{2,})/g)) {
      if (!SECRETISH.test(m[1])) continue;
      if (!refs.has(m[1])) refs.set(m[1], []);
      refs.get(m[1]).push(f.rel + ':' + lineOf(f.text, m.index));
      if (!keys.has(m[1])) put(m[1], '', 'code ' + f.rel + ':' + lineOf(f.text, m.index));
    }
    for (const m of f.text.matchAll(/(?:getenv|environ\.get)\(\s*[\x27\x22]([A-Z][A-Z0-9_]+)[\x27\x22]\s*,\s*[\x27\x22]([^\x27\x22]{8,})[\x27\x22]|process\.env\.([A-Z][A-Z0-9_]+)\s*(?:\|\||\?\?)\s*[\x27\x22]([^\x27\x22]{8,})[\x27\x22]/g)) {
      const n = m[1] || m[3]; const v = m[2] || m[4];
      if (SECRETISH.test(n) && !PLACEHOLDER.test(v) && !/^https?:\/\//.test(v)) { fallback.set(n, f.rel + ':' + lineOf(f.text, m.index)); put(n, v, 'fallback ' + f.rel + ':' + lineOf(f.text, m.index)); }
    }
  }
  // keys handed to the browser: { aiKey: process.env.X } in a response, or a template context value
  const exposed = new Map();
  for (const f of files) {
    const ls = f.text.split('\n');
    ls.forEach((ln, i) => {
      const m = /[\x27\x22]?(\w+)[\x27\x22]?\s*:\s*(?:process\.env\.|settings\.|os\.environ\[[\x27\x22]|os\.getenv\([\x27\x22])([A-Z][A-Z0-9_]+)/.exec(ln);
      if (!m || !keys.has(m[2])) return;
      const win = ls.slice(Math.max(0, i - 6), i + 1).join('\n');
      if (/res\.(json|send)\(|JsonResponse\(|Response\(|NextResponse\.json|render\(|jsonify\(/.test(win) || /context_processors?\.py$/.test(f.rel) || /def\s+\w+\(request\)[\s\S]*return\s*\{/.test(win)) exposed.set(m[2], f.rel + ':' + (i + 1) + ' (as \x22' + m[1] + '\x22)');
    });
  }
  const wf = files.filter((f) => /\.github\/workflows\/.+\.ya?ml$/.test(f.rel));
  for (const f of wf) { const m = /^permissions:\s*write-all/m.exec(f.text); if (m) findings.push({ sev: 'MEDIUM', file: f.rel, line: lineOf(f.text, m.index), what: 'GITHUB_TOKEN in this workflow can write to everything in the repository (permissions: write-all)', fix: 'Set permissions: contents: read at the top and grant more per job only where needed.' }); }
  let skippedSigning = 0;
  const codeFiles = files.filter((f) => !/\.(ya?ml|html?)$/.test(f.rel));
  for (const [name, k] of keys) {
    if (SIGNING.test(name)) { skippedSigning++; continue; }
    const c = classify(name, k.value);
    if (!c) continue;
    const r = refs.get(name) || [];
    const where = k.where[0];
    const head = name + ' (' + c.type + (k.value && !/^eyJ/.test(k.value) ? ', ' + m4(k.value) : '') + '; ' + where + ')';
    const file = where.replace(/^(code|fallback) /, '').split(':')[0];
    const line = Number(where.split(':').pop()) || 0;
    if (PUBLIC_PREFIX.test(name) && !c.narrow) { findings.push({ sev: 'CRITICAL', file, line, what: head + ': the ' + name.match(PUBLIC_PREFIX)[1] + ' prefix puts this secret into the browser bundle', fix: 'Rename it without the public prefix, call the provider from the server only, and rotate the key.' }); continue; }
    if (exposed.has(name)) findings.push({ sev: 'CRITICAL', file: exposed.get(name).split(':')[0], line: Number(exposed.get(name).split(':')[1].split(' ')[0]), what: head + ' is sent to the browser at ' + exposed.get(name), fix: 'Stop sending it; send only the publishable/client key if the page needs one, and rotate this key now.' });
    if (!r.length && !k.where.some((w) => /^(code|fallback) /.test(w))) { findings.push({ sev: 'LOW', file, line, what: head + ': defined but never read by the code', fix: 'Remove it from the environment files and revoke it at the provider if nothing else uses it.' }); continue; }
    const used = usage(c.kind, codeFiles);
    const usedText = used.size ? [...used.entries()].slice(0, 6).map(([l, w]) => l + ' (' + w + ')').join(', ') + (used.size > 6 ? ', +' + (used.size - 6) + ' more' : '') : (r.length ? 'read at ' + r.slice(0, 3).join(', ') + ' (no provider calls recognised)' : 'not seen');
    if (c.narrow) { findings.push({ sev: 'INFO', file, line, what: head + ': already a narrow key type; used: ' + usedText, fix: 'Check in the provider dashboard that its permissions match the calls listed.' }); continue; }
    let sev = 'MEDIUM';
    if (/\(test\)/.test(c.type) || (c.kind === 'other' && !used.size)) sev = 'LOW';
    if (c.kind === 'db' && !ADMIN_DB_USERS.test(c.user || '')) sev = 'INFO';
    const fb = fallback.get(name);
    if (fb) sev = 'HIGH';
    findings.push({ sev, file, line, what: head + ': used: ' + usedText + '; this key type can also do: ' + c.can + '; suggested narrower key: ' + suggestion(c, used) + (fb ? '; the value is also written in the code as a fallback at ' + fb : ''), fix: 'Make the narrower key, test the app with it locally, then swap it in production and revoke the broad one.' + (fb ? ' Remove the fallback from the code first.' : '') });
  }
  notes.push('Keys found: ' + keys.size + ' (values are read only to tell key types apart and are never printed in full). Signing secrets skipped: ' + skippedSigning + ' (they cannot be narrowed; keep them long, random and per environment).');
  notes.push('Usage is matched from SDK calls in the code; the provider dashboard is the truth: compare each key\x27s permissions there, and keep separate keys for development and production.');
  return { title: 'key-scope (smallest keys)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
