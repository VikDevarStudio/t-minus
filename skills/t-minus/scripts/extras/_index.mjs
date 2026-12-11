// Discovers the extra checks in this folder. Each extra is one file that
// exports 'meta' and 'run(argv)'; static extras also export 'scan(root, opt)'.
// Dropping a file removes that check; nothing else needs to change.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { args, render } from './_lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function loadExtras() {
  const files = fs.readdirSync(HERE).filter((f) => f.endsWith('.mjs') && !f.startsWith('_')).sort();
  const out = [];
  for (const f of files) {
    const m = await import(pathToFileURL(path.join(HERE, f)).href);
    if (m.meta && typeof m.run === 'function') out.push(m);
  }
  return out;
}

export async function runExtra(cmd, argv) {
  const all = await loadExtras();
  const m = all.find((x) => x.meta.name === cmd);
  if (!m) return null;
  return m.run(argv);
}

export async function cmdExtras(argv) {
  const { pos, opt } = args(argv);
  const all = await loadExtras();
  if (pos[0] !== 'all') {
    const lines = ['t-minus extra checks (node tminus.mjs <name> --help for usage):'];
    for (const m of all) lines.push(('  ' + (m.meta.name.padEnd(16)) + ' ' + (m.meta.kind.padEnd(7)) + ' ' + m.meta.summary));
    lines.push('Run every static one: node tminus.mjs extras all <project-dir> [--json]');
    process.stdout.write(('' + (lines.join('\n')) + '\n'));
    return 0;
  }
  const root = path.resolve(pos[1] || '.');
  let worst = 0;
  const results = [];
  for (const m of all.filter((x) => x.meta.kind === 'static' && typeof x.scan === 'function')) {
    try {
      const r = await m.scan(root, opt);
      results.push(r);
      if (!opt.json) worst = Math.max(worst, render(r, false));
      else if ((r.findings || []).some((f) => f.sev !== 'INFO')) worst = 2;
    } catch (e) {
      results.push({ title: m.meta.name, error: e.message, findings: [] });
      if (!opt.json) process.stdout.write(('' + m.meta.name + ': could not run (' + e.message + ')\n'));
    }
  }
  if (opt.json) process.stdout.write(('' + (JSON.stringify(results, null, 2)) + '\n'));
  return worst;
}
