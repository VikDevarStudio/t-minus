// t-minus report tool: flightlog (idea #127, flight recorder).
//   flightlog add <dir> <kind> <text...>   appends one JSON line to .t-minus/flightlog.jsonl
//   flightlog verify <dir> [--head <hash>] checks the hash chain and names the first broken line
//   flightlog files <dir>                  lists the distinct files the run read or wrote
// Each line holds the time, the kind (command, read, write, request, note), the text and
// "prev" (the previous line's hash) and "hash" (SHA-256 of this line's fields and prev), so
// an edited, removed or reordered line breaks the chain from that point. Cutting lines off the end can only be
// seen against a head hash kept elsewhere (verify --head). Writes only that file.
// Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { args, lf } from './_lib.mjs';
import { sha256, redact, help, out, fail, writeInside } from './_report.mjs';

export const meta = {
  name: 'flightlog',
  idea: '#127',
  kind: 'report',
  summary: 'Append-only, hash-chained log of what a run did (.t-minus/flightlog.jsonl); verify finds the first edited line; files lists what was read and written',
  usage: 'node tminus.mjs flightlog add <project-dir> <command|read|write|request|note> <text> | verify <project-dir> [--head <sha256>] | files <project-dir> [--json]',
};

export const KINDS = new Set(['command', 'read', 'write', 'request', 'note']);
export const GENESIS = '0'.repeat(64);
const FILE = 'flightlog.jsonl';

// Each line's own hash covers its fields and the previous line's hash, so editing a line
// shows at that line, and removing, adding or reordering lines shows at the next one.
export function entryHash(e) {
  return sha256(JSON.stringify([e.n, e.time, e.kind, e.text, e.prev]));
}

function rawLines(root) {
  const abs = path.join(root, '.t-minus', FILE);
  if (!fs.existsSync(abs)) return [];
  const text = lf(fs.readFileSync(abs, 'utf8'));
  const lines = text.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function add(root, kind, text) {
  if (!KINDS.has(kind)) throw new Error('kind must be one of: ' + [...KINDS].join(', '));
  const body = redact(String(text || '')).replace(/[\r\n]+/g, ' ').trim().slice(0, 2000);
  if (!body) throw new Error('nothing to log: give the text after the kind');
  const lines = rawLines(root);
  let prev = GENESIS;
  if (lines.length) {
    let last;
    try { last = JSON.parse(lines[lines.length - 1]); } catch { last = null; }
    if (!last || !/^[0-9a-f]{64}$/.test(String(last.hash))) throw new Error('the last line of .t-minus/flightlog.jsonl is damaged; run flightlog verify');
    prev = last.hash;
  }
  const entry = { n: lines.length + 1, time: new Date().toISOString(), kind, text: body, prev };
  entry.hash = entryHash(entry);
  const line = JSON.stringify(entry);
  const abs = path.join(root, '.t-minus', FILE);
  if (!lines.length) writeInside(root, FILE, '');
  fs.appendFileSync(abs, line + '\n');
  return { entry, head: entry.hash };
}

export function verify(root, opt = {}) {
  const lines = rawLines(root);
  let prev = GENESIS;
  for (let i = 0; i < lines.length; i++) {
    let e;
    try { e = JSON.parse(lines[i]); } catch { return { ok: false, lines: lines.length, broken: i + 1, why: 'line ' + (i + 1) + ' is not valid JSON' }; }
    const bad = (why) => ({ ok: false, lines: lines.length, broken: i + 1, why });
    if (!e || typeof e !== 'object') return bad('line ' + (i + 1) + ' is not a log entry');
    if (e.hash !== entryHash(e)) return bad('line ' + (i + 1) + ' was edited after it was written (its content no longer matches its hash)');
    if (e.prev !== prev) return bad(i ? 'line ' + (i + 1) + ' does not follow line ' + i + ' (a line was removed, added, moved or rewritten here)' : 'the first line does not start the chain (lines were removed from the start)');
    if (e.n !== i + 1) return bad('line ' + (i + 1) + ' says it is entry ' + e.n + ' (lines were removed or moved)');
    if (!KINDS.has(e.kind)) return bad('line ' + (i + 1) + ' has an unknown kind');
    prev = e.hash;
  }
  const head = lines.length ? prev : GENESIS;
  if (opt.head && opt.head !== true && String(opt.head) !== head) return { ok: false, lines: lines.length, broken: null, head, why: 'the chain is whole, but its head is not the hash you gave: lines were added or cut off at the end since then' };
  return { ok: true, lines: lines.length, head };
}

export function files(root) {
  const seen = new Map();
  for (const l of rawLines(root)) {
    let e; try { e = JSON.parse(l); } catch { continue; }
    if (!e || (e.kind !== 'read' && e.kind !== 'write')) continue;
    // For read and write, the text is the file path, optionally followed by " -- note".
    const p = String(e.text).split(' -- ')[0].trim();
    if (!p) continue;
    const s = seen.get(p) || { file: p, read: 0, write: 0 };
    s[e.kind]++;
    seen.set(p, s);
  }
  return [...seen.values()].sort((a, b) => a.file.localeCompare(b.file));
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help || !pos[0]) { help(meta); return opt.help ? 0 : 1; }
  const root = path.resolve(pos[1] || '.');
  try {
    if (pos[0] === 'add') {
      const r = add(root, String(pos[2] || ''), pos.slice(3).join(' '));
      out(opt.json ? JSON.stringify(r, null, 2) : 't-minus flightlog: line ' + r.entry.n + ' (' + r.entry.kind + ') added; head ' + r.head.slice(0, 16));
      return 0;
    }
    if (pos[0] === 'verify') {
      const r = verify(root, opt);
      if (opt.json) out(JSON.stringify(r, null, 2));
      else if (r.ok) out('t-minus flightlog: chain intact, ' + r.lines + ' line' + (r.lines === 1 ? '' : 's') + ', head ' + r.head + '\n  note: keep this head hash outside the folder (the report) so lines cut off the end show up too.');
      else if (r.broken == null) out('t-minus flightlog: BROKEN: ' + r.why + '.');
      else out('t-minus flightlog: BROKEN at line ' + r.broken + ': ' + r.why + '. Lines before it are intact; treat everything from it on as unverified.');
      return r.ok ? 0 : 2;
    }
    if (pos[0] === 'files') {
      const r = files(root);
      if (opt.json) { out(JSON.stringify({ tool: 't-minus flightlog files', files: r }, null, 2)); return 0; }
      const l = ['t-minus flightlog: ' + r.length + ' distinct file' + (r.length === 1 ? '' : 's') + ' read or written'];
      for (const x of r.slice(0, 200)) l.push('  ' + (x.write ? 'W' : ' ') + (x.read ? 'R' : ' ') + ' ' + x.file + (x.read + x.write > 1 ? ' (' + x.read + ' read, ' + x.write + ' write)' : ''));
      if (r.length > 200) l.push('  and ' + (r.length - 200) + ' more');
      out(l.join('\n'));
      return 0;
    }
    process.stderr.write('flightlog: unknown subcommand ' + pos[0] + '. Use add, verify or files.\n');
    return 1;
  } catch (e) { return fail('flightlog', e); }
}
