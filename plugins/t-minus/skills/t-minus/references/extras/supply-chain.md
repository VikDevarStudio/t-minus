# Supply chain: dependencies and the build pipeline
**Phase:** B Security (with `security.md` 2.9 and the CI section of `repo-and-ci.md`)
**Applies when:** the project has a package manifest (package.json, requirements.txt, pyproject.toml and similar), a CI workflow or a Dockerfile.
**Helper:** `node <skill-dir>/scripts/tminus.mjs supply-chain <project-dir>`

Why it matters: most of the code that ships is other people's. A missing lockfile, a floating version, a look-alike package name or a moving CI action lets a stranger's new release run in your build and your production server.

`security.md` 2.9 asks for an audit and real package names; `repo-and-ci.md` asks for SHA-pinned actions and lockfile installs. This file adds the mechanical checks and what to do with each.

## Steps
1. Run the helper. It covers: no lockfile for a manifest, lockfile drift (package.json vs package-lock.json root entry, or the name missing from yarn/pnpm locks), wide ranges (`*`, `latest`, `>=`), requirements lines without `==`, extra package indexes, git/URL/tarball dependencies, install-time scripts in the project's own package.json, dependencies with install scripts (INFO), packages resolved outside the public registry, names one or two letters from a popular package, GitHub Actions not pinned to a 40-character SHA (third-party worse than `actions/*`), steps that pipe a downloaded script straight into a shell, Docker base images on `latest` or no tag, and `npm install` where `npm ci` belongs.
2. For every look-alike hit, open the package page on npmjs.com or pypi.org: publisher, weekly downloads, first release date, linked repository. A brand-new package with few downloads and a name close to a popular one is HIGH; a long-standing real package is a false alarm (note it and move on).
3. For every install script (the project's and the INFO list from the lockfile), read what it runs. Anything that downloads, decodes or evaluates code at install time is HIGH.
4. Run the ecosystem audit the helper does not do: `npm audit --omit=dev` / `pnpm audit` / `pip-audit` (only if installed or the user agrees to install it). Record CRITICAL/HIGH advisories that reach production code.
5. Check that CI and the Dockerfile install from the lockfile (`npm ci`, `pip install -r` with pinned lines, `--frozen-lockfile`), and that the Dockerfile copies the lockfile before installing.
6. Look for packages the code never imports (remove them) and for dependencies whose maintainer abandoned them (no release in years, archived repo) on the money or auth path.
7. Check Dependabot or Renovate is on and covers `github-actions` and `docker` as well as the package ecosystem, so SHA pins and base images get updates.

## Proving a fix
- Re-run the helper: the finding is gone.
- Delete `node_modules` (or a fresh virtualenv) and install from the lockfile only (`npm ci`, `pip install -r requirements.txt`); the app starts and the tests pass.
- For SHA-pinned actions, the workflow still runs green on a pull request.

## In the report
A "Supply chain" table: finding, file:line, severity, status (Fixed / Already OK / Not applicable / Needs human), and for look-alike names the registry facts you checked. List audit advisories separately with the package, version and fixed version. Branch protection and Dependabot settings on the git host are **Needs human** with where to click.
