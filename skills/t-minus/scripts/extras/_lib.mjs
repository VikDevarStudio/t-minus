// Shared helpers for t-minus extra checks. Zero dependencies, Node 18 or newer.
// Every extra check reads files only, unless its meta says kind: 'live'
// (live checks send requests to an app on this computer, loopback addresses only).

import fs from 'node:fs';
import path from 'node:path';

export const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit',
  'coverage', 'vendor', '.venv', 'venv', '__pycache__', '.turbo', '.cache', 'Pods',
  '.expo', '.t-minus', 'site-packages',
]);
export const TEXT_EXT = new Set([
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.vue', '.svelte', '.astro', '.py', '.rb',
  '.php', '.go', '.rs', '.java', '.kt', '.swift', '.dart', '.cs', '.sql', '.prisma', '.graphql',
  '.html', '.htm', '.ejs', '.hbs', '.njk', '.liquid', '.md', '.mdx', '.txt', '.json', '.jsonc',
  '.yml', '.yaml', '.toml', '.ini', '.xml', '.csv', '.sh', '.css', '.scss', '.rules', '.cfg',
  '.webmanifest', '.svg', '.jinja', '.j2',
]);
const LOCKFILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'poetry.lock', 'Gemfile.lock', 'composer.lock', 'Cargo.lock']);
const MAX_BYTES = 1_500_000;

// t-minus's own files (its rule lists and test data) are never part of the app being checked.
export const TOOL_DIR = /(^|\/)(\.t-minus|skills\/t-minus)$/;
const SELF_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');

export function walk(root) {
  const out = [];
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const r = rel ? ('' + rel + '/' + e.name) : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !TOOL_DIR.test(r) && path.resolve(root, r) !== SELF_DIR) stack.push(r); } else if (e.isFile()) out.push(r);
    }
  }
  return out.sort();
}

export function isText(rel) {
  const base = path.basename(rel);
  if (LOCKFILES.has(base)) return false;
  if (/^\.env(?:\.|$)/.test(base)) return false; // env files hold secrets: never opened
  if (TEXT_EXT.has(path.extname(rel).toLowerCase())) return true;
  return ['Dockerfile', 'Procfile', 'Makefile', '.nvmrc', '.node-version', '.python-version', 'runtime.txt', 'requirements.txt'].includes(base);
}

export function readText(root, rel) {
  try {
    const abs = path.join(root, rel);
    if (fs.statSync(abs).size > MAX_BYTES) return null;
    return lf(fs.readFileSync(abs, 'utf8'));
  } catch { return null; }
}

// Windows checkouts (core.autocrlf) end lines with CR LF; helpers match on LF, so read both the same.
export function lf(text) { return typeof text === 'string' ? text.replace(/\r\n?/g, '\n') : text; }

export function textFiles(root, filter = () => true) {
  const out = [];
  for (const rel of walk(root)) {
    if (!isText(rel) || !filter(rel)) continue;
    const text = readText(root, rel);
    if (text != null) out.push({ rel, text });
  }
  return out;
}

export function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

export function excerpt(s, n = 110) {
  const flat = String(s).replace(/\s+/g, ' ').trim();
  return flat.length > n ? ('' + (flat.slice(0, n)) + '...') : flat;
}

export function args(argv) {
  const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { opt[k] = next; i++; } else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

export function assertLoopback(u) {
  const url = new URL(u);
  const h = url.hostname.replace(/^\[|\]$/g, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(h) && !/^127\./.test(h)) {
    throw new Error(('' + u + ' is not on this computer. Live extra checks only send requests to localhost or 127.x addresses.'));
  }
  return url;
}

// Every request a live check sends must stay on the app the owner named. A
// route path such as //other.host/x, or a full http address in a route list,
// login block or --path, would otherwise send cookies, tokens and passwords to
// another machine. Resolve each path against the base and refuse any other
// origin before the request goes out.
export function sameOrigin(p, base) {
  const b = base instanceof URL ? base : new URL(String(base));
  const u = new URL(String(p), b);
  if (u.origin !== b.origin) throw new Error(('refusing ' + u.origin + ': live extra checks only send requests to ' + b.origin + ', the app named in --base.'));
  return u;
}

const SEV_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };

// result = { title, findings: [{ sev, file, line, what, fix }], notes: [string] }
export function render(result, json) {
  const findings = [...(result.findings || [])].sort((a, b) => (SEV_ORDER[a.sev] ?? 9) - (SEV_ORDER[b.sev] ?? 9));
  if (json) { process.stdout.write(('' + (JSON.stringify({ ...result, findings }, null, 2)) + '\n')); return findings.length ? 2 : 0; }
  const lines = [('' + result.title + ': ' + findings.length + ' finding' + (findings.length === 1 ? '' : 's'))];
  for (const f of findings) {
    const where = f.file ? (' ' + f.file + (f.line ? (':' + f.line) : '')) : '';
    lines.push(('  [' + f.sev + ']' + where + '  ' + f.what));
    if (f.fix) lines.push(('      fix: ' + f.fix));
  }
  for (const n of result.notes || []) lines.push(('  note: ' + n));
  process.stdout.write(('' + (lines.join('\n')) + '\n'));
  return findings.some((f) => f.sev !== 'INFO') ? 2 : 0;
}
