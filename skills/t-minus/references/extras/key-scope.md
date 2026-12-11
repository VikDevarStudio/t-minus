# Key Scope: Use the Smallest Key That Works
**Phase:** B Security
**Applies when:** the app uses API keys, service tokens or database URLs (payments, AI, storage, database, messaging, GitHub)
**Helper:** `node <skill-dir>/scripts/tminus.mjs key-scope <project-dir>`

## Why it matters
Most apps use the broadest key the provider offers: a full Stripe secret key to create one checkout session, an organization-wide AI key, a database owner account for simple reads. When that key leaks (logs, a bundle, a laptop), the damage is everything the key could do, not what the app used it for.
The helper reads env files and code, says what the code calls with each key, what that key type can also do, and the narrower key to use. It flags secrets with a public prefix (`NEXT_PUBLIC_`, `VITE_` and similar), keys sent to the browser in a response or template, values written into code as a fallback, unused keys and broad workflow tokens. Values are never printed beyond their first 4 characters.

## Manual steps
1. Treat any CRITICAL (secret reaching the browser) as a leak: open the page or bundle on a local copy and search for the first characters. Plan a rotation with the owner.
2. For each MEDIUM, open the provider dashboard with the owner and compare the key's permissions with the "used" list. The dashboard is the truth; the helper only sees SDK calls.
3. Check that development and production use separate keys and that test keys are used in tests.
4. Rotating or creating keys changes accounts: that is Needs human, done by the owner.

## Proving a fix
The new key appears in the env files with its narrower type (for example `rk_` or a project key), the app's flows still work on a local copy, and the helper shows INFO "already a narrow key type". For browser leaks, the bundle no longer contains the value and the old key has been revoked.

## In the report
One line per key: name, type, where it is used, what it can do beyond that, and the suggested key. Never paste key values.
