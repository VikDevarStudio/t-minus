// t-minus extra check: builder-fingerprint (idea #262, "which builder or starter made this?").
// Looks for public, verifiable markers left by AI app builders, starters and coding
// assistants (a dev dependency, a config folder, a metadata key), prints each with the
// file, then prints a "check first" list tied to the detected STACK. It never claims a
// builder has a flaw: these are things common in apps built this way, to check first.
// A few stack checks are confirmed statically (open Firebase rules, a Supabase table
// without row level security in migrations, secret-looking public env names). Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, walk, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'builder-fingerprint',
  idea: '#262',
  kind: 'static',
  summary: 'Markers of the AI builder / starter / stack that made the app, and a stack-based "check first" list',
  usage: 'node tminus.mjs builder-fingerprint <project-dir> [--json]',
};

const readJSON = (root, rel) => { try { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); } catch { return null; } };
const SECRETY = /SECRET|PRIVATE|SERVICE_?ROLE|SERVICE_?KEY|PASSWORD|PASSWD|ADMIN_?KEY|OPENAI|ANTHROPIC|STRIPE_?SECRET|SK_LIVE|WEBHOOK_?SECRET|DATABASE_?URL|DB_?PASS|JWT/;

const CHECKS = {
  supabase: ['Row level security is enabled on every table, with policies that compare auth.uid() to the owner column (test with a second account and with no session).', 'No service_role key anywhere in client code or a public env var; it skips every RLS policy.', 'Storage buckets: private unless meant public, with policies per user folder.', 'Edge functions check the caller\x27s JWT before acting.'],
  firebase: ['Firestore / Realtime Database / Storage rules are not open (no allow read, write: if true, no test-mode date rule) and check request.auth.uid against the document owner.', 'App Check or rate limits on callable functions that cost money.', 'Admin SDK credentials only on the server.'],
  nextjs: ['Every server action (\x27use server\x27) checks the session itself; being called from a protected page is not protection.', 'middleware.ts matcher: list which paths it skips (api, _next, static) and make sure no private route falls in a gap.', 'Route handlers in app/api check auth; NEXT_PUBLIC_ variables hold nothing secret.'],
  vite: ['VITE_ variables are bundled into the browser: nothing secret in them (paid API keys, service keys).', 'All authorization lives on the server or in database rules, not in React route guards.'],
  expo: ['EXPO_PUBLIC_ variables and app.json extra ship inside the app: nothing secret.', 'Tokens kept in secure storage, not AsyncStorage.', 'Deep links and OAuth redirects validated.'],
  t3: ['tRPC: every procedure that touches user data is a protectedProcedure and filters by ctx.session.user.id.', 'Prisma queries by id also filter by owner.'],
  express: ['Auth middleware order: routes declared before app.use(auth) are public.', 'Each :id route filters by the signed-in user (run the auth-chain helper).'],
  django: ['DEFAULT_PERMISSION_CLASSES is not AllowAny; csrf_exempt only on signed webhooks.', 'DEBUG off and SECRET_KEY from the environment in production settings.'],
  shadcn: ['UI kits look finished: check empty, loading and error states actually exist (run the ux pass).'],
};

export async function scan(root) {
  const files = walk(root);
  const has = (re) => files.find((f) => re.test(f));
  const pj = readJSON(root, 'package.json') || {};
  const deps = { ...(pj.dependencies || {}), ...(pj.devDependencies || {}) };
  const markers = []; const stack = new Set();
  const mark = (who, file, what, st) => { markers.push({ who, file, what }); for (const s of st || []) stack.add(s); };
  // Builders and starters
  if (deps['lovable-tagger']) mark('Lovable', 'package.json', 'lovable-tagger dev dependency', ['vite']);
  const bolt = has(/^\.bolt\//); if (bolt) mark('Bolt', bolt, '.bolt folder', []);
  const repl = has(/^(\.replit|replit\.nix)$/); if (repl) mark('Replit', repl, 'Replit config file', []);
  if (/^my-v0-project$/.test(pj.name || '')) mark('v0 (likely)', 'package.json', 'package name my-v0-project', ['nextjs']);
  if (pj.ct3aMetadata) mark('create-t3-app', 'package.json', 'ct3aMetadata key', ['t3', 'nextjs']);
  for (const d of Object.keys(deps)) if (/^@base44\//.test(d)) mark('Base44 (likely)', 'package.json', d + ' dependency', []);
  const idx = has(/^\.idx\/dev\.nix$/); if (idx) mark('Firebase Studio / Project IDX (likely)', idx, '.idx/dev.nix', []);
  const comp = files.find((f) => /(^|\/)components\.json$/.test(f));
  if (comp && /ui\.shadcn\.com/.test(fs.readFileSync(path.join(root, comp), 'utf8'))) mark('shadcn/ui', comp, 'components.json with the shadcn schema', ['shadcn']);
  if (deps['react-scripts']) mark('Create React App', 'package.json', 'react-scripts dependency', ['vite']);
  // AI coding assistant configs (signals only)
  for (const f of files.filter((x) => /^(\.cursorrules|\.cursor\/rules\/[^/]+|\.windsurfrules|CLAUDE\.md|AGENTS\.md|\.github\/copilot-instructions\.md|\.aider[\w.]*|\.clinerules)$/.test(x)).slice(0, 5)) mark('AI coding assistant config', f, 'assistant instructions file', []);
  // Stacks
  if (deps['@supabase/supabase-js'] || deps['@supabase/ssr'] || has(/^supabase\/config\.toml$/)) mark('Supabase', deps['@supabase/supabase-js'] ? 'package.json' : 'supabase/config.toml', 'Supabase client or project folder', ['supabase']);
  const fb = has(/^(firebase\.json|\.firebaserc|firestore\.rules|database\.rules\.json|storage\.rules)$/); if (fb || deps.firebase) mark('Firebase', fb || 'package.json', 'Firebase config or SDK', ['firebase']);
  if (deps.next) mark('Next.js', 'package.json', 'next dependency', ['nextjs']);
  if (deps.vite && !stack.has('nextjs')) mark('Vite', 'package.json', 'vite dependency', ['vite']);
  const appJson = readJSON(root, 'app.json');
  if (deps.expo || (appJson && appJson.expo)) mark('Expo', deps.expo ? 'package.json' : 'app.json', 'Expo SDK or app.json expo key', ['expo']);
  if (deps.express) mark('Express', 'package.json', 'express dependency', ['express']);
  const mp = has(/(^|\/)manage\.py$/); if (mp) mark('Django', mp, 'manage.py', ['django']);

  const findings = [];
  const code = textFiles(root, (r) => /\.(m?js|cjs|jsx|tsx?|vue|svelte|astro|json|rules|sql|toml)$/.test(r) && !/(^|\/)(scripts\/extras|tests?)\//.test(r));
  // Firebase rules wide open
  for (const f of code.filter((x) => /(^|\/)(firestore|storage)\.rules$/.test(x.rel))) {
    const m = /allow\s+(read|write|read,\s*write)\s*:\s*if\s+(true|request\.time\s*<\s*timestamp)/.exec(f.text);
    if (m) findings.push({ sev: 'HIGH', file: f.rel, line: lineOf(f.text, m.index), what: 'Security rules allow access to everyone (' + m[0].slice(0, 60) + '). Anyone with the project id can read or write this data.', fix: 'Write rules that require request.auth != null and match request.auth.uid to the owner field; test them with the emulator for anonymous, owner and other-user cases.' });
  }
  for (const f of code.filter((x) => /(^|\/)database\.rules\.json$/.test(x.rel))) {
    const m = /\x22\.(read|write)\x22\s*:\s*(true|\x22true\x22)/.exec(f.text);
    if (m) findings.push({ sev: 'HIGH', file: f.rel, line: lineOf(f.text, m.index), what: 'Realtime Database rule "' + m[0] + '" opens the data to everyone.', fix: 'Use auth != null and $uid === auth.uid rules per path; test with the emulator.' });
  }
  // Supabase migrations: tables without RLS
  const sql = code.filter((x) => /(^|\/)supabase\/migrations\/.*\.sql$/.test(x.rel));
  if (sql.length) {
    const all = sql.map((x) => x.text).join('\n');
    for (const f of sql) for (const m of f.text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?\x22?(\w+)\x22?/gi)) {
      if (!new RegExp('alter\\s+table\\s+(?:public\\.)?\\x22?' + m[1] + '\\x22?\\s+enable\\s+row\\s+level\\s+security', 'i').test(all)) findings.push({ sev: 'HIGH', file: f.rel, line: lineOf(f.text, m.index), what: 'Table ' + m[1] + ' is created without row level security in the migrations. With RLS off, the public anon key can read and write every row.', fix: 'ALTER TABLE ' + m[1] + ' ENABLE ROW LEVEL SECURITY; add policies using auth.uid(); prove with the anon key and a second user that other rows are refused.' });
    }
  }
  // service_role in client code, secret-looking public env names
  for (const f of code.filter((x) => /\.(m?js|cjs|jsx|tsx?|vue|svelte|astro)$/.test(x.rel))) {
    const client = /(^|\/)(src|app|pages|components|public|client|frontend)\//.test(f.rel) && !/(^|\/)(api|server)\//.test(f.rel) && !/[\x27\x22]use server[\x27\x22]/.test(f.text);
    for (const m of f.text.matchAll(/\b(?:process\.env\.|import\.meta\.env\.)?((?:NEXT_PUBLIC|VITE|EXPO_PUBLIC|REACT_APP|PUBLIC|NUXT_PUBLIC)_\w+)/g)) {
      if (SECRETY.test(m[1])) findings.push({ sev: 'HIGH', file: f.rel, line: lineOf(f.text, m.index), what: 'Public env variable ' + m[1] + ' has a secret-looking name. Anything with this prefix is bundled into the browser or app for everyone to read.', fix: 'Move the value to a server-only variable, call the service from the server, and rotate the key if it was ever built into a bundle.' });
    }
    if (client) { const m = /service_role|SERVICE_ROLE/.exec(f.text); if (m) findings.push({ sev: 'HIGH', file: f.rel, line: lineOf(f.text, m.index), what: 'Supabase service_role mentioned in client code. That key skips every row level security policy.', fix: 'Use only the anon key in the browser; keep service_role on the server or in edge functions, and rotate it if it shipped.' }); }
  }
  // Next.js middleware matcher
  const mw = code.find((x) => /^(src\/)?middleware\.(t|j)s$/.test(x.rel));
  if (mw) { const m = /matcher\s*:\s*(\[[^\]]*\]|[\x27\x22][^\x27\x22]*[\x27\x22])/.exec(mw.text); if (m) findings.push({ sev: 'INFO', file: mw.rel, line: lineOf(mw.text, m.index), what: 'Middleware only runs for matcher ' + m[1].replace(/\s+/g, ' ').slice(0, 120) + '. Every path outside it gets no middleware protection.', fix: 'List the private routes and API routes and confirm each is matched, or check auth inside each handler too.' }); }

  const seenM = new Set();
  const notes = markers.filter((m) => { const k = m.who + m.file; if (seenM.has(k)) return false; seenM.add(k); return true; }).map((m) => 'marker: ' + m.who + ' - ' + m.what + ' (' + m.file + ')');
  if (!markers.length) notes.push('No builder, starter or stack markers found.');
  for (const s of stack) for (const c of CHECKS[s] || []) notes.push('check first [' + s + ']: ' + c);
  notes.push('Markers say how the app was probably made, never that it has a flaw. The check-first items are common in apps built this way: prove each on a local copy.');
  return { title: 'builder-fingerprint', findings, notes, markers, stack: [...stack] };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
