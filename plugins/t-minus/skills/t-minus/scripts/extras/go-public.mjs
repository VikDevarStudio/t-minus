// t-minus extra check: go-public (idea #230, "go-public switch").
// Lists the settings that must be flipped when a beta becomes a public launch:
// debug flags, test or sandbox payment keys and hosts, noindex, hard-coded
// local/staging URLs, wildcard hosts and CORS, seeded admin accounts, beta and
// invite gates, and secret-key fallbacks in code. Each finding says what to flip
// at launch hour and how to confirm it afterwards. Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { textFiles, excerpt, args, render } from './_lib.mjs';

export const meta = {
  name: 'go-public',
  idea: '#230',
  kind: 'static',
  summary: 'Beta-to-live switch list: debug, test keys, sandbox hosts, noindex, local URLs, wildcard hosts, seeded admins, beta gates',
  usage: 'node tminus.mjs go-public <project-dir> [--json]',
};

const SKIP_PATH = /(^|\/)(tests?|__tests__|spec|e2e|cypress|mocks?|__mocks__|fixtures?|stories|examples?|samples?|docs?)(\/|$)|\.(test|spec|stories)\.\w+$|(^|\/)(vite|vitest|jest|playwright|cypress|webpack\.dev|karma)\.config\.\w+$|(^|\/)(package(-lock)?\.json|tsconfig[\w.-]*\.json)$|\.(md|mdx|txt|csv|svg|lock)$/i;
// AI tool folders (this skill's own scripts included) hold rule lists, not app code.
const TOOL_PATH = /(^|\/)(\.claude|\.cursor|\.t-minus|skills\/t-minus)\//;
const COMMENT = /^\s*(\/\/|#|\*|\/\*|<!--|--)/;
const WEAK_PW = /[\x27\x22](password|password1|changeme|change_me|secret|123456|12345678|letmein|qwerty|[a-z]{2,12}(123|1234|12345|2024|2025|2026))[\x27\x22]/i;

function f(sev, rel, line, what, flip, confirm) {
  return { sev, file: rel, line, what, fix: ('Flip: ' + flip + ' Confirm after launch: ' + confirm) };
}

export async function scan(root) {
  const out = [];
  const djangoSettings = [];
  const files = textFiles(root, (rel) => !TOOL_PATH.test(rel) && (!SKIP_PATH.test(rel) || /(^|\/)(robots\.txt|package\.json)$/.test(rel) && !/(^|\/)(tests?|examples?|docs?|fixtures?)\//.test(rel)));
  for (const { rel, text } of files) {
    const lines = text.split('\n');
    const isPy = rel.endsWith('.py');
    const isHtml = /\.(html?|ejs|hbs|njk|liquid|jinja|j2|vue|svelte|astro|jsx|tsx|php)$/.test(rel);
    if (isPy && /^\s*(INSTALLED_APPS|ROOT_URLCONF)\s*=/m.test(text)) djangoSettings.push({ rel, text });

    if (/(^|\/)package\.json$/.test(rel)) {
      try {
        const start = (JSON.parse(text).scripts || {}).start || '';
        if (/\b(nodemon|next\s+dev|vite(\s|$)|react-scripts\s+start|ng\s+serve|webpack(-dev)?-server|--watch)\b/.test(start)) {
          out.push(f('MEDIUM', rel, undefined, ('\x22npm start\x22 runs a development server or watcher: ' + (excerpt(start, 60)) + '. Many hosts run npm start in production.'),
            'make start the production command (node server.js, next start) and keep the watcher under \x22dev\x22.', 'check the host\x27s start command and process list.'));
        }
      } catch { /* not JSON */ }
      continue;
    }
    if (/(^|\/)robots\.txt$/.test(rel)) {
      let star = false;
      lines.forEach((l, i) => {
        if (/^\s*user-agent:\s*\*/i.test(l)) star = true;
        else if (/^\s*user-agent:/i.test(l)) star = false;
        if (star && /^\s*disallow:\s*\/\s*$/i.test(l)) out.push(f('HIGH', rel, i + 1, 'robots.txt blocks every crawler from the whole site (Disallow: /).',
          'remove the \x22Disallow: /\x22 line (keep only private paths such as /admin or /api).', 'fetch https://<your-domain>/robots.txt and run the URL Inspection tool in Google Search Console.'));
      });
      continue;
    }

    lines.forEach((l, i) => {
      if (l.length > 500) return;
      const n = i + 1;
      const t = l.trim();
      if (COMMENT.test(t)) return;

      // ---- debug flags
      if (isPy && /^\s*DEBUG\s*=\s*True\b/.test(l)) out.push(f('HIGH', rel, n, 'DEBUG = True is hard-coded. Error pages show settings, code and SQL to anyone.',
        'set DEBUG from the environment with a False default: DEBUG = os.getenv(\x22DEBUG\x22) == \x221\x22.', 'open a missing page on the live site: you should see a plain 404, not a yellow debug page.'));
      const dbg = l.match(/\bDEBUG\b[\x27\x22]?\s*[,)]?\s*.*?(getenv|environ\.get|env\.bool|env|config)\s*\(\s*[\x27\x22]\w*DEBUG\w*[\x27\x22]\s*,\s*(?:default\s*=\s*)?[\x27\x22]?(True|true|1|yes|on)[\x27\x22]?/);
      if (dbg) out.push(f('HIGH', rel, n, ('Debug defaults to on when the environment variable is missing: ' + (excerpt(t, 80))),
        'make the default False so a missing variable can never turn debug on.', 'open a missing page on the live site and confirm a plain 404 with no stack trace.'));
      if (/\.run\([^)]*debug\s*=\s*True/.test(l) || /\bapp\.debug\s*=\s*True/.test(l) || /\bapp\.config\[[\x27\x22]DEBUG[\x27\x22]\]\s*=\s*True/.test(l)) {
        out.push(f('HIGH', rel, n, ('Flask/Werkzeug debug mode is on: ' + (excerpt(t, 80)) + '. The debugger lets anyone who triggers an error run code on the server.'),
          'remove debug=True and serve with gunicorn or waitress, not app.run.', 'trigger an error on the live site: no interactive debugger page.'));
      }
      if (/process\.env\.NODE_ENV\s*(\|\||\?\?)\s*[\x27\x22](development|dev)[\x27\x22]/.test(l)) {
        out.push(f('MEDIUM', rel, n, ('NODE_ENV falls back to \x22development\x22 when unset: ' + (excerpt(t, 80)) + '. Dev-only behaviour turns on in production if the host forgets the variable.'),
          'default to \x22production\x22 (or fail at startup) and set NODE_ENV=production on the host.', 'check the host\x27s environment settings and the startup log for the mode.'));
      }
      const dk = l.match(/[\x27\x22]?(debug_[a-z_]*(code|otp|token|pass\w*|pin|secret|key)\w*)[\x27\x22]?\s*[:\]]\s*/i) || l.match(/\[\s*[\x27\x22](debug_\w+)[\x27\x22]\s*\]\s*=/);
      if (dk && !/^\s*(def|function|class)\b/.test(l)) {
        out.push(f('HIGH', rel, n, ('A response carries a debug field \x22' + (dk[1]) + '\x22: ' + (excerpt(t, 80)) + '. One-time codes or secrets sent back to the caller let anyone pass the check.'),
          'remove the debug field from the response (log it on the server only in local development).', 'call the endpoint on the live site and confirm the response has no debug field.'));
      }

      // ---- test / sandbox payment keys and hosts
      const key = l.match(/\b((?:sk|pk|rk)_test_[A-Za-z0-9]{6,}|rzp_test_\w{6,}|xnd_development_\w{6,}|SB-Mid-(?:server|client)-[\w-]{6,}|sandbox-sq0[\w-]+|EAAA[\w-]{20,}sandbox)/);
      if (key) out.push(f('HIGH', rel, n, ('Test/sandbox payment key in code (' + (key[1].slice(0, 14)) + '...). With it the checkout takes no real money, and the key itself is now in the repo.'),
        'move the key to the environment, set the live key on the host, and rotate the test key.', 'make one small real payment and see it in the provider dashboard in live mode, then refund it.'));
      const host = l.match(/https?:\/\/((?:[\w-]+\.)*sandbox[\w.-]*\.[a-z]{2,}|[\w.-]*squareupsandbox\.com|sandbox-[\w.-]+\.[a-z]{2,}|api-m\.sandbox\.paypal\.com|[\w.-]*\.test-gateway\.[\w.]+)(\/[^\s\x27\x22\x60<>]*)?/i);
      if (host && !/example\.(com|org|net)/.test(host[1])) {
        out.push(f(isHtml ? 'HIGH' : 'MEDIUM', rel, n, ('Sandbox host hard-coded: ' + (host[1]) + (isHtml ? ' in a page that ships to every visitor' : '') + '. Payments or API calls stay in test mode whatever the keys say.'),
          'choose the host from the same production flag that picks the keys (one switch, not two).', 'load the live checkout and check in the browser network tab that it calls the production host.'));
      }
      const live = l.match(/\b(\w*(?:IS_PRODUCTION|isProduction|is_production|LIVE_MODE|liveMode|live_mode|_LIVE|LIVE_CALLS|_PRODUCTION))\b\s*[:=]\s*(.*)$/);
      if (live && /(\bfalse\b|[\x27\x22]false[\x27\x22]|\bFalse\b|[\x27\x22]0[\x27\x22])/.test(live[2]) && !/[!=]==?/.test(live[2].split(/[:=]/)[0])) {
        out.push(f('MEDIUM', rel, n, ('Live switch \x22' + (live[1]) + '\x22 defaults to off: ' + (excerpt(t, 80)) + '. If the variable is not set on the host, the app runs in test mode.'),
          ('set ' + (live[1]) + ' to on in the production environment (and consider failing at startup when it is missing).'), 'check the startup log or an admin status page shows live mode, and do one real transaction.'));
      }
      const mode = l.match(/process\.env\.([A-Z0-9_]*(?:MODE|PROVIDER|LIVE|ENABLED|DRIVER|BACKEND)[A-Z0-9_]*)\s*===?\s*[\x27\x22]([\w-]+)[\x27\x22]/);
      if (mode) out.push(f('INFO', rel, n, ('Feature switch: real behaviour only when ' + (mode[1]) + '=' + (mode[2]) + '; otherwise a fallback path runs.'),
        ('set ' + (mode[1]) + '=' + (mode[2]) + ' on the production host if the real provider should be used.'), 'use the feature once on the live site and see it reach the real provider (dashboard, inbox, logs).'));
      if (/\blivemode\s*[:=]\s*false\b/.test(l) || /4242\s?4242\s?4242\s?4242/.test(l)) {
        out.push(f('LOW', rel, n, ('Stripe test-mode hint: ' + (excerpt(t, 80))), 'remove test card numbers and test-mode branches from production paths.', 'view the live checkout page source.'));
      }

      // ---- noindex
      if (isHtml && /<meta[^>]+name=[\x22\x27]robots[\x22\x27][^>]+noindex/i.test(l)) out.push(f('HIGH', rel, n, 'Page has <meta name=\x22robots\x22 content=\x22noindex\x22>: search engines will drop it.',
        'remove the noindex tag from pages that should be found (keep it on private pages only).', 'view source on the live page and use Search Console URL Inspection.'));
      if (/X-Robots-Tag[\x27\x22]?\s*[,:]\s*[\x27\x22][^\x27\x22]*noindex/i.test(l)) out.push(f('HIGH', rel, n, ('Server sends X-Robots-Tag: noindex: ' + (excerpt(t, 80))),
        'remove the header (or limit it to staging hosts).', 'curl -I https://<your-domain>/ and confirm no X-Robots-Tag noindex.'));
      if (/robots\s*:\s*\{[^}]*index\s*:\s*false/.test(l) || /robots\s*:\s*[\x27\x22]noindex/.test(l)) out.push(f('HIGH', rel, n, ('Framework metadata sets noindex: ' + (excerpt(t, 80))),
        'set index: true for public pages.', 'view source on the live page.'));

      // ---- local / tunnel / staging URLs
      const loc = l.match(/https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?[^\s\x27\x22\x60<>)]*/i);
      const isLog = /(console\.(log|info|warn|error)|print\(|logger\.|log\.(info|debug)|\.listen\(|runserver)/.test(l);
      if (loc && !isLog) {
        const ctx = /(mail|send|href|redirect|link|url|callback|success|cancel|canonical|og:|return_to|origin|api|fetch|axios|base)/i.test(l);
        const canon = /rel=[\x22\x27]canonical|og:url/i.test(l);
        out.push(f(canon ? 'HIGH' : ctx ? 'MEDIUM' : 'LOW', rel, n, ('Local address hard-coded: ' + (loc[0]) + (canon ? ' in a canonical/og tag' : '') + '. Users get links that only work on the developer\x27s machine.'),
          'build the URL from a configured base (APP_URL / SITE_URL) set per environment.', 'trigger the flow on the live site (email, redirect, share link) and check the link points to the real domain.'));
      }
      const tun = l.match(/https?:\/\/[\w.-]+\.(ngrok\.io|ngrok-free\.app|ngrok\.app|trycloudflare\.com|loca\.lt|localhost\.run|serveo\.net)\b/i);
      if (tun) out.push(f('MEDIUM', rel, n, ('Tunnel URL hard-coded (' + (tun[0]) + '). It stops working when the developer\x27s laptop does.'),
        'replace with the production domain from config.', 'trigger the flow on the live site.'));
      const stg = l.match(/https?:\/\/((?:[\w-]+\.)*(?:staging|stage|preview|dev|uat|qa)[\w-]*\.[\w.-]+\.[a-z]{2,}|[\w-]+-git-[\w-]+\.vercel\.app|deploy-preview-\d+--[\w-]+\.netlify\.app)/i);
      if (stg && !/example\.(com|org|net)/.test(stg[1]) && !/(dev\.to|developer\.|docs\.)/i.test(stg[1])) {
        out.push(f('MEDIUM', rel, n, ('Staging/preview URL hard-coded: ' + (stg[1]) + '.'), 'point it at production via config.', 'check the live site makes no calls to staging hosts (browser network tab).'));
      }

      // ---- wildcard hosts and CORS
      if (/\bALLOWED_HOSTS\s*=\s*\[\s*[\x27\x22]\*[\x27\x22]/.test(l)) out.push(f('HIGH', rel, n, 'ALLOWED_HOSTS = [\x22*\x22] accepts any Host header (host header attacks, poisoned password-reset links).',
        'list the real domains: ALLOWED_HOSTS = os.getenv(\x22ALLOWED_HOSTS\x22).split(\x22,\x22).', 'curl -H \x22Host: evil.example\x22 https://<your-domain>/ should return 400.'));
      if (/\b(CORS_ALLOW_ALL_ORIGINS|CORS_ORIGIN_ALLOW_ALL)\s*=\s*True/.test(l)) {
        const cred = /CORS_ALLOW_CREDENTIALS\s*=\s*True/.test(text);
        out.push(f('HIGH', rel, n, ('CORS allows every origin' + (cred ? ' together with credentials' : '') + '. Any website can call the API' + (cred ? ' with the visitor\x27s cookies' : '') + '.'),
          'replace with CORS_ALLOWED_ORIGINS = [your real front-end origins].', 'send a request with Origin: https://evil.example and confirm no Access-Control-Allow-Origin comes back.'));
      }
      if (/\bcors\(\s*\)/.test(l) || /origin\s*:\s*([\x27\x22]\*[\x27\x22]|true)\b/.test(l) || /Access-Control-Allow-Origin[\x27\x22]?\s*[,:]\s*[\x27\x22]\*[\x27\x22]/.test(l) || /\bCORS\(\s*app\s*\)/.test(l)) {
        const cred = /credentials\s*:\s*true|Allow-Credentials[\x27\x22]?\s*[,:]\s*[\x27\x22]true|supports_credentials\s*=\s*True/.test(text);
        out.push(f(cred ? 'HIGH' : 'MEDIUM', rel, n, ('CORS open to every origin: ' + (excerpt(t, 70)) + (cred ? ' (credentials allowed in the same file)' : '') + '.'),
          'set an explicit list of allowed origins from config.', 'send a request with Origin: https://evil.example and confirm it is not echoed back.'));
      }

      // ---- dev-only routes and dev servers
      const route = l.match(/\b(path|re_path|url|route|get|post|put|patch|delete|all|use)\s*\(\s*r?[\x27\x22\x60]\^?\/?([^\x27\x22\x60]*)[\x27\x22\x60]/);
      if (route && /(^|\/)(sandbox|simulate|simulator|fake|mock|debug|_debug|__debug__|dev|dev-login|test-pay|testing)(\/|-|_|$)/i.test(route[2])) {
        out.push(f('HIGH', rel, n, ('Test/dev route is part of the app: \x22' + (route[2]) + '\x22. If it stays mounted, anyone can reach it on the live site.'),
          'remove the route, or mount it only when an explicit local-development flag is set.', ('request /' + (route[2].replace(/^\//, '').replace(/<[^>]+>|:\w+/g, 'x')) + ' on the live site: it must return 404.')));
      }
      if (/(^|\/)(Dockerfile|Containerfile|Procfile)[^/]*$/.test(rel) || /docker-compose|compose\.ya?ml$/.test(rel)) {
        const dev = l.match(/\b(manage\.py\s+runserver|flask\s+run|nodemon|next\s+dev|vite(\s+dev)?\s*[\x27\x22]?\s*$|react-scripts\s+start|ng\s+serve|npm\s+run\s+dev|uvicorn\b.*--reload|php\s+artisan\s+serve|rails\s+s(erver)?\b.*-e\s+development)/);
        if (dev) out.push(f('HIGH', rel, n, ('Production start command runs a development server (' + (dev[1].trim()) + '): not built for real traffic or security.'),
          'start with a production server (gunicorn/uvicorn workers for Python, node server.js or next start for Node) and build assets first.', 'check the running process on the host and the Server header.'));
      }
      if (isPy && /\bserve\b\s*,\s*\{\s*[\x27\x22]document_root/.test(l)) {
        out.push(f('MEDIUM', rel, n, 'Django serves uploaded/media files itself with django.views.static.serve, which is meant for development only.',
          'serve media from the web server or object storage, with access checks for private files.', 'request a media file on the live site and see it served by the web server or storage, not Django.'));
      }
      if (/Set-Cookie[\x27\x22\x60]?\s*,\s*[\x60\x27\x22][^\x60\x27\x22]*=/.test(l) && !/;\s*Secure/i.test(l) && !/Max-Age=0/.test(l)) {
        out.push(f('MEDIUM', rel, n, ('Cookie set by hand without Secure' + (/HttpOnly/i.test(l) ? '' : ' or HttpOnly') + ': ' + (excerpt(t, 70))),
          'add ; Secure; HttpOnly; SameSite=Lax (Secure only works over HTTPS, which the live site must use).', 'check the cookie flags in the browser dev tools on the live site.'));
      }

      // ---- seeded admin accounts
      const seedVerb = /(create_?superuser|create_user|objects\.create|addUser|insert\s+into|\.insert\(|\.create\(|\.run\(|seed|upsert)/i.test(l);
      const adminLit = /[\x27\x22](admin|administrator|superadmin|super_admin)[\x27\x22]|[\x27\x22]admin@|admin@[\w.-]+[\x27\x22]|is_superuser\s*=\s*True|isAdmin\s*:\s*true/i.test(l);
      if (seedVerb && adminLit) {
        const weak = WEAK_PW.test(l);
        out.push(f(weak ? 'CRITICAL' : 'HIGH', rel, n, ('Admin account created by code' + (weak ? ' with a well-known password' : '') + ': ' + (excerpt(t, 90)) + '. It will exist on the live database unless the seed is kept out of production.'),
          'remove the seed from production startup/migrations, or create the admin once from the environment with a strong one-off password; change or delete any seeded admin already deployed.', 'try signing in on the live site with the seeded email and password: it must fail.'));
      }
      if (/createsuperuser\b.*--noinput/.test(l) || /DJANGO_SUPERUSER_PASSWORD\s*[:=]\s*[\x27\x22]?\w/.test(l)) {
        out.push(f('HIGH', rel, n, ('Superuser created at deploy time: ' + (excerpt(t, 80))), 'take the password from a secret, never from a file in the repo; or create the admin by hand once.', 'sign in with any default credentials on the live site: must fail.'));
      }

      // ---- beta / invite / maintenance gates
      const gate = l.match(/\b(\w*(?:BETA|EARLY_ACCESS|INVITE_ONLY|INVITE_REQUIRED|REQUIRE_INVITE|WAITLIST|ACCESS_CODE|PREVIEW_MODE|COMING_SOON|MAINTENANCE_MODE|PRIVATE_BETA|isBeta|betaOnly|inviteOnly|earlyAccess|comingSoon|maintenanceMode)\w*)\b\s*[:=]\s*([^;,\n]{1,60})/);
      if (gate && !/^\s*(import|from|export\s+\{)/.test(l)) out.push(f('LOW', rel, n, ('Launch gate \x22' + (gate[1]) + '\x22 = ' + (excerpt(gate[2], 40)) + '.'),
        ('decide its launch value and set ' + (gate[1]) + ' on the host (and remove the gate code once it is permanently open).'), 'sign up as a brand-new user on the live site with no invite.'));
      if (/\b(basicAuth|express-basic-auth|http_basic_authenticate_with)\b/.test(l) || /\bAuthType\s+Basic\b/.test(l)) {
        out.push(f('MEDIUM', rel, n, ('Password gate on the site (staging-style basic auth): ' + (excerpt(t, 70))), 'remove it for the public launch, or scope it to admin paths only.', 'open the live site in a private window: no browser password prompt.'));
      }
      if (isHtml && />\s*(beta|preview|staging|coming soon)\s*</i.test(l)) out.push(f('INFO', rel, n, ('Visible \x22' + (l.match(/>\s*(beta|preview|staging|coming soon)\s*</i)[1]) + '\x22 label in the UI.'), 'remove or reword it if the launch is public.', 'look at the live page.'));

      // ---- secret fallbacks in code
      const fb = l.match(/(getenv|environ\.get|env\.str|config)\s*\(\s*[\x27\x22](\w*(?:SECRET|KEY|TOKEN|PASSWORD|PASS|SALT|PRIVATE|CREDENTIAL)\w*)[\x27\x22]\s*,\s*(?:default\s*=\s*)?[\x27\x22]([^\x27\x22]{4,})[\x27\x22]/)
        || l.match(/process\.env\.(\w*(?:SECRET|KEY|TOKEN|PASSWORD|PASS|SALT|PRIVATE|CREDENTIAL)\w*)\s*(?:\|\||\?\?)\s*[\x27\x22\x60]([^\x27\x22\x60]{4,})[\x27\x22\x60]/);
      if (fb) {
        const name = fb[3] !== undefined ? fb[2] : fb[1];
        const val = fb[3] !== undefined ? fb[3] : fb[2];
        if (!/^(https?:|\/|\.)/.test(val) && !/^(your|change|replace|xxx|<)/i.test(val) || /insecure|secret|changeme|dev|test/i.test(val)) {
          out.push(f('HIGH', rel, n, ('Secret \x22' + name + '\x22 falls back to a value written in the code when the environment variable is missing. Anyone with the repo has it, and a forgotten variable goes unnoticed.'),
            ('remove the fallback so the app fails at startup when ' + name + ' is missing; set a fresh value on the host and rotate the one in the code.'), 'start the app with the variable unset: it should refuse to start. Then check the live value is not the old one.'));
        }
      }
      if (/django-insecure-/.test(l) && !fb) out.push(f('HIGH', rel, n, 'Django \x22insecure\x22 development SECRET_KEY is in the code.', 'read SECRET_KEY from the environment with no fallback; set a new random key on the host.', 'python manage.py check --deploy on the production settings.'));
      if (/cookie\s*:\s*\{[^}]*secure\s*:\s*false/.test(l) || /\bsecure\s*:\s*false\b/.test(l) && /cookie|session/i.test(l)) {
        out.push(f('MEDIUM', rel, n, ('Cookie set with secure: false: ' + (excerpt(t, 70))), 'set secure: true (and trust proxy if behind one) in production.', 'check the cookie in the browser dev tools on the live site shows Secure.'));
      }
    });
  }

  // ---- Django settings that must be set for production
  for (const { rel, text } of djangoSettings) {
    const missing = ['SESSION_COOKIE_SECURE', 'CSRF_COOKIE_SECURE', 'SECURE_SSL_REDIRECT', 'SECURE_HSTS_SECONDS'].filter((k) => !new RegExp(('^\\s*' + k + '\\s*='), 'm').test(text));
    if (missing.length) out.push(f('MEDIUM', rel, undefined, ('Django production switches not set: ' + (missing.join(', ')) + '.'),
      'set them (from the environment) in production settings; SECURE_PROXY_SSL_HEADER too if behind a proxy.', 'run python manage.py check --deploy with production settings: it should report nothing for these.'));
  }

  const notes = ['Each finding is a switch to flip at launch hour. Put them in LAUNCH_DAY.md \x22Before launch\x22 with the confirm step.',
    'Skipped: tests, fixtures, examples, docs and tool config files. Check host environment variables by hand: the code cannot show what is set there.'];
  return { title: 'go-public', findings: out, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
