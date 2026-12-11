// t-minus extra check: supply-chain (idea #22).
// Reads manifests, lockfiles, CI workflows and Dockerfiles and lists dependency
// and build-pipeline risks: missing or drifted lockfiles, wide version ranges,
// install-time scripts, git/URL dependencies, look-alike package names,
// unpinned GitHub Actions, piped installers and floating Docker base images.
// Read-only. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { walk, readText, args, render, excerpt } from './_lib.mjs';

export const meta = {
  name: 'supply-chain',
  idea: '#22',
  kind: 'static',
  summary: 'Lockfiles, version ranges, install scripts, look-alike names, unpinned CI actions and base images',
  usage: 'node tminus.mjs supply-chain <project-dir> [--json]',
};

// Small built-in lists of very popular names. A dependency one or two edits away
// from one of these, that is not itself on the list, is worth a look on the registry.
const POPULAR_NPM = [
  'react', 'react-dom', 'react-router', 'react-router-dom', 'next', 'vue', 'vue-router', 'nuxt', 'svelte', 'angular',
  'preact', 'express', 'koa', 'fastify', 'hapi', 'nestjs', 'lodash', 'underscore', 'axios', 'request', 'node-fetch',
  'moment', 'dayjs', 'date-fns', 'luxon', 'chalk', 'commander', 'yargs', 'inquirer', 'debug', 'dotenv', 'cross-env',
  'uuid', 'nanoid', 'classnames', 'clsx', 'prop-types', 'redux', 'react-redux', 'zustand', 'mobx', 'rxjs', 'jquery',
  'bootstrap', 'tailwindcss', 'postcss', 'autoprefixer', 'sass', 'less', 'webpack', 'vite', 'rollup', 'esbuild',
  'babel-loader', 'typescript', 'eslint', 'prettier', 'jest', 'mocha', 'chai', 'vitest', 'cypress', 'playwright',
  'puppeteer', 'nodemon', 'concurrently', 'mongoose', 'mongodb', 'mysql', 'mysql2', 'pg', 'sqlite3', 'sequelize',
  'prisma', 'typeorm', 'knex', 'redis', 'ioredis', 'socket.io', 'socket.io-client', 'ws', 'jsonwebtoken', 'bcrypt',
  'bcryptjs', 'passport', 'cors', 'helmet', 'morgan', 'multer', 'body-parser', 'cookie-parser', 'express-session',
  'compression', 'nodemailer', 'stripe', 'openai', 'firebase', 'firebase-admin', 'graphql', 'apollo-server',
  'zod', 'yup', 'joi', 'validator', 'sharp', 'cheerio', 'colors', 'glob', 'rimraf', 'mkdirp', 'fs-extra',
  'semver', 'minimist', 'async', 'bluebird', 'core-js', 'tslib', 'qs', 'ms', 'immer', 'formik', 'swr',
  'electron', 'three', 'd3', 'chart.js', 'winston', 'pino', 'supertest', 'husky', 'lint-staged', 'pm2',
  'aws-sdk', 'twilio', 'resend', 'marked', 'highlight.js', 'crypto-js', 'node-cron', 'cron', 'handlebars', 'ejs', 'pug',
];
const POPULAR_PYPI = [
  'requests', 'urllib3', 'numpy', 'pandas', 'scipy', 'matplotlib', 'seaborn', 'scikit-learn', 'django',
  'djangorestframework', 'django-cors-headers', 'flask', 'fastapi', 'uvicorn', 'gunicorn', 'starlette', 'pydantic',
  'sqlalchemy', 'alembic', 'psycopg2', 'psycopg2-binary', 'pymysql', 'mysqlclient', 'redis', 'celery', 'boto3',
  'botocore', 'pillow', 'beautifulsoup4', 'lxml', 'selenium', 'pytest', 'tox', 'black', 'flake8', 'pylint', 'mypy',
  'isort', 'jinja2', 'werkzeug', 'click', 'python-dotenv', 'pyyaml', 'cryptography', 'pyjwt', 'bcrypt', 'passlib',
  'httpx', 'aiohttp', 'openai', 'anthropic', 'langchain', 'transformers', 'torch', 'tensorflow', 'keras', 'stripe',
  'twilio', 'colorama', 'tqdm', 'six', 'setuptools', 'wheel', 'pip', 'certifi', 'idna', 'charset-normalizer',
  'python-dateutil', 'pytz', 'arrow', 'marshmallow', 'whitenoise', 'django-environ', 'django-storages', 'channels',
  'pymongo', 'mongoengine', 'opencv-python', 'scrapy', 'paramiko', 'fabric', 'docker', 'rich', 'typer', 'attrs',
];
const POP_NPM = new Set(POPULAR_NPM);
const POP_PY = new Set(POPULAR_PYPI.map(normPy));

function normPy(n) { return n.toLowerCase().replace(/[_.]+/g, '-'); }

// Optimal string alignment distance (Levenshtein plus adjacent swaps).
function dist(a, b) {
  const m = a.length; const n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

function lookAlike(name, popular, set) {
  if (set.has(name)) return null;
  for (const p of popular) {
    if (Math.abs(p.length - name.length) > 2) continue;
    // Plain suffixes like "-v2", "2" or "js" on a popular name are usually real forks, not look-alikes.
    if (name.startsWith(p) && /^(-?\d+|js|\.js|-js|-cli|-core|-types)$/.test(name.slice(p.length))) continue;
    const d = dist(name, p);
    if ((d === 1 && p.length >= 4) || (d === 2 && p.length >= 7)) return p;
  }
  return null;
}

const NPM_LOCKS = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'bun.lock'];

function lineIn(text, needle) {
  const i = text.indexOf(needle);
  if (i < 0) return undefined;
  return text.slice(0, i).split('\n').length;
}

function findUp(root, relDir, names) {
  let dir = relDir;
  for (;;) {
    for (const n of names) {
      const r = dir ? ('' + dir + '/' + n) : n;
      if (fs.existsSync(path.join(root, r))) return r;
    }
    if (!dir) return null;
    dir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
  }
}

function checkPackageJson(root, rel, out) {
  const text = readText(root, rel);
  let pkg;
  try { pkg = JSON.parse(text); } catch { return; }
  const dir = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
  const deps = pkg.dependencies || {};
  const dev = pkg.devDependencies || {};
  const all = { ...dev, ...deps };
  const names = Object.keys(all);
  const lock = findUp(root, dir, NPM_LOCKS);

  if (names.length && !lock) {
    out.push({ sev: 'MEDIUM', file: rel, line: lineIn(text, '\x22dependencies\x22') || 1,
      what: ('No lockfile for this package.json (' + names.length + ' dependencies). Every install can pull different versions, including a freshly published bad one.'),
      fix: 'Run npm install (or your package manager) once, commit package-lock.json / yarn.lock / pnpm-lock.yaml, and install with npm ci in CI and Docker.' });
  }

  for (const [name, spec] of Object.entries(all)) {
    const s = String(spec).trim();
    const isRuntime = name in deps;
    const line = lineIn(text, ('\x22' + name + '\x22'));
    if (/^(git\+|git:|github:|gitlab:|bitbucket:|https?:)/.test(s) || /^[\w.-]+\/[\w.-]+(#.*)?$/.test(s)) {
      out.push({ sev: 'MEDIUM', file: rel, line, what: ('\x22' + name + '\x22 comes from a git repo or URL (' + (excerpt(s, 60)) + '), not the registry. It can change under the same reference and skips registry checks.'),
        fix: 'Use a published registry version, or pin the git dependency to a full commit hash and review it.' });
      continue;
    }
    if (/^(file:|link:|workspace:|portal:|npm:)/.test(s)) continue;
    if (s === '*' || s === '' || s === 'latest' || s === 'x' || /^>=?\s*[\d.]+$/.test(s) || /\|\|/.test(s)) {
      out.push({ sev: isRuntime ? 'MEDIUM' : 'LOW', file: rel, line, what: ('\x22' + name + '\x22: \x22' + s + '\x22 accepts any future version' + (isRuntime ? ' of a runtime dependency' : '') + ', including a new major or a hijacked release.'),
        fix: 'Use a caret or exact range (for example \x22^1.4.2\x22) and let the lockfile pin the exact version.' });
    } else if (!lock && isRuntime && /^[\^~]/.test(s)) {
      out.push({ sev: 'LOW', file: rel, line, what: ('\x22' + name + '\x22: \x22' + s + '\x22 floats within its range and there is no lockfile to pin it.'),
        fix: 'Commit a lockfile; then caret ranges are fine.' });
    }
    if (!name.startsWith('@')) {
      const near = lookAlike(name.toLowerCase(), POPULAR_NPM, POP_NPM);
      if (near) out.push({ sev: 'MEDIUM', file: rel, line, what: ('\x22' + name + '\x22 is one or two letters away from the popular package \x22' + near + '\x22. Look-alike names are a common way to slip malware in.'),
        fix: ('Check the package on npmjs.com (publisher, weekly downloads, age, repository). If you meant \x22' + near + '\x22, switch to it and remove \x22' + name + '\x22.') });
    }
  }

  const scripts = pkg.scripts || {};
  for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish']) {
    if (!scripts[hook]) continue;
    const cmd = String(scripts[hook]);
    const risky = /(curl|wget|https?:\/\/|base64|eval|node\s+-e|\|\s*(ba|z)?sh\b)/.test(cmd);
    out.push({ sev: risky ? 'HIGH' : 'LOW', file: rel, line: lineIn(text, ('\x22' + hook + '\x22')),
      what: ('Install-time script \x22' + hook + '\x22: ' + (excerpt(cmd, 80)) + '. It runs on every install, on every machine and CI runner.' + (risky ? ' It downloads or evaluates code.' : '')),
      fix: risky ? 'Remove the download/eval from the install hook; vendor what it fetches or make it an explicit, reviewed setup step.' : 'Keep it if needed (for example husky); make sure it does only local work.' });
  }

  if (lock && lock.endsWith('package-lock.json') && path.posix.dirname(lock) === path.posix.dirname(rel)) {
    checkDrift(root, rel, text, lock, deps, dev, out);
  } else if (lock && /(yarn\.lock|pnpm-lock\.yaml|bun\.lock)$/.test(lock)) {
    const lt = readText(root, lock) || '';
    for (const name of names) {
      const esc = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
      if (!new RegExp(('(^|[\\s\x22\x27/])' + esc + '@'), 'm').test(lt) && !new RegExp(('^\\s+[\x27\x22]?' + esc + '[\x27\x22]?:'), 'm').test(lt)) {
        out.push({ sev: 'MEDIUM', file: rel, line: lineIn(text, ('\x22' + name + '\x22')), what: ('\x22' + name + '\x22 is in package.json but not in ' + lock + '. The lockfile is out of date, so frozen installs fail or resolve it fresh.'),
          fix: 'Run the package manager install once and commit the updated lockfile.' });
      }
    }
  }

  // Dependencies that run their own install scripts (from package-lock).
  if (lock && lock.endsWith('package-lock.json')) {
    let lj; try { lj = JSON.parse(readText(root, lock) || '{}'); } catch { lj = {}; }
    const withScripts = Object.entries(lj.packages || {}).filter(([k, v]) => k && v && v.hasInstallScript).map(([k]) => k.replace(/^.*node_modules\//, ''));
    if (withScripts.length) {
      out.push({ sev: 'INFO', file: lock, what: ('' + withScripts.length + ' installed package(s) run install scripts: ' + (excerpt(withScripts.join(', '), 160)) + '.'),
        fix: 'Expected for native modules (bcrypt, sharp, sqlite3). Anything unexpected here deserves a look; npm ci --ignore-scripts shows what breaks without them.' });
    }
    const odd = Object.entries(lj.packages || {}).filter(([k, v]) => k && v && v.resolved && !/^https:\/\/registry\.(npmjs\.org|yarnpkg\.com)\//.test(v.resolved));
    for (const [k, v] of odd.slice(0, 10)) {
      out.push({ sev: 'LOW', file: lock, line: lineIn(readText(root, lock) || '', ('\x22' + k + '\x22')), what: ('' + (k.replace(/^.*node_modules\//, '')) + ' resolves outside the public npm registry (' + (excerpt(v.resolved, 70)) + ').'),
        fix: 'Fine for a private registry you control; otherwise switch to the registry version.' });
    }
  }
}

function checkDrift(root, rel, text, lockRel, deps, dev, out) {
  let lj; try { lj = JSON.parse(readText(root, lockRel) || ''); } catch { return; }
  const top = (lj.packages && lj.packages['']) || null;
  if (!top) {
    if (lj.lockfileVersion === 1) out.push({ sev: 'LOW', file: lockRel, what: 'Old lockfile format (lockfileVersion 1).', fix: 'Regenerate with a current npm.' });
    return;
  }
  const check = (want, have, label) => {
    for (const [name, spec] of Object.entries(want)) {
      if (!(name in (have || {}))) {
        out.push({ sev: 'MEDIUM', file: rel, line: lineIn(text, ('\x22' + name + '\x22')), what: ('\x22' + name + '\x22 is in package.json ' + label + ' but missing from ' + lockRel + '. npm ci will refuse to install, or a plain install resolves it fresh.'),
          fix: 'Run npm install once and commit the updated package-lock.json.' });
      } else if (String(have[name]) !== String(spec)) {
        out.push({ sev: 'LOW', file: rel, line: lineIn(text, ('\x22' + name + '\x22')), what: ('\x22' + name + '\x22 is \x22' + spec + '\x22 in package.json but \x22' + (have[name]) + '\x22 in ' + lockRel + '. The lockfile is out of date.'),
          fix: 'Run npm install once and commit the updated package-lock.json.' });
      }
    }
    for (const name of Object.keys(have || {})) {
      if (!(name in want)) out.push({ sev: 'LOW', file: lockRel, what: ('\x22' + name + '\x22 is in ' + lockRel + ' ' + label + ' but no longer in package.json.'), fix: 'Run npm install once and commit the updated lockfile.' });
    }
  };
  check(deps, top.dependencies, 'dependencies');
  check(dev, top.devDependencies, 'devDependencies');
}

function checkRequirements(root, rel, out) {
  const text = readText(root, rel) || '';
  const lines = text.split('\n');
  let pinned = 0; let hashed = 0; let total = 0;
  lines.forEach((raw, i) => {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) return;
    if (/^--?(extra-index-url|index-url|i)\b/.test(line)) {
      const extra = /extra-index-url/.test(line);
      out.push({ sev: extra ? 'MEDIUM' : 'LOW', file: rel, line: i + 1, what: ('' + (extra ? 'Extra package index' : 'Custom package index') + ': ' + (excerpt(line, 70)) + '.' + (extra ? ' pip may take a same-named package from either index (dependency confusion).' : '')),
        fix: extra ? 'Use a single index that proxies PyPI, or pin with --hash so a swapped package fails to install.' : 'Make sure the index is yours and served over https.' });
      return;
    }
    if (/^-[rc]\s/.test(line) || line.startsWith('-')) {
      if (/^-e\s+(git\+|https?:)/.test(line)) out.push({ sev: 'MEDIUM', file: rel, line: i + 1, what: ('Editable install from a repo: ' + (excerpt(line, 70)) + '.'), fix: 'Use a released version, or pin the repo URL to a full commit hash.' });
      return;
    }
    total++;
    if (/--hash=/.test(raw)) hashed++;
    if (/(git\+|https?:\/\/|\.tar\.gz|\.zip|\.whl)/.test(line) && !/@[0-9a-f]{40}/.test(line)) {
      out.push({ sev: 'MEDIUM', file: rel, line: i + 1, what: ('Dependency from a URL or repo: ' + (excerpt(line, 70)) + '. It can change without a version bump.'),
        fix: 'Use a PyPI release with ==, or pin the URL to a full commit hash.' });
      return;
    }
    const m = line.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)(\[[^\]]*\])?\s*(.*)$/);
    if (!m) return;
    const name = m[1]; const spec = m[3].split(';')[0].trim();
    const near = lookAlike(normPy(name), POPULAR_PYPI.map(normPy), POP_PY);
    if (near) out.push({ sev: 'MEDIUM', file: rel, line: i + 1, what: ('\x22' + name + '\x22 is one or two letters away from the popular package \x22' + near + '\x22.'),
      fix: ('Check it on pypi.org (maintainer, downloads, release history). If you meant \x22' + near + '\x22, switch to it.') });
    if (/^===?\s*[\w.]+$/.test(spec) && !/\*/.test(spec)) { pinned++; return; }
    if (/^~=/.test(spec) || /^==.*\*/.test(spec) || (/</.test(spec) && />/.test(spec))) {
      out.push({ sev: 'LOW', file: rel, line: i + 1, what: ('\x22' + name + spec + '\x22 allows a range of versions; installs are not repeatable.'), fix: 'Pin with == (for example from pip freeze) or use a lock tool (pip-tools, uv, poetry).' });
      return;
    }
    out.push({ sev: 'MEDIUM', file: rel, line: i + 1, what: ('\x22' + name + (spec ? (' ' + spec) : '') + '\x22 is not pinned with ==. Each build can install a different version, including a new major release.'),
      fix: 'Pin every line with == (pip freeze, or pip-compile from a requirements.in) and rebuild.' });
  });
  if (total && pinned === total && hashed === 0) {
    out.push({ sev: 'INFO', file: rel, what: ('All ' + total + ' requirements are pinned, but without --hash, so a replaced file on the index would still install.'), fix: 'Optional: pip-compile --generate-hashes and pip install --require-hashes.' });
  }
}

function checkPyproject(root, rel, out) {
  const text = readText(root, rel) || '';
  const dir = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
  const hasDeps = /^\s*\[tool\.poetry\.dependencies\]/m.test(text) || /^\s*dependencies\s*=\s*\[\s*[\x22\x27]/m.test(text) || /^\s*dependencies\s*=\s*\[\s*$/m.test(text);
  if (!hasDeps) return;
  const lock = findUp(root, dir, ['poetry.lock', 'uv.lock', 'pdm.lock', 'requirements.txt', 'requirements.lock']);
  if (!lock) out.push({ sev: 'MEDIUM', file: rel, line: lineIn(text, 'dependencies') || 1, what: 'pyproject.toml lists dependencies but there is no lockfile (poetry.lock, uv.lock, pdm.lock) or pinned requirements file.',
    fix: 'Generate and commit a lockfile with your tool (poetry lock, uv lock, pdm lock).' });
}

function checkWorkflow(root, rel, out) {
  const text = readText(root, rel) || '';
  const lines = text.split('\n');
  lines.forEach((raw, i) => {
    const m = raw.match(/^\s*-?\s*uses:\s*[\x27\x22]?([^\x27\x22\s#]+)[\x27\x22]?/);
    if (m) {
      const ref = m[1];
      if (ref.startsWith('./') || ref.startsWith('.\\')) return;
      if (ref.startsWith('docker://')) {
        if (!/@sha256:/.test(ref)) out.push({ sev: 'LOW', file: rel, line: i + 1, what: ('Docker action ' + ref + ' is not pinned to a digest.'), fix: 'Pin it as docker://image@sha256:<digest>.' });
        return;
      }
      const at = ref.lastIndexOf('@');
      const action = at > 0 ? ref.slice(0, at) : ref;
      const version = at > 0 ? ref.slice(at + 1) : '';
      if (/^[0-9a-f]{40}$/.test(version)) return;
      const firstParty = /^(actions|github)\//.test(action);
      const isTag = /^v?\d+(\.\d+){0,2}$/.test(version);
      let sev;
      if (!version) sev = firstParty ? 'MEDIUM' : 'HIGH';
      else if (isTag) sev = firstParty ? 'LOW' : 'MEDIUM';
      else sev = firstParty ? 'MEDIUM' : 'HIGH';
      const kind = !version ? 'no version at all' : isTag ? ('the tag ' + version + ', which its owner can move') : ('the branch ' + version + ', which changes with every push');
      out.push({ sev, file: rel, line: i + 1, what: ('' + (firstParty ? 'GitHub' : 'Third-party') + ' action ' + action + ' is pinned to ' + kind + '. This job runs whatever that reference points to' + (firstParty ? '' : ', with the job\x27s secrets') + '.'),
        fix: ('Pin to a full commit SHA with the version as a comment, e.g. uses: ' + action + '@<40-char-sha> # ' + (isTag ? version : 'v4.x.y') + '. Dependabot can keep SHA pins updated.') });
    }
    pipedInstall(raw, rel, i, out);
    if (/\bnpm\s+(install|i)\b(?!\s+-g)(?!\s+[\w@])/.test(raw) && /run:/.test(raw + (lines[i - 1] || ''))) {
      out.push({ sev: 'LOW', file: rel, line: i + 1, what: 'CI runs npm install instead of npm ci, so it can rewrite the lockfile and pull versions nobody tested.', fix: 'Use npm ci (or pnpm install --frozen-lockfile / yarn install --immutable).' });
    }
  });
}

const PIPE = /\b(curl|wget|iwr|Invoke-WebRequest)\b[^\n|]*\|\s*(?:\S+\s+)?(?:-\S+\s+)?(sh|bash|zsh|dash|ash|python3?|node|perl|ruby|iex)\b/i;
const SUBST = /\b(sh|bash|zsh)\b[^\n]*(<\(\s*|\$\(\s*|\x60\s*)(curl|wget)\b/;
function pipedInstall(raw, rel, i, out) {
  if (PIPE.test(raw) || SUBST.test(raw)) {
    out.push({ sev: 'MEDIUM', file: rel, line: i + 1, what: ('Downloads a script and runs it in one step: ' + (excerpt(raw.trim(), 90)) + '. Whatever the server returns at build time runs with the build\x27s rights.'),
      fix: 'Download to a file, check its SHA-256 against a pinned value, then run it; or use a versioned package or official image instead.' });
  }
}

function checkDockerfile(root, rel, out) {
  const text = readText(root, rel) || '';
  const stages = new Set();
  const args0 = {};
  const lines = text.split('\n');
  let copiesLock = false;
  lines.forEach((raw, i) => {
    const a = raw.match(/^\s*ARG\s+(\w+)=(\S+)/i);
    if (a) args0[a[1]] = a[2];
    const m = raw.match(/^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i);
    if (m) {
      let image = m[1];
      if (m[2]) stages.add(m[2].toLowerCase());
      if (image === 'scratch' || stages.has(image.toLowerCase()) && !m[2]) return;
      if (stages.has(image.toLowerCase())) return;
      image = image.replace(/\$\{?(\w+)\}?/g, (_, k) => args0[k] ?? ('$' + k));
      if (/@sha256:[0-9a-f]{64}$/.test(image)) return;
      const nameTag = image.split('/').pop();
      const tag = nameTag.includes(':') ? nameTag.split(':').pop() : '';
      if (!tag || tag === 'latest') {
        out.push({ sev: 'MEDIUM', file: rel, line: i + 1, what: ('Base image ' + image + ' ' + (tag ? 'uses the latest tag' : 'has no tag (means latest)') + '. Each build can get a different OS and runtime.'),
          fix: 'Pin a specific version tag (for example node:22.12-alpine), ideally with @sha256:<digest>.' });
      } else if (!/\$/.test(tag)) {
        out.push({ sev: 'INFO', file: rel, line: i + 1, what: ('Base image ' + image + ' is pinned to a tag but not a digest; the tag can be re-pushed.'), fix: 'Optional: add @sha256:<digest> and let Dependabot/Renovate update it.' });
      }
    }
    if (/^\s*COPY\b.*(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|\*\.json|\s\.\s)/i.test(raw)) copiesLock = true;
    if (/^\s*RUN\b.*\bnpm\s+(install|i)\b(?!\s+-g)/i.test(raw)) {
      out.push({ sev: 'LOW', file: rel, line: i + 1, what: ('Image build runs npm install' + (copiesLock ? '' : ' before any lockfile is copied in') + ', so builds are not repeatable.'),
        fix: 'COPY package.json package-lock.json ./ then RUN npm ci --omit=dev.' });
    }
    pipedInstall(raw, rel, i, out);
  });
}

function checkCompose(root, rel, out) {
  const text = readText(root, rel) || '';
  text.split('\n').forEach((raw, i) => {
    const m = raw.match(/^\s*image:\s*[\x27\x22]?([^\x27\x22\s#]+)/);
    if (!m) return;
    const nameTag = m[1].split('/').pop();
    if (/@sha256:/.test(m[1]) || /\$/.test(m[1])) return;
    if (!nameTag.includes(':') || nameTag.endsWith(':latest')) {
      out.push({ sev: 'LOW', file: rel, line: i + 1, what: ('Service image ' + (m[1]) + ' is unpinned (latest).'), fix: 'Pin a version tag so a restart does not silently upgrade it.' });
    }
  });
}

export async function scan(root, opt = {}) {
  const out = [];
  const files = walk(root);
  const counts = { manifests: 0, workflows: 0, dockerfiles: 0 };
  for (const rel of files) {
    const base = path.posix.basename(rel);
    if (base === 'package.json') { counts.manifests++; checkPackageJson(root, rel, out); }
    else if (/^requirements([-_.][\w.-]*)?\.(txt|in)$/i.test(base) && !base.endsWith('.in')) { counts.manifests++; checkRequirements(root, rel, out); }
    else if (base === 'pyproject.toml') { counts.manifests++; checkPyproject(root, rel, out); }
    else if (base === 'Pipfile' && !fs.existsSync(path.join(root, ('' + rel + '.lock')))) { counts.manifests++; out.push({ sev: 'MEDIUM', file: rel, what: 'Pipfile without Pipfile.lock.', fix: 'Run pipenv lock and commit Pipfile.lock.' }); }
    else if (base === 'Gemfile' && !fs.existsSync(path.join(root, ('' + rel + '.lock')))) { counts.manifests++; out.push({ sev: 'MEDIUM', file: rel, what: 'Gemfile without Gemfile.lock.', fix: 'Run bundle install and commit Gemfile.lock.' }); }
    else if (base === 'composer.json' && !fs.existsSync(path.join(root, rel.replace(/json$/, 'lock')))) { counts.manifests++; out.push({ sev: 'MEDIUM', file: rel, what: 'composer.json without composer.lock.', fix: 'Run composer install and commit composer.lock.' }); }
    else if (base === 'go.mod' && !fs.existsSync(path.join(root, rel.replace(/mod$/, 'sum')))) { counts.manifests++; out.push({ sev: 'MEDIUM', file: rel, what: 'go.mod without go.sum.', fix: 'Run go mod tidy and commit go.sum.' }); }
    else if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel) || /(^|\/)(\.gitlab-ci|bitbucket-pipelines|azure-pipelines)\.ya?ml$/.test(rel)) { counts.workflows++; checkWorkflow(root, rel, out); }
    else if (/^(Dockerfile|Containerfile)([.-][\w.-]+)?$/.test(base) || base.endsWith('.Dockerfile')) { counts.dockerfiles++; checkDockerfile(root, rel, out); }
    else if (/^(docker-)?compose([.-][\w.-]+)?\.ya?ml$/.test(base)) checkCompose(root, rel, out);
    else if (/\.(sh|bash)$/.test(base) || base === 'Makefile' || base === 'Procfile') {
      const t = readText(root, rel) || '';
      t.split('\n').forEach((raw, i) => pipedInstall(raw, rel, i, out));
    }
  }
  const notes = [('Looked at ' + counts.manifests + ' manifest(s), ' + counts.workflows + ' CI workflow(s), ' + counts.dockerfiles + ' Dockerfile(s).')];
  if (!counts.manifests && !counts.workflows && !counts.dockerfiles) notes.push('No manifests, workflows or Dockerfiles found: nothing to check here.');
  notes.push('Not covered here: known CVEs (run npm audit / pip-audit), abandoned packages, licenses. Look-alike hits need a registry check before they count.');
  return { title: 'supply-chain', findings: out, notes };
}

export async function run(argv) {
  const { pos, opt } = args(argv);
  if (opt.help) { process.stdout.write(('' + meta.summary + '\nUsage: ' + meta.usage + '\n')); return 0; }
  const root = path.resolve(pos[0] || '.');
  if (!fs.existsSync(root)) { process.stderr.write(('No such folder: ' + root + '\n')); return 1; }
  return render(await scan(root, opt), !!opt.json);
}
