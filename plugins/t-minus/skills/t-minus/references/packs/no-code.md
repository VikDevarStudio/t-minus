# No-code platform pack

Part of the t-minus skill. Read this when the app is built on Bubble, FlutterFlow, Glide, Softr, Adalo or a similar no-code platform. There is often little or no source code, so audit from the platform's **exports and settings** (exported JSON or code, screenshots of settings the owner sends) and test the **running app** with test accounts, in a development or test version where the platform offers one. Settings move between releases: check the platform's current docs for names, and mark anything only the dashboard can change as Needs human.

## Every platform

- **Hiding is not protecting.** A page that redirects logged-out users, or a hidden element, doesn't protect the data behind it. Test: log out (or use a second test user) and call the data endpoints the app's network panel shows. Proof: data rules refuse the request.
- **Keys in the app.** Test: search the exported code, page source and network calls for API keys of connected services. Proof: only public, limited keys; others are moved into the platform's server-side settings or backend actions.
- **Backend actions require login.** Test: call each workflow, action or webhook endpoint with no session. Proof: refused unless it is meant to be public.

## Platform notes

- **Bubble:** privacy rules on every data type (test the data API and searches as a logged-out user and as another user); backend workflows exposed as a public API, and whether each one may run without authentication; option sets and app texts are visible to everyone.
- **FlutterFlow:** the backend is usually Firebase or Supabase, so load `../stacks/firebase.md` or `../stacks/supabase.md` and check its rules; check custom code and exported code for keys.
- **Glide:** row owners on every table with private data, and whether the source sheet or table is shared more widely than the app.
- **Softr:** the data source's own permissions (for example an Airtable base) as well as page and block visibility in Softr; user groups map to the right records.
- **Adalo:** collection permissions and custom actions that carry keys.

## Fixes

Write each fix as a step in the platform's settings or a paste-ready prompt for its AI builder (`builders.md`), plus a click-through check the owner can do to confirm it.
