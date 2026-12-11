// t-minus extra check: standards (idea #15, "map findings to standards").
// Adds standard references to each finding in the ledger (or in the JSON output
// of 'extras all'): OWASP Top 10:2025, OWASP ASVS 5.0 chapter, WCAG 2.2 success
// criterion, GDPR article and Indonesia's UU PDP (Law 27 of 2022).
// The mapping is keyword-based: it suggests references, a person confirms them.
// Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';

export const meta = {
  name: 'standards',
  idea: '#15',
  kind: 'tool',
  summary: 'Suggest OWASP Top 10:2025, ASVS 5.0, WCAG 2.2, GDPR and UU PDP references for each finding in the ledger',
  usage: 'node tminus.mjs standards [project-dir] [--ledger .t-minus/ledger.json | --from extras.json] [--markdown] [--json]',
};

// Names as published. Sources (read 2026-12-11):
//   https://top10.owasp.org/2025/   (OWASP Top 10:2025)
//   https://cheatsheetseries.owasp.org/IndexASVS.html   (ASVS 5.0.x chapters)
//   https://www.w3.org/TR/WCAG22/   (WCAG 2.2 success criteria)
//   https://eur-lex.europa.eu/eli/reg/2016/679/oj   (GDPR)
//   UU PDP: Law 27 of 2022 at peraturan.bpk.go.id. Only Art. 46 was checked against the text;
//   the other UU PDP articles are marked "check" and need a person to confirm them.
const OWASP = {
  A01: 'A01:2025 Broken Access Control', A02: 'A02:2025 Security Misconfiguration',
  A03: 'A03:2025 Software Supply Chain Failures', A04: 'A04:2025 Cryptographic Failures',
  A05: 'A05:2025 Injection', A06: 'A06:2025 Insecure Design', A07: 'A07:2025 Authentication Failures',
  A08: 'A08:2025 Software or Data Integrity Failures', A09: 'A09:2025 Security Logging and Alerting Failures',
  A10: 'A10:2025 Mishandling of Exceptional Conditions',
};
const ASVS = {
  V1: 'V1 Encoding and Sanitization', V2: 'V2 Validation and Business Logic', V3: 'V3 Web Frontend Security',
  V4: 'V4 API and Web Service', V5: 'V5 File Handling', V6: 'V6 Authentication', V7: 'V7 Session Management',
  V8: 'V8 Authorization', V9: 'V9 Self-contained Tokens', V10: 'V10 OAuth and OIDC', V11: 'V11 Cryptography',
  V12: 'V12 Secure Communication', V13: 'V13 Configuration', V14: 'V14 Data Protection',
  V15: 'V15 Secure Coding and Architecture', V16: 'V16 Security Logging and Error Handling',
};

// Each rule: words in the finding's title or text, and the references they suggest.
// o = OWASP, a = ASVS, w = WCAG 2.2, g = GDPR, p = UU PDP.
const RULES = [
  { re: /\b(idor|another (user|shop|owner|account)|other (users?|shops?|owners?)\x27?s?|any (logged-in )?user can (read|see|delete|change|cancel)|anyone (can )?(open|read|view)|cross-tenant|tenant|not the owner|role check|admin check|\?role=|role=admin|impersonat|access check|mass assignment|set (their|his|her) own role|privilege|no login check|without (a )?login|anonymous (user|request|visitor)s? (can|could|gets?|reads?|opens?))/i,
    o: ['A01'], a: ['V8'] },
  { re: /\b(sql injection|injection|xss|cross-site scripting|inserted as html|onerror|script ran|ran script|unescaped|html injection|command injection|csv injection|formula|template injection)/i,
    o: ['A05'], a: ['V1'] },
  { re: /\b(plain ?text password|passwords? (stored|kept|saved) in plain|md5\b(?!\()|sha-?1\b(?!\()|unsalted|weak hash|password hash)/i,
    o: ['A04'], a: ['V11', 'V6'], g: ['Art. 32'] },
  { re: /\b(session|cookie|logout|log out|sign out|httponly|samesite|token (in|kept in) localstorage|session fixation)/i,
    o: ['A07'], a: ['V7'] },
  { re: /\b(rate limit on login|login rate|brute.?force|guess(es|ing)? (the |a )?(code|password)|guessed|otp|one-time code|sign-in code|login code|magic link|reset (link|token)|password reset|two-factor|2fa|mfa|password rules|weak password|account enumeration|whether an email has an account|credential)/i,
    o: ['A07'], a: ['V6'] },
  { re: /\b(api key|secret (key )?(sent|exposed|in)|key (sent|exposed) to (every|the) browser|aikey|paymentkey|private key|hard-?coded secret|falls back to a value written in the code|\.env)/i,
    o: ['A02'], a: ['V13'] },
  { re: /\b(cors|security headers?|x-powered-by|csp|content-security-policy|x-frame-options|debug (mode|on|field)|debug_|allowed_hosts|security\.txt|development server|directory listing|test key|sandbox key|default (admin|password)|well-known password|guessable password)/i,
    o: ['A02'], a: ['V13'] },
  { re: /\b(stack trace|raw error|err\.message|error text sent)/i,
    o: ['A10', 'A02'], a: ['V16'] },
  { re: /\b(crash(es|ed)?|unhandled|uncaught|no try\/catch|server died|empty catch|swallow(ed|s)? (the )?error|fails silently|silent fail|never checked|is not checked|unchecked)/i,
    o: ['A10'], a: ['V16'] },
  { re: /\b(password|credential|token|otp|code)s? (written )?(to|in) the (server )?logs?|logs? (contain|show|hold)s? (password|credential|code)|writes? (credentials|codes\/tokens|passwords?)\b.{0,40}to the (server )?logs?/i,
    o: ['A09'], a: ['V16'], g: ['Art. 32'] },
  { re: /\b(audit log|no logging|no record|leave no record|monitoring|alerting|error tracking)/i,
    o: ['A09'], a: ['V16'] },
  { re: /\b(depend(ency|encies)|lockfile|npm audit|known vulnerabilit|vulnerable version|cve-|typosquat|look-alike package|install script|pinned to (the )?(branch|main)|@main|pull_request_target|write-all|unpinned|base image|end-of-life|eol\b)/i,
    o: ['A03'], a: ['V15'] },
  { re: /\b(webhook|signature|replay(ed|s)?|idempoten|tamper|unsigned|integrity|auto-?update)/i,
    o: ['A08'], a: ['V2', 'V4'] },
  { re: /\b(price (from|sent by|trusted)|total (from|sent by) the (browser|client)|server trusts the (price|total)|race condition|at once|double.?(submit|click|charge)|took effect \d+ times|(coupon|promo|voucher|points)\b.{0,40}(twice|again|more than once|at once|race|stack|redeem|used \d)|negative (quantit|total|amount)|business logic|stock)/i,
    o: ['A06'], a: ['V2'] },
  { re: /\b(rate limit|cost cap|spend cap|size limit|no limit (on|per)|flood|paid call|bill)\b/i,
    o: ['A06'], a: ['V2'] },
  { re: /\b(upload|file type|content-type|gps|exif|metadata|ktp|id document)/i,
    o: ['A06'], a: ['V5'] },
  { re: /\b(https?\b.*(missing|not enforced)|tls|hsts|insecure transport|mixed content)/i,
    o: ['A04'], a: ['V12'] },
  // Personal data and law.
  { re: /\b(collected but unused|never used|never read|data minim|collects? (birth|home address|allerg|location|phone))/i,
    a: ['V14'], g: ['Art. 5(1)(c)'], p: ['data minimisation (check Art. 16)'] },
  { re: /\b(health|allerg|medical|diagnos|biometric|religion|criminal record|nik\b|ktp)/i,
    a: ['V14'], g: ['Art. 9'], p: ['specific personal data (check Art. 4)'] },
  { re: /\b(consent|pre-?ticked|pre-?checked|opt-?in|cookie banner|analytics (script )?(loads )?before|marketing|promotion|unsubscribe)/i,
    g: ['Art. 6', 'Art. 7'], p: ['lawful basis and consent (check Art. 20-22)'] },
  { re: /\b(privacy (policy|page)|does not name|not disclosed|third part(y|ies))/i,
    g: ['Art. 13'], p: ['information to the data subject (check)'] },
  { re: /\b(account deletion|delete (an |their )?account|data export|export (their )?data|right to erasure)/i,
    g: ['Art. 17', 'Art. 20'], p: ['data subject rights (check Art. 5-13)'] },
  { re: /\b(breach|leaked today|blast radius|if .* leaked)/i,
    g: ['Art. 32', 'Art. 33', 'Art. 34'], p: ['breach notice within 3 x 24 hours (Art. 46)'] },
  { re: /\b(location|lat\b|lng\b|geolocation)/i, a: ['V14'], g: ['Art. 5(1)(c)'] },
  // Accessibility (WCAG 2.2).
  { re: /\b(alt text|no alt|missing alt|image has no alt)/i, w: ['1.1.1 Non-text Content'] },
  { re: /\b(lang attribute|html lang|<html> has no lang|lang=\x22en\x22|wrong lang)/i, w: ['3.1.1 Language of Page'] },
  { re: /\b(no labels?|label(s)? missing|only placeholders?|unlabell?ed)/i, w: ['1.3.1 Info and Relationships', '3.3.2 Labels or Instructions'] },
  { re: /\b(keyboard|divs? (and spans? )?as buttons|not a button|<span>|tab order|unreachable)/i, w: ['2.1.1 Keyboard', '4.1.2 Name, Role, Value'] },
  { re: /\b(focus (outline|ring|indicator)|outline: ?none)/i, w: ['2.4.7 Focus Visible'] },
  { re: /\b(contrast)/i, w: ['1.4.3 Contrast (Minimum)'] },
  { re: /\b(help link|consistent help|help (moves|changes))/i, w: ['3.2.6 Consistent Help'] },
  { re: /\b(viewport|zoom|reflow)/i, w: ['1.4.4 Resize Text', '1.4.10 Reflow'] },
  { re: /\b(page title|<title>|tab says|title is a framework)/i, w: ['2.4.2 Page Titled'] },
  { re: /\b(vague error|no next step|error message|alert\(\)|prompt\(\))/i, w: ['3.3.1 Error Identification', '3.3.3 Error Suggestion'] },
  { re: /\b(timeout|time limit|logged out after|signed out after)/i, w: ['2.2.1 Timing Adjustable'] },
];

// Performance and housekeeping leads carry no security or legal reference; a keyword
// inside a query or table name (otps, promo_uses) must not make them look like one.
const NO_STANDARD = /^(No index on|Query inside a loop|GET \S+ returns (the whole|every matching row))/;

function mapText(text) {
  if (NO_STANDARD.test(text.trim())) return { owasp: [], asvs: [], wcag: [], gdpr: [], uupdp: [] };
  const out = { owasp: new Set(), asvs: new Set(), wcag: new Set(), gdpr: new Set(), uupdp: new Set() };
  for (const r of RULES) {
    if (!r.re.test(text)) continue;
    for (const x of r.o || []) out.owasp.add(OWASP[x]);
    for (const x of r.a || []) out.asvs.add(ASVS[x]);
    for (const x of r.w || []) out.wcag.add(x);
    for (const x of r.g || []) out.gdpr.add(x);
    for (const x of r.p || []) out.uupdp.add(x);
  }
  const o = {};
  for (const [k, v] of Object.entries(out)) o[k] = [...v];
  return o;
}

function loadFindings(root, opt) {
  if (opt.from) {
    const data = JSON.parse(fs.readFileSync(path.resolve(String(opt.from)), 'utf8'));
    const results = Array.isArray(data) ? data : [data];
    const out = [];
    let n = 0;
    for (const r of results) for (const f of r.findings || []) {
      n += 1;
      out.push({ id: ('X-' + (String(n).padStart(3, '0'))), title: f.what, severity: f.sev, where: f.file ? ('' + f.file + (f.line ? (':' + f.line) : '')) : '', source: r.title || '' });
    }
    return { source: String(opt.from), findings: out };
  }
  const file = path.resolve(root, String(opt.ledger || '.t-minus/ledger.json'));
  if (!fs.existsSync(file)) return { source: file, missing: true, findings: [] };
  const l = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    source: file,
    findings: (l.findings || []).map((f) => ({ id: f.id, title: f.title || '', severity: f.severity || '', status: f.status || '', area: f.area || '', where: (f.files || []).join(', ') })),
  };
}

export function map(root, opt = {}) {
  const src = loadFindings(root, opt);
  const rows = src.findings.map((f) => ({ ...f, refs: mapText(('' + f.title + ' ' + (f.area || ''))) }));
  const count = {};
  for (const r of rows) for (const o of r.refs.owasp) count[o] = (count[o] || 0) + 1;
  const unmapped = rows.filter((r) => !Object.values(r.refs).some((v) => v.length)).map((r) => r.id);
  return { tool: 't-minus standards', source: src.source, missing: !!src.missing, rows, owaspCount: count, unmapped };
}

const cell = (a) => (a.length ? a.join('; ') : '-').replace(/\|/g, '\\|');

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  let r;
  try { r = map(root, opt); } catch (e) { process.stderr.write(('standards: could not read the findings (' + e.message + ')\n')); return 1; }
  if (r.missing) { process.stderr.write(('standards: no ledger at ' + r.source + '. Run an audit first, or pass --from <extras-all.json>.\n')); return 1; }
  if (opt.json) { process.stdout.write(('' + (JSON.stringify(r, null, 2)) + '\n')); return 0; }
  const lines = [];
  if (opt.markdown) {
    lines.push('| ID | Finding | OWASP Top 10:2025 | ASVS 5.0 | WCAG 2.2 | GDPR | UU PDP |', '|---|---|---|---|---|---|---|');
    for (const x of r.rows) lines.push(('| ' + x.id + ' | ' + (cell([String(x.title).slice(0, 90)])) + ' | ' + (cell(x.refs.owasp)) + ' | ' + (cell(x.refs.asvs)) + ' | ' + (cell(x.refs.wcag)) + ' | ' + (cell(x.refs.gdpr)) + ' | ' + (cell(x.refs.uupdp)) + ' |'));
    lines.push('', 'References are suggested from the wording of each finding. Confirm each one before you put it in a report for a client, grader or auditor. UU PDP articles marked \x22check\x22 were not compared with the law\x27s text.');
  } else {
    lines.push(('t-minus standards: ' + r.rows.length + ' findings from ' + r.source));
    for (const x of r.rows) {
      lines.push(('  ' + x.id + '  ' + (String(x.title).slice(0, 100))));
      const parts = [['OWASP', x.refs.owasp], ['ASVS', x.refs.asvs], ['WCAG', x.refs.wcag], ['GDPR', x.refs.gdpr], ['UU PDP', x.refs.uupdp]].filter(([, v]) => v.length);
      lines.push(parts.length ? ('      ' + (parts.map(([k, v]) => ('' + k + ': ' + (v.join('; ')))).join(' | '))) : '      no standard matched (map it by hand, or leave it as product quality)');
    }
    const top = Object.entries(r.owaspCount).sort((a, b) => b[1] - a[1]);
    if (top.length) lines.push(('  OWASP totals: ' + (top.map(([k, v]) => ('' + (k.split(' ')[0]) + ' ' + v)).join(', '))));
    lines.push('  note: suggestions from keywords; confirm each before it goes in a report. UU PDP articles marked \x22check\x22 were not compared with the law\x27s text.');
  }
  process.stdout.write(('' + (lines.join('\n')) + '\n'));
  return 0;
}
