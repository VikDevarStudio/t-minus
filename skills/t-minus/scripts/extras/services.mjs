// t-minus extra check: services (idea #27, "monorepo and multi-service seams").
// Finds each service in the repo (folders with their own package.json, requirements,
// pyproject, go.mod or Dockerfile, and docker-compose services), then the seams between
// them: internal URLs one service calls on another, user-id headers trusted without a
// signature check, the same database URL or env var shared by several services, and
// internal/admin services or databases published on public ports. Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { args, render, walk, readText, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'services',
  idea: '#27',
  kind: 'static',
  summary: 'Monorepo / multi-service map: services, internal URLs, trusted user-id headers, shared databases, internal APIs on public ports',
  usage: 'node tminus.mjs services <project-dir> [--json]',
};

const MANIFEST = /^(package\.json|requirements\.txt|pyproject\.toml|go\.mod|Dockerfile|Gemfile|composer\.json|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?)$/;
const TRUST_HDR = /(?:headers\s*\[\s*[\x27\x22]|headers\.get\(\s*[\x27\x22]|req\.get\(\s*[\x27\x22]|req\.header\(\s*[\x27\x22]|getHeader\(\s*[\x27\x22]|headers\.)(x-(?:user|auth|internal|remote|forwarded|account|tenant|admin)[-_]?(?:id|user|email|role|name)?|x-userid|x_user_id)\b|META(?:\.get\(\s*|\[\s*)[\x27\x22](HTTP_X_(?:USER|AUTH|INTERNAL|REMOTE|FORWARDED_USER|ACCOUNT|TENANT|ADMIN)\w*)/gi;
const VERIFY = /createHmac|hmac\.|compare_digest|timingSafeEqual|jwt\.verify|jwtVerify|verify_signature|verifySignature|mtls|client_?cert|X-Signature|x-signature|signed_?token|itsdangerous|TokenAuthentication/i;
const DB_ENV = /\b(DATABASE_URL|DB_URL|DB_HOST|POSTGRES_\w+|MYSQL_\w+|MONGO(?:DB)?_URI|MONGO_URL|REDIS_URL|SUPABASE_SERVICE_ROLE_KEY|DB_PASSWORD|SQLALCHEMY_DATABASE_URI)\b/;
const DB_PORTS = { 5432: 'Postgres', 3306: 'MySQL', 27017: 'MongoDB', 6379: 'Redis', 9200: 'Elasticsearch', 11211: 'Memcached', 5672: 'RabbitMQ', 15672: 'RabbitMQ admin', 8086: 'InfluxDB' };

// Small reader for the parts of docker-compose we need (services, ports, environment).
export function parseCompose(text) {
  const out = {}; const lines = text.split(/\r?\n/); let inServices = false; let svc = null; let svcInd = -1;
  for (const raw of lines) {
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    const ind = /^\s*/.exec(raw)[0].length; const l = raw.trim();
    if (ind === 0) { inServices = /^services\s*:/.test(l); svc = null; continue; }
    if (!inServices) continue;
    if (svcInd < 0 || ind <= svcInd) { const m = /^([\w.-]+)\s*:\s*$/.exec(l); if (m) { svcInd = ind; svc = out[m[1]] = { ports: [], env: {}, build: null, image: null }; continue; } }
    if (!svc) continue;
    const kv = /^([\w-]+)\s*:\s*(.*)$/.exec(l);
    const val = kv ? kv[2].replace(/^[\x27\x22]|[\x27\x22]$/g, '') : '';
    if (svc._ki == null) svc._ki = ind;
    if (kv && ind === svc._ki) {
      svc._k = kv[1];
      if (kv[1] === 'image') svc.image = val;
      if (kv[1] === 'build' && val) svc.build = val;
      if (kv[1] === 'ports' && val.startsWith('[')) svc.ports.push(...val.replace(/[[\]\x27\x22]/g, '').split(',').map((x) => x.trim()).filter(Boolean));
      continue;
    }
    const item = /^-\s*[\x27\x22]?([^\x27\x22]*)[\x27\x22]?$/.exec(l);
    if (item && svc._k === 'ports') svc.ports.push(item[1].trim());
    else if (item && svc._k === 'environment') { const [k, ...v] = item[1].split('='); svc.env[k.trim()] = v.join('=').trim(); }
    else if (kv && svc._k === 'environment') svc.env[kv[1]] = val;
    else if (kv && svc._k === 'build' && kv[1] === 'context') svc.build = val;
  }
  for (const s of Object.values(out)) { delete s._k; delete s._ki; }
  return out;
}

export async function scan(root) {
  const files = walk(root); const findings = []; const notes = [];
  // services from manifests
  const dirs = new Map();
  for (const f of files) {
    const base = path.posix.basename(f); const dir = path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f);
    if (!MANIFEST.test(base) || dir.split('/').length > 3 || /(^|\/)(docs?|examples?|fixtures?|tests?|scripts\/extras)(\/|$)/.test(dir)) continue;
    if (!dirs.has(dir)) dirs.set(dir, new Set()); dirs.get(dir).add(base);
  }
  let rootPj = null; try { rootPj = JSON.parse(readText(root, 'package.json') || 'null'); } catch { /* none */ }
  if (dirs.has('') && rootPj && rootPj.workspaces && dirs.size > 1 && !dirs.get('').has('Dockerfile')) dirs.delete('');
  // compose
  const composeFile = files.find((f) => /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(path.posix.basename(f)) && f.split('/').length <= 2);
  const compose = composeFile ? parseCompose(readText(root, composeFile) || '') : {};
  const svcNames = Object.keys(compose);
  const services = [...dirs.keys()].map((d) => ({ dir: d || '.', kind: [...dirs.get(d)].join(', ') }));
  notes.push('Services: ' + (services.map((s) => s.dir + ' (' + s.kind + ')').join('; ') || 'none found') + (svcNames.length ? '. Compose services (' + composeFile + '): ' + svcNames.map((n) => n + (compose[n].ports.length ? ' ports ' + compose[n].ports.join(',') : '')).join('; ') : '') + '.');
  const multi = services.length > 1 || svcNames.length > 1;
  if (!multi) notes.push('Single service: no service-to-service seams to map beyond the header and port checks below.');
  const svcOf = (rel) => { let best = '.'; for (const s of services) if (s.dir !== '.' && (rel === s.dir || rel.startsWith(s.dir + '/')) && s.dir.length > best.length) best = s.dir; return best; };
  const code = textFiles(root, (r) => /\.(m?js|cjs|ts|tsx|py|go|rb|php|ya?ml|toml|json)$/.test(r) && !/(^|\/)(scripts\/extras|tests?|__tests__|node_modules|public|static|dist)\//.test(r) && !/package(-lock)?\.json$/.test(r));
  // trusted user-id headers
  for (const { rel, text } of code) {
    if (!/\.(m?js|cjs|ts|tsx|py|go|rb|php)$/.test(rel)) continue;
    for (const m of text.matchAll(TRUST_HDR)) {
      const h = (m[1] || m[2]).toLowerCase(); if (/forwarded-for|forwarded_for|forwarded-proto|forwarded-host/.test(h)) continue;
      if (VERIFY.test(text)) continue;
      findings.push({ sev: 'HIGH', file: rel, line: lineOf(text, m.index), what: 'Reads the identity header ' + (m[1] || m[2]) + ' with no signature check in this file. Anyone who can reach this service can claim to be any user by sending the header.', fix: 'Have the calling service send a signed token (HMAC over the user id and a timestamp, or a short-lived JWT, or mTLS) and verify it here; strip these headers at the public proxy; prove a request from outside with a forged header is refused.' });
      break;
    }
  }
  // internal URLs between services
  const urls = [];
  for (const { rel, text } of code) {
    for (const m of text.matchAll(/https?:\/\/([a-z][\w-]*)(?::(\d+))?(\/[\w\/.-]*)?/gi)) {
      const host = m[1].toLowerCase();
      if (svcNames.includes(host) || (/^(localhost|127\.0\.0\.1)$/.test(host) && m[2] && multi) || /internal|\.svc|\.local$/.test(host)) urls.push({ rel, line: lineOf(text, m.index), url: m[0], from: svcOf(rel) });
    }
    for (const m of text.matchAll(/\b([A-Z][A-Z0-9_]*(?:SERVICE|INTERNAL|WORKER)_?(?:URL|HOST|ENDPOINT|BASE))\b/g)) urls.push({ rel, line: lineOf(text, m.index), url: m[1] + ' (env)', from: svcOf(rel) });
  }
  const uniq = [...new Map(urls.map((u) => [u.from + u.url, u])).values()];
  if (uniq.length) notes.push('Internal calls: ' + uniq.slice(0, 10).map((u) => u.from + ' -> ' + u.url + ' (' + u.rel + ':' + u.line + ')').join('; ') + (uniq.length > 10 ? '; ' + (uniq.length - 10) + ' more' : '') + '. Each needs service-to-service auth, not just a private network.');
  for (const u of uniq.filter((x) => /^http:\/\//.test(x.url) && !/localhost|127\.0\.0\.1/.test(x.url) && /\.(internal|svc|local)\b|cluster/.test(x.url)).slice(0, 3)) findings.push({ sev: 'LOW', file: u.rel, line: u.line, what: 'Plain-HTTP internal call ' + u.url + '. Traffic between services is readable by anything else on that network.', fix: 'Use TLS or a service mesh for internal traffic, plus a service credential.' });
  // shared databases
  const dbUse = new Map();
  for (const { rel, text } of code) for (const m of text.matchAll(new RegExp(DB_ENV.source, 'g'))) { if (!dbUse.has(m[1])) dbUse.set(m[1], new Set()); dbUse.get(m[1]).add(svcOf(rel)); }
  for (const [n, s] of Object.entries(compose)) for (const [k, v] of Object.entries(s.env)) if (DB_ENV.test(k)) { const key = k + '=' + v; if (!dbUse.has(key)) dbUse.set(key, new Set()); dbUse.get(key).add('compose:' + n); }
  for (const [k, set] of dbUse) if (set.size > 1 && multi) findings.push({ sev: 'MEDIUM', file: composeFile || [...set][0], what: 'The same database setting ' + k.replace(/=.*/, '') + ' is used by ' + set.size + ' services (' + [...set].join(', ') + '). A bug or breach in one reaches the other\x27s data, and their migrations can collide.', fix: 'Give each service its own database user with only the tables it needs (or its own schema), and route cross-service reads through an API.' });
  // public ports
  for (const [n, s] of Object.entries(compose)) for (const p of s.ports) {
    const parts = p.split(':'); const cont = Number((parts[parts.length - 1] || '').replace(/\/.*/, '')); const bound = parts.length === 3 ? parts[0] : parts.length === 2 ? '0.0.0.0' : '';
    if (!bound || /^127\.|^localhost$/.test(bound)) continue;
    const img = (s.image || '') + ' ' + n;
    if (DB_PORTS[cont] || /postgres|mysql|mariadb|mongo|redis|elastic/i.test(img)) findings.push({ sev: 'HIGH', file: composeFile, what: 'Compose service ' + n + ' publishes ' + (DB_PORTS[cont] || 'a database') + ' port ' + p + ' on all interfaces. On a server this puts the database on the internet.', fix: 'Remove the ports entry (services reach it by name on the compose network) or bind it to 127.0.0.1:' + cont + ' for local tools only.' });
    else if (/admin|internal|worker|manage|metrics|debug|queue|flower|pgadmin|adminer|mailhog|mailpit/i.test(n)) findings.push({ sev: 'MEDIUM', file: composeFile, what: 'Internal service ' + n + ' publishes port ' + p + ' on all interfaces.', fix: 'Do not publish internal or admin services; reach them through an SSH tunnel or VPN, or bind to 127.0.0.1, and put auth in front.' });
  }
  // internal routes inside a service that the public can reach
  for (const { rel, text } of code) {
    const m = /\.(?:get|post|put|patch|delete|use)\(\s*[\x27\x22](\/(?:internal|_internal|private)\/?[^\x27\x22]*)|path\(\s*[\x27\x22]((?:internal|_internal|private)\/[^\x27\x22]*)/.exec(text);
    if (m && !VERIFY.test(text)) findings.push({ sev: 'MEDIUM', file: rel, line: lineOf(text, m.index), what: 'Route ' + (m[1] || m[2]) + ' looks internal but lives in a service that serves public traffic, with no service credential check in this file.', fix: 'Move internal routes to a port or service that is not published, or require a service token on them; prove a request from outside is refused.' });
  }
  notes.push('Lead list. For each seam, prove on a local copy (docker compose up on your machine) that a request from outside the internal network, or with a forged identity header, is refused.');
  return { title: 'services', findings, notes, services, compose: Object.fromEntries(Object.entries(compose).map(([k, v]) => [k, { ports: v.ports, image: v.image }])) };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
