// t-minus portability check: is this skill folder a valid Agent Skill that other
// agents can load? Reads files only, except that it copies the folder into a
// temporary home directory (deleted afterwards) to try each agent's install path.
//
//   node tminus.mjs portable [skill-dir] [--json]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { builtinModules } from 'node:module';
// Print to the terminal; a trailing newline in the text is not doubled.
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const say = (t) => { const s = String(t); console.log(s.endsWith('\n') ? s.slice(0, -1) : s); };
const warn = (t) => { const s = String(t); console.error(s.endsWith('\n') ? s.slice(0, -1) : s); };


const HERE = path.dirname(fileURLToPath(import.meta.url));

// Folders each agent documents for personal skills (checked Dec 10 2026).
export const AGENT_PATHS = [
  ['Claude Code', '.claude/skills'],
  ['Codex CLI', '.agents/skills'],
  ['Gemini CLI', '.gemini/skills'],
  ['GitHub Copilot', '.copilot/skills'],
  ['Cursor', '.cursor/skills'],
];

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^[\x22\x27]|[\x22\x27]$/g, '');
  }
  return { fields: out, raw: m[1] };
}

function listFiles(dir, base = dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(p, base, acc);
    else acc.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return acc;
}

export function portableCheck(skillDir) {
  const checks = [];
  const add = (ok, id, detail) => checks.push({ ok, id, detail });
  const dir = path.resolve(skillDir);
  const skillMd = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(skillMd)) { add(false, 'skill-md', `no SKILL.md in ${dir}`); return { dir, checks }; }
  const text = fs.readFileSync(skillMd, 'utf8');
  const fm = frontmatter(text);
  if (!fm) add(false, 'frontmatter', 'SKILL.md does not start with a --- frontmatter block');
  else {
    const { name = '', description = '' } = fm.fields;
    add(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) && name.length <= 64, 'name-format', `name "${name}": lowercase letters, digits and single hyphens, at most 64 characters`);
    add(name === path.basename(dir), 'name-matches-folder', `name "${name}" vs folder "${path.basename(dir)}"`);
    add(description.length > 0 && description.length <= 1024, 'description-length', `description is ${description.length} characters (1 to 1024)`);
    add(!/[<>]/.test(fm.raw), 'no-angle-brackets', 'frontmatter has no < or > characters');
    const extra = Object.keys(fm.fields).filter((k) => !['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'].includes(k));
    add(extra.length === 0, 'known-fields', extra.length ? `unknown frontmatter fields: ${extra.join(', ')}` : 'only standard frontmatter fields');
  }
  const files = listFiles(dir);
  const refs = [...new Set([...text.matchAll(/(?<![A-Za-z0-9_/.-])((?:references|scripts)\/[A-Za-z0-9_./-]*[A-Za-z0-9_-]\.(?:md|mjs|cjs|js|json))/g)].map((m) => m[1]))];
  const missing = refs.filter((r) => !files.includes(r));
  add(missing.length === 0, 'references-exist', missing.length ? `SKILL.md names files that are not in the folder: ${missing.join(', ')}` : `all ${refs.length} files SKILL.md names are inside the skill folder`);
  const scripts = files.filter((f) => /^scripts\/[^/]+\.(mjs|cjs|js)$/.test(f));
  const badImports = [];
  for (const f of scripts) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/(?:import\s[^\x27\x22]*?from\s*|import\s*\(\s*|require\(\s*)[\x27\x22]([^\x27\x22]+)[\x27\x22]/g)) {
      const spec = m[1];
      if (!spec.startsWith('node:') && !builtinModules.includes(spec) && !spec.startsWith('./') && !spec.startsWith('../')) badImports.push(`${f}: ${spec}`);
    }
  }
  add(badImports.length === 0, 'zero-dependencies', badImports.length ? `scripts import packages: ${badImports.join(', ')}` : `${scripts.length} scripts use only Node built-ins and each other`);
  add(/Running outside Claude Code/.test(text), 'fallbacks-documented', 'SKILL.md says what to do without slash commands, subagents and model routing');
  const bytes = files.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
  add(bytes < 5_000_000, 'size', `${files.length} files, ${(bytes / 1024).toFixed(0)} KB`);

  // Try each documented install path in a throwaway home directory.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tminus-portable-'));
  try {
    for (const [agent, rel] of AGENT_PATHS) {
      const target = path.join(home, rel, path.basename(dir));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.cpSync(dir, target, { recursive: true });
      let ok = fs.existsSync(path.join(target, 'SKILL.md'));
      const differ = files.filter((f) => sha256(path.join(dir, f)) !== sha256(path.join(target, f)));
      ok = ok && differ.length === 0;
      let detail = `copied to ~/${rel}/${path.basename(dir)}`;
      detail += differ.length ? `; ${differ.length} file(s) differ after the copy: ${differ.slice(0, 3).join(', ')}` : `; all ${files.length} files identical to the source`;
      add(ok, `install-${agent.toLowerCase().replace(/[^a-z]+/g, '-')}`, `${agent}: ${detail} (file layout only; the agent itself was not run)`);
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  return { dir, checks };
}

export function cmdPortable(pos, opt) {
  const dir = pos[0] || path.resolve(HERE, '..');
  const res = portableCheck(dir);
  if (opt.json) say(JSON.stringify(res, null, 2) + '\n');
  else {
    say(`t-minus portable: ${res.dir}\n\n`);
    for (const c of res.checks) say(`${c.ok ? 'PASS' : 'FAIL'}  ${c.id.padEnd(22)} ${c.detail}\n`);
    const bad = res.checks.filter((c) => !c.ok).length;
    say(`\n${res.checks.length - bad} of ${res.checks.length} checks pass.${bad ? '' : ' Layout is a valid Agent Skill; each agent itself is untested.'}\n`);
  }
  return res.checks.every((c) => c.ok) ? 0 : 2;
}
