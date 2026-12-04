# Next.js pack

- **Patched version.** Middleware could be bypassed with a crafted header in older releases (CVE-2025-29927); it is fixed in 15.2.3, 14.2.25, 13.5.9 and 12.3.5. Check the project's version against current Next.js and React security advisories and update to a patched release.
- **Middleware is not the only lock.** Check authentication and authorization again where data is read or changed: in route handlers, server actions and the data access layer. Vercel itself recommends not relying on middleware alone.
- **Server actions are public endpoints.** Anyone can call them with any input, so each one checks the user, checks permission for that specific record, and validates input.
- **Public environment variables:** anything prefixed `NEXT_PUBLIC_` ships to every browser. No secrets there.
- **Server-only code stays on the server:** modules that read secrets or the database import `server-only`, so they fail the build if a client component imports them.
- **Don't send whole records to the browser.** Props passed from server to client components end up in the page. Pass only the fields the UI needs (no password hashes, internal notes or other users' data).
- **Caching never mixes users.** Pages and fetches that show personal data are not statically cached or shared between users (check `revalidate`, `fetch` cache options and full-route caching).
- **Image optimization** limits `images.remotePatterns` to known hosts, so the app isn't an open image proxy.
- **Security headers** are set in `next.config` `headers()` or middleware, including a Content-Security-Policy (nonces if inline scripts are needed).
- **Attack items for the red-team pass:** call a server action directly with another user's record ID; request a protected page with the `x-middleware-subrequest` header; look for secrets in the built JavaScript.
