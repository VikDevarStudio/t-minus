// t-minus extra check: ai-editability (idea #254, "where will the next AI edit break things?").
// Finds hotspots that make future AI edits risky: very large files, very long
// functions, the same money or permission rule written in several files, money kept
// in floats, money/permission code no test touches, meaningless names, and files
// that git history shows always change together. Scores each file and prints a
// top-5 list with the reason and a refactor suggestion. Read-only.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { args, render, textFiles, lineOf } from './_lib.mjs';

export const meta = {
  name: 'ai-editability',
  idea: '#254',
  kind: 'static',
  summary: 'Hotspots that make AI edits risky: huge files, long functions, duplicated money/role rules, float money, untested sensitive code, vague names, co-change',
  usage: 'node tminus.mjs ai-editability <project-dir> [--json]',
};

const CODE = /\.(m?js|cjs|jsx|tsx?|py|rb|php|go|vue|svelte)$/;
const TEST = /(^|\/)(tests?|__tests__|spec|e2e)\/|\.(test|spec)\.\w+$|(^|\/)test_[\w]+\.py$|_test\.(py|go)$/;
const IGNORE = /(^|\/)(migrations|vendor|public\/vendor|static\/vendor)\/|\.min\.js$|(^|\/)(scripts\/extras)\//;
const MONEYW = /price|total|discount|fee|tax|amount|percent|points|refund|deposit|subtotal|cost|payout|commission|promo|voucher|coupon/i;
const VAGUE = /^(data\d+|temp\d*|tmp\d*|foo|bar|baz|stuff|things?\d*|handleStuff|doStuff|doIt|doThing|process\d+|obj\d+|result\d+|asdf|myFunc\w*|func\d+|helper\d+|newFunction\d*|untitled\d*|value\d+|item\d+|x\d+|aaa+|qwe\w*)$/i;

function functionsOf(rel, text) {
  const out = []; const lines = text.split('\n');
  if (rel.endsWith('.py')) {
    lines.forEach((l, i) => {
      const m = /^(\s*)(?:async\s+)?def\s+(\w+)/.exec(l); if (!m) return;
      let j = i + 1; while (j < lines.length && (!lines[j].trim() || /^\s*/.exec(lines[j])[0].length > m[1].length)) j++;
      out.push({ name: m[2], line: i + 1, len: j - i });
    });
    return out;
  }
  const re = /(?:function\s*\*?\s*(\w*)\s*\([^)]*\)|(\w+)\s*[:=]\s*(?:async\s*)?(?:function\s*\w*\s*)?\([^)]*\)\s*(?:=>)?|(?:get|post|put|patch|delete|use)\s*\(\s*[\x27\x22][^\x27\x22]+[\x27\x22][^{]*?=>|^\s*(?:async\s+)?(\w+)\s*\([^)]*\)\s*)\s*\{/gm;
  let m;
  while ((m = re.exec(text))) {
    const open = m.index + m[0].length - 1; let d = 0; let end = open;
    for (let i = open; i < text.length; i++) { const c = text[i]; if (c === '{') d++; else if (c === '}' && --d === 0) { end = i; break; } }
    const a = lineOf(text, open); const b = lineOf(text, end);
    const name = m[1] || m[2] || m[3] || (/[\x27\x22]([^\x27\x22]+)/.exec(m[0]) || [])[1] || 'anonymous';
    if (!/^(if|for|while|switch|catch|return)$/.test(name)) out.push({ name, line: a, len: b - a + 1 });
  }
  return out;
}

// Fingerprints of money and permission rules, to spot the same rule in several files.
function rulesOf(text) {
  const out = []; const lines = text.split('\n');
  lines.forEach((l, i) => {
    if (/^\s*(\/\/|#|\*)/.test(l)) return;
    for (const m of l.matchAll(/\brole\s*(?:===?|!==?|in)\s*[(\[]?\s*[\x27\x22](\w+)[\x27\x22]|\.includes\(\s*(?:req\.)?user\.role\s*\)|[\x27\x22](admin|owner|staff|superuser|moderator)[\x27\x22]\s*(?:===?|==)\s*\w*\.?role/g)) out.push({ key: 'role check "' + (m[1] || m[2] || 'list') + '"', line: i + 1 });
    if (MONEYW.test(l)) {
      for (const m of l.matchAll(/[*/]\s*(\d+(?:\.\d+)?)\b|\b(\d+\.\d+)\s*\*/g)) { const n = m[1] || m[2]; if (!['0', '1', '100', '1000', '2', '10', '60', '24', '12'].includes(n)) out.push({ key: 'money rule x ' + n, line: i + 1 }); }
      for (const m of l.matchAll(/[\x27\x22]([A-Z][A-Z0-9]{3,})[\x27\x22]/g)) if (/promo|coupon|voucher|code/i.test(l)) out.push({ key: 'promo code ' + m[1], line: i + 1 });
    }
  });
  return out;
}

function floatMoney(rel, text) {
  const hits = [];
  const res = [/parseFloat\(\s*[^)]*(price|total|amount|fee|cost|balance|subtotal)/i, /\bfloat\(\s*[^)]*(price|total|amount|fee|cost|balance|subtotal)/i, /(price|total|amount|fee|cost|balance)\w*\s*=\s*models\.FloatField/i, /\b(price|total|amount|fee|cost|balance)\w*\s+(REAL|FLOAT|DOUBLE)\b/i, /(price|total|amount|fee|cost|balance)\w*[^\n]*\.toFixed\(/i, /(price|total|amount|fee|subtotal)\w*\s*\*\s*(0\.\d+|settings\.\w*RATE)/i];
  text.split('\n').forEach((l, i) => { if (!/^\s*(\/\/|#)/.test(l) && res.some((r) => r.test(l))) hits.push(i + 1); });
  return hits;
}

function coChange(root) {
  if (!fs.existsSync(path.join(root, '.git'))) return { pairs: [], note: 'No git history in the project folder: co-change not measured.' };
  const r = spawnSync('git', ['-C', root, 'log', '--name-only', '--pretty=format:@@', '-n', '400'], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (r.status !== 0) return { pairs: [], note: 'git log failed: co-change not measured.' };
  const commits = r.stdout.split('@@').map((c) => c.split('\n').map((x) => x.trim()).filter((x) => CODE.test(x) && !TEST.test(x))).filter((c) => c.length > 1 && c.length < 15);
  const pc = new Map(); const fc = new Map();
  for (const c of commits) { for (const f of c) fc.set(f, (fc.get(f) || 0) + 1); for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) { const k = [c[i], c[j]].sort().join(' + '); pc.set(k, (pc.get(k) || 0) + 1); } }
  const pairs = [...pc].filter(([k, n]) => { const [a, b] = k.split(' + '); return n >= 4 && n / Math.min(fc.get(a), fc.get(b)) >= 0.6; }).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => ({ files: k.split(' + '), n }));
  return { pairs, note: 'Co-change: ' + commits.length + ' recent multi-file commits read.' };
}

export async function scan(root) {
  const all = textFiles(root, (r) => CODE.test(r) && !IGNORE.test(r));
  const code = all.filter((f) => !TEST.test(f.rel)); const tests = all.filter((f) => TEST.test(f.rel));
  const score = new Map(); const why = new Map(); const fixes = new Map();
  const bump = (rel, n, reason, fix) => { score.set(rel, (score.get(rel) || 0) + n); if (!why.has(rel)) why.set(rel, []); why.get(rel).push(reason); if (!fixes.has(rel)) fixes.set(rel, []); if (fix && !fixes.get(rel).includes(fix)) fixes.get(rel).push(fix); };
  const findings = []; const notes = [];
  const ruleFiles = new Map();
  const testText = tests.map((t) => t.text).join('\n');
  for (const { rel, text } of code) {
    const n = text.split('\n').length;
    if (n > 800) bump(rel, 3, n + ' lines', 'split by feature (routes, services, data access) so an edit only loads the part it changes');
    else if (n > 400) bump(rel, 2, n + ' lines', 'split by feature (routes, services, data access) so an edit only loads the part it changes');
    const fns = functionsOf(rel, text).filter((f) => f.len > 60).sort((a, b) => b.len - a.len);
    if (fns.length) bump(rel, fns[0].len > 150 ? 3 : 2, 'function ' + fns[0].name + ' is ' + fns[0].len + ' lines (line ' + fns[0].line + ')' + (fns.length > 1 ? ', ' + (fns.length - 1) + ' more over 60' : ''), 'extract the steps of ' + fns[0].name + ' into named functions with one job each');
    for (const r of rulesOf(text)) { if (!ruleFiles.has(r.key)) ruleFiles.set(r.key, new Map()); if (!ruleFiles.get(r.key).has(rel)) ruleFiles.get(r.key).set(rel, r.line); }
    const fl = floatMoney(rel, text);
    if (fl.length) {
      bump(rel, 2, 'money in floats (line ' + fl.slice(0, 3).join(', ') + ')', 'store and compute money as integer minor units (cents) or Decimal');
      findings.push({ sev: 'MEDIUM', file: rel, line: fl[0], what: 'Money stored or computed as a float (' + fl.length + ' place(s)). Rounding drifts, and an AI edit that adds a step makes it worse.', fix: 'Use integer minor units (cents) or Decimal end to end; round once, at display, with a test for a known tricky amount (0.1 + 0.2, 33% of 10).' });
    }
    const vague = [...text.matchAll(/(?:const|let|var|function|def|class)\s+(\w+)/g)].map((m) => m[1]).filter((x) => VAGUE.test(x));
    if (vague.length) bump(rel, Math.min(3, vague.length), 'vague names: ' + [...new Set(vague)].slice(0, 4).join(', '), 'rename vague variables and functions to say what they hold or do');
    const sensitive = /role|permission|is_staff|isAdmin|refund|payout|charge|payment|checkout|price|discount|voucher|promo|points/i.test(text) && /(req\.|request\.|def |function )/.test(text);
    if (sensitive) {
      const base = path.basename(rel).replace(/\.\w+$/, ''); const mod = rel.replace(/\.\w+$/, '').replace(/\//g, '.');
      const touched = tests.some((t) => t.text.includes(base) || t.text.includes(mod)) || (testText && new RegExp('[\x27\x22/]' + base + '[\x27\x22.]').test(testText));
      if (!touched) bump(rel, 2, 'money/permission code with no test touching it', 'add tests that pin the money and permission rules before the next edit');
    }
  }
  const dup = [...ruleFiles].filter(([, m]) => m.size >= 2).sort((a, b) => b[1].size - a[1].size);
  for (const [key, m] of dup.slice(0, 8)) {
    const where = [...m].map(([f, l]) => f + ':' + l);
    for (const f of m.keys()) bump(f, 2, 'same ' + key + ' also in ' + (m.size - 1) + ' other file(s)', 'move the rule into one shared function or constant and call it everywhere');
    findings.push({ sev: 'MEDIUM', file: where[0].split(':')[0], line: Number(where[0].split(':')[1]), what: 'The same ' + key + ' is written in ' + m.size + ' files: ' + where.slice(0, 5).join(', ') + '. An AI edit that changes one copy leaves the others wrong.', fix: 'Put the rule in one place (a pricing or permissions module) and have every caller use it; add a test for it.' });
  }
  const cc = coChange(root); notes.push(cc.note);
  for (const p of cc.pairs) for (const f of p.files) if (score.has(f) || code.some((c) => c.rel === f)) bump(f, 1, 'changes together with ' + p.files.find((x) => x !== f) + ' (' + p.n + ' commits)', 'move the shared knowledge into one module, or document why both must change');
  const untestedSensitive = [...why].filter(([, w]) => w.some((x) => /no test/.test(x))).map(([f]) => f);
  if (untestedSensitive.length) findings.push({ sev: 'LOW', file: untestedSensitive[0], what: untestedSensitive.length + ' file(s) with money or permission logic and no test that mentions them: ' + untestedSensitive.slice(0, 6).join(', ') + (tests.length ? '' : ' (the project has no tests at all)') + '.', fix: 'Before the next AI edit, add a few tests that pin who may do what and what each price comes to; run them after every edit.' });
  const top = [...score].sort((a, b) => b[1] - a[1]).slice(0, 5);
  top.forEach(([f, s], i) => findings.push({ sev: 'INFO', file: f, what: 'Hotspot ' + (i + 1) + ' (score ' + s + '): ' + why.get(f).join('; ') + '.', fix: fixes.get(f).slice(0, 2).join('; ') + '.' }));
  notes.unshift('Files scored: ' + code.length + ' code, ' + tests.length + ' test. Score = size + longest function + duplicated rules + float money + untested sensitive code + vague names + co-change.');
  notes.push('Lead list. Before refactoring a hotspot, add tests that pin today\x27s behaviour, refactor in small steps, and re-run this check to see the score fall.');
  return { title: 'ai-editability', findings, notes, scores: top.map(([file, s]) => ({ file, score: s, reasons: why.get(file) })) };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(meta.summary + '\nUsage: ' + meta.usage + '\n'); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write('No such folder: ' + root + '\n'); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
