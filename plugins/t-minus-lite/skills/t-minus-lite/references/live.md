# Live site checklist (live mode)

Part of the t-minus skill. These checks look at the **deployed** app from the outside, the way a visitor or attacker first sees it. Record each in the report as Fixed / Already OK / Not applicable (with reason) / Needs human.

## Rules before any request

- **Only sites the user owns or runs.** Ask for the exact URL(s) and have the user confirm they operate them. If a domain looks like it belongs to someone else, stop and say so.
- **Look, don't attack.** Plain page loads, `HEAD` requests and DNS lookups only. No logging in with guessed credentials, no fuzzing or scanners, no load, no form submissions with fake data, nothing that changes data.
- **Keep it small.** A few dozen requests in total, spaced out. Stop if the site starts returning errors or rate-limit responses.
- Tools: `curl -sI` / `curl -s` (or a web fetch tool) for HTTP, and `dig` / `nslookup` for DNS. If neither DNS tool exists, use a DNS-over-HTTPS JSON endpoint such as `https://dns.google/resolve?name=example.com&type=TXT`.
- Findings go into the same Summary table as the code audit. In live mode alone, the report says which code areas were **not** checked.

## 1. HTTPS and certificate

- `http://` redirects to `https://` on the apex domain and `www`, in one hop, to one canonical host.
- The certificate is valid for every hostname in use and expires more than 30 days from now. Renewal is automatic (most hosts and Let's Encrypt setups renew on their own; confirm it).
- `Strict-Transport-Security` is sent on HTTPS responses.
- No mixed content: the page loads no `http://` scripts, styles, images or frames.

## 2. Headers and cookies

- Present: a `Content-Security-Policy` (at least `frame-ancestors`, ideally scripts too), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and a `Permissions-Policy` that turns off features the app doesn't use.
- No version leaks in `Server`, `X-Powered-By` or similar headers.
- Session cookies are `Secure`, `HttpOnly` and `SameSite=Lax` or `Strict`. No session data in readable cookies or the URL.

## 3. Files that should not be public

Request only this short list and check that each returns 404 (or a redirect to the app), never the file:

- `/.env`, `/.env.local`, `/.env.production`
- `/.git/HEAD`, `/.git/config`
- `/.DS_Store`
- `/backup.zip`, `/db.sqlite`, `/database.sql` (and the app's own database file name if you know it)
- Source maps: open the main JavaScript bundles and check whether they reference `.map` files that load. Public source maps expose the original source code.

Then search the downloaded JavaScript bundles for secret-looking strings: `sk_live_`, `sb_secret_`, `service_role`, `-----BEGIN`, `AKIA`, private API keys, and database URLs. Publishable keys meant for browsers (Stripe `pk_`, Supabase publishable, Firebase web config) are expected and fine.

## 4. CORS and error pages

- Send one request to an API route with the header `Origin: https://example.org`. The response must not reflect that origin with `Access-Control-Allow-Credentials: true`, and must not use `*` on anything that needs a login.
- An unknown URL shows the app's own 404 page, not a framework or server default.
- An error page never shows stack traces, file paths, SQL or framework debug screens (for example a Django or Laravel debug page in production).

## 5. Discovery and indexing

- `robots.txt` and a sitemap exist for public pages, and the sitemap doesn't list private URLs.
- **Staging and preview sites are not indexed:** they send `noindex` (header or meta tag) or sit behind a password. Search the user's preview domain patterns if they share them.
- `/.well-known/security.txt` exists with a way to report security problems (see `security.md`).
- Social previews (Open Graph title, description, image) work on the main public pages.

## 6. Email sending domain *(if the app sends email)*

- **SPF:** exactly one `v=spf1` TXT record on the sending domain, including the email provider.
- **DKIM:** the selector record your email provider gave you exists and matches their dashboard.
- **DMARC:** a TXT record at `_dmarc.<domain>` with at least `p=none` and a reporting address, moving to `quarantine` or `reject` once reports look clean.
- If the domain receives mail (support inbox), MX records exist. If it never sends mail, publish an SPF record of `v=spf1 -all` and a strict DMARC record so others can't spoof it.

## 7. Domain health

- The domain's registration expiry date (look it up through RDAP, for example `https://rdap.org/domain/example.com`) is more than 60 days away, and **auto-renew is on** at the registrar (Needs human to confirm).
- Registrar lock (transfer lock) is on, and the registrar account has two-factor authentication (Needs human).
- No dangling DNS: every `CNAME` for a subdomain points to a service that still exists and belongs to the user. A CNAME to a deleted hosting app can be taken over.
- Optional, growing tier: a `CAA` record limiting which certificate authorities may issue certificates, and DNSSEC if the registrar supports it.

## 8. Speed and weight from outside

- Text responses are compressed (`content-encoding: br` or `gzip`).
- Static assets with hashed names are cached long (`cache-control: public, max-age=31536000, immutable`); HTML is not cached long.
- The home page's total download size and largest images are reasonable for a phone on mobile data. Suggest the user run PageSpeed Insights (`https://pagespeed.web.dev`) for Core Web Vitals, and record their numbers if they share them.
- Third-party scripts loaded on first visit are listed in the report. Any tracker that loads before cookie consent is a legal finding (`legal.md`).
