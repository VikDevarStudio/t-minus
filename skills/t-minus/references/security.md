# Security checklist

Part of the t-minus skill. Work through every item; record each in the report as Fixed / Already OK / Not applicable (with reason) / Needs human.

## 2. Security

### 2.1 Secrets, keys and git
- All API keys and secrets live on the server, never in browser code. Confirm nothing sensitive is in the client bundle.
- Frontend uses only the **public, limited** database key (e.g. Supabase anon/publishable). Admin/master key (e.g. Supabase `service_role`) is server-only. An exposed admin key makes row-level security useless.
- `.env` files not committed; `.gitignore` correct; production values separate from development.
- Scan full git history for leaked keys (gitleaks/trufflehog). For each leak: **rotate it** (deleting is not enough), then purge from history (ask first).
- **Give exact rotation steps for every leaked key.** Look up the provider's current documentation and tell the user where to create the new key, where to revoke the old one, which environment variables and deployments to update, and in what order, so nothing breaks in between. Don't just say "rotate the key".
- **Separate, least-privilege keys per environment.** Development, staging and production each have their own keys and databases, and each key can do only what that part of the app needs (for example a restricted payment key, or a storage key limited to one bucket). A leaked development key must not open production.
- `.git` folder cannot be downloaded from the deployed site.
- No source maps exposed in production.
- Debug mode off; admin/debug endpoints removed or locked; production settings checked.

### 2.2 Authentication and sessions
- Real login system; **hash every password** (bcrypt/argon2 or provider hashing). Never plain text.
- Auth enforced on every protected route **and** inside every server action/API handler, not just middleware or UI.
- Login cannot be skipped with a special header (e.g. Next.js `x-middleware-subrequest` bypass). Patch the framework as soon as security fixes drop.
- JWT: strong server-side secret, verify signature and expiry on every request so logins cannot be forged.
- Tokens in **secure, httpOnly, SameSite cookies**, not localStorage.
- Sessions expire; stolen tokens do not work forever.
- **Rate limit** login, OTP verification, signup and password reset. OTP rules and re-auth for sensitive actions are in 2.14.
- Defend against credential stuffing (rate limits, bot protection, optional breached-password check).
- **Password reset links** expire, work only once, and are built from a fixed configured domain (never the request Host header) so they cannot point to an attacker's server.
- Email verification required so nobody can pre-register someone else's email (account pre-hijacking). Link OAuth and password accounts safely.
- Remove unused auth callback routes (for example an email-link confirmation route when the app signs in with typed codes). Leftover routes can allow login CSRF, signing a victim's browser into the attacker's account.
- No user enumeration: same response whether or not an email has an account (login, signup, reset).
- **CSRF protection** on all state-changing requests.
- **Bot protection** (Turnstile/CAPTCHA) on signup and all public forms.
- Users can see where they are signed in and **sign out of all other devices**, and changing the password or email ends every other session.
- **Account recovery can't be talked around.** If support can change a user's email, reset two-factor authentication or unlock an account, there is a written check of identity first (for example confirming from the original email address), and every such change is logged and notifies the old email.
- *(Growing, or if the app handles money or sensitive data)* users can turn on **two-factor authentication** (an authenticator app or passkeys), with recovery codes.
- *(If the app has passkeys / WebAuthn, for example `@simplewebauthn`, `webauthn-rs`, `py_webauthn`, `navigator.credentials`)* open the server code of both ceremonies and check: every login **verifies the signature** with the stored public key, against a fresh one-time challenge the server issued and the app's own origin and relying-party ID (an assertion that skips verification, accepts any challenge or replays an old one is a full login bypass); the **sign counter or replay protection** is checked where the library supports it; **registering a passkey requires the user to be logged in as that account**, and a new credential is always added to the logged-in user, never to a user ID taken from the request body (otherwise one user can attach a passkey to someone else's account and log in as them); a credential ID that already belongs to another user is refused; removing the last sign-in method is blocked or needs re-auth. Prove each with a request: replay an old assertion, send one signed for another challenge, and register a credential while naming another user's ID. Regression note: missed in the Juice Shop benchmark (passkey bypass and passkey hijack); see `benchmarks/MISSES.md` M5.

### 2.3 Authorization and access control
- Admin/staff routes locked server-side by role; typing `/admin` gets nobody in.
- **No IDOR:** changing an ID in the URL/request never returns another user's data. Check the logged-in user owns the record before returning or modifying it.
- Users cannot make themselves admin at signup or edit their own role, credits, balance or other privileged fields (server-side field whitelist).
- API responses trimmed to needed fields; never return other people's information.

### 2.4 Database
- **Row-level security on every table**, with policies so each user only accesses their own data.
- No table fully public by default; review all database rules. Run Supabase security advisor *(if Supabase)*.
- **Parameterized queries / ORM everywhere**: user input is data, not code. No SQL injection.
- Anonymous users cannot wipe or mass-edit data.
- Encrypt sensitive data at rest.
- Automated backups enabled.

### 2.5 Input, output and XSS
- Validate and sanitize **all input on the server**, not just in the form.
- Escape user content on render (a `<script>` in a username renders as text).
- Error messages never leak stack traces or internals.
- **Spreadsheet exports are safe** *(if the app exports CSV or Excel)*: cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return are prefixed with a single quote, so a user-entered value can't become a formula that runs when an admin opens the file.

### 2.6 Payments and business logic *(if payments, pricing, discounts, credits, scores or rewards)*
- **Recheck every price and total on the server**; never trust client values.
- Reject invalid quantities (negative, zero, non-integer, absurdly large).
- Payments confirmed only via **verified webhooks** (verify every Stripe/other provider signature), never a client "success" call.
- Discount/promo codes cannot be redeemed repeatedly (per-user and global limits enforced atomically).
- Idempotency keys: double-tapping pay never creates duplicate orders or charges.
- **Scores, points, leaderboards, referral credits and prizes** are calculated on the server, or at least checked for plausibility there (realistic minimum time, maximum possible score, one entry per person). If real money or prizes depend on them, verify winners before paying out.
- **Money is stored and calculated exactly:** integer minor units (cents, or whole rupiah) or a decimal type, never floating-point numbers (`0.1 + 0.2` is not `0.3`). One rounding rule, applied in one place, on the server.
- Taxes, fees and shipping are shown **before** the user pays, and the total charged matches the total shown.
- Every payment produces a receipt or invoice the user can find later, and refunds or cancellations actually work end to end (status updated, money returned, user told).

### 2.7 File uploads and storage *(if uploads)*
- Check real file type (magic bytes, not extension) and size; only allowed types.
- Storage buckets private unless intentionally public; nobody can list/read all files.
- Files promised to be deleted are actually deleted from storage.
- No path traversal (`../`, `//`) letting anyone read server files.

### 2.8 Network, headers and infrastructure
- **Force HTTPS** (redirect + HSTS).
- Security headers: CSP, `frame-ancestors`/X-Frame-Options (no clickjacking / invisible frames), X-Content-Type-Options, Referrer-Policy, Permissions-Policy.
- A CSP in a `<meta>` tag with `upgrade-insecure-requests` makes WebKit load localhost assets over https, which breaks plain-http local previews: send it as a header from the production server only, or test previews over https.
- **CORS** allows only your own origins.
- No open redirects that bounce users to phishing pages.
- No SSRF: server never fetches arbitrary URLs (e.g. cloud metadata endpoints with keys).
- Third-party CDN scripts avoided or pinned with Subresource Integrity.
- No dangling DNS / forgotten subdomains open to takeover.
- **A way to report security problems:** a `/.well-known/security.txt` file (RFC 9116) with a contact address and an expiry date, and a short note in the footer or docs. Researchers who find a hole can then tell you instead of posting it.

### 2.9 Dependencies and supply chain
- Scan dependencies (`npm audit` or equivalent); update risky packages; remove unused ones.
- Every installed package is real and correctly named (no hallucinated/typosquatted packages).
- Every package license is compatible.

### 2.10 Abuse and cost control
- Rate limit all routes, especially anything that costs money per request (SMS, email, AI, third-party APIs). Protect SMS/OTP from bill-pumping.
- Give each risky action its **own limit** (login, OTP, signup, password reset, posting reviews or comments, messages, invites, uploads, AI calls). One shared budget for everything a user does lets an attacker spend all of it on the most harmful action.
- Set limits with **shared IP addresses** in mind (schools, offices, mobile carriers): many real users can share one IP, so combine per-IP limits with per-account or per-device limits and keep lockouts short.
- Spend caps on paid APIs; billing alerts recommended.
- **Free tiers, trials and sign-up bonuses** can't be farmed with endless new accounts: limit them per verified email, phone, payment method or device where it matters, and watch for bursts of new accounts from one source.

### 2.11 AI features *(if any AI/chatbot)*
- Resist prompt injection; never leak the system prompt.
- Rate limit AI calls and cap spend.
- Safe self-harm response path in any chatbot.
- Customer data is not used to train AI models unless customers opt in; AI use is disclosed in the privacy policy.

### 2.12 Logging and monitoring
- Logging in place so attacks are noticed.
- Logs never contain passwords, tokens or card numbers.
- **Personal data is scrubbed from logs and error reports too:** error trackers and analytics don't receive full request bodies, emails, addresses or free-text fields by default (turn on the tool's data scrubbing), and log retention is stated in the privacy policy.

### 2.13 Realtime and WebSockets *(if the app uses WebSockets, Socket.io, server-sent events or realtime channels)*
- **One bad message must never take the server down.** Validate every incoming event on the server: its type, shape, size and value ranges. Treat callback or acknowledgement arguments as untrusted too (check that a callback really is a function before calling it). Wrap handlers so an error in one event is caught and logged instead of stopping the process.
- **Check the `Origin`** when a connection opens and reject other websites (cross-site WebSocket hijacking).
- **Check permissions on every privileged event**, not only when the connection opens. Admin actions need the admin check each time.
- **Rate limit** new connections and messages per client, and cap message size.
- **Send each client only what it may see.** Broadcasts and rooms must not leak other users' data.
- Reconnects work: state is restored after a dropped connection or a server restart.

### 2.14 Step-up auth, OTP hygiene and verification emails

**Severity for this section:** CRITICAL items count as critical security items for the Go / No-Go verdict.
- **CRITICAL:** email/password change or account deletion without re-auth; OTPs never expire or can be reused.
- **HIGH:** user-entered text (such as a sign-up name) shown in auth emails.
- **HIGH:** no OTP rate limiting; insecure random generator; codes logged in plain text.
- **MEDIUM:** re-auth window too long; old codes not invalidated; plain-text-only OTP email; missing SPF/DKIM/DMARC.
- **LOW:** missing `autocomplete="one-time-code"`; email not dark-mode friendly; code hard for email clients to detect.

#### Re-authentication (step-up auth)
- Find every destructive or account-changing action: delete account or data, change email, password or phone, turn 2FA on or off, add API keys, change payment or payout details, transfer ownership, change roles.
- **Each one requires re-auth** (password, OTP or passkey), even if the user is already logged in. Enforce it on the server, not only in the UI.
- **Hosted auth providers** (Supabase, Firebase, Auth0, Clerk and similar) often let the client SDK change the password or email directly, so app code cannot block it. Turn on the provider's own protection (for example Supabase "Secure password change" and "Secure email change") and list it as a Needs-human item if only the dashboard can do it.
- If a re-auth stays valid for a while, that window is short (2 hours or less) and tied to the current session, so it ends on logout or session change.
- Measure the window from the last **real sign-in** (for example the `auth_time` or `amr` claims in a verified token), not from when the token was issued, because token refresh renews the issue time.

#### OTP hygiene *(if the app uses one-time codes)*
- Codes **expire** after 5 to 15 minutes.
- Codes **work only once** and are invalidated right after use.
- **Requesting a new code invalidates the old one.**
- Wrong attempts are **rate-limited or locked out** per account and per IP.
- Codes come from a **cryptographically secure random generator** (e.g. `crypto.randomInt`, `secrets`), never `Math.random()`.
- Codes are **stored hashed** and **never logged** (check application logs, error trackers and email provider logs).
- **Verification happens server-side only.** The correct code is never sent to the browser.
- The OTP input uses `autocomplete="one-time-code"` and `inputmode="numeric"` so iOS, Android and browsers can autofill it.

#### Verification email design *(if the app sends OTP or verification emails)*
Check that verification and OTP emails use a proper HTML template. If they don't, build one that matches the app's branding:
- App logo at the top.
- A greeting with **no user-entered text** in it: no sign-up name, username or other field the user typed. Anyone can sign up with someone else's email and a "name" like "your account is locked, call this number", and your real email would deliver that text next to a real code. Use a generic greeting ("Hi!"). The same rule applies to every auth email.
- The code **large, centered, monospace, with wide letter spacing, inside a bordered box**.
- Expiry note ("This code is valid for 15 minutes and can only be used once").
- Anti-phishing warning ("Don't share this code. We'll never ask for it by phone or email").
- Short sign-off ("Thanks, The {App} Team").
- Works in **light and dark mode**, is mobile-responsive, and uses **inline CSS and table layout** so it renders in Gmail, Outlook and Apple Mail.
- Includes a **plain-text fallback** (multipart email) where the email provider supports it. Some hosted auth providers only accept HTML templates; if so, note it as a limitation.

#### "Copy code" friendliness
Make the code easy for Gmail's "Copy code" chip and OS code autofill to detect:
- The subject clearly says it is a code, e.g. "[{App}] Your verification code".
- The code is **real text, not an image**, on its own line, and not split across elements or broken up with spaces or dashes in the HTML (use CSS letter spacing for the look).
- **Only one code-like number** in the email: no order numbers, dates or IDs that look like codes.
- The sending domain has **SPF, DKIM and DMARC** set up. Unauthenticated mail is less likely to get smart features and more likely to land in spam.
- In the report, note that Gmail decides on its own whether to show the chip. These steps improve the odds but cannot guarantee it.

### 2.15 Attack scenarios to test (each must be shown blocked)
1. Type `/admin` and get in.
2. Change an ID in the URL to see another user's data.
3. Find an API key in the browser.
4. Edit the price before/at checkout.
5. Order `-1` items.
6. Fake a payment.
7. Redeem a discount 100 times.
8. Become admin at signup.
9. Guess the login/OTP code.
10. Tell the AI to ignore its instructions / leak its prompt.
11. Put a script in a username.
12. Upload something that is not an allowed file.
13. Find `.env`/secrets in git.
14. Type a SQL query into a form.
15. Skip login with one header.
16. Download the `.git` folder.
17. Read the storage bucket.
18. Log in with leaked passwords.
19. Wipe an open database.
20. Inject malware via a CDN script.
21. Run up the SMS bill.
22. Forge a login with the JWT secret.
23. Sign up with someone's email before they do.
24. Take over a forgotten subdomain.
25. Make the server fetch its own cloud keys.
26. Read server files via path traversal.
27. Redirect a password reset link to an attacker's server.
28. Read source code from source maps.
29. Load the site in an invisible frame.
30. Bounce users to a phishing page.
31. Discover which emails have accounts.
32. Change the email or delete the account from a stolen session without re-entering the password.
33. Reuse an old or already-used OTP.
34. Crash the server with one malformed realtime message.
35. Send a fake score or reward claim straight from the browser console.
