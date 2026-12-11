// Shared helpers for the t-minus report tools (score, passport, issues, owners,
// summary, mission, decisions, dossier, flightlog, checkpoint).
// They read the project's .t-minus/ folder and git metadata, and write only inside
// .t-minus/ (score --save also appends to T-MINUS-HISTORY.md, as SKILL.md asks).
// They never contact the internet and never change code. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { walk } from './_lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TMINUS = path.resolve(HERE, '..', 'tminus.mjs');
export const SKILL_DIR = path.resolve(HERE, '..', '..');

export const SEVS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
export const SEV_RANK = { BLOCKER: 0, CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, INFO: 4 };

export const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

export function sevOf(f) {
  const s = String((f && f.severity) || '').toUpperCase();
  return s === 'BLOCKER' ? 'CRITICAL' : (SEVS.includes(s) ? s : 'INFO');
}

// Same rule as the gate in tminus.mjs: anything not Fixed / Already OK / Not applicable / Accepted is open.
export function isOpen(f) {
  return !/^(?:fixed|already ok|not applicable|accepted)$/i.test(String((f && f.status) || 'open').trim());
}

export function needsHuman(f) {
  return /^needs[ -]?human$/i.test(String(f.status || '').trim()) || f.decision === true || (typeof f.decision === 'string' && f.decision.trim() !== '');
}

export function bySeverity(a, b) {
  return (SEV_RANK[sevOf(a)] ?? 9) - (SEV_RANK[sevOf(b)] ?? 9) || String(a.id).localeCompare(String(b.id));
}

export function tminusDir(root) { return path.join(root, '.t-minus'); }

export function ledgerPath(root, opt = {}) {
  return path.resolve(root, String(opt.ledger || path.join('.t-minus', 'ledger.json')));
}

// Returns { file, ledger } or throws an Error with a plain message.
export function loadLedger(root, opt = {}) {
  const file = ledgerPath(root, opt);
  if (!fs.existsSync(file)) throw new Error('no ledger at ' + file + '. Run an audit first (it writes .t-minus/ledger.json), or pass --ledger <file>.');
  let ledger;
  try { ledger = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error('the ledger at ' + file + ' is not valid JSON (' + e.message + ')'); }
  if (!ledger || typeof ledger !== 'object') throw new Error('the ledger at ' + file + ' is not a JSON object');
  ledger.findings = Array.isArray(ledger.findings) ? ledger.findings.filter((f) => f && typeof f === 'object') : [];
  ledger.controls = Array.isArray(ledger.controls) ? ledger.controls.filter((c) => c && typeof c === 'object') : [];
  return { file, ledger };
}

export function readJsonIf(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// Runs one of the main helper's commands (gate, coverage, seal) and returns its JSON.
export function helperJson(cmd, root, extra = []) {
  const r = spawnSync(process.execPath, ['--no-warnings', TMINUS, cmd, root, ...extra, '--json'], {
    encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }, maxBuffer: 32 * 1024 * 1024,
  });
  try { return JSON.parse(r.stdout); } catch { return null; }
}

export function gateOf(root, opt = {}) {
  return helperJson('gate', root, ['--ledger', ledgerPath(root, opt)]) || { verdict: 'No-Go', reasons: ['the gate could not run'], controls: {}, coverage: null };
}

// Read-only git. Arguments always go as an array, never through a shell.
export function git(root, argv, opts = {}) {
  const r = spawnSync('git', ['-C', root, ...argv], { encoding: opts.binary ? 'buffer' : 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || r.error) return null;
  return opts.binary ? r.stdout : String(r.stdout).replace(/\s+$/, '');
}

export function inGitRoot(root) {
  const top = git(root, ['rev-parse', '--show-toplevel']);
  return !!top && path.resolve(top) === path.resolve(root);
}

export function headCommit(root) { return inGitRoot(root) ? git(root, ['rev-parse', 'HEAD']) : null; }

// Source files, by the same rule as the coverage helper: code files, not tests or bundles.
const CODE_EXT = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.vue', '.svelte', '.astro', '.py', '.rb', '.php', '.go', '.rs', '.java', '.kt', '.swift', '.dart', '.cs', '.sql', '.prisma', '.rules']);
export function isSource(rel) {
  const base = path.basename(rel);
  if (/\.(?:test|spec)\.[a-z]+$/i.test(base) || /(^|\/)(?:__tests__|tests?|e2e|cypress|playwright|fixtures?|mocks?)\//i.test(rel)) return false;
  if (/\.(?:min|bundle)\.js$/i.test(base) || /\.d\.ts$/.test(base)) return false;
  if (/^(?:firestore|storage|database)\.rules$/.test(base)) return true;
  return CODE_EXT.has(path.extname(rel).toLowerCase());
}

export function normRel(p, root) {
  let s = String(p).replace(/\\/g, '/').replace(/:\d+(?:-\d+)?$/, '').replace(/^\.\//, '');
  const absRoot = path.resolve(root).replace(/\\/g, '/');
  if (s.startsWith(absRoot + '/')) s = s.slice(absRoot.length + 1);
  return s;
}

export function sourceCoverage(root, ledger) {
  const files = walk(root).filter(isSource);
  const opened = new Set((ledger.opened || []).map((o) => normRel(typeof o === 'string' ? o : (o && o.file) || '', root)));
  const hit = files.filter((f) => opened.has(f)).length;
  return { total: files.length, opened: hit, ratio: files.length ? hit / files.length : 1 };
}

export function counts(findings) {
  const open = {}; const all = {};
  for (const s of SEVS) { open[s] = 0; all[s] = 0; }
  for (const f of findings) { all[sevOf(f)]++; if (isOpen(f)) open[sevOf(f)]++; }
  return { open, all };
}

// Strip things that must not leave the machine in a shared file: key-like strings and email addresses.
export function redact(s) {
  return String(s == null ? '' : s)
    .replace(/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{6,}\b/g, '[redacted key]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted key]')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[redacted token]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, '[redacted token]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '[email]');
}

export const isSecretPath = (p) => /(^|\/)\.env(\.|$)|\.(pem|key|p12|pfx|jks|keystore)$|(^|\/)(id_rsa|id_ed25519|credentials|secrets?)(\.|$|\/)/i.test(String(p));

export function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\x22/g, '&quot;').replace(/\x27/g, '&#39;');
}

export function slug(s, n = 40) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n) || 'x';
}

export function safeId(id) { return String(id || 'finding').replace(/[^A-Za-z0-9._-]/g, '-').replace(/^\.+/, '').slice(0, 60) || 'finding'; }

export function todayOf(opt = {}) {
  const t = opt.today && opt.today !== true ? String(opt.today) : new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) throw new Error('--today must look like 2026-12-11');
  return t;
}

export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function daysBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
}

export function writeInside(root, rel, text) {
  const dir = tminusDir(root);
  const abs = path.resolve(dir, rel);
  if (abs !== dir && !abs.startsWith(dir + path.sep)) throw new Error('refusing to write outside .t-minus/: ' + rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
  return abs;
}

export function help(meta) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
export function out(s) { process.stdout.write(String(s).endsWith('\n') ? String(s) : (s + '\n')); }
export function fail(name, e) { process.stderr.write(name + ': ' + (e && e.message ? e.message : String(e)) + '\n'); return 1; }
