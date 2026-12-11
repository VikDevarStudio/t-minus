# Logout Leftovers: What the Next Person on the Device Sees
**Phase:** B Security (shared devices; privacy items also feed D Legal)
**Applies when:** the app has sign-in and runs in a browser or a mobile web view that more than one person might use (family phones, shared computers, kiosks)
**Helper:** `node <skill-dir>/scripts/tminus.mjs logout-leftovers <project-dir>`

## Why it matters
Signing out should leave nothing behind for the next person. Often the token stays in `localStorage`, the profile and cart stay too, the server session is never ended, push notifications keep arriving for the old account, and the Back button shows private pages from the browser cache.
This check adds what `cache-leak` does not: `cache-leak` covers shared caches (CDN, proxy, app memory) that serve one user's page to another, and checks headers live. `logout-leftovers` covers what stays on the device: browser storage written with personal data, client sign-out handlers that leave keys, IndexedDB, Cache Storage or service worker data, server sign-out that only clears the cookie, push tokens not removed on sign-out or account deletion, signed-in server-rendered pages without `Cache-Control: no-store`, and carts or drafts kept per device instead of per user.

## Manual steps
1. On a local copy, sign in as user A, use the app (cart, drafts, profile), sign out. Open DevTools > Application and list what is left in Local Storage, Session Storage, IndexedDB, Cache Storage and cookies.
2. Press Back after sign-out. Private pages must not show. Reopen the app: you must be signed out.
3. Copy the session cookie before sign-out and send it after: the server must refuse it.
4. If the app uses push, sign out and send a test notification to A on a local setup: the device must not get it.
5. Sign in as B on the same browser: B must not see A's cart, drafts or recent searches.

## Proving a fix
Repeat steps 1 to 5 and record the results; storage is empty of A's data, the old cookie gets 401, and the helper no longer reports HIGH or MEDIUM. Push and real-device behaviour need a real device; say so if not tested.

## In the report
One finding per leftover: what stays, where it is written, the proof from the manual steps, and the fix.
