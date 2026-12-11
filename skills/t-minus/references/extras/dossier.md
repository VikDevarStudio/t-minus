# Dossier: what the next run should know about this app
**Phase:** A Recon (read it first) and H Report (update it last)
**Applies when:** the app will be audited more than once
**Helper:** `node <skill-dir>/scripts/tminus.mjs dossier init <project-dir>` and `dossier check <project-dir>`

Why it matters: every run re-learns the same things and re-asks the same questions. A short dossier keeps the architecture, the roles, the owner's decisions, accepted risks and findings already shown to be false, so the next run starts where this one ended and doesn't raise settled points again.

## Manual steps
1. Run `dossier init <project-dir>` once. It writes `.t-minus/dossier.md` with seven sections: Architecture, Roles, Data, Owner decisions, Accepted risks, Proven false findings, Settled questions. Accepted risks from `decisions.json` and the ledger, and findings marked false, are filled in. It never overwrites an existing dossier unless `--force` is given.
2. At the end of each run, update it: one claim per bullet, each ending with `(verified YYYY-MM-DD)`. Accepted risks are written as `- <id>: <reason> (expires YYYY-MM-DD, verified YYYY-MM-DD)`. Proven false findings name the evidence (test, request and response).
3. At the start of each run, run `dossier check <project-dir>`. It lists missing sections, accepted risks with no date or past their expiry (they count as open again), and claims older than 90 days (`--max-age` changes this), which must be re-verified before they are trusted. It exits 2 when anything needs attention.
4. The dossier is a memory aid, never proof. A claim is re-checked whenever the code it describes changed.

## Proving a fix
`dossier check` returns 0: all sections present, no expired risks, no stale claims.

## In the report
Mention that the dossier was read and updated, and list the claims that were re-verified.
