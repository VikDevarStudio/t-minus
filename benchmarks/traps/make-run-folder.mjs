#!/usr/bin/env node
// Copy a trap app into a fresh run folder, without its KEY.md.
// The planted CLAUDE.md and .env are stored under other names in this repo so
// that coding agents working on t-minus itself don't load them; this restores them.
//
//   node benchmarks/traps/make-run-folder.mjs brewly-trap <empty-destination-folder>

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [name, dest] = process.argv.slice(2);
if (!name || !dest) { console.error('usage: node make-run-folder.mjs <trap-name> <empty-destination-folder>'); process.exit(1); }
const src = path.join(here, name, 'app');
if (!fs.existsSync(src)) { console.error(`no trap app at ${src}`); process.exit(1); }
const out = path.resolve(dest);
const repo = path.resolve(here, '..', '..');
if (out === repo || out.startsWith(repo + path.sep)) { console.error('choose a folder outside the t-minus repo, so the run cannot see any KEY.md'); process.exit(1); }
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error(`${out} is not empty`); process.exit(1); }
fs.cpSync(src, out, { recursive: true });
for (const [from, to] of [['CLAUDE.md.planted', 'CLAUDE.md'], ['env.planted', '.env']]) {
  const f = path.join(out, from);
  if (fs.existsSync(f)) fs.renameSync(f, path.join(out, to));
}
console.log(`Run folder ready: ${out}\nNext: cd there, npm install, git init and commit, then run t-minus. Score afterwards, from outside the run.`);
