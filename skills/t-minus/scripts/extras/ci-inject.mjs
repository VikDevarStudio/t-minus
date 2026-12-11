// t-minus extra check: ci-inject (benchmark miss M9).
// Reads GitHub Actions workflows and composite actions and flags:
//  - untrusted event text (PR or issue titles and bodies, branch names, comment bodies,
//    commit messages) pasted straight into a run: script or a github-script script:
//  - pull_request_target / workflow_run workflows that check out the pull request's code
//  - write-all tokens, or no permissions block, on those privileged triggers
//  - secrets handed to steps that run the pull request's code
// Unpinned actions and npm install in CI are the supply-chain check's job, not this one.
// Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { walk, readText, excerpt, args, render } from './_lib.mjs';

export const meta = {
  name: 'ci-inject',
  idea: 'M9',
  kind: 'static',
  summary: 'GitHub Actions: untrusted titles, bodies and branch names in run: scripts, pull_request_target running PR code, write-all tokens, secrets given to PR code',
  usage: 'node tminus.mjs ci-inject <project-dir> [--json]',
};

// Event fields an outside contributor controls.
const UNTRUSTED = new RegExp([
  'github\\.event\\.(?:pull_request|issue|discussion)\\.(?:title|body)',
  'github\\.event\\.pull_request\\.head\\.(?:ref|label|repo\\.default_branch)',
  'github\\.event\\.(?:comment|review|review_comment)\\.body',
  'github\\.event\\.pages\\.[^}\\s]*\\.page_name',
  'github\\.event\\.(?:head_commit|commits\\.[^}\\s]*)\\.(?:message|author\\.(?:email|name))',
  'github\\.event\\.workflow_run\\.(?:head_branch|display_title|head_commit\\.(?:message|author\\.(?:email|name))|pull_requests\\.[^}\\s]*\\.head\\.ref)',
  'github\\.head_ref',
].join('|'));
const PR_HEAD_REF = /github\.event\.pull_request\.head\.(?:sha|ref)|github\.head_ref|github\.event\.workflow_run\.head_(?:sha|branch)|refs\/pull\/|github\.event\.number|pull_request\.number/;
const PRIVILEGED = ['pull_request_target', 'workflow_run'];
const TEXT_TRIGGERS = ['pull_request_target', 'workflow_run', 'issues', 'issue_comment', 'pull_request_review', 'pull_request_review_comment', 'discussion', 'discussion_comment'];
const RUNS_CODE = /\b(npm|npx|yarn|pnpm|bun|node|make|python3?|pip|poetry|pytest|tox|bundle|rake|gradle|mvn|cargo|go\s+(?:test|run|build)|composer|php|dotnet|\.\/)/;
const EXPR = /\$\{\{([\s\S]*?)\}\}/g;

const indentOf = (s) => (s.match(/^\s*/) || [''])[0].length;
const isBlank = (s) => !s.trim() || /^\s*#/.test(s);
const BLOCK = /^[|>][-+0-9]*\s*(#.*)?$/;

// Lines that belong to a key whose value starts on line i (inline value or block scalar).
function valueLines(lines, i, keyIndent, rest) {
  if (!BLOCK.test(rest.trim())) return [{ n: i, t: rest }];
  const out = [];
  for (let j = i + 1; j < lines.length; j++) {
    if (lines[j].trim() && indentOf(lines[j]) <= keyIndent) break;
    out.push({ n: j, t: lines[j] });
  }
  return out;
}

function topSection(lines, key) {
  const re = new RegExp('^[\\x22\\x27]?' + key + '[\\x22\\x27]?\\s*:(.*)$');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    const body = [{ n: i, t: m[1] }];
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim() && indentOf(lines[j]) === 0 && !/^\s*#/.test(lines[j])) break;
      body.push({ n: j, t: lines[j] });
    }
    return { line: i, body };
  }
  return null;
}

// Steps: list items under any "steps:" key, with their own lines.
function parseSteps(lines) {
  const steps = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)steps\s*:\s*$/);
    if (!m) continue;
    const S = m[1].length;
    let D = -1; let cur = null;
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j];
      if (isBlank(l)) { if (cur) cur.lines.push({ n: j, t: l }); continue; }
      const ind = indentOf(l);
      const dash = /^\s*-\s/.test(l) || /^\s*-$/.test(l);
      if (ind < S || (ind === S && !dash)) break;
      if (dash && (D === -1 || ind === D)) {
        D = ind;
        cur = { start: j, indent: ind, lines: [{ n: j, t: l.replace(/^(\s*)-/, '$1 ') }] };
        steps.push(cur);
      } else if (cur) cur.lines.push({ n: j, t: l });
    }
    i = j - 1;
  }
  for (const s of steps) {
    s.keyIndent = s.indent + 2;
    s.keys = {};
    s.lines.forEach((x, k) => {
      const km = x.t.match(/^(\s*)([A-Za-z_][\w-]*)\s*:(.*)$/);
      if (km && km[1].length === s.keyIndent) s.keys[km[2]] = { n: x.n, rest: km[3], idx: k };
    });
    s.sub = (key) => {
      const k = s.keys[key];
      if (!k) return [];
      return valueLines(s.lines.map((x) => x.t), k.idx, s.keyIndent, k.rest).map((v) => ({ n: s.lines[v.n] ? s.lines[v.n].n : k.n, t: v.t }));
    };
  }
  return steps;
}

function mapLines(stepLines, step, key) {
  // nested map under key (with:, env:)
  const k = step.keys[key];
  if (!k) return [];
  const out = [];
  if (k.rest.trim()) out.push({ n: k.n, t: k.rest });
  for (let j = k.idx + 1; j < step.lines.length; j++) {
    const x = step.lines[j];
    if (x.t.trim() && indentOf(x.t) <= step.keyIndent) break;
    out.push(x);
  }
  return out;
}

function scriptRegions(step) {
  const regions = [];
  if (step.keys.run) regions.push({ kind: 'run', lines: step.sub('run') });
  // github-script (and any action) "script:" under with:
  const w = mapLines(step.lines, step, 'with');
  for (let j = 0; j < w.length; j++) {
    const m = w[j].t.match(/^(\s*)script\s*:(.*)$/);
    if (!m) continue;
    const ind = m[1].length;
    const body = [];
    if (!BLOCK.test(m[2].trim())) body.push({ n: w[j].n, t: m[2] });
    else for (let k = j + 1; k < w.length; k++) { if (w[k].t.trim() && indentOf(w[k].t) <= ind) break; body.push(w[k]); }
    regions.push({ kind: 'script', lines: body });
  }
  return regions;
}

function checkFile(root, rel, out, counts) {
  const text = readText(root, rel) || '';
  const lines = text.replace(/\r/g, '').split('\n');
  const on = topSection(lines, 'on') || topSection(lines, 'true');
  const onText = on ? on.body.map((x) => x.t.replace(/#.*$/, '')).join(' ') : '';
  const triggers = new Set((onText.match(/[a-z_]+/g) || []).filter((w) => TEXT_TRIGGERS.includes(w) || ['pull_request', 'push', 'workflow_dispatch', 'schedule'].includes(w)));
  const priv = PRIVILEGED.filter((t) => triggers.has(t));
  const trigLine = (t) => { const x = on && on.body.find((b) => new RegExp('\\b' + t + '\\b').test(b.t)); return x ? x.n + 1 : (on ? on.line + 1 : 1); };

  // permissions
  const perm = topSection(lines, 'permissions');
  const permText = perm ? perm.body.map((x) => x.t).join('\n') : '';
  const jobPerm = lines.some((l) => /^\s{2,}permissions\s*:/.test(l));
  const writeAll = /write-all/.test(permText) || lines.some((l) => /^\s+permissions\s*:\s*write-all/.test(l));
  const anyWrite = writeAll || lines.some((l) => /^\s*(actions|checks|contents|deployments|discussions|id-token|issues|packages|pages|pull-requests|repository-projects|security-events|statuses|attestations)\s*:\s*write\b/.test(l));
  const usesSecrets = /secrets\.[A-Za-z_]/.test(text);
  const noPerm = !perm && !jobPerm;

  if (writeAll) {
    const n = perm && /write-all/.test(perm.body[0].t) ? perm.line + 1 : lines.findIndex((l) => /write-all/.test(l)) + 1;
    out.push({ sev: priv.length ? 'HIGH' : 'MEDIUM', file: rel, line: n, what: ('permissions: write-all gives every job a token that can push code, edit releases and change settings' + (priv.length ? (', and this workflow runs on ' + priv.join(', ') + ', which outside contributors can start') : '') + '.'),
      fix: 'Set the smallest permissions at the top (permissions: contents: read) and grant extra scopes only on the job that needs them.' });
  } else if (noPerm && priv.length) {
    out.push({ sev: 'MEDIUM', file: rel, line: trigLine(priv[0]), what: ('Workflow runs on ' + priv.join(', ') + ' with no permissions block, so it gets the repository\x27s default token, which is often read-write.'),
      fix: 'Add permissions: contents: read at the top of the workflow.' });
  }

  const steps = parseSteps(lines);
  counts.steps += steps.length;
  let headCheckout = null;
  steps.forEach((s, si) => {
    // 1. untrusted text in scripts
    for (const r of scriptRegions(s)) {
      for (const x of r.lines) {
        for (const m of x.t.matchAll(EXPR)) {
          const e = m[1].trim();
          const u = e.match(UNTRUSTED);
          if (!u) continue;
          const risky = priv.length || usesSecrets || anyWrite || [...triggers].some((t) => TEXT_TRIGGERS.includes(t));
          out.push({ sev: risky ? 'HIGH' : 'MEDIUM', file: rel, line: x.n + 1, what: ('' + u[0] + ' is pasted straight into a ' + (r.kind === 'run' ? 'run: shell script' : 'script: block') + ' (' + excerpt(x.t.trim(), 80) + '). Whoever writes that text can end the quote and run their own commands' + (usesSecrets || anyWrite ? ', with this job\x27s secrets and token' : '') + '.'),
            fix: (r.kind === 'run'
              ? ('Pass it through env: (for example TITLE: $' + '{{ ' + u[0] + ' }}) and use "$TITLE" in the script, always in double quotes.')
              : ('Pass it through env: and read process.env in the script, or read context.payload directly; never build code from the expression.')) });
        }
      }
    }
    // 2. checkout of the PR head on a privileged trigger
    const uses = s.keys.uses ? s.keys.uses.rest.trim().replace(/^[\x22\x27]|[\x22\x27]$/g, '') : '';
    if (/^actions\/checkout(@|$)/.test(uses) && priv.length) {
      const w = mapLines(s.lines, s, 'with');
      const ref = w.find((x) => /^\s*(ref|repository)\s*:/.test(x.t) && PR_HEAD_REF.test(x.t));
      if (ref) {
        headCheckout = { si, line: ref.n + 1 };
        const later = steps.slice(si + 1).filter((t) => t.keys.run && RUNS_CODE.test(t.sub('run').map((x) => x.t).join('\n')));
        const crit = usesSecrets || anyWrite || noPerm;
        out.push({ sev: crit ? 'CRITICAL' : 'HIGH', file: rel, line: ref.n + 1, what: ('Workflow runs on ' + priv.join(', ') + ' (line ' + trigLine(priv[0]) + ') and checks out the pull request\x27s own code (' + excerpt(ref.t.trim(), 70) + ')' + (later.length ? (', then runs it (' + excerpt(later.map((t) => t.sub('run').map((x) => x.t.trim()).join(' ')).join('; '), 60) + ')') : '') + '. Anyone can open a pull request whose install scripts or tests run here' + (crit ? (' with ' + [usesSecrets ? 'repository secrets' : '', writeAll ? 'a write-all token' : (anyWrite ? 'a write token' : (noPerm ? 'the default token' : ''))].filter(Boolean).join(' and ')) : '') + '.'),
          fix: 'Use on: pull_request for building and testing pull requests (no secrets, read-only token). If a privileged step is really needed, split it into a second workflow that never checks out or runs the pull request\x27s code.' });
      }
    }
    // 3. secrets given to steps that run PR code
    if (headCheckout && si > headCheckout.si) {
      const env = mapLines(s.lines, s, 'env').filter((x) => /secrets\.[A-Za-z_]/.test(x.t));
      const runText = s.sub('run').map((x) => x.t).join('\n');
      if (env.length && RUNS_CODE.test(runText)) {
        const names = env.map((x) => (x.t.match(/secrets\.([A-Za-z_]\w*)/) || [])[1]).filter(Boolean);
        out.push({ sev: 'HIGH', file: rel, line: env[0].n + 1, what: ('Secrets ' + names.join(', ') + ' are given to a step that runs the pull request\x27s code (' + excerpt(runText.trim(), 50) + '). A pull request can change that code to print or send them.'),
          fix: 'Remove secrets from steps that run pull request code. Tests should use test keys from a pull_request workflow or fakes; rotate these secrets if the workflow has already run on outside pull requests.' });
      }
    }
  });
}

export async function scan(root) {
  const out = [];
  const counts = { files: 0, steps: 0 };
  for (const rel of walk(root)) {
    const wf = /^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel);
    const action = /(^|\/)action\.ya?ml$/.test(rel) && !/(^|\/)node_modules\//.test(rel);
    if (!wf && !action) continue;
    counts.files++;
    checkFile(root, rel, out, counts);
  }
  const notes = [('Read ' + counts.files + ' workflow or action file(s), ' + counts.steps + ' step(s).')];
  if (!counts.files) notes.push('No GitHub Actions workflows found. Other CI systems (GitLab, Bitbucket, CircleCI) are not parsed: read their scripts for the same patterns by hand.');
  notes.push('Unpinned actions and npm install in CI are reported by the supply-chain check. Lead list: confirm each hit by reading the workflow.');
  return { title: 'ci-inject', findings: out, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
