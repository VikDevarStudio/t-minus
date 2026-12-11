// prod-guard: from laptop to production by accident. Finds env files and configs that
// point local, dev or test runs at production (remote database hosts, live payment keys,
// real mail and messaging switched on), code defaults that fall back to live credentials,
// seed / reset / migrate scripts that drop or empty tables with no environment guard,
// npm scripts that reset the database at DATABASE_URL, and tests that use the main
// database or real keys. Env files are read to judge hosts and key types; values are
// never printed. Static and read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, walk, textFiles, lineOf, excerpt, lf } from './_lib.mjs';

export const meta = {
  name: 'prod-guard',
  idea: '#264',
  kind: 'static',
  summary: 'Local/dev/test runs pointed at production: remote DB hosts, live keys, real mail in dev files, unguarded drop/truncate scripts, tests on the main DB',
  usage: 'node tminus.mjs prod-guard <project-dir> [--json]',
};

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|::1|\[::1\]|db|database|postgres|postgresql|mysql|mariadb|mongo|mongodb|redis|host\.docker\.internal|[\w-]+\.local|[\w-]+\.internal|[\w-]+\.test|[\w-]+\.localhost)$/i;
const FAKE_MAIL = /^(localhost|127\.0\.0\.1|mailhog|mailpit|maildev|smtp4dev|inbucket|mailcatcher|sandbox\.smtp\.mailtrap\.io|smtp\.mailtrap\.io|smtp\.ethereal\.email|0\.0\.0\.0|[\w-]+\.local)$/i;
const DESTRUCT = /\bDROP\s+(?:TABLE|DATABASE|SCHEMA)\b|\bTRUNCATE\b|\bDELETE\s+FROM\s+[\w.\x22\x60]+\s*(?:;|[\x27\x22\x60)]|$)|deleteMany\(\s*(?:\{\s*\})?\s*\)|\.destroy\(\s*\{\s*(?:where\s*:\s*\{\s*\}|truncate\s*:\s*true)|\.sync\(\s*\{\s*force\s*:\s*true|dropDatabase\(|\.drop_all\(|\bdropAllTables\b|call_command\(\s*[\x27\x22]flush|\bmanage\.py\s+flush\b|\bmigrate\s+reset\b|migrate:fresh|db:drop|db:reset|--force-reset|\.objects\.all\(\)\.delete\(\)|\bflushall\b|\bflushdb\b/i;
const GUARD = /NODE_ENV\s*[!=]==?\s*[\x27\x22]production|[\x27\x22]production[\x27\x22]\s*[!=]==?\s*process\.env\.NODE_ENV|APP_ENV|RAILS_ENV|ENVIRONMENT\s*[!=]=|settings\.DEBUG|if\s+not\s+settings\.DEBUG|localhost|127\.0\.0\.1|ALLOW_(?:DESTRUCTIVE|RESET|SEED|DROP)|I_KNOW|CONFIRM_\w+|assertLocal|isLocal\w*|refuse|--yes-really|process\.exit\(1\)[\s\S]{0,40}prod/i;
const ENV_FILE = /^\.env(\.[\w.-]+)?$/;

function envKind(base) {
  if (/\.(example|sample|template|dist|defaults?)$/i.test(base)) return 'template';
  if (/test|ci|e2e/i.test(base)) return 'test';
  if (/prod|production|live|staging/i.test(base)) return 'prod';
  if (/dev|development|local/i.test(base)) return 'dev';
  return 'default';
}
function parseEnv(text) {
  const out = [];
  text.split('\n').forEach((ln, i) => { const m = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*)$/.exec(ln); if (m) out.push({ k: m[1], v: m[2].trim().replace(/^[\x27\x22]|[\x27\x22]$/g, ''), line: i + 1 }); });
  return out;
}
function dbHost(v) { const m = /^\w[\w+]*:\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^:/?#,]+)/.exec(v); return m ? m[1] : ''; }

export async function scan(root) {
  const findings = []; const notes = [];
  const add = (sev, file, line, what, fix) => findings.push({ sev, file, line, what, fix });
  const envs = walk(root).filter((r) => ENV_FILE.test(path.basename(r)));
  const kinds = new Set(envs.map((r) => envKind(path.basename(r))));
  for (const rel of envs) {
    const kind = envKind(path.basename(rel));
    if (kind === 'prod') continue;
    let text = '';
    try { text = lf(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { continue; }
    const where = kind === 'template' ? 'the template that people copy to start the app locally' : kind === 'test' ? 'a test env file' : kind === 'dev' ? 'a development env file' : 'the default env file (read by local runs)';
    for (const { k, v, line } of parseEnv(text)) {
      if (!v) continue;
      const host = /URL|URI|DSN|HOST/i.test(k) && /:\/\//.test(v) ? dbHost(v) : '';
      if (host && /DATABASE|DB_|_DB|POSTGRES|MYSQL|MONGO|REDIS/i.test(k) && !LOCAL_HOST.test(host)) {
        const prodName = /prod|live|primary|main/i.test(host + ' ' + k);
        add(kind === 'test' ? 'CRITICAL' : kind === 'template' ? 'MEDIUM' : prodName ? 'CRITICAL' : 'HIGH', rel, line, k + ' in ' + where + ' points at a remote database host (' + host + '): local runs, seeds and tests write to it', 'Run a local database (Docker or a local install) for development and a throwaway one for tests; keep the production URL only in the host\x27s environment settings.');
      }
      if (/^(sk|rk)_live_/.test(v)) add(kind === 'template' ? 'HIGH' : 'CRITICAL', rel, line, k + ' in ' + where + ' is a live Stripe key (' + v.slice(0, 4) + '****): local clicks charge real cards', 'Use test-mode keys (sk_test_) everywhere except production, and rotate this live key.');
      if (/^(true|1|yes|on|live|production|prod)$/i.test(v) && /(_LIVE|LIVE_|_PRODUCTION|IS_PRODUCTION|_PROD$|PAYMENTS?_MODE|_MODE$|LIVE_CALLS|SEND_REAL|REAL_)/i.test(k) && !/DEBUG/i.test(k)) add(kind === 'template' ? 'MEDIUM' : 'HIGH', rel, line, k + '=' + v + ' in ' + where + ': a local copy talks to the real service' + (kind === 'template' ? ' as soon as someone copies the template' : ''), 'Default every live switch to off in templates and dev files; turn it on only in the production environment.');
      if (/^(NODE_ENV|APP_ENV|RAILS_ENV|FLASK_ENV|ENVIRONMENT)$/i.test(k) && /^prod/i.test(v) && kind !== 'default') add('MEDIUM', rel, line, k + '=' + v + ' in ' + where, 'Use development or test here; production mode locally hides errors and may enable live services.');
      if (/SMTP_HOST|MAIL_HOST|EMAIL_HOST/i.test(k) && !FAKE_MAIL.test(v)) add('MEDIUM', rel, line, k + ' in ' + where + ' is a real mail server (' + excerpt(v, 40) + '): local runs email real people', 'Use a fake inbox locally (Mailpit, MailHog or a test SMTP service) and real SMTP only in production.');
      if (/^(SENDGRID_API_KEY|RESEND_API_KEY|POSTMARK\w*TOKEN|MAILGUN_API_KEY|TWILIO_AUTH_TOKEN|WHATSAPP\w*TOKEN|FONNTE\w*)$/i.test(k) && v.length > 12 && !/x{4,}|your|change|example|test/i.test(v) && kind !== 'template') add('MEDIUM', rel, line, k + ' in ' + where + ' holds what looks like a real messaging key (' + v.slice(0, 4) + '****): local runs can send real messages', 'Leave messaging keys empty in dev and log messages to the console instead; use a separate test key if you must send.');
    }
  }
  if (envs.some((r) => envKind(path.basename(r)) === 'default') && !kinds.has('dev') && !kinds.has('test') && !kinds.has('prod')) notes.push('Only one env file is used for every run: there is no separate development or test configuration, so local runs use whatever it holds.');

  const files = textFiles(root, (rel) => /\.(m?js|cjs|tsx?|py|rb|php|sh|sql|json|ya?ml|toml|cfg|ini)$/i.test(rel) || /(^|\/)(Makefile|Procfile)$/.test(rel)).filter((f) => !/(^|\/)scripts\/extras\//.test(f.rel));
  // code defaults that fall back to live credentials or live mode
  for (const f of files) {
    f.text.split('\n').forEach((ln, i) => {
      const m = /(?:getenv|environ\.get|env)\(\s*[\x27\x22](\w+)[\x27\x22]\s*,\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]|process\.env\.(\w+)\s*(?:\|\||\?\?)\s*[\x27\x22]([^\x27\x22]+)[\x27\x22]/.exec(ln);
      if (!m) return;
      const k = m[1] || m[3]; const v = m[2] || m[4];
      if (/_live_|^sk_live|^rk_live|live_[A-Za-z0-9]{8,}/.test(v)) add('HIGH', f.rel, i + 1, k + ' falls back to a live credential (' + v.slice(0, 4) + '****) when the variable is missing: any run without the env file uses production', 'Remove the fallback (fail at startup if it is missing) and rotate the key.');
      else if (/DATABASE_URL|_DB_URL/i.test(k) && /:\/\//.test(v) && !LOCAL_HOST.test(dbHost(v))) add('HIGH', f.rel, i + 1, k + ' falls back to a remote database (' + dbHost(v) + ')', 'Fall back to a local database or fail at startup.');
    });
  }
  // destructive scripts with no guard
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { /* none */ }
  const scripts = (pkg && pkg.scripts) || {};
  for (const [name, cmd] of Object.entries(scripts)) {
    if (!DESTRUCT.test(cmd) && !/\b(reset|wipe|drop|truncate|nuke|fresh)\b/i.test(name)) continue;
    if (/^(pre|post)/.test(name)) continue;
    const guarded = GUARD.test(cmd) || /guard|check-env|assert-local|ensure-local/i.test(cmd + ' ' + (scripts['pre' + name] || ''));
    if (!guarded) add('HIGH', 'package.json', 0, 'npm script "' + name + '" (' + excerpt(cmd, 60) + ') wipes data at whatever DATABASE_URL is set, with no environment guard', 'Add a guard that refuses unless the database host is local (or an explicit ALLOW_RESET=yes), and never keep the production URL in local env files.');
  }
  const scriptLike = /(^|\/)(scripts?|bin|tools|db|database|prisma|seeds?|seeders|fixtures|management\/commands)\/|(^|\/)(seed|reset|wipe|setup|init|migrate|bootstrap|fresh)[\w.-]*\.(m?js|cjs|ts|py|sh|sql|rb)$/i;
  for (const f of files) {
    if (/(^|\/)(tests?|__tests__|spec|migrations)\//.test(f.rel)) continue;
    const m = DESTRUCT.exec(f.text);
    if (!m) continue;
    const startup = /(^|\/)(server|app|index|main|db|database)\.(m?js|cjs|ts)$/.test(f.rel);
    if (!scriptLike.test(f.rel) && !startup) continue;
    if (GUARD.test(f.text)) { add('INFO', f.rel, lineOf(f.text, m.index), 'destructive statement with an environment check in the same file: ' + excerpt(m[0], 40), 'Confirm the check runs before the statement and refuses non-local hosts.'); continue; }
    add('HIGH', f.rel, lineOf(f.text, m.index), (startup ? 'app start-up code' : 'script') + ' runs ' + excerpt(m[0].trim(), 40) + ' with no environment guard: pointed at production by mistake, it deletes real data', 'Refuse to run unless the database host is local (or an explicit ALLOW_RESET=yes is set), print the target host first, and keep backups.');
  }
  // tests that share the main database or receive production secrets
  const tests = files.filter((f) => /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(conftest|pytest)\.(py|ini)$|(^|\/)(jest|vitest)\.config\.\w+$/.test(f.rel));
  const hasTestDb = kinds.has('test') || files.some((f) => /TEST_DATABASE_URL|DATABASE_URL_TEST|test\.db|:memory:|testcontainers|mongodb-memory-server|pg-mem/.test(f.text)) || files.some((f) => /settings\.py$/.test(f.rel) && /DATABASES/.test(f.text));
  for (const f of tests) {
    const m = /process\.env\.DATABASE_URL|os\.environ\[[\x27\x22]DATABASE_URL|getenv\([\x27\x22]DATABASE_URL|require\(\s*[\x27\x22](\.\.\/)+(db|database|models?)[\x27\x22]\s*\)|from\s+[\x27\x22](\.\.\/)+(db|database)[\x27\x22]/.exec(f.text);
    if (m && !hasTestDb) add('MEDIUM', f.rel, lineOf(f.text, m.index), 'tests use the app\x27s main database connection (' + excerpt(m[0], 50) + ') and no test database is configured', 'Give tests their own database (TEST_DATABASE_URL, an in-memory SQLite, or a container) and refuse to run tests against a non-local host.');
  }
  for (const f of files.filter((x) => /\.github\/workflows\/|gitlab-ci|circleci|bitbucket-pipelines/.test(x.rel))) {
    f.text.split('\n').forEach((ln, i) => {
      const m = /^\s*(\w*(?:DATABASE_URL|STRIPE_SECRET\w*|STRIPE_KEY|OPENAI_API_KEY|\w*_LIVE\w*|SMTP\w*|SENDGRID\w*))\s*:\s*\$\{\{\s*secrets\.(\w+)/.exec(ln);
      if (m && /test|jest|pytest|vitest|mocha|npm (run )?test|node --test/i.test(f.text) && !/TEST|SANDBOX|STAGING|CI_/i.test(m[2])) add('HIGH', f.rel, i + 1, 'CI test job gets the repository secret ' + m[2] + ' (no TEST or SANDBOX in its name, so likely the production value): tests can reach real services', 'Give CI its own test-mode keys and a throwaway database (secrets named *_TEST), and keep production secrets in the deploy job only.');
    });
  }
  notes.push('Env files read: ' + (envs.length ? envs.join(', ') : 'none') + ' (values are judged, never printed). The production host\x27s own settings cannot be seen from the code: check them by hand.');
  return { title: 'prod-guard (local runs pointed at production)', findings, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write('Not a folder: ' + root + '\nUsage: ' + meta.usage + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
