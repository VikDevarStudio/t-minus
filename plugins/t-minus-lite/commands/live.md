---
description: t-minus lite live mode - outside checks of your deployed site (HTTPS, headers, exposed files, secrets in bundles, CORS, email DNS, domain expiry, speed). Only for sites you run; looks, never attacks.
argument-hint: "<https://your-site.com> [more URLs]"
---

Use the t-minus-lite skill in **live** mode. Follow `live.md` exactly: first confirm with the user that they own or run every URL below, then use only plain page loads, HEAD requests and DNS lookups, keep requests few, and change no code. Record findings in `LAUNCH_AUDIT_REPORT.md` as Open with suggested fixes.

URLs and notes from the user: $ARGUMENTS
