# API-only pack

Part of the t-minus skill. Read this when the product is an API with no user interface of its own (or the UI is a thin demo). Run `../security.md`, `../reliability.md`, `../operations.md` and `../legal.md` as usual; skip the UX, accessibility and SEO checklists and say why in the report. Test on a local copy with test API keys.

- **Pagination limits.** Test: ask for a page size of 100000, a negative offset, and a tampered cursor. Proof: page size capped, bad values refused, cursors can't reach another account's data.
- **Idempotency keys** on every request that creates money movement or side effects. Test: send the same key twice (same result, no second effect) and the same key with a different body (refused). Proof: a test for each.
- **Outgoing webhooks are signed.** Test: read a webhook the API sends. Proof: signed with a per-customer secret and a timestamp, retried with backoff, and the docs show customers how to verify it.
- **Versioning.** Test: call the old version after a breaking change. Proof: it still works, or answers with a clear deprecation notice and date in headers or body.
- **The OpenAPI file is accurate.** Test: compare every route in the code with the spec (method, path, auth, status codes, fields), and send requests built from the spec to the local server. Proof: no route missing from either side, and responses match the schemas.
- **Errors are consistent and quiet.** Test: send malformed JSON, a wrong type and an unknown route. Proof: one error format, no stack traces (`../security.md` 2.5).
- **Rate limits are visible.** Test: send one more request than the limit. Proof: limits per key, with remaining and reset in headers, and 429 with a retry time.
- **Keys are scoped and revocable** (`../admin-and-b2b.md` API keys). Test: use a read-only key to write. Proof: refused.
- **CORS stays closed** unless browsers are meant to call the API. Test: send a request with a foreign `Origin`. Proof: no permissive CORS headers (`../security.md` 2.8).
