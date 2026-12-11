# Data diet
**Phase:** D Legal (data minimization, `legal.md` 4.2 and 4.2b)
**Applies when:** the app collects personal data through forms, request bodies or stored model fields
**Helper:** `node <skill-dir>/scripts/tminus.mjs data-diet <project-dir>`

Why it matters: every field you don't need is pure risk: it can leak, it must be listed in the privacy policy, and data-minimization rules (GDPR art. 5, UU PDP) say not to collect it. "We ask for date of birth and never use it" is an easy finding to fix before launch and a hard one to explain after a breach.

The helper lists personal fields (from the same detection as `blast-radius`, plus form inputs), counts where the code writes each one and where it reads it back (pages, responses, emails, logic such as WHERE clauses or filters), and reports fields that are written but never read. A whole-row dump (`SELECT *`, a serializer with `exclude` or `__all__`) and the Django admin don't count as a use. It also lists leads where a third party gets personal fields its kind of service doesn't usually need (an address to a payment gateway, anything personal to an AI or analytics service).

## Steps beyond the helper
1. Confirm each "collected but unused" field: search the frontend, emails, exports, jobs and admin screens by hand. A field used only by a planned feature is still unused today; note it.
2. Look for fields the helper misses: data read under another name (a column renamed in a serializer or mapped in the frontend), JSON blobs that hold many fields, and automatic data (IP, device, location from the browser).
3. For each third-party lead, read the call and the provider's docs: is the field required, optional, or not used? Optional personal fields are a removal candidate.
4. Ask the owner, one question per field: "The app collects X (risk: Y). Nothing uses it. Remove it from the form and the database, keep it with a written purpose, or keep it for a planned feature?" Removal is a product decision; never drop a column without a yes.
5. If they keep it, write the purpose into the data map and the privacy policy, and record the risk in the report.

## Proving a fix
The field is gone from the form, the request handling and the schema (with a migration), stored values are deleted, and the helper no longer lists it. For third-party leads, the payload no longer carries the field (read the code or a local mock's log).

## Report
A **Data diet** table: field, kind, where collected, reads/writes, decision (removed / kept with purpose / waiting for owner), and the risk saved. Unused sensitive fields (health, location, ID, financial, children) also go in the data map as minimization findings.
