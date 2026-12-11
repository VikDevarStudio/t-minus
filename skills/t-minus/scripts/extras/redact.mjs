// t-minus tool: redact (idea #297, "share-safe copy").
// Writes a redacted copy of reports, logs and other text so they can be shared:
// API keys and tokens, private key blocks, JWTs, secrets after key=/token=/secret=,
// passwords in URLs and key=value pairs, emails, phone numbers (international and
// Indonesian 08.../+62), Indonesian NIK, card numbers that pass the Luhn check,
// IPv4 addresses (except 127.x and 0.0.0.0) and street addresses that carry a label.
// Never edits in place: the input is only read, the copy goes to --out.
// Prints which kinds were hidden and how many, never the values.
// Images are skipped (screenshots must be redacted by hand). Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args } from './_lib.mjs';

export const meta = {
  name: 'redact',
  idea: '#297',
  kind: 'tool',
  summary: 'Write a redacted copy of reports, logs or text (keys, tokens, emails, phones, NIK, cards, IPs, labelled addresses); never edits in place',
  usage: 'node tminus.mjs redact <file-or-folder> --out <path> [--force] [--json]',
};

const SKIP = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__']);
const IMAGE = /\.(png|jpe?g|gif|webp|bmp|tiff?|heic|heif|avif|ico)$/i;
const ENVFILE = /^\.env(\.|$)/;
const MAX = 20 * 1024 * 1024;

const R = (kind) => '[REDACTED:' + kind + ']';

function luhn(d) {
  let sum = 0; let alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = d.charCodeAt(i) - 48;
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}
// Card brand prefixes and lengths (Visa, Mastercard, Amex, Discover, JCB, UnionPay).
function cardLike(d) {
  if (d.length < 13 || d.length > 19) return false;
  if (!/^(4|5[1-5]|2[2-7]|3[47]|35|6|62)/.test(d)) return false;
  return luhn(d);
}
const digitsOf = (s) => s.replace(/\D/g, '');

// Rules run in order. Each returns the replacement for a match and counts the kind.
// Placeholders hold no digits, so later rules never match inside them.
const KEYWORD = '[A-Za-z0-9_.-]*(?:api[_-]?key|apikey|secret|token|access[_-]?key|private[_-]?key|client[_-]?secret|signature|auth[_-]?key|session[_-]?id|sid|key)[A-Za-z0-9_.-]*';
const RULES = [
  { kind: 'private key', re: /-----BEGIN [A-Z0-9 ]*KEY[A-Z ]*-----[\s\S]*?(?:-----END [A-Z0-9 ]*KEY[A-Z ]*-----|$)/g },
  { kind: 'password in URL', re: /\b([a-z][a-z0-9+.-]*:\/\/[^\s:\/@]+:)([^\s@\/]+)(@)/gi, keep: (m, a, b, c) => a + R('password') + c },
  { kind: 'bearer token', re: /\b(Bearer|Basic|Token)\s+([A-Za-z0-9._~+\/=-]{12,})/g, keep: (m, a) => a + ' ' + R('token') },
  { kind: 'JWT', re: /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/g },
  { kind: 'API key', re: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}|\bwhsec_[A-Za-z0-9]{16,}|\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{22,}|\bxox[abposr]-[A-Za-z0-9-]{10,}|\bAIza[0-9A-Za-z_-]{30,}|\bglpat-[A-Za-z0-9_-]{20,}|\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|\bnpm_[A-Za-z0-9]{30,}|\bSB-Mid-server-[A-Za-z0-9_-]{12,}|\bxnd_(?:development|production)_[A-Za-z0-9]{20,}/g },
  { kind: 'secret value', re: new RegExp('(\\b' + KEYWORD + '\\b[\\x22\\x27]?\\s*[=:]\\s*[\\x22\\x27]?)([A-Za-z0-9+\\/_.=-]{16,})', 'gi'), keep: (m, a) => a + R('secret') },
  { kind: 'password', re: /(\b(?:md5|sha1|sha256|make_password|hashpw|hash_password|password_hash|bcrypt\.hash(?:Sync)?|argon2\.hash)\(\s*)([\x22\x27])([^\x22\x27\n]{1,100})\2/gi, keep: (m, a, q) => a + q + R('password') + q },
  { kind: 'password', re: /(\b[A-Za-z0-9_]*(?:password|passwd|pwd|kata_?sandi)\b[\x22\x27]?\s*(?:=|:)\s*\w+\(\s*)([\x22\x27])([^\x22\x27\n]{1,100})\2/gi, keep: (m, a, q, v) => (/^\[REDACTED/.test(v) ? m : a + q + R('password') + q) },
  { kind: 'password', re: /(\b(?:password|passwd|kata sandi|sandi)\s+)([\x22\x27])([^\x22\x27\s]{1,64})\2/gi, keep: (m, a, q) => a + q + R('password') + q },
  { kind: 'password', re: /(\b[A-Za-z0-9_]*(?:password|passwd|pwd|pass|kata_?sandi)\b[\x22\x27]?\s*(?:=|:\s*[\x22\x27]|:(?=\S))\s*)([^\s\x22\x27,;&}()]+)/gi, keep: (m, a, v, at, all) => (/^(?:\?|%s|\$\d+|:\w+|\[REDACTED\S*|null|None|undefined|true|false)$/i.test(v) || all[at + m.length] === '(' ? m : a + R('password')) },
  { kind: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { kind: 'street address', re: /(\b[A-Za-z_]*(?:address|alamat|addr)\b[\x22\x27]?\s*[:=]\s*[\x22\x27]?)([^\n\x22\x27]{3,200})/gi, keep: (m, a, v) => (/^\s*\[REDACTED/.test(v) || /^(?:\d{1,3}\.){3}\d{1,3}\b/.test(v.trim())) ? m : a + R('address') },
  { kind: 'card number', re: /(?<![\d.+])(?:\d{13,19}|\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}|\d{4}([ -])\d{6}\2\d{5})(?![\d])/g, test: (m) => cardLike(digitsOf(m)) },
  { kind: 'NIK', re: /(?<![\d.+])\d{16}(?!\d)/g },
  { kind: 'phone', re: /(?<![\w+])\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,5}){2,4}(?!\d)/g, test: (m) => { const n = digitsOf(m).length; return n >= 8 && n <= 15; } },
  { kind: 'phone', re: /(?<![\d.])(?:62|0)8\d{1,3}[\s.-]?\d{3,4}[\s.-]?\d{3,5}(?![\d.])/g, test: (m) => { const n = digitsOf(m).length; return n >= 9 && n <= 14; } },
  { kind: 'phone', re: /(?<![\d.\/-])\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\d.\/-])/g },
  { kind: 'IP address', re: /(?<![\d.])(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(?!\.?\d)/g, test: (m) => !/^127\./.test(m) && m !== '0.0.0.0' },
];

export function redactText(text, counts = {}) {
  let out = text;
  for (const rule of RULES) {
    out = out.replace(rule.re, (...m) => {
      const whole = m[0];
      if (rule.test && !rule.test(whole)) return whole;
      const rep = rule.keep ? rule.keep(...m) : R(rule.kind);
      if (rep !== whole) counts[rule.kind] = (counts[rule.kind] || 0) + 1;
      return rep;
    });
  }
  return out;
}

function isBinary(buf) {
  const n = Math.min(buf.length, 8192);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

function listFiles(root, outAbs) {
  const out = [];
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const r = rel ? rel + '/' + e.name : e.name;
      const abs = path.join(root, r);
      if (e.isSymbolicLink()) continue;
      if (abs === outAbs || abs.startsWith(outAbs + path.sep)) continue;
      if (e.isDirectory()) { if (!SKIP.has(e.name)) stack.push(r); } else if (e.isFile()) out.push(r);
    }
  }
  return out.sort();
}

function nonEmptyDir(p) { try { return fs.readdirSync(p).length > 0; } catch { return false; } }

export function redactPath(input, out, opt = {}) {
  const inAbs = path.resolve(input);
  let outAbs = path.resolve(out);
  if (!fs.existsSync(inAbs)) throw new Error('Not found: ' + inAbs);
  const st = fs.statSync(inAbs);
  const isDir = st.isDirectory();
  if (!isDir && fs.existsSync(outAbs) && fs.statSync(outAbs).isDirectory()) outAbs = path.join(outAbs, path.basename(inAbs));
  if (outAbs === inAbs) throw new Error('--out is the input itself. redact never edits in place: give a new path.');
  if (isDir && inAbs.startsWith(outAbs + path.sep)) throw new Error('--out contains the input folder. Give a new path outside it.');
  if (!opt.force) {
    if (isDir && nonEmptyDir(outAbs)) throw new Error('--out folder is not empty: ' + outAbs + ' (add --force to write into it)');
    if (!isDir && fs.existsSync(outAbs)) throw new Error('--out file exists: ' + outAbs + ' (add --force to replace it)');
  }
  const pairs = isDir ? listFiles(inAbs, outAbs).map((r) => [path.join(inAbs, r), path.join(outAbs, r), r]) : [[inAbs, outAbs, path.basename(inAbs)]];
  const totals = {};
  const files = []; const images = []; const skipped = [];
  for (const [src, dst, rel] of pairs) {
    const base = path.basename(rel);
    if (IMAGE.test(base)) { images.push(rel); continue; }
    if (ENVFILE.test(base)) { skipped.push(rel + ' (environment file: never opened or copied)'); continue; }
    let buf;
    try { if (fs.statSync(src).size > MAX) { skipped.push(rel + ' (over 20 MB)'); continue; } buf = fs.readFileSync(src); } catch { skipped.push(rel + ' (unreadable)'); continue; }
    if (isBinary(buf)) { skipped.push(rel + ' (binary: not copied; redact it by hand or export it as text)'); continue; }
    const counts = {};
    const red = redactText(buf.toString('utf8'), counts);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, red);
    for (const [k, v] of Object.entries(counts)) totals[k] = (totals[k] || 0) + v;
    files.push({ file: rel, hidden: Object.values(counts).reduce((a, b) => a + b, 0), kinds: counts });
  }
  return { input: inAbs, out: outAbs, totals, files, images, skipped };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  if (!pos[0] || !opt.out || opt.out === true) { process.stderr.write('Usage: ' + meta.usage + '\n'); return 1; }
  let res;
  try { res = redactPath(pos[0], opt.out, { force: !!opt.force }); } catch (e) { process.stderr.write(e.message + '\n'); return 1; }
  const notes = [];
  if (res.images.length) notes.push(res.images.length + ' image file(s) skipped and not copied: screenshots must be redacted by hand (crop or paint over names, emails, keys, NIK, addresses) before sharing.');
  for (const s of res.skipped.slice(0, 10)) notes.push('skipped: ' + s);
  if (res.skipped.length > 10) notes.push('... and ' + (res.skipped.length - 10) + ' more skipped');
  notes.push('Pattern matching misses things (names, free-text addresses, secrets with no known shape). Read the copy before sharing it.');
  if (opt.json) {
    process.stdout.write(JSON.stringify({ out: res.out, totals: res.totals, files: res.files.map((f) => ({ file: f.file, hidden: f.hidden, kinds: f.kinds })), images: res.images, skipped: res.skipped, notes }, null, 2) + '\n');
    return 0;
  }
  const total = Object.values(res.totals).reduce((a, b) => a + b, 0);
  const lines = ['Redacted copy written to ' + res.out + ': ' + res.files.length + ' file(s), ' + total + ' value(s) hidden.'];
  const kinds = Object.entries(res.totals).sort((a, b) => b[1] - a[1]);
  if (kinds.length) { lines.push('  Hidden by kind:'); for (const [k, v] of kinds) lines.push('    ' + k.padEnd(16) + ' ' + v); } else lines.push('  Nothing matched the patterns.');
  const changed = res.files.filter((f) => f.hidden).sort((a, b) => b.hidden - a.hidden);
  for (const f of changed.slice(0, 15)) lines.push('  ' + f.file + ': ' + f.hidden + ' hidden');
  if (changed.length > 15) lines.push('  ... and ' + (changed.length - 15) + ' more file(s)');
  for (const n of notes) lines.push('  note: ' + n);
  process.stdout.write(lines.join('\n') + '\n');
  return 0;
}
