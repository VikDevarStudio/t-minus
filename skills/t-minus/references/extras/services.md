# Services and Seams: Monorepos and Multi-Service Apps
**Phase:** A Recon (map the services first), then B Security for the seams
**Applies when:** the repo holds more than one service (several package.json or requirements files, a docker-compose with several services, a worker next to an API), or one service trusts calls from another
**Helper:** `node <skill-dir>/scripts/tminus.mjs services <project-dir>`

Why it matters: each service may look safe alone, while the gaps sit between them. An internal API that trusts an `X-User-Id` header, a database shared by three services, an admin service published on a public port: these are where one small bug turns into access to everything.

## What the helper finds
- Services: folders with their own package.json, requirements.txt, pyproject.toml, go.mod, Dockerfile and similar, plus docker-compose services and their published ports.
- Internal calls: URLs to other compose services or internal hosts, and `*_SERVICE_URL` / `INTERNAL_*` settings.
- Identity headers read with no signature check in the same file (`x-user-id`, `x-forwarded-user`, `x-internal-user`, `HTTP_X_..._USER`).
- The same database setting used by several services.
- Databases or internal/admin services published on all interfaces, and internal-looking routes inside a public service.

## Manual steps
1. Draw the service list with who calls whom (from the helper's notes and the code) and run the normal audit on each service, starting with the one that faces the internet.
2. For every seam, prove on a local copy (`docker compose up` on your own machine) what happens when a request arrives from outside the internal network: with a forged identity header, without the service token, on the published port.
3. Check that the public proxy or gateway strips identity headers coming from clients.
4. For a shared database, list which service writes which tables and whether each has its own database user.

## Proving a fix
- A request from outside with a forged header gets 401/403; the internal caller with a valid signed token still works.
- Database and admin ports are no longer published (or bound to 127.0.0.1); re-run the helper with no findings.

## In the report
A service map (service, what it does, published ports, who it calls), then each seam as a finding with the request that proved it. Deployed infrastructure (cloud firewalls, private networks) is **Needs human**: ask the owner to confirm it.
