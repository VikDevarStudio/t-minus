// t-minus extra check: expiry (idea #112, "future failure calendar").
// Lists things in the code that stop working on their own by a date: runtime and
// framework end-of-life, hard-coded deadlines and years, old AI model ids,
// certificate files, and hard-coded token/cookie lifetimes. Sorted by date.
// Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { walk, textFiles, readText, lineOf, excerpt, args, render } from './_lib.mjs';

export const meta = {
  name: 'expiry',
  idea: '#112',
  kind: 'static',
  summary: 'Future failure calendar: runtime end-of-life, hard-coded dates, old AI model ids, cert and token lifetimes',
  usage: 'node tminus.mjs expiry <project-dir> [--today YYYY-MM-DD] [--json]',
};

// End-of-life table, as of 2026-12. Month-only dates use the last day of that month.
// Sources: https://nodejs.org/en/about/previous-releases
//          https://devguide.python.org/versions/
//          https://www.djangoproject.com/download/
const EOL = {
  node: {
    10: '2021-04-30', 12: '2022-04-30', 14: '2023-04-30', 15: '2021-06-01', 16: '2023-09-11', 17: '2022-06-01',
    18: '2025-04-30', 19: '2023-06-01', 20: '2026-04-30', 21: '2024-06-01', 22: '2027-04-30', 23: '2025-06-01',
    24: '2028-04-30', 25: '2026-06-01',
  },
  python: {
    '2.7': '2020-01-01', '3.6': '2021-12-23', '3.7': '2023-06-27', '3.8': '2024-10-07', '3.9': '2025-10-31',
    '3.10': '2026-10-31', '3.11': '2027-10-31', '3.12': '2028-10-31', '3.13': '2029-10-31', '3.14': '2030-10-31',
  },
  django: {
    '2.2': '2022-04-30', '3.0': '2021-04-30', '3.1': '2021-12-31', '3.2': '2024-04-30', '4.0': '2023-04-30',
    '4.1': '2023-12-31', '4.2': '2026-04-30', '5.0': '2025-04-30', '5.1': '2025-12-31', '5.2': '2028-04-30',
    '6.0': '2027-04-30',
  },
};
const EOL_SRC = { node: 'nodejs.org/en/about/previous-releases', python: 'devguide.python.org/versions', django: 'djangoproject.com/download' };

// Model ids that providers have retired or announced for retirement. No dates here on purpose:
// providers move them, so the finding asks for a check on the provider's deprecation page.
const OLD_MODELS = [
  'text-davinci-003', 'text-davinci-002', 'code-davinci-002', 'text-curie-001', 'text-babbage-001', 'text-ada-001',
  'gpt-3.5-turbo', 'gpt-3.5-turbo-16k', 'gpt-3.5-turbo-0301', 'gpt-3.5-turbo-0613', 'gpt-3.5-turbo-1106', 'gpt-3.5-turbo-instruct',
  'gpt-4-0314', 'gpt-4-0613', 'gpt-4-32k', 'gpt-4-vision-preview', 'gpt-4-1106-preview', 'gpt-4-0125-preview', 'gpt-4-turbo-preview',
  'claude-instant-1', 'claude-instant-1.2', 'claude-1', 'claude-2', 'claude-2.0', 'claude-2.1',
  'claude-3-sonnet-20240229', 'claude-3-opus-20240229', 'claude-3-haiku-20240307', 'claude-3-5-sonnet-20240620', 'claude-3-5-sonnet-20241022',
  'gemini-pro', 'gemini-1.0-pro', 'gemini-pro-vision', 'gemini-1.5-pro', 'gemini-1.5-flash', 'text-bison', 'chat-bison',
];
const MODEL_PAGES = { gpt: 'platform.openai.com/docs/deprecations', text: 'platform.openai.com/docs/deprecations', code: 'platform.openai.com/docs/deprecations',
  claude: 'docs.anthropic.com model deprecations page', gemini: 'ai.google.dev Gemini models page', chat: 'cloud.google.com Vertex AI model versions page' };

const DAY = 86400000;
function parseDay(s) { const d = new Date(('' + s + 'T00:00:00Z')); return Number.isNaN(d.getTime()) ? null : d; }
function iso(d) { return d.toISOString().slice(0, 10); }
function sevFor(date, today) {
  const days = Math.round((date - today) / DAY);
  return { days, sev: days < 0 ? 'HIGH' : days <= 90 ? 'MEDIUM' : 'INFO' };
}
function when(days) { return days < 0 ? ('' + (-days) + ' days ago') : days === 0 ? 'today' : ('in ' + days + ' days'); }

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const CODE_EXT = /\.(js|mjs|cjs|jsx|ts|tsx|vue|svelte|astro|py|rb|php|go|rs|java|kt|swift|dart|cs|html|htm|ejs|hbs|njk|liquid|jinja|j2|json|ya?ml|toml|ini|cfg|sql)$/i;
// Seed data, fixtures, tests and migrations hold dates as data, not as deadlines.
const DATA_PATH = /(^|\/)(migrations?|fixtures?|seeds?|seeders|tests?|__tests__|spec|e2e|cypress|mocks?|__mocks__|stories|examples?|samples?|docs?)(\/|$)|\.(test|spec|stories)\.\w+$|(^|\/)(package(-lock)?\.json|tsconfig[\w.-]*\.json|CHANGELOG[\w.]*)$|seed[\w-]*\.\w+$/i;
// AI tool folders (this skill's own scripts included) hold rule lists, not app code.
const TOOL_PATH = /(^|\/)(\.claude|\.cursor|\.t-minus|skills\/t-minus)\//;
const DEADLINE = /(expir|until|valid|deadline|cutoff|cut_off|end(s|_?date|_?at)?\b|ends?_|_end\b|promo|sale|offer|discount|voucher|coupon|launch|trial|before|after|sunset|retire|deprecat|start(s|_?date)?\b|close|open(s|ing)?\b|limit|[<>]=?)/i;

export async function scan(root, opt = {}) {
  const today = opt.today ? parseDay(String(opt.today)) : parseDay(iso(new Date()));
  if (!today) throw new Error(('--today must be YYYY-MM-DD, got ' + opt.today));
  const out = [];
  const add = (f) => out.push(f);

  const runtime = (kind, ver, file, line, how) => {
    const table = EOL[kind];
    let date = table[ver];
    if (!date) {
      // Older than anything in the table: already past end-of-life.
      const keys = Object.keys(table).map(Number).sort((a, b) => a - b);
      if (Number(ver) < keys[0]) date = '2000-01-01';
      else return;
    }
    const d = parseDay(date);
    const { days, sev } = sevFor(d, today);
    const label = { node: 'Node.js', python: 'Python', django: 'Django' }[kind];
    add({ sev, file, line, date: date === '2000-01-01' ? null : date, days,
      what: ('' + label + ' ' + ver + ' (' + how + ') ' + (days < 0 ? 'reached end-of-life' : 'reaches end-of-life') + ' ' + (date === '2000-01-01' ? 'long ago' : ('on ' + date + ', ' + (when(days)))) + '. After that it gets no security fixes, and hosts start refusing it.'),
      fix: ('Move to a supported ' + label + ' release (check ' + (EOL_SRC[kind]) + '), update every place that names the version, and run the tests.') });
  };

  const files = textFiles(root);
  for (const { rel, text } of files) {
    const base = path.posix.basename(rel);
    const lines = text.split('\n');

    // ---- runtime versions
    if (/^(Dockerfile|Containerfile)([.-][\w.-]+)?$/.test(base) || base.endsWith('.Dockerfile')) {
      lines.forEach((l, i) => {
        const m = l.match(/^\s*FROM\s+(?:--\S+\s+)*(?:[\w.-]+\/)*(node|python|django)(?::(\d+)(?:\.(\d+))?)?/i);
        if (!m || !m[2]) return;
        if (m[1].toLowerCase() === 'node') runtime('node', String(Number(m[2])), rel, i + 1, ('Docker base image in ' + base));
        else if (m[1].toLowerCase() === 'python' && m[3]) runtime('python', ('' + (m[2]) + '.' + (m[3])), rel, i + 1, ('Docker base image in ' + base));
      });
    }
    if (base === '.nvmrc' || base === '.node-version') {
      const m = text.trim().match(/^v?(\d+)/);
      if (m) runtime('node', m[1], rel, 1, base);
    }
    if (base === '.python-version' || base === 'runtime.txt') {
      const m = text.trim().match(/(?:python-)?(\d)\.(\d+)/);
      if (m) runtime('python', ('' + (m[1]) + '.' + (m[2])), rel, 1, base);
    }
    if (base === 'package.json') {
      try {
        const e = JSON.parse(text).engines;
        const m = e && typeof e.node === 'string' && e.node.match(/(\d+)/);
        if (m) runtime('node', m[1], rel, lineOf(text, text.indexOf('\x22engines\x22')), ('engines.node \x22' + e.node + '\x22, the lowest version allowed'));
      } catch { /* not JSON */ }
    }
    if (base === 'pyproject.toml') {
      const m = text.match(/^\s*(requires-python|python)\s*=\s*[\x22\x27][^\x22\x27\d]*(\d)\.(\d+)/m);
      if (m) runtime('python', ('' + (m[2]) + '.' + (m[3])), rel, lineOf(text, m.index), ('' + (m[1]) + ' in pyproject.toml, the lowest version allowed'));
      const dj = text.match(/[\x22\x27]?django[\x22\x27]?\s*[=:]?\s*[\x22\x27]?[=~^>]*\s*(\d)\.(\d+)/i);
      if (dj && /django/i.test(dj[0])) runtime('django', ('' + (dj[1]) + '.' + (dj[2])), rel, lineOf(text, dj.index), 'pyproject.toml');
    }
    if (/^requirements([-_.][\w.-]*)?\.txt$/i.test(base)) {
      lines.forEach((l, i) => {
        const m = l.match(/^\s*django\s*(==|~=|>=)\s*(\d)\.(\d+)/i);
        if (m) runtime('django', ('' + (m[2]) + '.' + (m[3])), rel, i + 1, ('' + base + (m[1] === '>=' ? ', lowest version allowed' : '')));
      });
    }
    if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel)) {
      lines.forEach((l, i) => {
        let m = l.match(/node-version:\s*[\x27\x22]?v?(\d+)(?:\.x|\.\d+)*[\x27\x22]?\s*$/);
        if (m) runtime('node', m[1], rel, i + 1, 'CI setup-node');
        m = l.match(/python-version:\s*[\x27\x22]?(\d)\.(\d+)/);
        if (m) runtime('python', ('' + (m[1]) + '.' + (m[2])), rel, i + 1, 'CI setup-python');
        m = l.match(/node-version:\s*\[([^\]]+)\]/);
        if (m) for (const v of m[1].split(',')) { const n = v.match(/(\d+)/); if (n) runtime('node', n[1], rel, i + 1, 'CI test matrix'); }
      });
    }

    if (!CODE_EXT.test(rel) || DATA_PATH.test(rel) || TOOL_PATH.test(rel)) continue;
    if (/\.min\.(js|css)$/.test(rel)) continue;

    lines.forEach((l, i) => {
      if (l.length > 400) return;
      const trimmed = l.trim();
      if (/^(\/\/|#|\*|\/\*|<!--)/.test(trimmed) && !/(©|&copy;|copyright)/i.test(trimmed)) return; // comments
      if (/Generated by Django/.test(l)) return;

      // ---- copyright years
      const cr = l.match(/(?:©|&copy;|\(c\)|copyright)\s*(?:\d{4}\s*[-–]\s*)?(20\d\d)\b/i);
      if (cr) {
        const y = Number(cr[1]);
        const ty = today.getUTCFullYear();
        if (y < ty) add({ sev: 'LOW', file: rel, line: i + 1, date: ('' + y + '-12-31'), days: Math.round((parseDay(('' + y + '-12-31')) - today) / DAY),
          what: ('Copyright year ' + y + ' is out of date; the page looks unmaintained.'), fix: 'Render the year from the current date, or update it as part of each release.' });
        else if (y === ty) {
          const d = parseDay(('' + (ty + 1) + '-01-01')); const { days } = sevFor(d, today);
          if (days <= 90) add({ sev: 'INFO', file: rel, line: i + 1, date: iso(d), days, what: ('Copyright year ' + y + ' goes stale on ' + (iso(d)) + ' (' + (when(days)) + ').'), fix: 'Render the year from the current date.' });
        }
        return;
      }

      // ---- full dates
      const hits = [];
      for (const m of l.matchAll(/\b(20\d\d)[-/.](0[1-9]|1[0-2])[-/.](0[1-9]|[12]\d|3[01])\b/g)) hits.push({ y: +m[1], mo: +m[2], d: +m[3], idx: m.index, raw: m[0] });
      for (const m of l.matchAll(/\b(?:new\s+Date|date|datetime|Date\.UTC)\s*\(\s*(20\d\d)\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})/g)) {
        const js = /Date/.test(m[0]);
        hits.push({ y: +m[1], mo: +m[2] + (js ? 1 : 0), d: +m[3], idx: m.index, raw: m[0] });
      }
      for (const m of l.matchAll(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(20\d\d)\b/gi)) hits.push({ y: +m[3], mo: MONTHS[m[2].toLowerCase()], d: +m[1], idx: m.index, raw: m[0] });
      for (const m of l.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d\d)\b/gi)) hits.push({ y: +m[3], mo: MONTHS[m[1].toLowerCase()], d: +m[2], idx: m.index, raw: m[0] });
      for (const h of hits) {
        if (h.mo < 1 || h.mo > 12 || h.d < 1 || h.d > 31) continue;
        if (!DEADLINE.test(l)) continue; // a date with no deadline wording or comparison is usually data
        if (/(updated|last[\s_-]?modified|effective|published|created|released|version|since|posted)/i.test(l)) continue;
        const d = new Date(Date.UTC(h.y, h.mo - 1, h.d));
        const { days, sev } = sevFor(d, today);
        add({ sev, file: rel, line: i + 1, date: iso(d), days,
          what: ('Hard-coded date ' + (iso(d)) + ' ' + (days < 0 ? 'has passed' : 'is coming') + ' (' + (when(days)) + '): ' + (excerpt(trimmed, 90))),
          fix: 'Move deadlines (promos, cut-offs, launch gates) into config or the database with a test for both sides of the date; remove dead branches whose date has passed.' });
      }

      // ---- bare years in comparisons
      for (const m of l.matchAll(/(getFullYear\(\)|\.year\b|\byear\b|getUTCFullYear\(\))\s*(===?|!==?|<=?|>=?)\s*(20\d\d)\b|\b(20\d\d)\s*(===?|!==?|<=?|>=?)\s*[\w.]*(getFullYear\(\)|\.year\b|\byear\b)/g)) {
        const y = Number(m[3] || m[4]);
        const d = new Date(Date.UTC(y, 11, 31));
        const { days, sev } = sevFor(d, today);
        add({ sev, file: rel, line: i + 1, date: iso(d), days, what: ('Year ' + y + ' is hard-coded in a comparison (' + (when(days)) + ' to the end of that year): ' + (excerpt(trimmed, 90))),
          fix: 'Compare against a configured date or the current year instead of a literal.' });
      }

      // ---- old AI model ids (quoted only)
      for (const m of l.matchAll(/[\x27\x22\x60]((?:gpt|text|code|claude|gemini|chat)-[\w.-]+)[\x27\x22\x60]/g)) {
        const id = m[1];
        if (!OLD_MODELS.includes(id)) continue;
        const page = MODEL_PAGES[id.split('-')[0]];
        add({ sev: 'MEDIUM', file: rel, line: i + 1, date: null, days: null,
          what: ('AI model id \x22' + id + '\x22 is retired or scheduled for retirement. Calls start failing on the provider\x27s shutdown date.'),
          fix: ('Check ' + page + ' for the date and the replacement, move the id to config, and test the feature with the new model.') });
      }

      // ---- hard-coded lifetimes
      const life = lifetime(l);
      if (life) {
        const long = life.seconds >= 30 * 86400 && /(session|token|jwt|refresh|cookie|remember|otp|reset|link)/i.test(l);
        add({ sev: long ? 'LOW' : 'INFO', file: rel, line: i + 1, date: null, days: null,
          what: ('Hard-coded lifetime ' + life.text + ' (' + (human(life.seconds)) + '): ' + (excerpt(trimmed, 80))),
          fix: long ? 'Long-lived sessions or tokens stay valid long after a device is lost. Shorten it or add rotation and a way to sign out everywhere; put it in config.' : 'Fine if intended. Put it in config and note it in the time machine clock table.' });
      }
    });
  }

  // ---- certificate files: real expiry dates
  for (const rel of walk(root)) {
    if (!/\.(pem|crt|cer)$/i.test(rel) || /(^|\/)(node_modules|\.git)\//.test(rel)) continue;
    const t = readText(root, rel);
    if (!t) continue;
    const blocks = t.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
    for (const b of blocks) {
      try {
        const c = new crypto.X509Certificate(b);
        const d = new Date(c.validTo);
        const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        const { days, sev } = sevFor(day, today);
        add({ sev, file: rel, date: iso(day), days, what: ('Certificate ' + (excerpt(c.subject.replace(/\n/g, ', '), 60)) + ' expires ' + (iso(day)) + ' (' + (when(days)) + ').'),
          fix: 'Renew it before that date and set a reminder or automatic renewal (for example certbot or the host\x27s managed certificates).' });
      } catch { /* not parseable */ }
    }
  }

  out.sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || String(a.date).localeCompare(String(b.date)));
  const dated = out.filter((f) => f.date);
  const notes = [('Today is taken as ' + (iso(today)) + (opt.today ? ' (from --today)' : '') + '. Past dates are HIGH, within 90 days MEDIUM, later INFO.'),
    'End-of-life table as of 2026-12, from nodejs.org/en/about/previous-releases, devguide.python.org/versions and djangoproject.com/download. Re-check dates there before reporting.'];
  if (dated.length) notes.push(('Calendar: ' + (dated.map((f) => ('' + f.date + ' (' + (f.days >= 0 ? '+' : '') + f.days + 'd) ' + f.file + (f.line ? (':' + f.line) : ''))).join(' | '))));
  notes.push('Skipped as data: dates in migrations, seeds, fixtures, tests, docs and examples. Not covered: domain and API-key expiry, provider contract end dates, free-tier end dates.');
  return { title: 'expiry', findings: out, notes };
}

function lifetime(l) {
  let m = l.match(/\b(SESSION_COOKIE_AGE|PASSWORD_RESET_TIMEOUT|ACCESS_TOKEN_LIFETIME|REFRESH_TOKEN_LIFETIME|JWT_EXPIRATION_DELTA|maxAge|max_age|expiresIn|expires_in|ttl|TTL|TOKEN_TTL|tokenTtl)\b[\x27\x22]?\s*[:=]\s*([^,;)}\n]+)/);
  if (!m) m = l.match(/\b(timedelta)\s*\(([^)]*)\)/);
  if (!m) return null;
  if (m[1] === 'timedelta' && !/(expir|session|token|lifetime|ttl|valid|cookie|otp|reset)/i.test(l)) return null;
  const expr = m[2].trim();
  const secs = toSeconds(m[1], expr);
  if (secs == null || secs <= 0) return null;
  return { text: ('' + (m[1]) + ' = ' + (excerpt(expr, 40))), seconds: secs };
}

function toSeconds(key, expr) {
  const s = expr.replace(/[\x27\x22\x60]/g, '').trim();
  let m = s.match(/^(\d+(?:\.\d+)?)\s*(s|m|h|d|w|y|sec|secs|seconds?|mins?|minutes?|hours?|days?|weeks?|years?)$/i);
  if (m) {
    const u = m[2].toLowerCase()[0];
    const mult = { s: 1, m: 60, h: 3600, d: 86400, w: 604800, y: 31536000 }[u];
    return Number(m[1]) * mult;
  }
  if (key === 'timedelta') {
    let total = 0; let any = false;
    for (const p of s.matchAll(/(weeks|days|hours|minutes|seconds)\s*=\s*(\d+(?:\.\d+)?)/g)) {
      any = true; total += Number(p[2]) * { weeks: 604800, days: 86400, hours: 3600, minutes: 60, seconds: 1 }[p[1]];
    }
    return any ? total : null;
  }
  if (/^[\d\s*+.()]+$/.test(s)) {
    // Sums of products only (60 * 60 * 24 * 365); anything else is left alone.
    const flat = s.replace(/[()\s]/g, '');
    if (!/^[\d.*+]+$/.test(flat)) return null;
    const v = flat.split('+').reduce((sum, term) => sum + term.split('*').reduce((p, x) => p * Number(x), 1), 0);
    if (!Number.isFinite(v)) return null;
    // JavaScript cookie maxAge and similar are in milliseconds.
    if (/^(maxAge)$/.test(key) && v >= 1000) return v / 1000;
    return v;
  }
  return null;
}

function human(sec) {
  if (sec >= 86400 * 365) return ('' + (+(sec / (86400 * 365)).toFixed(1)) + ' years');
  if (sec >= 86400) return ('' + (+(sec / 86400).toFixed(1)) + ' days');
  if (sec >= 3600) return ('' + (+(sec / 3600).toFixed(1)) + ' hours');
  if (sec >= 60) return ('' + (+(sec / 60).toFixed(1)) + ' minutes');
  return ('' + sec + ' seconds');
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  if (opt.today && !parseDay(String(opt.today))) { process.stderr.write('--today must be YYYY-MM-DD\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
