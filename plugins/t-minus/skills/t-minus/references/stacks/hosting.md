# Hosting pack (Vercel, Netlify, Railway, Render, Cloudflare, Fly.io and similar)

- **Production and preview are separate.** Preview and staging deployments use their own database and test keys, never production data or live payment keys.
- **Preview URLs are protected:** behind the host's deployment protection or a password, and sent with `noindex`, so search engines and strangers don't find half-finished builds.
- **Public variable prefixes hold no secrets:** `NEXT_PUBLIC_`, `VITE_`, `EXPO_PUBLIC_`, `PUBLIC_`, `REACT_APP_` and similar end up in the browser.
- **Build logs don't print secrets,** and environment variables marked sensitive aren't readable by everyone on the team.
- **The platform's limits fit the app:** function timeouts, memory, request body size, cold starts, and whether files written to disk survive a restart. SQLite and uploads need a persistent volume; serverless platforms usually don't keep local files.
- **Rollback is one click** (or one command), and the user knows where it is.
- **Custom domains** force HTTPS and redirect `www` and apex to one canonical host.
- **Spend limits or usage alerts** are set where the host offers them.
- **Team access:** two-factor authentication for every member; deploy hooks and API tokens are secret and scoped.
- **Attack items for the red-team pass:** find a preview URL that serves production data; look for secrets in the built JavaScript.
