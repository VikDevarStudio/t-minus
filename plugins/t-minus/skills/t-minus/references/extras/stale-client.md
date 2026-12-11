# Stale clients: old code still running after a deploy
**Phase:** E Reliability (release safety)
**Applies when:** the app has a service worker or PWA, a single-page front end, a mobile app, or an API used by clients you do not redeploy together with the server.
**Helper:** `node <skill-dir>/scripts/tminus.mjs stale-client <project-dir>`

Why it matters: after a release, some people keep running the old version: a tab left open for days, a service worker serving its cache, a phone app nobody updated. If the API changed, their screens break or, worse, send wrong data. With no way to tell them to reload or update, you cannot get them off a broken or unsafe version.

## Manual steps
1. **Run the helper.** It reports cache-first service workers with no version in the cache name, no old-cache cleanup and no skipWaiting or update prompt; front ends that never compare their version with the server; Expo / React Native / Flutter / Capacitor apps with no minimum-version check; and APIs with no version prefix or header. Most items are Low; a cache-first service worker that never changes its cache name and a mobile app with no minimum version are Medium.
2. **Preview test with an old session open (local copy).**
   - Start the current version, open it in a browser tab (and install the PWA or the mobile build if there is one), sign in and leave a form half filled.
   - Make a small breaking change on a branch: rename one response field the client reads, and change visible text.
   - Restart the server with the new version, without reloading the tab. Use the old tab: submit the form, navigate, refresh data. Note what breaks and whether anything tells the user to reload.
   - Reload once and then again: with a service worker, check the new text appears within one or two reloads and that DevTools > Application shows the new worker active and old caches gone.
   - For a mobile app, keep the old build installed and point it at the new server.
3. **Field changes since the last release:** compare the API responses (or serializers and `res.json` calls) with the last released commit (`git diff <last-tag> -- <api files>`). Every removed or renamed field needs either a version bump or a period where both names are sent.
4. **Forms and drafts:** a user who submits after a deploy must not lose what they typed; the server should accept the old shape for one release or answer with a clear "please reload" error.

## Proving a fix
Repeat the preview test: the old tab shows "a new version is available" (or reloads on the next navigation) and the old form still submits or fails with a clear message; the service worker picks up the new version within one reload; the old mobile build shows a blocking update screen when below the minimum version. Re-run the helper.

## In the report
What happened in the preview test for each client (old tab, PWA, mobile build), the helper's leads with their status, and the list of API fields changed since the last release with how each is handled.
